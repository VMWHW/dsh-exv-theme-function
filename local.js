/**
 * Local-music pipeline for the EXV function pack (local mode of the music widget).
 *
 * The renderer never touches the filesystem itself: the user picks a folder through the
 * DSH directory-picker bridge (or a single file through the file input + host path bridge),
 * the absolute path comes here, and this module is the only place that reads audio.
 *
 * Security model (same shape as the other function-pack routes):
 *  - every route is loopback-only and same-origin;
 *  - `scan` / `add` are the only entry points that accept a path: absolute, existing,
 *    inside an allowed extension set, and the resulting track is registered in the library;
 *  - `stream` / `lrc` / `cover` only accept a registered track id — never a path;
 *  - the library is persisted at <dsh home>/theme-function/music.json.
 *
 * Metadata: best effort from the file itself (ID3v2 TIT2/TPE1/TALB/APIC, FLAC Vorbis
 * comments + PICTURE block), otherwise from the file name ("artist - title").
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ROUTE_LIB = '/dsh-exv-fn/music/local';
const ROUTE_SCAN = '/dsh-exv-fn/music/local/scan';
const ROUTE_ADD = '/dsh-exv-fn/music/local/add';
const ROUTE_REMOVE = '/dsh-exv-fn/music/local/remove';
const ROUTE_ORDER = '/dsh-exv-fn/music/local/reorder';
const ROUTE_STREAM = '/dsh-exv-fn/music/local/stream';
const ROUTE_LRC = '/dsh-exv-fn/music/local/lrc';
const ROUTE_COVER = '/dsh-exv-fn/music/local/cover';

const AUDIO_EXT = new Set(['.mp3', '.flac', '.m4a', '.aac', '.ogg', '.wav']);
const IMAGE_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const MAX_TRACKS = 2000;
const MAX_DEPTH = 3;
const MAX_COVER = 4 * 1024 * 1024;
const MAX_TAG_READ = 8 * 1024 * 1024;
const SCAN_DEADLINE = 7000;
const SKIP_DIRS = new Set(['node_modules', '$recycle.bin', 'system volume information', 'windows', '.git', '.svn']);

const MIME = {
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};

const emptyLib = () => ({ v: 1, dirs: [], tracks: [] });

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function loopback(req) {
  try {
    const host = String(req.headers.host || '').toLowerCase();
    const bare = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(bare);
  } catch (error) {
    return false;
  }
}

function originFine(req) {
  try {
    const origin = String(req.headers.origin || '');
    if (!origin) return true;
    return new URL(origin).host.toLowerCase() === String(req.headers.host || '').toLowerCase();
  } catch (error) {
    return false;
  }
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch (error) {
    return null;
  }
}

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
}

function libPath() {
  return path.join(dshHome(), 'theme-function', 'music.json');
}

const idOf = (file) => crypto.createHash('sha1').update(file, 'utf8').digest('hex').slice(0, 16);

/* ---------- tags ---------------------------------------------------------- */

const decodeText = (buf, encoding) => {
  try {
    if (encoding === 0) return buf.toString('latin1').replace(/\0+$/, '').trim();
    if (encoding === 1) return buf.toString('utf16le').replace(/\0+$/, '').trim();
    if (encoding === 2) return buf.toString('utf16le').replace(/\0+$/, '').trim();
    return buf.toString('utf8').replace(/\0+$/, '').trim();
  } catch (error) {
    return '';
  }
};

function parseId3(buf) {
  const out = { title: '', artist: '', album: '', cover: null, coverMime: '' };
  try {
    if (buf.length < 10 || buf.toString('latin1', 0, 3) !== 'ID3') return out;
    const major = buf[3];
    const flags = buf[5];
    let tagSize = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    let offset = 10;
    if (flags & 0x40) {
      const ext = ((buf[10] & 0x7f) << 21) | ((buf[11] & 0x7f) << 14) | ((buf[12] & 0x7f) << 7) | (buf[13] & 0x7f);
      offset += 4 + ext;
    }
    const end = Math.min(buf.length, 10 + tagSize);
    while (offset + 10 <= end) {
      const id = buf.toString('latin1', offset, offset + 4);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      let size;
      if (major >= 4) {
        size = ((buf[offset + 4] & 0x7f) << 21) | ((buf[offset + 5] & 0x7f) << 14) | ((buf[offset + 6] & 0x7f) << 7) | (buf[offset + 7] & 0x7f);
      } else {
        size = buf.readUInt32BE(offset + 4);
      }
      const body = buf.subarray(offset + 10, Math.min(end, offset + 10 + size));
      offset += 10 + size;
      if (size <= 0 || size > MAX_TAG_READ) continue;
      if (id === 'TIT2' || id === 'TPE1' || id === 'TALB') {
        const text = body.length ? decodeText(body.subarray(1), body[0]) : '';
        if (id === 'TIT2') out.title = text;
        else if (id === 'TPE1') out.artist = text;
        else out.album = text;
      } else if (id === 'APIC') {
        try {
          const encoding = body[0];
          let at = 1;
          let mimeEnd = at;
          while (mimeEnd < body.length && body[mimeEnd] !== 0) mimeEnd += 1;
          const mime = body.toString('latin1', at, mimeEnd);
          at = mimeEnd + 1;
          at += 1; /* picture type */
          /* description: terminated by a single 0 for latin1/utf8, two 0s for utf16 */
          if (encoding === 1 || encoding === 2) {
            while (at + 1 < body.length && !(body[at] === 0 && body[at + 1] === 0)) at += 2;
            at += 2;
          } else {
            while (at < body.length && body[at] !== 0) at += 1;
            at += 1;
          }
          const data = body.subarray(at);
          if (data.length > 0 && data.length <= MAX_COVER) {
            out.cover = data;
            out.coverMime = IMAGE_MIME[mime] ? mime : 'image/jpeg';
          }
        } catch (error) { /* ignore broken picture */ }
      }
    }
  } catch (error) { /* broken tags: fall back to file name */ }
  return out;
}

function parseFlac(buf, wantCover) {
  const out = { title: '', artist: '', album: '', cover: null, coverMime: '' };
  try {
    if (buf.length < 8 || buf.toString('latin1', 0, 4) !== 'fLaC') return out;
    let at = 4;
    while (at + 4 <= buf.length) {
      const header = buf[at];
      const last = Boolean(header & 0x80);
      const type = header & 0x7f;
      const size = (buf[at + 1] << 16) | (buf[at + 2] << 8) | buf[at + 3];
      const body = buf.subarray(at + 4, Math.min(buf.length, at + 4 + size));
      at += 4 + size;
      if (type === 4) {
        try {
          let p = 0;
          const vendorLen = body.readUInt32LE(p); p += 4 + vendorLen;
          const count = body.readUInt32LE(p); p += 4;
          for (let i = 0; i < count && p + 4 <= body.length; i += 1) {
            const len = body.readUInt32LE(p); p += 4;
            const entry = body.toString('utf8', p, p + len); p += len;
            const eq = entry.indexOf('=');
            if (eq < 0) continue;
            const key = entry.slice(0, eq).toUpperCase();
            const value = entry.slice(eq + 1);
            if (key === 'TITLE' && !out.title) out.title = value;
            else if (key === 'ARTIST' && !out.artist) out.artist = value;
            else if (key === 'ALBUM' && !out.album) out.album = value;
          }
        } catch (error) { /* ignore malformed comment block */ }
      } else if (type === 6 && wantCover && !out.cover) {
        try {
          let p = 0;
          const mimeLen = body.readUInt32BE(p); p += 4;
          const mime = body.toString('latin1', p, p + mimeLen); p += mimeLen;
          const descLen = body.readUInt32BE(p); p += 4 + descLen;
          p += 16; /* width, height, depth, colors */
          const dataLen = body.readUInt32BE(p); p += 4;
          const data = body.subarray(p, p + dataLen);
          if (data.length > 0 && data.length <= MAX_COVER) {
            out.cover = data;
            out.coverMime = IMAGE_MIME[mime] ? mime : 'image/jpeg';
          }
        } catch (error) { /* ignore malformed picture */ }
      }
      if (last) break;
    }
  } catch (error) { /* ignore */ }
  return out;
}

/* 只读文件头：ID3 / FLAC 的 tag 都在文件开头，取前 8MB 足够覆盖常见内嵌封面。 */
async function readTags(file, wantCover) {
  let handle;
  try {
    handle = await fsp.open(file, 'r');
    const stat = await handle.stat();
    const want = Math.min(stat.size, MAX_TAG_READ);
    const buf = Buffer.alloc(want);
    await handle.read(buf, 0, want, 0);
    const ext = path.extname(file).toLowerCase();
    if (ext === '.flac') return parseFlac(buf, wantCover);
    return parseId3(buf);
  } catch (error) {
    return { title: '', artist: '', album: '', cover: null, coverMime: '' };
  } finally {
    try { if (handle) await handle.close(); } catch (error) { /* ignore */ }
  }
}

function splitName(file) {
  const base = path.basename(file, path.extname(file)).replace(/\s+/g, ' ').trim();
  const parts = base.split(' - ');
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  return { artist: '', title: base };
}

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

/* LRC 解析（和 music.js 同口径）：一行多时间戳、[mm:ss.xx]、空行 / 无时间戳行丢掉。 */
function parseLrc(text) {
  const lines = [];
  const re = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const stamps = [];
    let match;
    re.lastIndex = 0;
    while ((match = re.exec(raw)) !== null) {
      const minutes = Number(match[1]) || 0;
      const seconds = Number(String(match[2]).replace(':', '.')) || 0;
      stamps.push(minutes * 60 + seconds);
    }
    if (!stamps.length) continue;
    const body = raw.replace(re, '').trim();
    if (!body) continue;
    for (const at of stamps) lines.push({ t: at, text: body });
  }
  lines.sort((left, right) => left.t - right.t);
  return lines;
}

async function findLyric(dir, baseName) {
  try {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (sameName(path.basename(entry.name, path.extname(entry.name)), baseName) && path.extname(entry.name).toLowerCase() === '.lrc') {
        return path.join(dir, entry.name);
      }
    }
  } catch (error) { /* ignore */ }
  return '';
}

/* ---- 封面兜底：同目录图片 ------------------------------------------------ */

const SIDE_COVER_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const SIDE_COVER_NAMES = ['cover', 'folder', 'front', 'album', 'albumart'];
const SIDE_COVER_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/* 音频里没有内嵌封面时，找同目录的 cover / folder / front / album / 同名图片。
   一次扫描里每个目录只 readdir 一次（cache 由调用方按目录名复用）。 */
async function findSideCover(dir, baseName, cache) {
  try {
    if (!cache.has(dir)) {
      let entries = [];
      try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (error) { entries = []; }
      cache.set(dir, entries.filter((entry) => entry.isFile()));
    }
    const byStem = new Map();
    for (const entry of cache.get(dir)) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!SIDE_COVER_EXT.has(ext)) continue;
      const stem = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
      if (!byStem.has(stem)) byStem.set(stem, path.join(dir, entry.name));
    }
    const names = SIDE_COVER_NAMES.concat(String(baseName || '').toLowerCase());
    for (const name of names) {
      const hit = byStem.get(name);
      if (hit) return hit;
    }
  } catch (error) { /* ignore */ }
  return '';
}

/* ---------- library ------------------------------------------------------- */

function sanitizeLibrary(raw) {
  const lib = emptyLib();
  if (!raw || typeof raw !== 'object') return lib;
  const dirs = Array.isArray(raw.dirs) ? raw.dirs.filter((dir) => typeof dir === 'string' && dir) : [];
  lib.dirs = dirs.slice(0, 40);
  const tracks = Array.isArray(raw.tracks) ? raw.tracks : [];
  for (const track of tracks) {
    if (!track || typeof track.path !== 'string' || !track.path) continue;
    if (!AUDIO_EXT.has(path.extname(track.path).toLowerCase())) continue;
    lib.tracks.push({
      id: typeof track.id === 'string' && track.id ? track.id : idOf(track.path),
      path: track.path,
      title: typeof track.title === 'string' ? track.title : '',
      artist: typeof track.artist === 'string' ? track.artist : '',
      album: typeof track.album === 'string' ? track.album : '',
      lyric: typeof track.lyric === 'string' ? track.lyric : '',
      hasLyric: Boolean(track.lyric),
      hasCover: Boolean(track.hasCover),
      coverFile: typeof track.coverFile === 'string' ? track.coverFile : '',
      size: Number(track.size) || 0,
      mtimeMs: Number(track.mtimeMs) || 0,
    });
    if (lib.tracks.length >= MAX_TRACKS) break;
  }
  return lib;
}

async function loadLibrary() {
  try {
    const raw = await fsp.readFile(libPath(), 'utf8');
    return sanitizeLibrary(JSON.parse(raw));
  } catch (error) {
    return emptyLib();
  }
}

async function saveLibrary(lib) {
  const target = libPath();
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const temp = target + '.tmp';
  await fsp.writeFile(temp, JSON.stringify(lib), 'utf8');
  await fsp.rename(temp, target);
}

const publicTrack = (track) => ({
  id: track.id,
  title: track.title,
  artist: track.artist,
  album: track.album,
  name: path.basename(track.path),
  hasLyric: track.hasLyric,
  hasCover: track.hasCover,
  size: track.size,
});

/* 扫描时的候选：只收白名单扩展名，跳过系统/隐藏目录。 */
async function walkAudio(root, limit, deadline) {
  const found = [];
  const queue = [{ dir: root, depth: 0 }];
  while (queue.length && found.length < limit && Date.now() < deadline) {
    const current = queue.shift();
    let entries;
    try {
      entries = await fsp.readdir(current.dir, { withFileTypes: true });
    } catch (error) {
      continue;
    }
    for (const entry of entries) {
      if (found.length >= limit || Date.now() >= deadline) break;
      const full = path.join(current.dir, entry.name);
      if (entry.isDirectory()) {
        if (current.depth >= MAX_DEPTH) continue;
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name.toLowerCase())) continue;
        queue.push({ dir: full, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      if (!AUDIO_EXT.has(path.extname(entry.name).toLowerCase())) continue;
      found.push(full);
    }
  }
  return found;
}

async function buildTrack(file, wantCover, withLyric, sideCover) {
  const stat = await fsp.stat(file);
  const tags = await readTags(file, wantCover);
  const base = splitName(file);
  const lyric = withLyric ? await findLyric(path.dirname(file), path.basename(file, path.extname(file))) : '';
  const coverFile = !tags.cover && sideCover ? sideCover : '';
  return {
    id: idOf(file),
    path: file,
    title: tags.title || base.title,
    artist: tags.artist || base.artist,
    album: tags.album || '',
    lyric,
    hasLyric: Boolean(lyric),
    hasCover: Boolean(tags.cover || coverFile),
    coverFile,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
  };
}

export function createLocalMusicHost({ log = () => {} } = {}) {
  let cache = null; /* path -> cover buffer, rebuilt lazily */
  const covers = new Map();

  const getLibrary = async () => {
    if (!cache) cache = await loadLibrary();
    return cache;
  };

  const register = (webServer) => {
    const disposers = [];
    const makeHandler = (fn) => async (req, res) => {
      if (!loopback(req) || !originFine(req)) return sendJson(res, 403, { ok: false, reason: 'forbidden' });
      try {
        return await fn(req, res);
      } catch (error) {
        log('route failed', error && error.message);
        return sendJson(res, 500, { ok: false, reason: String((error && error.message) || error) });
      }
    };

    const libHandler = makeHandler(async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
      const lib = await getLibrary();
      return sendJson(res, 200, { ok: true, dirs: lib.dirs, tracks: lib.tracks.map(publicTrack) });
    });

    const scanHandler = makeHandler(async (req, res) => {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, reason: 'method' });
      const body = await readBody(req, 4096);
      const raw = body && typeof body.dir === 'string' ? body.dir : '';
      if (!raw || !path.isAbsolute(raw)) return sendJson(res, 400, { ok: false, reason: 'bad-dir' });
      let stat;
      try { stat = await fsp.stat(raw); } catch (error) { return sendJson(res, 404, { ok: false, reason: 'missing' }); }
      if (!stat.isDirectory()) return sendJson(res, 400, { ok: false, reason: 'not-dir' });
      const lib = await getLibrary();
      const known = lib.dirs.some((dir) => sameName(dir, raw));
      /* 重复导入同一个目录要能「重新扫一遍」：以前这里直接回 already 不扫，
         删过歌之后再加回同一目录就永远无效（vv 2026-12-09 报的「+文件夹」无效）。
         现在每次都扫，只把库里没有的曲目补进来；目录指针只在首次导入时登记。 */
      const remaining = Math.max(0, MAX_TRACKS - lib.tracks.length);
      const files = remaining ? await walkAudio(raw, remaining, Date.now() + SCAN_DEADLINE) : [];
      const added = [];
      const byPath = new Map(lib.tracks.map((track) => [track.path, track]));
      const sideCovers = new Map();
      let refreshed = 0;
      for (const file of files) {
        try {
          const existing = byPath.get(file);
          if (existing) {
            /* 旧版目录扫描把 wantCover 传成 false（FLAC 的内嵌封面会被跳过），
               已入库但没有封面的曲目在这里补解析一次；不重建整条记录、不动歌词。 */
            if (!existing.hasCover) {
              const side = await findSideCover(path.dirname(file), path.basename(file, path.extname(file)), sideCovers);
              const track = await buildTrack(file, true, false, side);
              if (track.hasCover) {
                existing.hasCover = true;
                existing.coverFile = track.coverFile;
                refreshed += 1;
              }
            }
            continue;
          }
          const side = await findSideCover(path.dirname(file), path.basename(file, path.extname(file)), sideCovers);
          const track = await buildTrack(file, true, true, side);
          lib.tracks.push(track);
          byPath.set(file, track);
          added.push(track.id);
        } catch (error) { /* unreadable file: skip */ }
      }
      if (!known) lib.dirs.push(raw);
      if (added.length || refreshed || !known) await saveLibrary(lib);
      return sendJson(res, 200, { ok: true, added: added.length, refreshed, dirs: lib.dirs, tracks: lib.tracks.map(publicTrack) });
    });

    const addHandler = makeHandler(async (req, res) => {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, reason: 'method' });
      const body = await readBody(req, 16384);
      const list = body && Array.isArray(body.paths) ? body.paths.slice(0, 32) : [];
      const lib = await getLibrary();
      let added = 0;
      const coverDirs = new Map();
      for (const raw of list) {
        if (typeof raw !== 'string' || !raw || !path.isAbsolute(raw)) continue;
        if (!AUDIO_EXT.has(path.extname(raw).toLowerCase())) continue;
        try {
          const stat = await fsp.stat(raw);
          if (!stat.isFile()) continue;
          if (lib.tracks.some((item) => item.path === raw)) continue;
          /* 文件导入：不找歌词（vv 的口径），列表里也就不会有歌词标记 */
          const side = await findSideCover(path.dirname(raw), path.basename(raw, path.extname(raw)), coverDirs);
          const track = await buildTrack(raw, true, false, side);
          lib.tracks.push(track);
          added += 1;
        } catch (error) { /* ignore */ }
      }
      if (added) await saveLibrary(lib);
      return sendJson(res, 200, { ok: true, added, dirs: lib.dirs, tracks: lib.tracks.map(publicTrack) });
    });

    /* 播放列表拖拽排序：客户端把完整 id 顺序送上来，宿主只按这份顺序重排已登记的曲目
       （id 集合必须与库里完全一致，少一个 / 多一个都拒，避免把库改坏）。 */
    const reorderHandler = makeHandler(async (req, res) => {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, reason: 'method' });
      const body = await readBody(req, MAX_TRACKS * 32);
      const ids = body && Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === 'string' && id) : [];
      const lib = await getLibrary();
      if (!ids.length || ids.length !== lib.tracks.length) return sendJson(res, 400, { ok: false, reason: 'bad-order' });
      const byId = new Map(lib.tracks.map((track) => [track.id, track]));
      if (ids.some((id) => !byId.has(id)) || new Set(ids).size !== ids.length) {
        return sendJson(res, 400, { ok: false, reason: 'bad-order' });
      }
      lib.tracks = ids.map((id) => byId.get(id));
      await saveLibrary(lib);
      return sendJson(res, 200, { ok: true, dirs: lib.dirs, tracks: lib.tracks.map(publicTrack) });
    });

    const removeHandler = makeHandler(async (req, res) => {      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, reason: 'method' });
      const body = await readBody(req, 4096);
      const id = body && typeof body.id === 'string' ? body.id : '';
      const lib = await getLibrary();
      if (!id) return sendJson(res, 400, { ok: false, reason: 'bad-id' });
      const before = lib.tracks.length;
      lib.tracks = lib.tracks.filter((track) => track.id !== id);
      covers.delete(id);
      if (lib.tracks.length !== before) await saveLibrary(lib);
      return sendJson(res, 200, { ok: true, dirs: lib.dirs, tracks: lib.tracks.map(publicTrack) });
    });

    const findTrack = async (id) => {
      const lib = await getLibrary();
      return lib.tracks.find((track) => track.id === id) || null;
    };

    const streamHandler = makeHandler(async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
      const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '').trim();
      if (!/^[0-9a-f]{8,32}$/.test(id)) return sendJson(res, 400, { ok: false, reason: 'bad-id' });
      const track = await findTrack(id);
      if (!track) return sendJson(res, 404, { ok: false, reason: 'unknown-track' });
      let stat;
      try { stat = await fsp.stat(track.path); } catch (error) { return sendJson(res, 404, { ok: false, reason: 'missing' }); }
      const mime = MIME[path.extname(track.path).toLowerCase()] || 'application/octet-stream';
      const range = String(req.headers.range || '');
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!match) return sendJson(res, 416, { ok: false, reason: 'bad-range' });
        let start = match[1] === '' ? null : Number(match[1]);
        let end = match[2] === '' ? null : Number(match[2]);
        if (start === null) { /* suffix form: last N bytes */ start = Math.max(0, stat.size - (end || 0)); end = stat.size - 1; }
        else if (end === null || end >= stat.size) end = stat.size - 1;
        if (start > end || start >= stat.size) return sendJson(res, 416, { ok: false, reason: 'bad-range' });
        res.writeHead(206, {
          'content-type': mime,
          'accept-ranges': 'bytes',
          'content-length': end - start + 1,
          'content-range': 'bytes ' + start + '-' + end + '/' + stat.size,
          'cache-control': 'no-store',
        });
        fs.createReadStream(track.path, { start, end }).pipe(res);
        return undefined;
      }
      res.writeHead(200, {
        'content-type': mime,
        'accept-ranges': 'bytes',
        'content-length': stat.size,
        'cache-control': 'no-store',
      });
      fs.createReadStream(track.path).pipe(res);
      return undefined;
    });

    const lrcHandler = makeHandler(async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
      const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '').trim();
      const track = await findTrack(id);
      if (!track || !track.lyric) return sendJson(res, 404, { ok: false, reason: 'no-lyric' });
      let text;
      try { text = await fsp.readFile(track.lyric, 'utf8'); } catch (error) { return sendJson(res, 404, { ok: false, reason: 'missing-lrc' }); }
      const lines = parseLrc(text);
      return sendJson(res, 200, { ok: true, id, lines: lines.map((line) => [line.t, line.text]) });
    });

    const coverHandler = makeHandler(async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
      const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '').trim();
      const track = await findTrack(id);
      if (!track || !track.hasCover) return sendJson(res, 404, { ok: false, reason: 'no-cover' });
      let hit = covers.get(id);
      if (!hit) {
        let mime = '';
        let data = null;
        /* 先看同目录封面图（扫描时登记的 cover / folder / front / album / 同名图片），再退回内嵌封面。 */
        if (track.coverFile) {
          try {
            const body = await fsp.readFile(track.coverFile);
            if (body.length > 0 && body.length <= MAX_COVER) {
              data = body;
              mime = SIDE_COVER_MIME[path.extname(track.coverFile).toLowerCase()] || 'image/jpeg';
            }
          } catch (error) { /* fall back to embedded */ }
        }
        if (!data) {
          const tags = await readTags(track.path, true);
          if (tags.cover && tags.cover.length > 0 && tags.cover.length <= MAX_COVER) {
            data = tags.cover;
            mime = tags.coverMime || 'image/jpeg';
          }
        }
        if (!data) return sendJson(res, 404, { ok: false, reason: 'no-cover' });
        hit = { mime, data };
        if (covers.size > 40) covers.clear();
        covers.set(id, hit);
      }
      res.writeHead(200, { 'content-type': hit.mime, 'content-length': hit.data.length, 'cache-control': 'max-age=86400' });
      res.end(hit.data);
      return undefined;
    });

    const addRoute = (routePath, handler) => {
      try {
        const dispose = webServer.register({ kind: 'exact', path: routePath, handler });
        if (typeof dispose === 'function') disposers.push(dispose);
      } catch (error) {
        log('route registration failed', routePath, error && error.message);
      }
    };

    addRoute(ROUTE_LIB, libHandler);
    addRoute(ROUTE_SCAN, scanHandler);
    addRoute(ROUTE_ADD, addHandler);
    addRoute(ROUTE_ORDER, reorderHandler);
    addRoute(ROUTE_REMOVE, removeHandler);
    addRoute(ROUTE_STREAM, streamHandler);
    addRoute(ROUTE_LRC, lrcHandler);
    addRoute(ROUTE_COVER, coverHandler);

    return () => {
      covers.clear();
      disposers.forEach((dispose) => { try { dispose(); } catch (error) { /* ignore */ } });
    };
  };

  return {
    register,
    dispose() {
      covers.clear();
      cache = null;
    },
  };
}
