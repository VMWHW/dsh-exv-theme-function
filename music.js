/**
 * Music-link pipeline for the EXV function pack (link mode of the music widget).
 *
 * Host-side pieces:
 *  - one supervised SMTC worker (powershell -File smtc-worker.ps1) printing one JSON line per second
 *    (offline OS interface; Netease needs Settings -> General -> System -> "Enable SMTC");
 *  - one-shot SMTC control actions (play/pause, previous, next);
 *  - Netease public API: search by title+artist to resolve a song id, v3 detail for the cover URL,
 *    api/song/lyric for the LRC lines (one fetch per song id, cached in memory);
 *  - the user's own Netease login cookies, read locally (client Cookies SQLite + DPAPI + AES-256-GCM)
 *    ONLY to display the heart (liked) state. Cookies never leave this process memory, are never logged
 *    and are never written to disk;
 *  - same-origin loopback routes under /dsh-exv-fn/music/*.
 *
 * Playback position is a host stopwatch: the Netease PC client reports no timeline through SMTC.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROUTE = '/dsh-exv-fn/music';
const ROUTE_COVER = '/dsh-exv-fn/music/cover';
const ROUTE_ACTION = '/dsh-exv-fn/music/action';
const ROUTE_LYRIC = '/dsh-exv-fn/music/lyric';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const API_HEADERS = {
  'User-Agent': UA,
  Referer: 'https://music.163.com/',
  Accept: 'application/json',
};
const SONG_TTL_OK = 7 * 24 * 60 * 60 * 1000;
const SONG_TTL_FAIL = 10 * 1000;
const LIKED_TTL = 10 * 60 * 1000;
const COOKIE_TTL = 30 * 60 * 1000;
const COVER_MAX = 24;
const LYRIC_MAX = 24;
const LYRIC_TTL_OK = 24 * 60 * 60 * 1000;
const LYRIC_TTL_FAIL = 60 * 1000;
const IDLE_STOP_MS = 120 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

function clientRoots() {
  const roots = [];
  try {
    const base = path.join(process.env.LOCALAPPDATA || '', 'Netease', 'CloudMusic');
    fs.readdirSync(base, { withFileTypes: true }).forEach((entry) => {
      if (!entry.isDirectory() || !entry.name.startsWith('webapp')) return;
      const dir = path.join(base, entry.name);
      if (fs.existsSync(path.join(dir, 'Cookies')) && fs.existsSync(path.join(dir, 'LocalPrefs.json'))) roots.push(dir);
    });
  } catch (error) {
    /* client not installed */
  }
  return roots;
}

function chromiumHostHash(hostKey) {
  return crypto.createHash('sha256').update(hostKey).digest();
}

function decryptCookie(blob, key, hostKey) {
  if (!blob || blob.length < 31 || blob.slice(0, 3).toString() !== 'v10') return null;
  const nonce = blob.slice(3, 15);
  const payload = blob.slice(15);
  const tag = payload.slice(-16);
  const data = payload.slice(0, -16);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAuthTag(tag);
    let plain = Buffer.concat([decipher.update(data), decipher.final()]);
    const hostHash = chromiumHostHash(hostKey);
    if (plain.length > 32 && plain.slice(0, 32).equals(hostHash)) plain = plain.slice(32);
    return plain.toString('utf8');
  } catch (error) {
    return null;
  }
}

export function createMusicHost(options = {}) {
  const log = typeof options.log === 'function' ? options.log : () => {};
  const supported = process.platform === 'win32';

  const state = {
    disposed: false,
    worker: null,
    workerStartedAt: 0,
    workerRestarts: 0,
    workerErr: '',
    touchAt: 0,
    smtc: {
      connected: false,
      playing: false,
      title: '',
      artist: '',
      app: '',
      canToggle: false,
      canNext: false,
      canPrevious: false,
    },
    /* exact = 时间轴是否「从这首歌真正开始播」计起：监听器是中途才接上的时候
       （刚启动 worker / 刚切到链接模式）只能从 0 起算，而歌其实已经播到一半，
       这时 exact=false，客户端据此收起歌词并提示「歌词无法同步」。 */
    stopwatch: { key: '', since: 0, base: 0, exact: false },
    snapshotsSinceWorker: 0,
    querySongs: new Map(),
    songs: new Map(),
    songFlights: new Map(),
    covers: new Map(),
    coverFlights: new Map(),
    lyrics: new Map(),
    lyricFlights: new Map(),
    cookies: null,
    cookiesAt: 0,
    liked: null,
    likedAt: 0,
    likedFailedAt: 0,
    heartDebug: '',
    userId: null,
  };

  const songKeyOf = (title, artist) => `${title}|${artist}`;

  function positionSeconds() {
    if (!state.stopwatch.since) return state.stopwatch.base;
    return state.stopwatch.base + (Date.now() - state.stopwatch.since) / 1000;
  }

  function resetStopwatch(playing, exactOnChange) {
    const key = songKeyOf(state.smtc.title, state.smtc.artist);
    if (key !== state.stopwatch.key) {
      state.stopwatch = { key, base: 0, since: playing ? Date.now() : 0, exact: exactOnChange !== false };
      return;
    }
    const current = positionSeconds();
    state.stopwatch.base = current;
    state.stopwatch.since = playing ? Date.now() : 0;
    if (exactOnChange === false) state.stopwatch.exact = false;
  }

  function handleSnapshot(snapshot) {
    const prev = state.smtc;
    /* worker 刚起来的第一条：歌可能已经播到一半，时间轴从 0 起算一定不准。
       之后在监听中看到的换歌才是从「这一首开始」计时的。 */
    const firstSinceWorker = state.snapshotsSinceWorker === 0;
    const next = {
      connected: snapshot.connected === true,
      playing: snapshot.playing === true,
      title: String(snapshot.title || ''),
      artist: String(snapshot.artist || ''),
      app: String(snapshot.app || ''),
      canToggle: snapshot.canToggle === true,
      canNext: snapshot.canNext === true,
      canPrevious: snapshot.canPrevious === true,
    };
    const songChanged = songKeyOf(next.title, next.artist) !== songKeyOf(prev.title, prev.artist);
    const playChanged = next.playing !== prev.playing;
    state.smtc = next;
    if (next.title && (songChanged || playChanged)) {
      resetStopwatch(next.playing, songChanged ? !firstSinceWorker : state.stopwatch.exact);
    }
    if (!next.connected && prev.connected) state.stopwatch = { key: '', base: 0, since: 0, exact: false };
    state.snapshotsSinceWorker += 1;
  }

  function ensureWorker() {
    if (state.disposed || state.worker || !supported) return;
    try {
      const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'smtc-worker.ps1')], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      state.workerStartedAt = Date.now();
      /* 新 worker 的第一条快照一律按「中途接上」处理：时间轴从 0 起算，不知道歌播到哪。 */
      state.smtc = { connected: false, playing: false, title: '', artist: '', app: '', canToggle: false, canNext: false, canPrevious: false };
      state.stopwatch = { key: '', since: 0, base: 0, exact: false };
      state.snapshotsSinceWorker = 0;
      let buffer = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        buffer += chunk;
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (!line) continue;
          try {
            handleSnapshot(JSON.parse(line));
          } catch (error) {
            /* malformed line */
          }
        }
      });
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => {
        state.workerErr = (state.workerErr + chunk).slice(-1200);
      });
      child.on('exit', () => {
        state.worker = null;
        state.workerRestarts += 1;
        if (!state.disposed) setTimeout(ensureWorker, 4000);
      });
      child.on('error', () => {
        state.worker = null;
        if (!state.disposed) setTimeout(ensureWorker, 15000);
      });
      state.worker = child;
      state.touchAt = Date.now();
    } catch (error) {
      log('worker spawn failed', error && error.message);
    }
  }

  function touch() {
    state.touchAt = Date.now();
    ensureWorker();
  }

  const idleTimer = setInterval(() => {
    if (state.disposed) return;
    if (state.worker && Date.now() - state.touchAt > IDLE_STOP_MS) {
      try { state.worker.kill(); } catch (error) { /* ignore */ }
      state.worker = null;
      state.smtc = { connected: false, playing: false, title: '', artist: '', app: '', canToggle: false, canNext: false, canPrevious: false };
      state.stopwatch = { key: '', since: 0, base: 0, exact: false };
      state.snapshotsSinceWorker = 0;
    }
  }, 30000);
  if (typeof idleTimer.unref === 'function') idleTimer.unref();

  async function fetchJson(url, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, { ...(init || {}), signal: controller.signal, headers: { ...API_HEADERS, ...((init && init.headers) || {}) } });
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /* 网易云公开搜索：先 POST /web，限流（405）再换 GET 变体。
     2026-12-10（vv）：以前「歌名完全一致或者干脆第一条」就认，同名歌经常拿错封面 / 歌词；
     现在按「歌名 + 歌手」打分，歌手对不上直接排除（宁可没有封面歌词，也不拿错的）。 */
  const normText = (value) => String(value || '')
    .toLowerCase()
    .replace(/[（(【\[].*?[)）】\]]/g, '')
    .replace(/[\s·•・\-—_.,，。:：'’"“”]/g, '')
    .trim();
  const splitArtists = (value) => String(value || '')
    .split(/[\/&,;、+]/)
    .map((item) => normText(item))
    .filter(Boolean);
  const artistsMatch = (have, wanted) => {
    const want = splitArtists(wanted);
    if (!want.length) return true;
    const list = have.map((item) => normText(item && item.name ? item.name : item)).filter(Boolean);
    if (!list.length) return false;
    return want.some((left) => list.some((right) => right === left || right.includes(left) || left.includes(right)));
  };
  const songScore = (song, title, artist) => {
    const name = normText(song && song.name);
    const want = normText(title);
    if (!name || !want) return -Infinity;
    let score;
    if (name === want) score = 100;
    else if (name.startsWith(want) || want.startsWith(name) || name.includes(want) || want.includes(name)) score = 50;
    else return -Infinity;
    if (artistsMatch(song.artists || song.ar || [], artist)) score += 80;
    else if (String(artist || '').trim()) score -= 100;
    return score;
  };
  async function searchSong(title, artist) {
    const keywords = `${title} ${artist}`.trim();
    const endpoints = [
      `https://music.163.com/api/search/get/web?s=${encodeURIComponent(keywords)}&type=1&limit=10`,
      `https://music.163.com/api/search/get?s=${encodeURIComponent(keywords)}&type=1&limit=10`,
    ];
    for (const url of endpoints) {
      try {
        const body = await fetchJson(url, { method: 'POST' });
        if (body && (body.code === 405 || (typeof body.msg === 'string' && body.msg.includes('频繁')))) continue;
        const songs = body && body.result && Array.isArray(body.result.songs) ? body.result.songs : [];
        if (!songs.length) continue;
        let best = null;
        let bestScore = 0;
        songs.forEach((song) => {
          const score = songScore(song, title, artist);
          if (score > bestScore) { bestScore = score; best = song; }
        });
        if (best && best.id) return String(best.id);
      } catch (error) {
        /* try next endpoint */
      }
    }
    return null;
  }

  async function songDetail(id) {
    try {
      const body = await fetchJson(`https://music.163.com/api/v3/song/detail?c=${encodeURIComponent(JSON.stringify([{ id: Number(id) }]))}`);
      const song = body && Array.isArray(body.songs) ? body.songs[0] : null;
      if (!song) return { picUrl: null, duration: null };
      const album = song.al || song.album || {};
      return { picUrl: album.picUrl || null, duration: Number(song.dt || album.size || 0) || null, name: song.name || null };
    } catch (error) {
      return { picUrl: null, duration: null };
    }
  }

  function resolveSong() {
    const title = state.smtc.title.trim();
    const artist = state.smtc.artist.trim();
    if (!title) return Promise.resolve(null);
    const key = songKeyOf(title, artist);
    const cached = state.songs.get(key);
    if (cached) {
      const ttl = cached.id ? SONG_TTL_OK : SONG_TTL_FAIL;
      if (Date.now() - cached.at < ttl) return Promise.resolve(cached);
    }
    const inflight = state.songFlights.get(key);
    if (inflight) return inflight;
    const task = (async () => {
      let id = null;
      try {
        id = await searchSong(title, artist);
      } catch (error) {
        id = null;
      }
      let picUrl = null;
      let duration = null;
      if (id) {
        const detail = await songDetail(id);
        picUrl = detail.picUrl;
        duration = detail.duration;
      }
      const entry = { id, picUrl, duration, at: Date.now() };
      state.songs.set(key, entry);
      if (state.songs.size > 40) {
        const oldest = [...state.songs.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (oldest) state.songs.delete(oldest[0]);
      }
      return entry;
    })().finally(() => state.songFlights.delete(key));
    state.songFlights.set(key, task);
    return task;
  }

  async function fetchCover(id) {
    const key = String(id);
    const cached = state.covers.get(key);
    if (cached) return cached;
    const inflight = state.coverFlights.get(key);
    if (inflight) return inflight;
    const task = (async () => {
      const current = [...state.songs.values()].find((song) => String(song.id) === key && song.picUrl);
      let picUrl = current ? current.picUrl : null;
      if (!picUrl) {
        const detail = await songDetail(key);
        picUrl = detail.picUrl;
      }
      if (!picUrl) return null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(`${picUrl}?param=300y300`, {
          signal: controller.signal,
          headers: { 'User-Agent': UA, Referer: 'https://music.163.com/' },
        });
        if (!response.ok) return null;
        const buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.length < 512 || buffer.length > 4 * 1024 * 1024) return null;
        const type = String(response.headers.get('content-type') || 'image/jpeg');
        const entry = { buffer, type };
        state.covers.set(key, entry);
        if (state.covers.size > COVER_MAX) {
          const oldest = state.covers.keys().next().value;
          if (oldest !== undefined) state.covers.delete(oldest);
        }
        return entry;
      } catch (error) {
        return null;
      } finally {
        clearTimeout(timer);
      }
    })().finally(() => state.coverFlights.delete(key));
    state.coverFlights.set(key, task);
    return task;
  }

  /* ---- 歌词 ----------------------------------------------------------------
     网易云公开接口 `api/song/lyric` 给 LRC 全文；这里只解析成 [[秒, 文本], ...]，
     滚动由客户端按「墙钟进度」自己算（SMTC 不上报位置，不做卡拉OK级对齐）。 */
  const LRC_STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

  function parseLyric(raw) {
    const lines = [];
    String(raw || '').split(/\r?\n/).forEach((line) => {
      LRC_STAMP.lastIndex = 0;
      const stamps = [];
      let match;
      while ((match = LRC_STAMP.exec(line))) {
        const minutes = Number(match[1]) || 0;
        const seconds = Number(match[2]) || 0;
        const fraction = match[3] ? Number(`0.${match[3]}`) : 0;
        stamps.push(minutes * 60 + seconds + fraction);
      }
      if (!stamps.length) return;
      const content = line.replace(/\[[^\]]*\]/g, '').trim();
      if (!content) return;
      stamps.forEach((time) => lines.push({ t: Math.round(time * 100) / 100, text: content }));
    });
    lines.sort((a, b) => a.t - b.t);
    const compact = [];
    lines.forEach((line) => {
      const prev = compact[compact.length - 1];
      if (prev && prev.t === line.t && prev.text === line.text) return;
      compact.push(line);
    });
    return compact;
  }

  async function fetchLyric(id) {
    const key = String(id);
    const cached = state.lyrics.get(key);
    if (cached) {
      const ttl = cached.lines.length ? LYRIC_TTL_OK : LYRIC_TTL_FAIL;
      if (Date.now() - cached.at < ttl) return cached;
    }
    const inflight = state.lyricFlights.get(key);
    if (inflight) return inflight;
    const task = (async () => {
      let lines = [];
      try {
        const body = await fetchJson(`https://music.163.com/api/song/lyric?id=${encodeURIComponent(key)}&lv=1&kv=1&tv=-1`);
        const raw = body && body.lrc && typeof body.lrc.lyric === 'string' ? body.lrc.lyric : '';
        lines = parseLyric(raw);
      } catch (error) {
        lines = [];
      }
      const entry = { lines, at: Date.now() };
      state.lyrics.set(key, entry);
      if (state.lyrics.size > LYRIC_MAX) {
        const oldest = state.lyrics.keys().next().value;
        if (oldest !== undefined) state.lyrics.delete(oldest);
      }
      return entry;
    })().finally(() => state.lyricFlights.delete(key));
    state.lyricFlights.set(key, task);
    return task;
  }

  /* ---- 登录态（只为红心状态）------------------------------------------------
     Cookies 只在内存里；解不出来就返回 null，调用方显示「未知」。 */
  async function oscryptKey() {
    if (state.oscryptKeyCache) return state.oscryptKeyCache;
    return new Promise((resolve) => {
      let out = '';
      let child;
      const timer = setTimeout(() => { try { child && child.kill(); } catch (error) { /* ignore */ } resolve(null); }, 15000);
      try {
        child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'dpapi-key.ps1')], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      } catch (error) {
        clearTimeout(timer);
        resolve(null);
        return;
      }
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => { out += chunk; });
      child.on('exit', () => {
        clearTimeout(timer);
        try {
          const parsed = JSON.parse(out.trim().split('\n').pop());
          if (parsed && parsed.ok && parsed.key) {
            state.oscryptKeyCache = Buffer.from(parsed.key, 'base64');
            resolve(state.oscryptKeyCache);
            return;
          }
        } catch (error) { /* ignore */ }
        resolve(null);
      });
      child.on('error', () => { clearTimeout(timer); resolve(null); });
    });
  }

  function copyForRead(source) {
    const target = path.join(os.tmpdir(), `dsh-exv-fn-cookies-${process.pid}-${Date.now()}.db`);
    try {
      fs.copyFileSync(source, target);
      return target;
    } catch (error) {
      return null;
    }
  }

  async function readCookies() {
    if (state.cookies && Date.now() - state.cookiesAt < COOKIE_TTL) return state.cookies;
    if (!supported) { state.heartDebug = 'unsupported'; return null; }
    const roots = clientRoots();
    if (!roots.length) { state.heartDebug = 'no-client'; return null; }
    const key = await oscryptKey();
    if (!key) { state.heartDebug = 'no-key'; return null; }
    let DatabaseSync = null;
    try {
      ({ DatabaseSync } = await import('node:sqlite'));
    } catch (error) {
      state.heartDebug = 'no-sqlite';
      return null;
    }
    for (const dir of roots) {
      const copy = copyForRead(path.join(dir, 'Cookies'));
      if (!copy) { state.heartDebug = 'copy-failed'; continue; }
      try {
        const db = new DatabaseSync(copy, { readOnly: true });
        try {
          const rows = db.prepare("SELECT name, host_key, encrypted_value FROM cookies WHERE name IN ('MUSIC_U', '__csrf')").all();
          const found = {};
          rows.forEach((row) => {
            const value = decryptCookie(Buffer.from(row.encrypted_value), key, row.host_key);
            if (value) found[row.name] = value;
          });
          if (found.MUSIC_U) {
            state.cookies = { MUSIC_U: found.MUSIC_U, __csrf: found.__csrf || '' };
            state.cookiesAt = Date.now();
            state.heartDebug = 'cookie-ok';
            return state.cookies;
          }
          state.heartDebug = 'no-music-u';
        } finally {
          try { db.close(); } catch (error) { /* ignore */ }
        }
      } catch (error) {
        state.heartDebug = 'db-failed';
        /* locked / schema changed: try the next client dir */
      } finally {
        try { fs.unlinkSync(copy); } catch (error) { /* ignore */ }
      }
    }
    return null;
  }

  async function ensureLiked() {
    if (state.liked && Date.now() - state.likedAt < LIKED_TTL) return state.liked;
    if (Date.now() - state.likedFailedAt < 60000) return null;
    const cookies = await readCookies();
    if (!cookies) { state.likedFailedAt = Date.now(); return null; }
    try {
      const cookieHeader = `MUSIC_U=${cookies.MUSIC_U}${cookies.__csrf ? `; __csrf=${cookies.__csrf}` : ''}; os=pc; appver=8.9.70`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        if (!state.userId) {
          const account = await fetch(`https://music.163.com/api/nuser/account/get`, {
            headers: { ...API_HEADERS, Cookie: cookieHeader },
            signal: controller.signal,
          }).then((response) => response.json());
          state.userId = account && account.account && account.account.id ? account.account.id : null;
        }
        if (!state.userId) throw new Error('no-uid');
        const body = await fetch(`https://music.163.com/api/song/like/get?uid=${state.userId}`, {
          headers: { ...API_HEADERS, Cookie: cookieHeader },
          signal: controller.signal,
        }).then((response) => response.json());
        const ids = Array.isArray(body && body.ids) ? body.ids : [];
        state.liked = new Set(ids);
        state.likedAt = Date.now();
        return state.liked;
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      state.heartDebug = 'like-failed:' + String((error && error.message) || error).slice(0, 80);
      state.likedFailedAt = Date.now();
      return null;
    }
  }

  /* ---- HTTP 路由 ---------------------------------------------------------- */

  const register = (webServer) => {
    const disposeState = { handlers: [] };
    /* opts.touch=false：这条路由不拉活 SMTC worker（本地模式自动补歌词只用网易云接口，
       不该为了拉歌词把每 500ms 读一次 SMTC 的 worker 一直留着）。 */
    const makeHandler = (fn, opts) => async (req, res) => {
      if (!loopback(req) || !originFine(req)) return sendJson(res, 403, { ok: false, reason: 'forbidden' });
      if (!opts || opts.touch !== false) touch();
      try {
        return await fn(req, res);
      } catch (error) {
        return sendJson(res, 500, { ok: false, reason: String((error && error.message) || error) });
      }
    };

    const stateHandler = makeHandler(async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
      const entry = state.smtc.title ? await resolveSong() : null;
      /* 2026-12-08 晚（vv）：红心整条线撤掉 —— 取消收藏检测不出来，组件不再显示收藏状态。
         宿主这边也不再读客户端 Cookies / 查红心集合（那部分代码留着没删，只是不再调用）。 */
      return sendJson(res, 200, {
        ok: true,
        supported,
        workerAlive: Boolean(state.worker),
        connected: state.smtc.connected,
        playing: state.smtc.playing,
        title: state.smtc.title,
        artist: state.smtc.artist,
        canToggle: state.smtc.canToggle,
        canNext: state.smtc.canNext,
        canPrevious: state.smtc.canPrevious,
        position: Math.max(0, Math.round(positionSeconds() * 10) / 10),
        /* 时间轴可信度：false = 监听是中途接上的（刚启动 / 刚切链接模式 / worker 重启），
           歌词按 0 起算必错位；客户端据此收起歌词并提示「下一首即恢复」。 */
        positionExact: state.stopwatch.exact === true,
        duration: entry && entry.duration ? Math.round(entry.duration / 1000) : null,
        songId: entry && entry.id ? entry.id : null,
        cover: entry && entry.id ? `/dsh-exv-fn/music/cover?id=${encodeURIComponent(entry.id)}` : null,
      });
    });

    const coverHandler = makeHandler(async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
      const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '').trim();
      if (!/^\d{1,16}$/.test(id)) return sendJson(res, 400, { ok: false, reason: 'bad-id' });
      const cover = await fetchCover(id);
      if (!cover) return sendJson(res, 404, { ok: false, reason: 'no-cover' });
      res.writeHead(200, {
        'content-type': cover.type,
        'cache-control': 'private, max-age=86400',
        'content-length': cover.buffer.length,
      });
      res.end(cover.buffer);
    });

    const lyricHandler = makeHandler(async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
      const params = new URL(req.url, 'http://x').searchParams;
      const id = String(params.get('id') || '').trim();
      /* 本地模式自动补全歌词：没有 .lrc 时客户端带 title / artist 过来（兼容旧的 q），
         宿主按「歌名 + 歌手」打分搜索网易云，拿到 song id 再拉 LRC（和链接模式同一条管线）。 */
      const title = String(params.get('title') || params.get('q') || '').trim().slice(0, 120);
      const artist = String(params.get('artist') || '').trim().slice(0, 120);
      const queryKey = title ? (title + '|' + artist) : '';
      let songId = /^\d{1,16}$/.test(id) ? id : '';
      if (!songId && title) {
        const cached = state.querySongs.get(queryKey);
        const fresh = cached && Date.now() - cached.at < (cached.id ? SONG_TTL_OK : SONG_TTL_FAIL);
        if (fresh) {
          songId = cached.id || '';
        } else {
          songId = (await searchSong(title, artist)) || '';
          if (state.querySongs.size > 240) state.querySongs.clear();
          state.querySongs.set(queryKey, { id: songId, at: Date.now() });
        }
      }
      if (!songId) return sendJson(res, 200, { ok: true, id: '', lines: [] });
      const lyric = await fetchLyric(songId);
      return sendJson(res, 200, {
        ok: true,
        id: songId,
        /* 紧凑形式：[[秒, 文本], ...]，客户端只做显示 */
        lines: lyric.lines.map((line) => [line.t, line.text]),
      });
    }, { touch: false });

    const actionHandler = makeHandler(async (req, res) => {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, reason: 'method' });
      const body = await readBody(req, 2048);
      const action = body && typeof body.action === 'string' ? body.action : '';
      if (!['toggle', 'next', 'previous'].includes(action)) return sendJson(res, 400, { ok: false, reason: 'bad-action' });
      if (!state.smtc.connected) return sendJson(res, 200, { ok: false, reason: 'no-session' });
      if ((action === 'next' && !state.smtc.canNext) || (action === 'previous' && !state.smtc.canPrevious) || (action === 'toggle' && !state.smtc.canToggle)) {
        return sendJson(res, 200, { ok: false, reason: 'not-allowed' });
      }
      const result = await new Promise((resolve) => {
        let out = '';
        let child;
        const timer = setTimeout(() => { try { child && child.kill(); } catch (error) { /* ignore */ } resolve({ ok: false, reason: 'timeout' }); }, 8000);
        try {
          child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'smtc-control.ps1'), action], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
        } catch (error) {
          clearTimeout(timer);
          resolve({ ok: false, reason: 'spawn-failed' });
          return;
        }
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => { out += chunk; });
        child.on('exit', () => {
          clearTimeout(timer);
          try { resolve(JSON.parse(out.trim().split('\n').pop() || '{}')); } catch (error) { resolve({ ok: false, reason: 'bad-output' }); }
        });
        child.on('error', () => { clearTimeout(timer); resolve({ ok: false, reason: 'error' }); });
      });
      return sendJson(res, 200, result);
    });

    disposeState.handlers.push(webServer.register({ kind: 'exact', path: ROUTE, handler: stateHandler }));
    disposeState.handlers.push(webServer.register({ kind: 'exact', path: ROUTE_COVER, handler: coverHandler }));
    disposeState.handlers.push(webServer.register({ kind: 'exact', path: ROUTE_LYRIC, handler: lyricHandler }));
    disposeState.handlers.push(webServer.register({ kind: 'exact', path: ROUTE_ACTION, handler: actionHandler }));

    return () => {
      disposeState.handlers.forEach((dispose) => { try { if (typeof dispose === 'function') dispose(); } catch (error) { /* ignore */ } });
    };
  };

  return {
    register,
    dispose() {
      state.disposed = true;
      clearInterval(idleTimer);
      if (state.worker) {
        try { state.worker.kill(); } catch (error) { /* ignore */ }
        state.worker = null;
      }
    },
  };
}
