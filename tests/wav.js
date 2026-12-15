// Minimal WAV reader for tests: 16-bit PCM mono → Float32Array at 16 kHz.
const fs = require('fs');

function readWav16k(file) {
  const b = fs.readFileSync(file);
  let off = 12;
  let rate = 16000;
  let channels = 1;
  let data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') { channels = b.readUInt16LE(off + 10); rate = b.readUInt32LE(off + 12); }
    if (id === 'data') data = b.subarray(off + 8, Math.min(b.length, off + 8 + size));
    off += 8 + size + (size % 2);
  }
  const n = Math.floor(data.length / 2 / channels);
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = data.readInt16LE(i * 2 * channels) / 32768;
  if (rate === 16000) return pcm;
  const step = rate / 16000;
  const out = new Float32Array(Math.floor((n - 1) / step));
  for (let i = 0; i < out.length; i++) {
    const x = i * step;
    const k = Math.floor(x);
    out[i] = pcm[k] + (pcm[k + 1] - pcm[k]) * (x - k);
  }
  return out;
}

module.exports = { readWav16k };
