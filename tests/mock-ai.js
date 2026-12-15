// Stand-ins for the Claude API and Ollama, so the assistant can be tested without keys or network.
const http = require('http');

/** Start a server that answers each request with the next scripted reply and records what it got. */
function mockServer(script) {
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
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    resolve({ url: `http://127.0.0.1:${server.address().port}`, requests, close: () => new Promise((r) => server.close(r)) });
  }));
}

/** An Anthropic Messages API streaming reply: text and/or tool calls. */
function claudeReply(blocks, stopReason) {
  return (res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'request-id': 'req_test' });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
    send('message_start', { message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 1 } } });
    blocks.forEach((b, index) => {
      if (b.text !== undefined) {
        send('content_block_start', { index, content_block: { type: 'text', text: '' } });
        send('content_block_delta', { index, delta: { type: 'text_delta', text: b.text } });
      } else {
        send('content_block_start', { index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
        send('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      }
      send('content_block_stop', { index });
    });
    send('message_delta', { delta: { stop_reason: stopReason || (blocks.some((b) => b.name) ? 'tool_use' : 'end_turn'), stop_sequence: null }, usage: { output_tokens: 20 } });
    send('message_stop', {});
    res.end();
  };
}

function claudeError(status, type, message) {
  return (res) => {
    res.writeHead(status, { 'content-type': 'application/json', 'request-id': 'req_err' });
    res.end(JSON.stringify({ type: 'error', error: { type, message } }));
  };
}

function ollamaReply(message) {
  return (res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ model: 'llama3.2', message: { role: 'assistant', content: '', ...message }, done: true }));
  };
}

module.exports = { mockServer, claudeReply, claudeError, ollamaReply };
