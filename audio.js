/**
 * Read-only system audio spectrum host for the EXV Theme Function bundle.
 * Windows only: lazily spawns audio-worker.ps1 (WASAPI loopback -> FFT -> NDJSON).
 * Frequency bands stay in memory; nothing is recorded, saved or sent off-device.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const AUDIO_ROUTE = '/dsh-exv-fn/audio/spectrum';
export const AUDIO_BANDS = 120;
const MAX_FAILURES = 3;
const IDLE_MS = 10000;
const STALE_MS = 1500;

function sendJson(res, status, payload) {
  try {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(body),
    });
    res.end(body);
  } catch (error) { /* client went away */ }
}

function validBands(value) {
  if (!Array.isArray(value) || value.length !== AUDIO_BANDS) return false;
  for (let i = 0; i < AUDIO_BANDS; i += 1) {
    const n = value[i];
    if (typeof n !== 'number' || !Number.isFinite(n)) return false;
  }
  return true;
}

export function createAudioHost(options = {}) {
  const log = typeof options.log === 'function' ? options.log : () => {};
  const state = {
    worker: null,
    latest: null,
    wanted: false,
    lastRequestAt: 0,
    failures: 0,
    nextStartAt: 0,
    restartTimer: null,
    idleTimer: null,
    disposed: false,
  };
  const isSupported = () => process.platform === 'win32' && state.failures < MAX_FAILURES;

  const clearRestart = () => {
    if (state.restartTimer) { clearTimeout(state.restartTimer); state.restartTimer = null; }
  };

  const scheduleRestart = () => {
    clearRestart();
    if (state.disposed || !state.wanted || state.failures >= MAX_FAILURES) return;
    const delay = Math.max(50, state.nextStartAt - Date.now());
    state.restartTimer = setTimeout(() => { state.restartTimer = null; ensureWorker(); }, delay);
    if (typeof state.restartTimer.unref === 'function') state.restartTimer.unref();
  };

  const killWorker = () => {
    clearRestart();
    state.latest = null;
    const child = state.worker;
    state.worker = null;
    if (child) { try { child.kill(); } catch (error) { /* ignore */ } }
  };

  function ensureWorker() {
    if (state.disposed || process.platform !== 'win32' || state.failures >= MAX_FAILURES) return;
    if (state.worker) return;
    if (Date.now() < state.nextStartAt) { scheduleRestart(); return; }
    let child;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'audio-worker.ps1')], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      state.failures += 1;
      state.nextStartAt = Date.now() + Math.min(15000, 1500 * state.failures);
      log('spawn failed:', error && error.message);
      scheduleRestart();
      return;
    }
    state.worker = child;
    state.latest = null;
    const startedAt = Date.now();
    let gotFrame = false;
    let lineBuf = '';
    let errTail = '';
    let loggedError = false;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      if (state.worker !== child) return;
      lineBuf += chunk;
      if (lineBuf.length > 131072) lineBuf = lineBuf.slice(-65536);
      let nl;
      while ((nl = lineBuf.indexOf('\n')) >= 0) {
        const line = lineBuf.slice(0, nl).trim();
        lineBuf = lineBuf.slice(nl + 1);
        if (!line) continue;
        let frame;
        try { frame = JSON.parse(line); } catch (error) { continue; }
        if (!frame || !validBands(frame.bands)) continue;
        const bands = frame.bands.map((n) => Math.max(0, Math.min(1, n)));
        state.latest = { bands, at: Date.now() };
        gotFrame = true;
        state.failures = 0;
        state.nextStartAt = 0;
      }
    });
    child.stderr.on('data', (chunk) => {
      errTail = (errTail + chunk).slice(-2000);
      if (!loggedError && errTail.trim()) {
        loggedError = true;
        log('worker stderr:', errTail.trim().slice(0, 300));
      }
    });
    child.on('error', (error) => {
      if (state.worker !== child) return;
      state.worker = null;
      state.latest = null;
      state.failures += 1;
      state.nextStartAt = Date.now() + Math.min(15000, 1500 * state.failures);
      log('worker error:', error && error.message);
      scheduleRestart();
    });
    child.on('exit', (code) => {
      if (state.worker !== child) return;
      state.worker = null;
      state.latest = null;
      if (state.disposed) return;
      const lived = Date.now() - startedAt;
      if (!gotFrame || lived < 1200) state.failures += 1;
      else state.failures = Math.max(1, state.failures);
      state.nextStartAt = Date.now() + Math.min(15000, 1200 * state.failures);
      if (errTail.trim()) log('worker exit', code, errTail.trim().slice(-300));
      if (state.wanted) scheduleRestart();
    });
  }

  const handler = (req, res) => {
    try {
      if (req.method !== 'GET') {
        res.writeHead(405, { allow: 'GET' });
        res.end();
        return;
      }
      if (process.platform !== 'win32') {
        sendJson(res, 200, { ok: false, supported: false, reason: 'unsupported-platform', bands: [] });
        return;
      }
      if (state.failures >= MAX_FAILURES) {
        sendJson(res, 200, { ok: false, supported: false, reason: 'worker-failed', bands: [] });
        return;
      }
      state.lastRequestAt = Date.now();
      state.wanted = true;
      ensureWorker();
      const age = state.latest ? Date.now() - state.latest.at : Infinity;
      if (state.latest && age <= STALE_MS) {
        sendJson(res, 200, { ok: true, supported: true, ready: true, t: Date.now(), age, bands: state.latest.bands });
      } else {
        sendJson(res, 200, { ok: true, supported: true, ready: false, t: Date.now(), bands: [] });
      }
    } catch (error) {
      sendJson(res, 200, { ok: false, supported: false, reason: 'worker-failed', bands: [] });
    }
  };

  return {
    register(webServer) {
      const dispose = webServer.register({ kind: 'exact', path: AUDIO_ROUTE, handler });
      if (!state.idleTimer) {
        state.idleTimer = setInterval(() => {
          if (state.disposed || !state.wanted) return;
          if (!state.worker) return;
          if (Date.now() - state.lastRequestAt > IDLE_MS) {
            state.wanted = false;
            killWorker();
          }
        }, 2000);
        if (typeof state.idleTimer.unref === 'function') state.idleTimer.unref();
      }
      return () => { if (typeof dispose === 'function') dispose(); };
    },
    dispose() {
      state.disposed = true;
      state.wanted = false;
      clearRestart();
      if (state.idleTimer) { clearInterval(state.idleTimer); state.idleTimer = null; }
      killWorker();
    },
    status() {
      return {
        platform: process.platform,
        supported: isSupported(),
        failures: state.failures,
        pending: Boolean(state.worker),
        ready: Boolean(state.latest && Date.now() - state.latest.at <= STALE_MS),
        age: state.latest ? Date.now() - state.latest.at : null,
      };
    },
  };
}
