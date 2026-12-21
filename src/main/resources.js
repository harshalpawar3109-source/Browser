'use strict';
/* aura-res:// — local resources for the on-device voice assistant.
 *
 *   aura-res://lib/transformers.js   the speech-recognition library (transformers.js, bundled)
 *   aura-res://lib/readability.js    Mozilla's Readability, used by Reader view to find the article in a page
 *   aura-res://ort/<file>            its WebAssembly runtime (onnxruntime-web), from the app itself
 *   aura-res://hf/<model files>      the Whisper model, downloaded once from Hugging Face and kept in
 *                                     <userData>/models, so later starts work offline
 *
 * Only the browser's own window uses this scheme. Web pages in tabs live in other sessions and can't reach it.
 */
const fs = require('fs');
const path = require('path');
const { app, protocol, net } = require('electron');

const SCHEME = 'aura-res';

// Must run before the app is ready.
function registerResourceScheme() {
  protocol.registerSchemesAsPrivileged([{
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  }]);
}

const ROOT = path.join(__dirname, '..', '..');
const LIB = path.join(ROOT, 'node_modules', '@huggingface', 'transformers', 'dist', 'transformers.min.js');
const READABILITY = path.join(ROOT, 'node_modules', '@mozilla', 'readability', 'Readability.js');
const ORT_DIR = path.join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
const ORT_FILES = new Set(['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']);
// Only Whisper speech models, only plain file paths inside the repo.
const HF_PATH_RE = /^(Xenova|onnx-community)\/whisper-[a-z0-9.-]+\/resolve\/[a-z0-9.-]+\/[a-zA-Z0-9_./-]+$/;

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.onnx': 'application/octet-stream', '.txt': 'text/plain' };
const mimeOf = (p) => MIME[path.extname(p)] || 'application/octet-stream';
const headers = (p) => ({ 'content-type': mimeOf(p), 'access-control-allow-origin': '*', 'cache-control': 'no-cache' });

const notFound = () => new Response('Not found', { status: 404, headers: { 'access-control-allow-origin': '*' } });

// Serves a whole file, or the one byte range asked for (the library probes files with "Range: bytes=0-0").
async function serveFile(file, range) {
  try {
    const data = await fs.promises.readFile(file);
    const m = /^bytes=(\d+)-(\d*)$/.exec(range || '');
    if (m) {
      const start = Number(m[1]);
      const end = Math.min(m[2] ? Number(m[2]) : data.length - 1, data.length - 1);
      if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${data.length}`, 'access-control-allow-origin': '*' } });
      return new Response(data.subarray(start, end + 1), {
        status: 206,
        headers: { ...headers(file), 'content-range': `bytes ${start}-${end}/${data.length}`, 'content-length': String(end - start + 1), 'access-control-expose-headers': 'content-range, content-length' },
      });
    }
    return new Response(data, { headers: { ...headers(file), 'content-length': String(data.length), 'access-control-expose-headers': 'content-length' } });
  } catch {
    return notFound();
  }
}

// Tests can share one model cache across throw-away profiles.
const modelsDir = () => process.env.AURA_TEST_MODELS_DIR || path.join(app.getPath('userData'), 'models');

const inflight = new Map(); // one download per file, even if the worker asks twice

async function serveModelFile(rel, range) {
  if (!HF_PATH_RE.test(rel) || rel.split('/').some((s) => s === '..' || s === '.')) return notFound();
  const cacheFile = path.join(modelsDir(), ...rel.split('/'));
  if (fs.existsSync(cacheFile)) return serveFile(cacheFile, range);

  if (!inflight.has(rel)) {
    inflight.set(rel, (async () => {
      const base = (process.env.AURA_TEST_HF_URL || 'https://huggingface.co').replace(/\/+$/, '');
      const res = await net.fetch(`${base}/${rel}`);
      if (!res.ok) return { status: res.status };
      const data = Buffer.from(await res.arrayBuffer());
      await fs.promises.mkdir(path.dirname(cacheFile), { recursive: true });
      const tmp = `${cacheFile}.${process.pid}.part`;
      await fs.promises.writeFile(tmp, data);
      await fs.promises.rename(tmp, cacheFile); // atomic: a crash never leaves half a model behind
      return { status: 200 };
    })().finally(() => setTimeout(() => inflight.delete(rel), 0)));
  }
  let result;
  try {
    result = await inflight.get(rel);
  } catch {
    return new Response('Download failed', { status: 502, headers: { 'access-control-allow-origin': '*' } });
  }
  if (result.status !== 200) return new Response('Not found', { status: result.status, headers: { 'access-control-allow-origin': '*' } });
  return serveFile(cacheFile, range);
}

function handle(request) {
  let url;
  try { url = new URL(request.url); } catch { return notFound(); }
  const rel = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  if (url.hostname === 'lib' && rel === 'transformers.js') return serveFile(LIB);
  if (url.hostname === 'lib' && rel === 'readability.js') return serveFile(READABILITY);
  if (url.hostname === 'ort' && ORT_FILES.has(rel)) return serveFile(path.join(ORT_DIR, rel));
  if (url.hostname === 'hf') return serveModelFile(rel, request.headers.get('range'));
  return notFound();
}

// The browser window runs in the default session; serve the scheme there only.
function serveResources(ses) {
  ses.protocol.handle(SCHEME, handle);
}

module.exports = { registerResourceScheme, serveResources, modelsDir };
