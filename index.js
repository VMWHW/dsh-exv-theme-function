/**
 * Host half of the EXV Theme Function bundle.
 *
 * The bundle declares one plugin row (theme-function) through cordis.patch.yml.
 * The drawing and interaction live in client.js; the only Host capability this
 * pack needs today is a read-only local route that aggregates provider-reported
 * token usage out of the durable session logs, so the composer dock can show a
 * seven-day summary next to the current wallet spend.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createMusicHost } from './music.js';
import { createFontHost } from './fonts.js';
import { createLocalMusicHost } from './local.js';
import { createAudioHost } from './audio.js';

export const inject = ['webServer'];

const USAGE_PATH = '/dsh-exv-fn/usage';
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 31;
const MAX_FILES = 400;
const MAX_FILE_BYTES = 128 * 1024 * 1024;
const DEADLINE_MS = 8000;
const WARM_DELAY_MS = 1200;
const SESSION_RE = /^[A-Za-z0-9._-]{1,96}$/;
const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const HAS_ZSTD = typeof zlib.zstdDecompressSync === 'function';
const CACHE_VERSION = 1;
const CACHE_FILES = 600;

const emptyBuckets = () => ({ inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 });

function dayKey(ms) {
  const date = new Date(ms);
  return date.getFullYear() + '-'
    + String(date.getMonth() + 1).padStart(2, '0') + '-'
    + String(date.getDate()).padStart(2, '0');
}

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
}

function sessionRoot() {
  return path.join(dshHome(), 'sessions');
}

function cachePath() {
  return path.join(dshHome(), 'theme-function', 'usage-cache.json');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

/* 一份日志是一个 session.v4.jsonl.zstd：逐记录串联的 zstd 帧，不是流式单帧。
   按 magic 切帧逐段解压；遇到伪 magic（压缩内容里恰好出现四字节）只丢那一段。 */
function decodeFrames(buf) {
  const texts = [];
  const offsets = [];
  let at = buf.indexOf(ZSTD_MAGIC, 0);
  while (at >= 0) {
    offsets.push(at);
    at = buf.indexOf(ZSTD_MAGIC, at + 4);
  }
  for (let i = 0; i < offsets.length; i += 1) {
    const end = i + 1 < offsets.length ? offsets[i + 1] : buf.length;
    try {
      texts.push(zlib.zstdDecompressSync(buf.subarray(offsets[i], end)));
    } catch (error) {
      /* 伪 magic / 尾部半帧：跳过 */
    }
  }
  return texts;
}

function foldLog(buf) {
  const days = {};
  const total = emptyBuckets();
  for (const chunk of decodeFrames(buf)) {
    const lines = chunk.toString('utf8').split('\n');
    for (const line of lines) {
      if (!line || line.charCodeAt(0) !== 123) continue;
      let record;
      try {
        record = JSON.parse(line);
      } catch (error) {
        continue;
      }
      if (!record || record.type !== 'assistant/message') continue;
      const usage = record.data && record.data.usage;
      if (!usage || typeof usage !== 'object') continue;
      const time = typeof record.time === 'number' ? record.time : 0;
      if (!time) continue;
      const entry = emptyBuckets();
      entry.inputTokens = Number(usage.inputTokens) || 0;
      entry.cacheReadTokens = Number(usage.cacheReadTokens) || 0;
      entry.cacheWriteTokens = Number(usage.cacheWriteTokens) || 0;
      entry.outputTokens = Number(usage.outputTokens) || 0;
      const key = dayKey(time);
      const day = days[key] || (days[key] = emptyBuckets());
      for (const field of Object.keys(entry)) {
        day[field] += entry[field];
        total[field] += entry[field];
      }
    }
  }
  return { days, total };
}

async function collectLogs(root, sinceMs) {
  const files = [];
  let workspaces;
  try {
    workspaces = await fs.readdir(root, { withFileTypes: true });
  } catch (error) {
    return files;
  }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue;
    const workspaceDir = path.join(root, workspace.name);
    let sessions;
    try {
      sessions = await fs.readdir(workspaceDir, { withFileTypes: true });
    } catch (error) {
      continue;
    }
    for (const session of sessions) {
      if (!session.isDirectory()) continue;
      const file = path.join(workspaceDir, session.name, 'session.v4.jsonl.zstd');
      try {
        const stat = await fs.stat(file);
        if (stat.mtimeMs < sinceMs || !stat.isFile()) continue;
        if (stat.size > MAX_FILE_BYTES) continue;
        files.push({ file, sessionId: session.name, mtimeMs: stat.mtimeMs, size: stat.size });
      } catch (error) {
        /* 没有日志目录的会话跳过 */
      }
    }
  }
  return files.sort((left, right) => right.mtimeMs - left.mtimeMs).slice(0, MAX_FILES);
}

export function apply(ctx) {
  /* 每个日志文件按 mtime + size 缓存成「按天聚合」的小摘要；进程内先查内存，
     启动时再从磁盘缓存补上——重启后第一次打开面板不必重新解一遍 7 天的全部日志。 */
  const memory = new Map();
  let loaded = null;
  let scan = null;
  let scannedFiles = [];
  let saveTimer = null;

  const loadCache = () => {
    if (loaded) return loaded;
    loaded = (async () => {
      try {
        const raw = await fs.readFile(cachePath(), 'utf8');
        const data = JSON.parse(raw);
        if (!data || data.v !== CACHE_VERSION || !data.files || typeof data.files !== 'object') return;
        for (const [file, entry] of Object.entries(data.files)) {
          if (!entry || typeof entry !== 'object') continue;
          if (!entry.days || !entry.total) continue;
          memory.set(file, entry);
        }
      } catch (error) {
        /* 没有缓存 / 缓存坏了：当作空缓存，重扫一遍即可 */
      }
    })();
    return loaded;
  };

  const saveCache = async () => {
    saveTimer = null;
    try {
      const files = {};
      let count = 0;
      for (const [file, entry] of memory) {
        if (count >= CACHE_FILES) break;
        files[file] = entry;
        count += 1;
      }
      const target = cachePath();
      await fs.mkdir(path.dirname(target), { recursive: true });
      const temp = target + '.tmp';
      await fs.writeFile(temp, JSON.stringify({ v: CACHE_VERSION, at: Date.now(), files }), 'utf8');
      await fs.rename(temp, target);
    } catch (error) {
      /* 缓存写不进去只影响下次冷启动，不影响这次结果 */
    }
  };

  const scheduleSave = () => {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { void saveCache(); }, 1500);
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
  };

  const scanWindow = (firstDayMs) => {
    if (scan) return scan;
    scan = (async () => {
      await loadCache();
      const files = await collectLogs(sessionRoot(), firstDayMs - 2 * DAY_MS);
      scannedFiles = files;
      let changed = false;
      for (const item of files) {
        const hit = memory.get(item.file);
        if (hit && hit.mtimeMs === item.mtimeMs && hit.size === item.size) continue;
        let buf;
        try {
          buf = await fs.readFile(item.file);
        } catch (error) {
          continue;
        }
        const folded = foldLog(buf);
        memory.set(item.file, {
          mtimeMs: item.mtimeMs,
          size: buf.length,
          sessionId: item.sessionId,
          days: folded.days,
          total: folded.total,
        });
        changed = true;
        /* 每解完一份让出一次事件循环，避免把宿主的一次请求拖成整段同步阻塞 */
        await new Promise((resolve) => setImmediate(resolve));
      }
      if (memory.size > CACHE_FILES * 2) {
        const keys = [...memory.keys()];
        for (const key of keys.slice(0, memory.size - CACHE_FILES)) memory.delete(key);
      }
      if (changed) scheduleSave();
    })().finally(() => { scan = null; });
    return scan;
  };

  const summarize = (files, daysWanted, sessionId) => {
    const started = Date.now();
    const today = new Date(started);
    today.setHours(0, 0, 0, 0);
    const firstDayMs = today.getTime() - (daysWanted - 1) * DAY_MS;
    const totals = {};
    for (let offset = 0; offset < daysWanted; offset += 1) {
      totals[dayKey(firstDayMs + offset * DAY_MS)] = emptyBuckets();
    }
    let sessionTotal = null;
    for (const item of files) {
      const entry = memory.get(item.file);
      if (!entry) continue;
      for (const [key, value] of Object.entries(entry.days)) {
        const target = totals[key];
        if (!target) continue;
        for (const field of Object.keys(value)) target[field] += value[field];
      }
      if (sessionId && entry.sessionId === sessionId) {
        sessionTotal = sessionTotal || emptyBuckets();
        for (const field of Object.keys(entry.total)) sessionTotal[field] += entry.total[field];
      }
    }
    const days = Object.entries(totals).map(([date, value]) => {
      const total = value.inputTokens + value.cacheReadTokens + value.cacheWriteTokens + value.outputTokens;
      return { date, ...value, totalTokens: total };
    });
    const weekTotal = days.reduce((sum, day) => sum + day.totalTokens, 0);
    return {
      ok: true,
      days,
      totalTokens: weekTotal,
      session: sessionId && sessionTotal
        ? {
          id: sessionId,
          ...sessionTotal,
          totalTokens: sessionTotal.inputTokens + sessionTotal.cacheReadTokens + sessionTotal.cacheWriteTokens + sessionTotal.outputTokens,
        }
        : null,
      files: files.length,
      partial: false,
      ms: Date.now() - started,
    };
  };

  const handler = async (req, res) => {
    if (req.method !== 'GET') {
      res.writeHead(405, { allow: 'GET' });
      res.end();
      return;
    }
    if (!HAS_ZSTD) {
      sendJson(res, 200, { ok: false, reason: 'zstd-unavailable' });
      return;
    }
    let url;
    try {
      url = new URL(req.url, 'http://127.0.0.1');
    } catch (error) {
      sendJson(res, 400, { ok: false, reason: 'bad-url' });
      return;
    }
    const daysWanted = Math.max(1, Math.min(MAX_DAYS, Math.round(Number(url.searchParams.get('days')) || 7)));
    const sessionId = String(url.searchParams.get('session') || '').trim();
    if (sessionId && !SESSION_RE.test(sessionId)) {
      sendJson(res, 400, { ok: false, reason: 'bad-session' });
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const firstDayMs = today.getTime() - (daysWanted - 1) * DAY_MS;
    const started = Date.now();
    try {
      await scanWindow(firstDayMs);
      if (Date.now() - started > DEADLINE_MS) {
        /* 扫描被拖过预算：仍然回当前缓存里的结果，不让面板一直转 */
      }
      sendJson(res, 200, summarize(scannedFiles, daysWanted, sessionId));
    } catch (error) {
      sendJson(res, 500, { ok: false, reason: 'scan-failed' });
    }
  };

  const warm = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    void scanWindow(today.getTime() - 6 * DAY_MS).catch(() => {});
  };

  ctx.effect(() => {
    const dispose = ctx.webServer.register({ kind: 'exact', path: USAGE_PATH, handler });
    void loadCache();
    const timer = setTimeout(warm, WARM_DELAY_MS);
    if (typeof timer.unref === 'function') timer.unref();
    return () => {
      clearTimeout(timer);
      if (saveTimer) clearTimeout(saveTimer);
      if (typeof dispose === 'function') dispose();
    };
  });

  /* 音乐组件「链接模式」的宿主管线：SMTC 读取 / 控制、网易云搜索与封面、本机登录态红心。
     单独一个模块，宿主不可用（非 Windows 等）时路由照常注册但返回 supported:false。 */
  const music = createMusicHost({ log: (...parts) => { try { console.warn('[dsh-exv-fn-music]', ...parts); } catch (error) { /* ignore */ } } });
  ctx.effect(() => {
    let disposeRoutes = null;
    try {
      disposeRoutes = music.register(ctx.webServer);
    } catch (error) {
      try { console.warn('[dsh-exv-fn-music] route registration failed', error && error.message); } catch (ignored) { /* ignore */ }
    }
    return () => {
      try { music.dispose(); } catch (error) { /* ignore */ }
      if (typeof disposeRoutes === 'function') disposeRoutes();
    };
  });

  /* 本地音乐：目录扫描 / 单文件登记 / 库持久化 / 带 Range 的音频流。
     渲染层拿不到路径以外的东西，路径只在这个模块里出现，路由只认登记过的 id。 */
  const localMusic = createLocalMusicHost({ log: (...parts) => { try { console.warn('[dsh-exv-fn-local]', ...parts); } catch (error) { /* ignore */ } } });
  ctx.effect(() => {
    let disposeRoutes = null;
    try {
      disposeRoutes = localMusic.register(ctx.webServer);
    } catch (error) {
      try { console.warn('[dsh-exv-fn-local] route registration failed', error && error.message); } catch (ignored) { /* ignore */ }
    }
    return () => {
      try { localMusic.dispose(); } catch (error) { /* ignore */ }
      if (typeof disposeRoutes === 'function') disposeRoutes();
    };
  });

  /* 全局字体替换的内嵌字体文件：只读路由发 ./fonts 里的白名单文件，
     客户端 @font-face 先 local() 再 url() 回落，保证每台机器都能用到预设字体。 */
  const fonts = createFontHost({ log: (...parts) => { try { console.warn('[dsh-exv-fn-font]', ...parts); } catch (error) { /* ignore */ } } });
  ctx.effect(() => {
    let disposeRoutes = null;
    try {
      disposeRoutes = fonts.register(ctx.webServer);
    } catch (error) {
      try { console.warn('[dsh-exv-fn-font] route registration failed', error && error.message); } catch (ignored) { /* ignore */ }
    }
    return () => {
      if (typeof disposeRoutes === 'function') disposeRoutes();
    };
  });

  /* 音频响应：Windows 默认输出设备的 WASAPI 回环 -> 120 段频谱（只读，内存里算）。
     懒启动 worker、空闲回收、退出清干净；非 Windows 不 spawn，只回 supported:false。 */
  const audio = createAudioHost({ log: (...parts) => { try { console.warn('[dsh-exv-fn-audio]', ...parts); } catch (error) { /* ignore */ } } });
  ctx.effect(() => {
    let disposeRoutes = null;
    try {
      disposeRoutes = audio.register(ctx.webServer);
    } catch (error) {
      try { console.warn('[dsh-exv-fn-audio] route registration failed', error && error.message); } catch (ignored) { /* ignore */ }
    }
    return () => {
      try { audio.dispose(); } catch (error) { /* ignore */ }
      if (typeof disposeRoutes === 'function') disposeRoutes();
    };
  });
}
