'use strict';
/* Translate page, the engine side. The window sends small numbered batches of page text; this asks the same brain
 * the assistant uses (Harx's own model, or the Ollama model the person chose) to translate them and sends back the
 * lines it could read. No tools are given to the model, so text on a page cannot make it do anything: the only
 * thing it can produce is text, and the window puts that text into the page as plain text.
 *
 * Test hook: AURA_TEST_FAKE_TRANSLATE=1 uses a scripted translator ("[fr] Hello") instead of a model. */
const { ipcMain, BrowserWindow } = require('electron');
const brain = require('./brain');
const T = require('../renderer/translate');

const MAX_BATCH_ITEMS = 40;
const MAX_BATCH_CHARS = 8000;
const RETRY_SINGLE = 6; // lines the model skipped are asked again, one by one, up to this many per batch

const fakeOn = () => process.env.AURA_TEST_FAKE_TRANSLATE === '1';

/** Scripted stand-in. Words in the text steer it: FAILBATCH = a reply that has no numbers, SLOW = takes a while. */
async function fakeEngine(prompt, signal) {
  const lines = prompt.split('\n').slice(1);
  if (lines.some((l) => /SLOW/.test(l))) {
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, 1500);
      signal.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('stopped'), { name: 'AbortError' })); });
    });
  }
  const to = /^Target language: (\w+)/.exec(prompt)[1];
  const code = (T.LANGS.find(([, n]) => n === to) || ['en'])[0];
  if (lines.length > 1 && lines.some((l) => /FAILBATCH/.test(l))) return 'Sorry, here is some text without numbers.'; // whole batch unreadable
  return lines.map((l) => {
    const m = /^(\d+)\|(.*)$/.exec(l);
    if (!m) return '';
    if (/DROPME/.test(m[2])) return ''; // the model skipped this line
    if (/INJECT/.test(m[2])) return `${m[1]}|<img src=x onerror="window.pwned=1"> ${m[2]}`;
    if (/RUNAWAY/.test(m[2])) return `${m[1]}|${'blah '.repeat(200)}`;
    return `${m[1]}|[${code}] ${m[2]}`;
  }).join('\n');
}

async function ollamaEngine(prompt, signal, s) {
  const base = (process.env.AURA_TEST_OLLAMA_URL || s.ollamaUrl).replace(/\/+$/, '');
  let res;
  try {
    res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: s.ollamaModel, stream: false, options: { temperature: 0.1 }, messages: [{ role: 'system', content: T.SYSTEM }, { role: 'user', content: prompt }] }),
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw Object.assign(new Error(`Can't reach Ollama at ${base}. Is the Ollama app running?`), { code: 'OLLAMA_DOWN' });
  }
  if (!res.ok) throw new Error(res.status === 404 ? `Ollama doesn't have the model "${s.ollamaModel}". Run: ollama pull ${s.ollamaModel}` : `Ollama error ${res.status}`);
  const data = await res.json();
  return (data.message && data.message.content) || '';
}

function register({ readSettings }) {
  const running = new Map(); // window webContents id -> AbortController
  const key = (wc) => `translate:${wc.id}`;
  const seen = new Set();

  const ready = () => {
    if (fakeOn()) return true;
    const s = readSettings();
    return s.provider === 'ollama' || brain.isDownloaded(s.localModel);
  };

  async function callEngine(wc, prompt, signal, maxTokens) {
    if (fakeOn()) return fakeEngine(prompt, signal);
    const s = readSettings();
    if (s.provider === 'ollama') return ollamaEngine(prompt, signal, s);
    const k = key(wc);
    try {
      return await brain.ask({ wcId: k, modelId: s.localModel, systemPrompt: T.SYSTEM, text: prompt, tools: {}, onText() {}, signal, maxSteps: 0, temperature: 0.1, maxTokens });
    } finally {
      brain.resetSession(k); // every batch starts fresh: the system prompt stays cached, earlier pages do not pile up
    }
  }

  ipcMain.handle('translate:status', () => ({ ready: ready(), fake: fakeOn() }));

  ipcMain.on('translate:stop', (e) => { const c = running.get(e.sender.id); if (c) c.abort(); });

  ipcMain.handle('translate:batch', async (e, req = {}) => {
    const wc = e.sender;
    if (!BrowserWindow.fromWebContents(wc)) return { ok: false, error: 'No window.' };
    const to = T.normLang(req.to);
    const raw = Array.isArray(req.items) ? req.items : [];
    if (!to || !raw.length || raw.length > MAX_BATCH_ITEMS) return { ok: false, error: 'Bad request.' };
    const items = [];
    let chars = 0;
    for (const it of raw) {
      if (!Array.isArray(it) || !Number.isInteger(it[0]) || it[0] < 0 || it[0] > 1e6 || typeof it[1] !== 'string') return { ok: false, error: 'Bad request.' };
      const text = T.oneLine(it[1]);
      if (!text || text.length > T.MAX_ITEM) continue;
      chars += text.length;
      items.push({ k: it[0], text });
    }
    if (!items.length || chars > MAX_BATCH_CHARS) return { ok: false, error: 'Bad request.' };
    if (!ready()) return { ok: false, error: "Harx's brain isn't downloaded yet. Set it up once in the assistant, then translating works offline.", code: 'NO_MODEL' };

    if (!seen.has(wc.id)) { seen.add(wc.id); wc.once('destroyed', () => { seen.delete(wc.id); running.delete(wc.id); brain.dropSession(key(wc)); }); }
    const prev = running.get(wc.id);
    if (prev) prev.abort();
    const ctl = new AbortController();
    running.set(wc.id, ctl);
    try {
      const maxTokens = Math.min(3000, 200 + chars * 3);
      const out = [];
      const reply = await callEngine(wc, T.buildPrompt(items, to), ctl.signal, maxTokens);
      const parsed = T.parseReply(reply, items.map((i) => i.k));
      const missing = [];
      for (const it of items) {
        const t = parsed.get(it.k);
        if (t && T.acceptable(it.text, t)) out.push([it.k, t]); else missing.push(it);
      }
      // Lines the model skipped or garbled: ask again one at a time, a few only, so a bad batch cannot run for minutes.
      for (const it of missing.slice(0, RETRY_SINGLE)) {
        if (ctl.signal.aborted) break;
        const again = T.parseReply(await callEngine(wc, T.buildPrompt([it], to), ctl.signal, Math.min(3000, 200 + it.text.length * 3)), [it.k]).get(it.k);
        if (again && T.acceptable(it.text, again)) out.push([it.k, again]);
      }
      return { ok: true, items: out };
    } catch (err) {
      const stopped = ctl.signal.aborted || (err && err.name === 'AbortError');
      return { ok: false, error: stopped ? 'Stopped.' : (err && err.message) || 'The translation failed.', code: stopped ? 'STOPPED' : err && err.code };
    } finally {
      if (running.get(wc.id) === ctl) running.delete(wc.id);
    }
  });
}

module.exports = { register };
