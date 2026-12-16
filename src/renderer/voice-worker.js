/* Harx voice — speech-to-text worker.
 * Runs OpenAI's Whisper (tiny, English) on this computer through transformers.js + WebAssembly, so what you
 * say never leaves the machine. The model (~40 MB) is fetched once through aura-res://hf and cached on disk.
 *
 * Messages in:  { type: 'load', model }
 *               { type: 'transcribe', id, audio: Float32Array (16 kHz mono), prompt: false to skip the name hint }
 * Messages out: { type: 'progress', file, loaded, total }   { type: 'ready' }   { type: 'text', id, text }
 *               { type: 'error', id?, error }
 */
let asr = null;
let loading = null;

// A short "previous text" prompt teaches Whisper the name: without it, "Hey Harx" often comes out as
// "Hey Hawks" or "Hey hacks". It must stay short, or Whisper starts finding it in silence.
const PROMPT_TEXT = 'Hey Harx.';
let prompt = null;
function promptIds() {
  if (!prompt) {
    const tk = asr.tokenizer;
    const id = (t) => tk._tokenizer.token_to_id(t);
    const words = tk.encode(` ${PROMPT_TEXT}`, { add_special_tokens: false });
    prompt = [id('<|startofprev|>'), ...words, id('<|startoftranscript|>'), id('<|notimestamps|>')];
  }
  return prompt;
}

function load(model) {
  if (!loading) {
    loading = (async () => {
      const { pipeline, env } = await import('aura-res://lib/transformers.js');
      env.allowLocalModels = false;
      // The library only fetches models from http(s) hosts, so give it a placeholder host and route every
      // request for it to Harx's own model cache (aura-res://hf), which downloads from Hugging Face once.
      const HOST = 'https://models.aura.invalid/';
      env.remoteHost = HOST;
      const fetchFn = env.fetch || fetch;
      env.fetch = (url, opts) => {
        const u = String(url);
        return fetchFn(u.startsWith(HOST) ? `aura-res://hf/${u.slice(HOST.length)}` : u, opts);
      };
      env.useBrowserCache = false; // the main process keeps the files on disk
      env.useWasmCache = false;
      env.backends.onnx.wasm.wasmPaths = 'aura-res://ort/';
      env.backends.onnx.wasm.numThreads = 1; // no cross-origin isolation here, so no wasm threads
      asr = await pipeline('automatic-speech-recognition', model, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (p) => {
          if (p && p.status === 'progress') postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total });
        },
      });
      postMessage({ type: 'ready' });
    })().catch((err) => {
      loading = null; // let a later attempt retry (e.g. after the network comes back)
      throw err;
    });
  }
  return loading;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      await load(data.model);
    } else if (data.type === 'transcribe') {
      await load(data.model);
      const options = { return_timestamps: false };
      if (data.prompt !== false) options.decoder_input_ids = promptIds();
      const out = await asr(data.audio, options);
      let text = String((out && out.text) || '').trim();
      // Whisper repeats the prompt at the start of its output; drop it.
      if (text.startsWith(PROMPT_TEXT)) text = text.slice(PROMPT_TEXT.length).trim();
      postMessage({ type: 'text', id: data.id, text });
    }
  } catch (err) {
    postMessage({ type: 'error', id: data.id, error: String((err && err.message) || err) });
  }
};
