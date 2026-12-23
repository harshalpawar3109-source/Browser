const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');

/** Launch Harx with an isolated, throw-away profile. Reuse `profileDir` to test persistence. */
async function launch({ profileDir, args: extraArgs = [], env = {} } = {}) {
  const userData = profileDir || fs.mkdtempSync(path.join(os.tmpdir(), 'aura-test-'));
  const args = [ROOT];
  // Containers/CI often run as root, where Chromium refuses to start sandboxed.
  if (process.getuid && process.getuid() === 0) args.push('--no-sandbox');
  args.push(...extraArgs);
  const app = await electron.launch({ args, env: { ...process.env, AURA_USER_DATA: userData, ...env } });
  const page = await app.firstWindow();
  await page.waitForFunction(() => window.__aura && window.__aura.theme() && window.__aura.tabs().length > 0);
  return { app, page, userData };
}

const html = (body, title = 'Test page') =>
  `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><title>${title}</title><body>${body}</body>`)}`;

/** Wait until a tab shows `url` for real: the tab has stopped loading AND its page says it is that address and complete.
 *  (The tab alone reports the new address a moment before loading starts, which made tests race the page.) */
async function settled(page, url) {
  const { expect } = require('@playwright/test');
  await expect.poll(() => page.evaluate(async (u) => {
    for (const t of window.__aura.tabs()) {
      if (t.url !== u || t.loading) continue;
      const wv = document.querySelector(`[data-testid="webview-${t.id}"]`);
      try {
        if (await wv.executeJavaScript('location.href !== "about:blank" && document.readyState === "complete"')) return true;
      } catch { /* not attached yet */ }
    }
    return false;
  }, url)).toBe(true);
}

module.exports = { launch, html, settled };
