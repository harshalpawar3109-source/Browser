// Opening links from other apps (Harx as the default browser), one Harx per profile, and the data marker the
// Windows uninstaller looks for.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const electronPath = require('electron');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');

const ROOT = path.join(__dirname, '..');

function site() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><title>Link ${req.url}</title><p>hi</p>`);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) })));
}
const windows = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
const urls = (page) => page.evaluate(() => window.__aura.tabs().map((t) => t.url));

test('a link on the command line opens as the first tab; other things on it are ignored', async () => {
  const s = await site();
  const { app, page } = await launch({ args: ['javascript:alert(1)', 'file:///etc/passwd', `${s.url}/first`] });
  await expect.poll(() => urls(page)).toEqual([`${s.url}/first`]);
  await app.close();
  const plain = await launch({ args: ['file:///etc/passwd', '--some-flag'] });
  await expect.poll(async () => (await urls(plain.page)).length).toBe(1);
  expect((await urls(plain.page))[0]).not.toContain('passwd');
  await plain.app.close();
  await s.close();
});

test('a second launch hands its link to the running Harx and exits; without a link it opens a window', async () => {
  const s = await site();
  const { app, page, userData } = await launch();
  const env = { ...process.env, AURA_USER_DATA: userData };
  // No Chromium sandbox for this plain spawn: CI machines (Ubuntu 24.04) refuse it for a non-installed Electron.
  const second = (args) => new Promise((resolve) => {
    const child = spawn(electronPath, [ROOT, '--no-sandbox', ...args], { env, stdio: 'ignore' });
    const t = setTimeout(() => { child.kill(); resolve('still running'); }, 30000);
    child.on('exit', (code, signal) => { clearTimeout(t); resolve(code ?? `signal ${signal}`); });
  });
  expect(await second([`${s.url}/second`])).toBe(0);
  await expect.poll(() => urls(page)).toContain(`${s.url}/second`);
  expect(await windows(app)).toBe(1);
  expect(await second(['javascript:alert(1)'])).toBe(0); // not a web link: a new window, nothing loaded
  await expect.poll(() => windows(app)).toBe(2);
  expect(await urls(page)).not.toContain('javascript:alert(1)');
  // The data folder is marked as Harx's (the Windows uninstaller only offers to delete a marked folder).
  expect(fs.readFileSync(path.join(userData, '.harx-browser'), 'utf8')).toContain('Harx');
  await app.close();
  await s.close();
});

test('data from when the browser was called Aura moves to Harx once; a folder that is not ours is left alone', async () => {
  const os = require('os');
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'harx-xdg-'));
  fs.mkdirSync(path.join(config, 'Aura'));
  fs.writeFileSync(path.join(config, 'Aura', 'ai-settings.json'), JSON.stringify({ provider: 'ollama', ollamaModel: 'qwen3:8b' }));
  // XDG_CONFIG_HOME is where Electron keeps app data on Linux; no AURA_USER_DATA, so the real location is used.
  const { app, page } = await launch({ env: { AURA_USER_DATA: '', XDG_CONFIG_HOME: config } });
  expect(await app.evaluate(({ app: a }) => a.getPath('userData'))).toBe(path.join(config, 'Harx'));
  expect(fs.existsSync(path.join(config, 'Aura'))).toBe(false);
  expect(await page.evaluate(() => window.aura.ai.status())).toMatchObject({ provider: 'ollama', ollamaModel: 'qwen3:8b' });
  await app.close();

  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'harx-xdg-'));
  fs.mkdirSync(path.join(other, 'Aura'));
  fs.writeFileSync(path.join(other, 'Aura', 'some-other-app.json'), '{}');
  const second = await launch({ env: { AURA_USER_DATA: '', XDG_CONFIG_HOME: other } });
  expect(fs.existsSync(path.join(other, 'Aura', 'some-other-app.json'))).toBe(true);
  expect(fs.existsSync(path.join(other, 'Harx', 'some-other-app.json'))).toBe(false);
  await second.app.close();
});
