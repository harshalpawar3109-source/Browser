const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');

/** Launch Aura with an isolated, throw-away profile. Reuse `profileDir` to test persistence. */
async function launch({ profileDir, args: extraArgs = [], env = {} } = {}) {
  const userData = profileDir || fs.mkdtempSync(path.join(os.tmpdir(), 'aura-test-'));
  const args = [ROOT];
  // Containers/CI often run as root, where Chromium refuses to start sandboxed.
  if (process.getuid && process.getuid() === 0) args.push('--no-sandbox');
  args.push(...extraArgs);
  // No real AI key leaks into tests from the developer's shell.
  const app = await electron.launch({ args, env: { ...process.env, ANTHROPIC_API_KEY: '', AURA_USER_DATA: userData, ...env } });
  const page = await app.firstWindow();
  await page.waitForFunction(() => window.__aura && window.__aura.theme());
  return { app, page, userData };
}

const html = (body, title = 'Test page') =>
  `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><title>${title}</title><body>${body}</body>`)}`;

module.exports = { launch, html };
