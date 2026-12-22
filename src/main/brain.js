'use strict';
/* Harx's own brain: an open-weights language model running inside Harx, on this computer.
 *
 * No account, no API key, no company in the loop: once the model file is downloaded (once, from Hugging Face,
 * checked against a pinned SHA-256), everything runs offline through llama.cpp (node-llama-cpp), on the GPU
 * where there is one (Apple silicon's Metal, Vulkan, CUDA) and the CPU otherwise.
 *
 * The models are Qwen 3.5 (Apache 2.0): multilingual, good at tool calls, small enough for a laptop. Harx picks
 * a size from the computer's memory; the user can change it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { app, net } = require('electron');

const GB = 1024 ** 3;

/** Pinned files: a revision, size and checksum, so a changed or tampered upload is refused. */
const CATALOG = {
  tiny: {
    name: 'Tiny', base: 'Qwen 3.5 0.8B', ramGb: 4, note: 'Fastest. Fine for browser commands; weak at questions.',
    repo: 'unsloth/Qwen3.5-0.8B-GGUF', rev: '6ab461498e2023f6e3c1baea90a8f0fe38ab64d0', file: 'Qwen3.5-0.8B-Q4_K_M.gguf',
    size: 532517120, sha256: 'bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517',
  },
  small: {
    name: 'Small', base: 'Qwen 3.5 2B', ramGb: 8, note: 'Quick, and good for everyday questions.',
    repo: 'unsloth/Qwen3.5-2B-GGUF', rev: 'f6d5376be1edb4d416d56da11e5397a961aca8ae', file: 'Qwen3.5-2B-Q4_K_M.gguf',
    size: 1280835840, sha256: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
  },
  balanced: {
    name: 'Balanced', base: 'Qwen 3.5 4B', ramGb: 16, note: 'The best mix of smart and fast for most computers.',
    repo: 'unsloth/Qwen3.5-4B-GGUF', rev: 'e87f176479d0855a907a41277aca2f8ee7a09523', file: 'Qwen3.5-4B-Q4_K_M.gguf',
    size: 2740937888, sha256: '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
  },
  large: {
    name: 'Large', base: 'Qwen 3.5 9B', ramGb: 24, note: 'Smartest. Needs a lot of memory; slower on older computers.',
    repo: 'unsloth/Qwen3.5-9B-GGUF', rev: '3885219b6810b007914f3a7950a8d1b469d598a5', file: 'Qwen3.5-9B-Q4_K_M.gguf',
    size: 5680522464, sha256: '03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8',
  },
};

function catalog() {
  // Tests swap in tiny fake files served locally (with their own checksums).
  const override = process.env.AURA_TEST_LLM_CATALOG;
  if (override) { try { return JSON.parse(fs.readFileSync(override, 'utf8')); } catch { /* use the real one */ } }
  return CATALOG;
}

/** The biggest model that leaves the computer comfortable room. */
function recommend(totalBytes = os.totalmem()) {
  const gb = totalBytes / GB;
  const id = gb >= 30 ? 'large' : gb >= 15 ? 'balanced' : gb >= 7 ? 'small' : 'tiny';
  const ids = Object.keys(catalog());
  return ids.includes(id) ? id : ids[0];
}

const modelsDir = () => process.env.AURA_TEST_LLM_DIR || path.join(app.getPath('userData'), 'models', 'llm');
const modelPath = (id) => { const m = catalog()[id]; return m ? path.join(modelsDir(), m.file) : null; };
const isDownloaded = (id) => { const p = modelPath(id); try { return !!p && fs.statSync(p).size === catalog()[id].size; } catch { return false; } };

/* --------------------------------------------------------------------------- download */
let download = null; // { id, seq, loaded, total, abort, promise }
let downloadSeq = 0; // numbers each download, so late progress messages from an ended one can be told apart

function freeBytes(dir) {
  try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch { return Infinity; }
}

function hashFile(file, hash) {
  return new Promise((resolve, reject) => {
    fs.createReadStream(file).on('data', (b) => hash.update(b)).on('end', resolve).on('error', reject);
  });
}

/**
 * Downloads a model once, resuming a partial file, and only keeps it if size and SHA-256 match the pinned ones.
 * onProgress({ id, loaded, total }) is called as it goes.
 */
function startDownload(id, onProgress) {
  const m = catalog()[id];
  if (!m) return Promise.reject(new Error('Unknown model.'));
  if (isDownloaded(id)) return Promise.resolve(modelPath(id));
  if (download) {
    if (download.id === id) return download.promise;
    return Promise.reject(new Error('Another model is downloading. Wait for it, or cancel it first.'));
  }
  const dir = modelsDir();
  fs.mkdirSync(dir, { recursive: true });
  const final = modelPath(id);
  const part = `${final}.part`;
  const abort = new AbortController();
  const seq = ++downloadSeq;
  download = { id, seq, loaded: 0, total: m.size, abort, promise: null };

  download.promise = (async () => {
    let have = 0;
    try { have = fs.statSync(part).size; } catch { have = 0; }
    if (have > m.size) { fs.rmSync(part, { force: true }); have = 0; }
    // Room for the rest of the file plus a little breathing space.
    if (freeBytes(dir) < m.size - have + 200 * 1024 ** 2) {
      throw Object.assign(new Error(`Not enough free disk space: this model needs ${(m.size / GB).toFixed(1)} GB.`), { code: 'NO_SPACE' });
    }
    const hash = crypto.createHash('sha256');
    if (have) await hashFile(part, hash);
    const base = (process.env.AURA_TEST_HF_URL || 'https://huggingface.co').replace(/\/+$/, '');
    const url = `${base}/${m.repo}/resolve/${m.rev}/${m.file}`;
    let res;
    try {
      res = await net.fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal: abort.signal });
    } catch (err) {
      if (abort.signal.aborted) throw err;
      throw Object.assign(new Error("Can't reach the download. Check your internet connection and try again."), { code: 'OFFLINE' });
    }
    if (have && res.status === 200) { // the server ignored the range: start over
      fs.rmSync(part, { force: true });
      have = 0; // and the hash restarts with it (below)
    }
    if (!(res.status === 200 || res.status === 206)) throw new Error(`The download failed (HTTP ${res.status}). Try again later.`);
    const h = have ? hash : crypto.createHash('sha256');
    const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
    download.loaded = have;
    onProgress({ id, seq, loaded: have, total: m.size });
    let lastSent = 0;
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        h.update(value);
        if (!out.write(value)) await new Promise((r) => out.once('drain', r));
        download.loaded += value.length;
        if (download.loaded > m.size) throw new Error('The download is bigger than expected, so Harx stopped it.');
        const now = Date.now();
        if (now - lastSent > 250) { lastSent = now; onProgress({ id, seq, loaded: download.loaded, total: m.size }); }
      }
    } finally {
      await new Promise((r) => out.end(r));
    }
    onProgress({ id, seq, loaded: download.loaded, total: m.size });
    const size = fs.statSync(part).size;
    const digest = h.digest('hex');
    if (size !== m.size || digest !== m.sha256) {
      fs.rmSync(part, { force: true }); // never keep or resume from a bad file
      throw Object.assign(new Error("The downloaded file didn't match its fingerprint, so Harx deleted it. Try again."), { code: 'BAD_FILE' });
    }
    fs.renameSync(part, final);
    return final;
  })().finally(() => { download = null; });
  return download.promise;
}

function cancelDownload() {
  if (download) download.abort.abort(); // the partial file stays, so a later download resumes
}

async function deleteModel(id) {
  const p = modelPath(id);
  if (!p || (download && download.id === id)) return false; // pause the download first
  if (loaded && loaded.id === id) await unload(); // Windows can't delete a file that is still open
  fs.rmSync(p, { force: true });
  fs.rmSync(`${p}.part`, { force: true });
  return true;
}

/* --------------------------------------------------------------------------- engine */
let llamaLib = null; // the node-llama-cpp module (ESM, loaded on first use)
let llama = null;
let loaded = null; // { id, model }
let loading = null;

async function lib() {
  if (!llamaLib) llamaLib = await import('node-llama-cpp');
  return llamaLib;
}

/** Loads the chosen model (once; switching models unloads the old one). */
async function ensureModel(id) {
  if (loaded && loaded.id === id) return loaded.model;
  if (loading && loading.id === id) return loading.promise;
  if (!isDownloaded(id)) throw Object.assign(new Error('Download the brain first.'), { code: 'NO_MODEL' });
  const promise = (async () => {
    const L = await lib();
    // Prebuilt binaries only: never try to compile llama.cpp on someone's computer.
    if (!llama) llama = await L.getLlama({ build: 'never', gpu: 'auto', logLevel: L.LlamaLogLevel.error });
    if (loaded) await unload();
    const model = await llama.loadModel({ modelPath: modelPath(id) });
    loaded = { id, model };
    return model;
  })().catch((err) => {
    const msg = String((err && err.message) || err);
    if (/memory|alloc|insufficient/i.test(msg)) {
      throw Object.assign(new Error('Not enough free memory for this model. Close some apps, or pick a smaller size in the assistant settings.'), { code: 'NO_MEMORY' });
    }
    throw err;
  }).finally(() => { loading = null; });
  loading = { id, promise };
  return promise;
}

function unload() {
  if (!loaded) return Promise.resolve();
  const { model } = loaded;
  loaded = null;
  for (const s of sessions.values()) disposeSession(s);
  sessions.clear();
  return model.dispose().catch(() => {});
}

/* --------------------------------------------------------------------------- conversations */
const sessions = new Map(); // webContents id -> { modelId, context, session }

function disposeSession(s) {
  try { s.session.dispose(); } catch { /* already gone */ }
  s.context.dispose().catch(() => {});
}

async function sessionFor(wcId, id, systemPrompt) {
  const existing = sessions.get(wcId);
  if (existing && existing.modelId === id) return existing.session;
  if (existing) { disposeSession(existing); sessions.delete(wcId); }
  const L = await lib();
  const model = await ensureModel(id);
  const context = await model.createContext({ contextSize: { max: 8192 } });
  const session = new L.LlamaChatSession({ contextSequence: context.getSequence(), systemPrompt });
  sessions.set(wcId, { modelId: id, context, session });
  return session;
}

function resetSession(wcId) {
  const s = sessions.get(wcId);
  if (s) s.session.resetChatHistory();
}
function dropSession(wcId) {
  const s = sessions.get(wcId);
  if (s) { disposeSession(s); sessions.delete(wcId); }
}

/**
 * One question. `tools` maps name -> { description, params (JSON schema), run(input) -> Promise<result> }.
 * The model's tool arguments are constrained by grammar to the schema, and still validated by run().
 */
const inFlight = new Map(); // webContents id -> the running prompt, so a new one waits for a stopped one to settle
function queue(wcId, job) {
  const before = inFlight.get(wcId);
  const run = (async () => {
    if (before) await before.catch(() => {});
    return job();
  })();
  inFlight.set(wcId, run);
  return run.finally(() => { if (inFlight.get(wcId) === run) inFlight.delete(wcId); });
}
const ask = (opts) => queue(opts.wcId, () => askNow(opts));

/** The tools as the engine wants them. Same descriptions every time, so the preloaded prefix stays valid. */
function functionsFor(L, tools, onCall) {
  const functions = {};
  for (const [name, t] of Object.entries(tools)) {
    functions[name] = L.defineChatSessionFunction({ description: t.description, params: t.params, handler: (input) => onCall(name, t, input) });
  }
  return functions;
}

/**
 * Loads the model and reads the instructions and tool list ahead of time (when the assistant opens), so the
 * first question only pays for itself. Runs in the same per-window queue as questions.
 */
const warm = ({ wcId, modelId, systemPrompt, tools }) => queue(wcId, async () => {
  if (!isDownloaded(modelId)) return false;
  const L = await lib();
  const session = await sessionFor(wcId, modelId, systemPrompt);
  if (session.getChatHistory().length > 1) return true; // a conversation is going: its context is already there
  await session.preloadPrompt('', { functions: functionsFor(L, tools, () => ({ error: 'not now' })) });
  return true;
});

async function askNow({ wcId, modelId, systemPrompt, text, tools, onText, signal, maxSteps, temperature = 0.4, maxTokens = 1500 }) {
  if (signal.aborted) throw Object.assign(new Error('Stopped.'), { name: 'AbortError' });
  const L = await lib();
  const session = await sessionFor(wcId, modelId, systemPrompt);
  let steps = 0;
  const functions = functionsFor(L, tools, async (name, t, input) => {
    if (++steps > maxSteps) return { error: 'Step limit reached. Stop calling tools and reply to the user now.' };
    return t.run(input);
  });
  // Small models often open with blank lines (an empty thinking block); a speech bubble shouldn't.
  let started = false;
  const reply = await session.prompt(text, {
    functions: Object.keys(tools).length ? functions : undefined,
    onTextChunk: (chunk) => {
      if (!started) {
        chunk = chunk.replace(/^\s+/, '');
        if (!chunk) return;
        started = true;
      }
      onText(chunk);
    },
    signal,
    budgets: { thoughtTokens: 0 }, // answer straight away: replies are short and often spoken
    maxTokens,
    temperature,
  });
  return reply.trim();
}

/* --------------------------------------------------------------------------- test engine */
// AURA_TEST_FAKE_LLM=1: a scripted stand-in with the same interface, so the browser side (tools, validation,
// confirmations, stop, reset) is tested without a multi-GB model. "call <tool> <json>" lines become tool calls.
const fake = {
  history: new Map(),
  async ask({ wcId, text, tools, onText, signal }) {
    const h = this.history.get(wcId) || [];
    this.history.set(wcId, h);
    h.push(text);
    const out = [];
    for (const line of text.split('\n')) {
      const m = /^call (\w+) (.*)$/.exec(line.trim());
      if (!m) continue;
      let input;
      try { input = JSON.parse(m[2]); } catch { input = m[2]; }
      if (!tools[m[1]]) { out.push(`unknown tool ${m[1]}`); continue; }
      const r = await tools[m[1]].run(input);
      out.push(`${m[1]} -> ${JSON.stringify(r)}`);
    }
    if (/^slow\b/.test(text)) {
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 5000);
        signal.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
      });
    }
    const reply = out.length ? `Done: ${out.join('; ')}` : `You said: ${text.split('\n')[0]} (turn ${h.length})`;
    for (const piece of reply.match(/.{1,12}/g)) onText(piece);
    return reply;
  },
};

const testing = () => process.env.AURA_TEST_FAKE_LLM === '1';

module.exports = {
  CATALOG,
  catalog,
  recommend,
  isDownloaded,
  startDownload,
  cancelDownload,
  deleteModel,
  downloadState: () => (download ? { id: download.id, seq: download.seq, loaded: download.loaded, total: download.total } : null),
  loadedModel: () => (loaded ? loaded.id : null),
  ask: (o) => (testing() ? fake.ask(o) : ask(o)),
  warm: (o) => (testing() ? Promise.resolve(false) : warm(o)),
  resetSession: (wcId) => (testing() ? fake.history.delete(wcId) : resetSession(wcId)),
  dropSession: (wcId) => (testing() ? fake.history.delete(wcId) : dropSession(wcId)),
  isFake: testing,
};
