// Private window: its own empty session, nothing written to disk, nothing shared with normal windows, and it forgets
// everything when it closes. A local server sets cookies, echoes them back, offers a download and asks for a permission.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');

async function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/set') { res.setHeader('set-cookie', `${url.searchParams.get('name')}=${url.searchParams.get('val')}; Path=/`); res.setHeader('content-type', 'text/plain'); res.end('set'); return; }
    if (url.pathname === '/who') { res.setHeader('content-type', 'text/plain'); res.end(`cookies:${req.headers.cookie || ''}`); return; }
    if (url.pathname === '/file') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="secret.bin"', 'content-length': 10 }); res.end('0123456789'); return; }
    res.setHeader('content-type', 'text/html');
    res.end(`<title>ask</title><script>window.ask = async () => { document.title = 'n:' + (await Notification.requestPermission()); };</script>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
const go = async (page, url) => {
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').press('Enter');
  await expect.poll(() => page.evaluate((u) => window.__aura.tabs().some((t) => t.url === u && !t.loading), url)).toBe(true);
};
const body = (page) => page.evaluate(() => document.querySelector('webview:not(.hidden)').executeJavaScript('document.body.innerText'));
const snapshot = (page) => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));

/** Open a private window the way a person does: Ctrl+Shift+N. */
async function openPrivate(app, page) {
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  const [priv] = await Promise.all([app.waitForEvent('window'), page.keyboard.press('Control+Shift+n')]);
  await priv.waitForFunction(() => window.__aura && window.__aura.theme() && window.__aura.tabs().length > 0);
  return priv;
}

test.describe('private window', () => {
  let s;
  test.beforeEach(async () => { s = await serve(); });
  test.afterEach(async () => { s.server.close(); });

  test('opens with Ctrl+Shift+N, marked as private, on an empty New Tab', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/who`); // the normal window has a page open
    const priv = await openPrivate(app, page);
    expect(await priv.evaluate(() => window.__aura.private)).toBe(true);
    expect(await page.evaluate(() => window.__aura.private)).toBe(false);
    await expect(priv.getByTestId('private-badge')).toBeVisible();
    await expect(page.getByTestId('private-badge')).toBeHidden();
    const t = await priv.evaluate(() => window.__aura.tabs());
    expect(t).toHaveLength(1); // not the other window's pages
    expect(t[0].url).toBe('aura://newtab');
    expect(await priv.evaluate(() => window.__aura.profile().partition)).toMatch(/^harx-private-[a-f0-9]{12}$/);
    await app.close();
  });

  test('cookies are not shared either way, and are gone when the private window closes', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/set?name=normal&val=1`);
    const priv = await openPrivate(app, page);
    await go(priv, `${s.base}/who`);
    expect(await body(priv)).not.toContain('normal=1'); // the normal login is not visible
    await go(priv, `${s.base}/set?name=secret&val=2`);
    await go(priv, `${s.base}/who`);
    expect(await body(priv)).toContain('secret=2');
    await go(page, `${s.base}/who`);
    const normal = await body(page);
    expect(normal).toContain('normal=1');
    expect(normal).not.toContain('secret=2'); // and the private one did not leak out

    await priv.close();
    const priv2 = await openPrivate(app, page);
    await go(priv2, `${s.base}/who`);
    expect(await body(priv2)).toBe('cookies:'); // a new private window starts empty
    await app.close();
  });

  test('nothing is written to disk: bookmarks, history, settings, session', async () => {
    const { app, page } = await launch();
    await page.waitForTimeout(500);
    const before = await snapshot(page);
    const priv = await openPrivate(app, page);
    await go(priv, `${s.base}/who`);
    await go(priv, `${s.base}/who?second`);
    await priv.keyboard.press('Control+d'); // bookmark
    await priv.evaluate(() => window.__aura.groups.create(window.__aura.tabs().at(-1).id, 'Hidden'));
    await priv.evaluate(() => window.__aura.settingsPage.open('appearance'));
    await priv.waitForTimeout(900); // saves are debounced
    expect(await snapshot(page)).toBe(before); // localStorage is shared by every window: it must not have changed
    expect(await priv.evaluate(() => window.__aura.tabs().length)).toBe(3);
    await app.close();
  });

  test('closing a private window leaves the next normal start exactly as before', async () => {
    const first = await launch();
    await go(first.page, `${s.base}/who?normal`);
    await first.page.waitForTimeout(700);
    const priv = await openPrivate(first.app, first.page);
    await go(priv, `${s.base}/who?private-only`);
    await priv.close();
    await first.app.close();
    const again = await launch({ profileDir: first.userData });
    const urls = (await again.page.evaluate(() => window.__aura.tabs())).map((t) => t.url);
    expect(urls.some((u) => u.includes('private-only'))).toBe(false);
    expect(urls.some((u) => u.includes('normal'))).toBe(true);
    await again.app.close();
  });

  test('a permission answered in a private window is used once and not remembered', async () => {
    const { app, page } = await launch();
    const priv = await openPrivate(app, page);
    await go(priv, `${s.base}/`);
    await priv.evaluate(() => document.querySelector('webview:not(.hidden)').executeJavaScript('void window.ask()'));
    await expect(priv.getByTestId('perm-bar')).toBeVisible();
    await priv.getByTestId('perm-allow').click();
    await expect.poll(() => priv.evaluate(() => document.querySelector('webview:not(.hidden)').executeJavaScript('document.title'))).toBe('n:granted');
    expect(await page.evaluate(() => window.aura.sites.list())).toEqual([]); // no rule was saved
    await app.close();
  });

  test('a private download is not listed in normal windows or saved to the history file', async () => {
    const { app, page, userData } = await launch();
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'harx-priv-dl-'));
    await page.evaluate((f) => window.aura.downloads.setSettings({ folder: f }), folder);
    const priv = await openPrivate(app, page);
    await go(priv, `${s.base}/file`).catch(() => {}); // a download, not a page
    await expect.poll(() => priv.evaluate(() => window.aura.downloads.list().then((l) => l.length))).toBe(1);
    expect((await priv.evaluate(() => window.aura.downloads.list()))[0].state).toBe('completed');
    expect(await page.evaluate(() => window.aura.downloads.list())).toEqual([]);
    expect(fs.existsSync(path.join(folder, 'secret.bin'))).toBe(true); // the file itself is yours to keep
    const file = path.join(userData, 'downloads.json');
    const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
    expect(saved).toEqual([]);
    await app.close();
  });

  test('only the partition a private window was given is accepted; invented ones are refused', async () => {
    const { app, page } = await launch();
    const priv = await openPrivate(app, page);
    const own = await priv.evaluate(() => window.__aura.profile().partition);
    const result = await priv.evaluate(async (mine) => {
      const out = {};
      for (const [name, partition] of [['own', mine], ['invented', 'harx-private-ffffffffffff'], ['persist', 'persist:aura']]) {
        const wv = document.createElement('webview');
        wv.setAttribute('partition', partition);
        wv.src = 'data:text/html,hi';
        document.body.appendChild(wv);
        await new Promise((r) => setTimeout(r, 1500));
        try { wv.getWebContentsId(); out[name] = true; } catch { out[name] = false; }
        wv.remove();
      }
      return out;
    }, own);
    expect(result.own).toBe(true);
    expect(result.invented).toBe(false);
    expect(result.persist).toBe(true); // the normal profile partitions still attach, as before
    await app.close();
  });

  test('the palette and Settings offer it; clearing data in a private window never touches the normal profile', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/set?name=keep&val=9`);
    const priv = await openPrivate(app, page);
    await priv.evaluate(() => window.__aura.settingsPage.open('privacy'));
    await expect(priv.getByText('Open private window').first()).toBeVisible();
    await priv.evaluate(() => window.aura.clearBrowsingData(window.__aura.profile().partition));
    await go(page, `${s.base}/who`);
    expect(await body(page)).toContain('keep=9'); // the normal profile still has its cookie
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('private');
    await expect(page.getByText('New private window').first()).toBeVisible();
    await app.close();
  });
});
