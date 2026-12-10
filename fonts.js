/**
 * Embedded font files for the "global font replacement" feature (EXV function pack).
 *
 * 为什么要宿主发文件：字体预设里的 Borda-Medium / 方正大标宋_GBK / 方正宋三_GBK 不是每台 Windows 都有，
 * 而 vv 要求「自包含、确保所有用户都能用」，所以字体文件随包带（./fonts），由这个只读路由发出去：
 *
 *   GET /dsh-exv-fn/font/<name>
 *
 * 客户端 @font-face 的写法是 `src: local("<family>"), url("/dsh-exv-fn/font/<name>")`：
 * 本机装了就先用本地字形（零下载），没装才回落到这里 —— 既快又自包含。
 * 只服务白名单里的文件名、只回环 + 同源 Origin，和音乐那几条路由同一套规矩。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROUTE_PREFIX = '/dsh-exv-fn/font/';
const FONT_DIR = path.join(HERE, 'fonts');
const FILES = {
  'borda-medium.otf': 'font/otf',
  'fz-dabiaosong-gbk.ttf': 'font/ttf',
  'fz-songsan-gbk.ttf': 'font/ttf',
  'fzxidengxian-gbk.ttf': 'font/ttf',
};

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

export function createFontHost(options = {}) {
  const log = typeof options.log === 'function' ? options.log : () => {};
  /* 小文件直接读进内存；5.8MB 的 CJK 字体也不大，读一次就够（浏览器另有 cache-control） */
  const cache = new Map();

  const load = (name) => {
    if (cache.has(name)) return cache.get(name);
    try {
      const buffer = fs.readFileSync(path.join(FONT_DIR, name));
      cache.set(name, buffer);
      return buffer;
    } catch (error) {
      return null;
    }
  };

  const register = (webServer) => {
    const disposers = [];
    Object.keys(FILES).forEach((name) => {
      const handler = (req, res) => {
        if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method' });
        if (!loopback(req) || !originFine(req)) return sendJson(res, 403, { ok: false, reason: 'forbidden' });
        const buffer = load(name);
        if (!buffer) return sendJson(res, 404, { ok: false, reason: 'missing' });
        res.writeHead(200, {
          'content-type': FILES[name],
          'cache-control': 'private, max-age=604800',
          'content-length': buffer.length,
        });
        res.end(buffer);
      };
      try {
        disposers.push(webServer.register({ kind: 'exact', path: ROUTE_PREFIX + name, handler }));
      } catch (error) {
        log('font route registration failed', name, error && error.message);
      }
    });
    return () => {
      disposers.forEach((dispose) => { try { if (typeof dispose === 'function') dispose(); } catch (error) { /* ignore */ } });
    };
  };

  return {
    register,
    names: () => Object.keys(FILES),
  };
}
