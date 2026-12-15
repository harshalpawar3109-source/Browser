/* Aura voice — "Hey Aura" and push-to-talk.
 *
 * The microphone is read only by Aura's own window. Sound is cut into utterances on this computer (a simple
 * voice-activity detector), and each utterance is turned into text by Whisper running locally in a worker
 * (voice-worker.js). Nothing you say is uploaded; only the final text of a command goes to the AI you chose
 * (and simple commands like "open YouTube" don't even do that).
 *
 * Modes: off · wake (listening for "Hey Aura") · command (the next thing you say is a command) · busy.
 */
(function () {
  'use strict';

  const MODEL = 'Xenova/whisper-tiny.en';
  const RATE = 16000;
  const FRAME = 480; // 30 ms
  const PRE_FRAMES = 10; // keep 300 ms before speech starts, so the first syllable isn't clipped
  const START_FRAMES = 3; // 90 ms of voice starts an utterance
  const END_FRAMES = 24; // 720 ms of quiet ends it
  const MIN_VOICED = 8; // shorter blips (clicks, taps) are ignored
  const MAX_FRAMES = { wake: 240, command: 500 }; // 7 s / 15 s
  const COMMAND_WAIT_MS = 8000;

  // Whisper's usual guesses for "Hey Aura", plus just "Aura, …" at the start.
  const NAMES = 'aura|ora|aurora|laura|lora|oura|ara|arora|aora|aurah|auras|or a|dora|nora|alright|all right';
  const WAKE_RE = new RegExp(`^(?:.*?\\b)?(?:(?:hey|hi|hay|hej|heya|ok|okay|hello|yo)\\s+(?:${NAMES})|^(?:aura|ora|laura))\\b\\s*(.*)$`);
  const GREETING_RE = /^(?:hey|hi|hay|hej|heya|ok|okay|hello|yo)\s+(.*)$/;
  const NAME_AT = new RegExp(`\\b(?:${NAMES})\\b`, 'i');
  // Second opinion, from a pass without the name hint: something name-like must really have been said.
  const LOOSE_WAKE_RE = new RegExp(`\\b(?:${NAMES}|orah?|aura s)\\b`);
  // Things Whisper "hears" in silence or noise.
  const NOISE_RE = /^(?:you|thank you|thanks|thanks for watching|bye|okay|oh|uh|um|hmm|so|the|a|i)$|^\[.*\]$|^\(.*\)$|^\*.*\*$/;

  const $ = (sel) => document.querySelector(sel);
  let opts = { onCommand: async () => '', speakReplies: () => true, toast: () => {} };

  let worker = null;
  let modelReady = false;
  let seq = 0;
  const waiting = new Map();

  let stream = null;
  let actx = null;
  let source = null;
  let node = null;

  let wake = false;
  let mode = 'off';
  let commandTimer = null;
  let oneShot = false; // push-to-talk with the wake word off: release the mic afterwards
  const stats = { chunks: 0, utterances: 0, peak: 0, heard: [] }; // for the settings line and tests

  /* ------------------------------------------------------------------ speech-to-text worker */
  function ensureWorker() {
    if (worker) return;
    worker = new Worker('voice-worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress' && data.total) {
        if (modelReady) return;
        const pct = Math.round((data.loaded / data.total) * 100);
        setStatus(pct >= 100 ? 'Getting speech recognition ready…' : `Downloading speech recognition (first time only)… ${pct}%`);
      } else if (data.type === 'ready') {
        modelReady = true;
        setStatus('');
        updateUi();
      } else if (data.type === 'text' || data.type === 'error') {
        const w = waiting.get(data.id);
        if (data.type === 'error' && data.id === undefined) {
          opts.toast("Speech recognition couldn't start. Check your connection — it downloads once (about 40 MB).");
          setStatus('');
        }
        if (w) { waiting.delete(data.id); data.type === 'text' ? w.resolve(data.text) : w.reject(new Error(data.error)); }
      }
    };
    worker.onerror = () => { opts.toast('Speech recognition stopped unexpectedly.'); worker = null; modelReady = false; };
    worker.postMessage({ type: 'load', model: MODEL });
  }

  function transcribe(audio, prompt = true) {
    ensureWorker();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      worker.postMessage({ type: 'transcribe', id, model: MODEL, audio, prompt }, [audio.buffer]);
    });
  }

  /* ------------------------------------------------------------------ microphone */
  async function startMic() {
    if (stream) return true;
    const bridge = window.aura && window.aura.voice;
    if (bridge && !(await bridge.micAccess())) {
      opts.toast('Aura needs microphone access — allow it in your system settings.');
      return false;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      opts.toast("Couldn't open the microphone.");
      stream = null;
      return false;
    }
    try {
      actx = new AudioContext({ sampleRate: RATE });
    } catch {
      actx = new AudioContext();
    }
    await actx.audioWorklet.addModule('voice-capture.js');
    source = actx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(actx, 'aura-capture');
    node.port.onmessage = ({ data }) => onChunk(data);
    source.connect(node);
    resampler = makeResampler(actx.sampleRate);
    resetVad();
    return true;
  }

  function stopMic() {
    if (node) { node.port.onmessage = null; node.disconnect(); }
    if (source) source.disconnect();
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (actx) actx.close().catch(() => {});
    node = source = stream = actx = null;
  }

  // Linear resampler to 16 kHz (most microphones run at 44.1 or 48 kHz).
  let resampler = (x) => x;
  function makeResampler(rate) {
    if (rate === RATE) return (x) => x;
    const step = rate / RATE;
    let carry = new Float32Array(0);
    let pos = 0;
    return (chunk) => {
      const a = new Float32Array(carry.length + chunk.length);
      a.set(carry);
      a.set(chunk, carry.length);
      const n = Math.max(0, Math.floor((a.length - 1 - pos) / step));
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = pos + i * step;
        const k = Math.floor(x);
        out[i] = a[k] + (a[k + 1] - a[k]) * (x - k);
      }
      const next = pos + n * step;
      const keep = Math.floor(next);
      carry = a.slice(keep);
      pos = next - keep;
      return out;
    };
  }

  /* ------------------------------------------------------------------ voice activity detection */
  let pending = new Float32Array(0);
  let noise = 0.004;
  let talking = false;
  let voiced = 0;
  let quiet = 0;
  let pre = [];
  let frames = [];

  function resetVad() {
    pending = new Float32Array(0);
    talking = false;
    voiced = quiet = 0;
    pre = [];
    frames = [];
  }

  function onChunk(chunk) {
    stats.chunks++;
    const pcm = resampler(chunk);
    const a = new Float32Array(pending.length + pcm.length);
    a.set(pending);
    a.set(pcm, pending.length);
    let off = 0;
    for (; off + FRAME <= a.length; off += FRAME) onFrame(a.slice(off, off + FRAME));
    pending = a.slice(off);
  }

  function onFrame(frame) {
    if (mode !== 'wake' && mode !== 'command') return;
    if (window.speechSynthesis && window.speechSynthesis.speaking) return; // don't listen to ourselves
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    if (rms > stats.peak) stats.peak = rms;
    const loud = rms > Math.max(0.012, noise * 3.5);

    if (!talking) {
      if (!loud) noise = Math.max(0.001, noise * 0.97 + rms * 0.03);
      pre.push(frame);
      if (pre.length > PRE_FRAMES + START_FRAMES) pre.shift();
      voiced = loud ? voiced + 1 : 0;
      if (voiced >= START_FRAMES) {
        talking = true;
        frames = pre.slice();
        pre = [];
        quiet = 0;
        if (mode === 'command') showOrb('listening', '…');
      }
      return;
    }
    frames.push(frame);
    if (loud) { voiced++; quiet = 0; } else quiet++;
    if (quiet >= END_FRAMES || frames.length >= MAX_FRAMES[mode]) {
      const keep = voiced >= MIN_VOICED;
      const audio = join(frames.slice(0, frames.length - Math.max(0, quiet - 6)));
      talking = false;
      voiced = quiet = 0;
      frames = [];
      if (keep) onUtterance(audio);
    }
  }

  function join(list) {
    const out = new Float32Array(list.reduce((n, f) => n + f.length, 0));
    let o = 0;
    list.forEach((f) => { out.set(f, o); o += f.length; });
    return out;
  }

  /* ------------------------------------------------------------------ understanding what was said */
  let queue = Promise.resolve();
  function onUtterance(audio) {
    const fromMode = mode;
    stats.utterances++;
    if (fromMode === 'command') { clearTimeout(commandTimer); showOrb('thinking', 'Hmm…'); }
    queue = queue.then(async () => {
      const copy = audio.slice();
      let text = '';
      try { text = await transcribe(audio); } catch { text = ''; }
      stats.heard = [...stats.heard.slice(-4), text];
      if (fromMode === 'wake' && WAKE_RE.test(tidy(text)) && !(await confirmWake(copy, text))) return;
      heard(text, fromMode);
    });
  }

  // The name hint makes Whisper good at "Aura", but it can also make it "hear" the name in clicks and
  // noise, or slip it into "Hey, open the window" said to someone else. So a second, plain pass must agree:
  // either it heard something like the name, or it heard a greeting with *something* where the name goes
  // (it often garbles the name itself: "Hey, or who…"), and not the command words straight after "hey".
  async function confirmWake(audio, promptedText) {
    let plain = '';
    try { plain = tidy(await transcribe(audio, false)); } catch { return false; }
    stats.heard = [...stats.heard.slice(-4), `(${plain})`];
    if (LOOSE_WAKE_RE.test(plain)) return true;
    const g = GREETING_RE.exec(plain);
    if (!g || !g[1]) return false;
    const m = WAKE_RE.exec(tidy(promptedText));
    const firstWord = ((m && m[1]) || '').split(' ')[0];
    return !(firstWord && g[1].startsWith(firstWord));
  }

  const tidy = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

  /** What to do with one transcript. Exposed for tests (window.__aura.voice.heard). */
  function heard(text, fromMode = mode) {
    const raw = String(text || '').trim();
    const t = tidy(raw);
    if (!t || NOISE_RE.test(t)) {
      if (fromMode === 'command') listenForCommand(); // nothing useful: keep waiting
      return { action: 'ignored' };
    }
    if (fromMode === 'command') { run(raw); return { action: 'command', text: raw }; }
    if (fromMode === 'busy') return { action: 'ignored' };
    const m = WAKE_RE.exec(t);
    if (!m) return { action: 'ignored' }; // ordinary talk in the room: not for us
    const rest = m[1].trim();
    if (rest.length > 1) {
      // "Hey Aura, open YouTube": keep the user's own wording of the command part.
      const cut = raw.toLowerCase().search(NAME_AT);
      const after = cut >= 0 ? raw.slice(cut).replace(/^(?:or a|all right|\S+)[,.!:;]*\s*/i, '') : rest;
      run(after || rest);
      return { action: 'command', text: after || rest };
    }
    chime();
    listenForCommand();
    return { action: 'wake' };
  }

  function listenForCommand() {
    mode = 'command';
    resetVad();
    showOrb('listening', 'Listening…');
    clearTimeout(commandTimer);
    commandTimer = setTimeout(() => { if (mode === 'command') finish(); }, COMMAND_WAIT_MS);
    updateUi();
  }

  async function run(text) {
    clearTimeout(commandTimer);
    mode = 'busy';
    updateUi();
    showOrb('thinking', text);
    let reply = '';
    try { reply = await opts.onCommand(text); } catch { reply = ''; }
    if (reply && opts.speakReplies()) {
      showOrb('speaking', reply);
      await speak(reply);
    } else if (reply) {
      showOrb('speaking', reply);
      await new Promise((r) => setTimeout(r, 1400));
    }
    finish();
  }

  function finish() {
    clearTimeout(commandTimer);
    hideOrb();
    if (wake) { mode = 'wake'; resetVad(); } else { mode = 'off'; if (oneShot) stopMic(); }
    oneShot = false;
    updateUi();
  }

  /* ------------------------------------------------------------------ talking back */
  function speak(text) {
    const synth = window.speechSynthesis;
    const plain = String(text).replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 600);
    if (!synth || !plain) return Promise.resolve();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(plain);
      u.rate = 1.05;
      const done = () => { clearTimeout(guard); resolve(); };
      const guard = setTimeout(done, 1500 + plain.length * 90); // some systems have no voices: never hang
      u.onend = done;
      u.onerror = done;
      synth.cancel();
      synth.speak(u);
    });
  }
  function hush() { if (window.speechSynthesis) window.speechSynthesis.cancel(); }

  function chime() {
    if (!actx) return;
    try {
      const t = actx.currentTime;
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(660, t);
      o.frequency.exponentialRampToValueAtTime(990, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(actx.destination);
      o.start(t);
      o.stop(t + 0.25);
    } catch { /* a chime is a nicety */ }
  }

  /* ------------------------------------------------------------------ UI: orb + buttons */
  function showOrb(state, text) {
    const orb = $('#voice-orb');
    orb.hidden = false;
    orb.dataset.state = state;
    $('#voice-text').textContent = text || '';
  }
  function hideOrb() {
    const orb = $('#voice-orb');
    orb.dataset.state = 'idle';
    orb.hidden = true;
  }
  function setStatus(text) {
    const s = $('#voice-status');
    if (s) { s.textContent = text; s.hidden = !text; }
    const orb = $('#voice-orb');
    if (text && !orb.hidden) $('#voice-text').textContent = text;
  }
  function updateUi() {
    ['#btn-mic', '#ai-mic'].forEach((sel) => {
      const b = $(sel);
      if (!b) return;
      b.classList.toggle('wake', wake && !!stream);
      b.classList.toggle('live', mode === 'command' || mode === 'busy');
      b.setAttribute('aria-pressed', String(mode === 'command'));
      b.title = wake ? 'Listening for “Hey Aura” — click to talk now' : 'Talk to Aura (Ctrl+Shift+Space)';
    });
    document.body.classList.toggle('voice-wake', wake && !!stream);
  }

  /* ------------------------------------------------------------------ public */
  async function setWake(on) {
    wake = !!on;
    if (wake) {
      ensureWorker();
      if (!(await startMic())) { wake = false; updateUi(); return false; }
      if (mode === 'off') mode = 'wake';
      opts.toast(modelReady ? 'Say “Hey Aura”…' : 'Listening for “Hey Aura” (getting speech recognition ready first)');
    } else {
      if (mode === 'wake') mode = 'off';
      if (mode === 'off') stopMic();
    }
    updateUi();
    return wake;
  }

  async function talk() {
    if (mode === 'command') { finish(); return; } // second press cancels
    if (mode === 'busy') { hush(); return; }
    ensureWorker();
    oneShot = !wake;
    showOrb('listening', modelReady ? 'Listening…' : 'Getting speech recognition ready…');
    if (!(await startMic())) { hideOrb(); oneShot = false; return; }
    chime();
    listenForCommand();
  }

  function init(options) {
    opts = { ...opts, ...options };
    const mic = $('#btn-mic');
    if (mic) {
      mic.innerHTML = window.AuraIcons.mic;
      mic.addEventListener('click', talk);
    }
    $('#voice-orb-close').innerHTML = window.AuraIcons.close;
    $('#voice-orb-close').addEventListener('click', () => { hush(); finish(); });
    updateUi();
  }

  window.AuraVoice = {
    init,
    setWake,
    talk,
    hush,
    heard,
    transcribe: (audio, { prompt = true } = {}) => transcribe(Float32Array.from(audio), prompt),
    // The whole path an utterance takes in "Hey Aura" mode: transcribe, double-check the wake word, act.
    utterance: async (audio, fromMode = 'wake') => {
      const a = Float32Array.from(audio);
      const text = await transcribe(a.slice());
      if (fromMode === 'wake' && WAKE_RE.test(tidy(text)) && !(await confirmWake(a, text))) return { text, action: 'rejected' };
      return { text, ...heard(text, fromMode) };
    },
    state: () => ({ mode, wake, modelReady, mic: !!stream, rate: actx && actx.sampleRate, ...stats }),
  };
})();
