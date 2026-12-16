// Stand-ins so the assistant can be tested offline: an Ollama server, and a model-file server shaped like
// Hugging Face's /<repo>/resolve/<rev>/<file> downloads (with Range support), plus a matching test catalog.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));

/** Start a server that answers each request with the next scripted reply and records what it got. */
async function mockServer(script) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let json = null;
      try { json = JSON.parse(body); } catch { /* not json */ }
      requests.push({ method: req.method, url: req.url, headers: req.headers, body: json });
      const step = script[Math.min(requests.length - 1, script.length - 1)];
      step(res, json);
    });
  });
  const url = await listen(server);
  return { url, requests, close: () => new Promise((r) => server.close(r)) };
}

function ollamaReply(message) {
  return (res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ model: 'qwen3.5:4b', message: { role: 'assistant', content: '', ...message }, done: true }));
  };
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const bytes = (n, seed) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 31 + seed) & 0xff; return b; };

/**
 * Fake "brains" served locally:
 *   tiny      small, downloads at once
 *   small     4 MB, sent slowly in pieces (so it can be paused and resumed)
 *   balanced  the server sends different bytes than the catalog's checksum (a tampered file)
 *   large     claims to be 50 TB (never enough disk space)
 * Returns env for Harx plus the catalog, the requests seen and the file contents.
 */
async function modelServer({ slowMs = 40 } = {}) {
  const files = { tiny: bytes(300 * 1024, 1), small: bytes(4 * 1024 * 1024, 2), balanced: bytes(200 * 1024, 3) };
  const served = { ...files, balanced: Buffer.concat([files.balanced.subarray(0, 1000), Buffer.from('tampered'), files.balanced.subarray(1008)]) };
  const entry = (id, name, size, sha, ramGb) => ({
    name, base: `Test ${name}`, ramGb, note: `A ${name.toLowerCase()} test brain.`,
    repo: `aura-test/${id}`, rev: '0123456789abcdef0123456789abcdef01234567', file: `${id}.gguf`, size, sha256: sha,
  });
  const catalog = {
    tiny: entry('tiny', 'Tiny', files.tiny.length, sha256(files.tiny), 4),
    small: entry('small', 'Small', files.small.length, sha256(files.small), 8),
    balanced: entry('balanced', 'Balanced', files.balanced.length, sha256(files.balanced), 16),
    large: entry('large', 'Large', 50 * 1024 ** 4, '0'.repeat(64), 24),
  };
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ url: req.url, range: req.headers.range || null });
    const m = /^\/aura-test\/(\w+)\/resolve\/([0-9a-f]{40})\/(\w+)\.gguf$/.exec(req.url);
    const id = m && m[1] === m[3] ? m[1] : null;
    if (!id || !served[id]) { res.writeHead(404); res.end('not found'); return; }
    const body = served[id];
    let start = 0;
    const r = /^bytes=(\d+)-$/.exec(req.headers.range || '');
    if (r) start = Number(r[1]);
    res.writeHead(r ? 206 : 200, { 'content-type': 'application/octet-stream', 'content-length': body.length - start, ...(r ? { 'content-range': `bytes ${start}-${body.length - 1}/${body.length}` } : {}) });
    if (id !== 'small') { res.end(body.subarray(start)); return; }
    // Slow: 64 KB at a time.
    let pos = start;
    const pump = () => {
      if (res.destroyed) return;
      if (pos >= body.length) { res.end(); return; }
      res.write(body.subarray(pos, pos + 64 * 1024));
      pos += 64 * 1024;
      setTimeout(pump, slowMs);
    };
    req.on('close', () => { pos = Infinity; });
    pump();
  });
  const url = await listen(server);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-brain-'));
  const catalogFile = path.join(dir, 'catalog.json');
  fs.writeFileSync(catalogFile, JSON.stringify(catalog));
  const modelsDir = path.join(dir, 'models');
  return {
    url, requests, catalog, files, modelsDir,
    env: { AURA_TEST_HF_URL: url, AURA_TEST_LLM_CATALOG: catalogFile, AURA_TEST_LLM_DIR: modelsDir },
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}

/** Env for a brain that is already "downloaded" (a file of the right size), for the scripted test engine. */
function readyBrainEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-brain-'));
  const catalog = { tiny: { name: 'Tiny', base: 'Test Tiny', ramGb: 4, note: 'Test.', repo: 'aura-test/tiny', rev: '0'.repeat(40), file: 'tiny.gguf', size: 1024, sha256: '0'.repeat(64) } };
  fs.mkdirSync(path.join(dir, 'models'));
  fs.writeFileSync(path.join(dir, 'models', 'tiny.gguf'), Buffer.alloc(1024));
  fs.writeFileSync(path.join(dir, 'catalog.json'), JSON.stringify(catalog));
  return { AURA_TEST_FAKE_LLM: '1', AURA_TEST_LLM_CATALOG: path.join(dir, 'catalog.json'), AURA_TEST_LLM_DIR: path.join(dir, 'models') };
}

module.exports = { mockServer, ollamaReply, modelServer, readyBrainEnv, sha256 };
