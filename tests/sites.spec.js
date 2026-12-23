// Per-site permissions: the stored rules (unit), the Allow/Block prompt a real page triggers, saved answers
// that stick across restarts, and the list in Settings where each site can be changed or removed.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');
const sites = require('../src/main/sites');

const go = async (page, url) => {
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'harx-sites-'));

/** A page that asks for a permission when the test calls window.ask(); the result lands in document.title. */
async function serve() {
  const server = http.createServer((_req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`<title>ready</title><script>
      window.ask = async (kind) => {
        try {
          if (kind === 'notifications') document.title = 'n:' + (await Notification.requestPermission());
          else if (kind === 'location') navigator.geolocation.getCurrentPosition(() => { document.title = 'l:granted'; }, (e) => { document.title = 'l:' + (e.code === 1 ? 'denied' : 'error' + e.code); });
        } catch (e) { document.title = 'x:' + e.message; }
      };
      window.check = () => Notification.permission;
    </script>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/`, origin: `http://127.0.0.1:${server.address().port}` };
}
const pageTitle = (app) => app.evaluate(({ BrowserWindow, webContents }) => webContents.getAllWebContents().filter((w) => w.getType() === 'webview').map((w) => w.getTitle()).at(-1));
const runInPage = (app, code) => app.evaluate(({ webContents }, c) => webContents.getAllWebContents().filter((w) => w.getType() === 'webview').at(-1).executeJavaScript(c), code);

test.describe('site rules (unit)', () => {
  test('origins are normalised and only web origins are stored', () => {
    expect(sites.originOf('https://Example.com:443/a?b#c')).toBe('https://example.com');
    expect(sites.originOf('http://localhost:3000/x')).toBe('http://localhost:3000');
    for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'aura://newtab', 'data:text/html,x', 'not a url', '', null, undefined]) {
      expect(sites.originOf(bad)).toBeNull();
    }
  });

  test('allow, block and back to ask; rules are per site and per kind', () => {
    sites.init(tmp());
    expect(sites.get('https://a.com/', 'camera')).toBeNull();
    expect(sites.set('https://a.com/page', 'camera', 'allow')).toBe(true);
    expect(sites.get('https://a.com/other', 'camera')).toBe('allow'); // same origin, any path
    expect(sites.get('https://a.com/', 'microphone')).toBeNull(); // other kind unaffected
    expect(sites.get('https://b.com/', 'camera')).toBeNull(); // other site unaffected
    expect(sites.get('http://a.com/', 'camera')).toBeNull(); // http and https are different origins
    sites.set('https://a.com/', 'camera', 'block');
    expect(sites.get('https://a.com/', 'camera')).toBe('block');
    sites.set('https://a.com/', 'camera', 'ask');
    expect(sites.list()).toEqual([]); // an empty site disappears from the list
  });

  test('invalid requests are refused and change nothing', () => {
    sites.init(tmp());
    expect(sites.set('file:///x', 'camera', 'allow')).toBe(false);
    expect(sites.set('https://a.com', 'usb', 'allow')).toBe(false);
    expect(sites.set('https://a.com', '__proto__', 'allow')).toBe(false);
    expect(sites.set('https://a.com', 'camera', 'yes please')).toBe(true); // not allow/block, so it means "ask": no rule
    expect(sites.list()).toEqual([]);
  });

  test('the list is capped at 500 sites (boundary)', () => {
    sites.init(tmp());
    for (let i = 0; i < sites.MAX_SITES; i++) expect(sites.set(`https://s${i}.example`, 'camera', 'allow')).toBe(true);
    expect(sites.set('https://one-too-many.example', 'camera', 'allow')).toBe(false);
    expect(sites.set('https://s0.example', 'microphone', 'allow')).toBe(true); // an existing site can still change
    expect(sites.list()).toHaveLength(sites.MAX_SITES);
  });

  test('a damaged or hand-edited file is cleaned, not trusted', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'site-permissions.json'), '{ nope');
    sites.init(dir);
    expect(sites.list()).toEqual([]);
    fs.writeFileSync(path.join(dir, 'site-permissions.json'), JSON.stringify({
      'https://ok.com': { camera: 'allow', usb: 'allow', location: 'maybe' },
      'https://ok.com/with-path': { camera: 'allow' },
      'file:///x': { camera: 'allow' },
      'https://empty.com': {},
      'https://arr.com': [1],
    }));
    sites.init(dir);
    expect(sites.list()).toEqual([{ origin: 'https://ok.com', camera: 'allow' }]);
  });

  test('which permissions are managed: notifications, location, camera and microphone', () => {
    expect(sites.kindsFor('notifications')).toEqual(['notifications']);
    expect(sites.kindsFor('geolocation')).toEqual(['location']);
    expect(sites.kindsFor('media', { mediaTypes: ['video'] })).toEqual(['camera']);
    expect(sites.kindsFor('media', { mediaTypes: ['audio', 'video'] })).toEqual(['camera', 'microphone']);
    expect(sites.kindsFor('media', { mediaTypes: [] })).toBeNull();
    expect(sites.kindsFor('midi')).toBeNull();
    expect(sites.kindsFor('openExternal')).toBeNull();
  });
});

test.describe('prompt and saved answers', () => {
  test('a site that asks gets a prompt; Allow grants it and remembers; the page then sees "granted"', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await go(page, s.url);
      await expect.poll(() => pageTitle(app)).toBe('ready');
      await runInPage(app, "void window.ask('notifications')");
      await expect(page.getByTestId('perm-bar')).toBeVisible();
      await expect(page.getByTestId('perm-text')).toContainText('wants to show notifications');
      await expect(page.getByTestId('perm-text')).toContainText('127.0.0.1');
      await page.getByTestId('perm-allow').click();
      await expect(page.getByTestId('perm-bar')).toBeHidden();
      await expect.poll(() => pageTitle(app)).toBe('n:granted');
      expect(await runInPage(app, 'window.check()')).toBe('granted');
      expect(await page.evaluate(() => window.aura.sites.list())).toEqual([{ origin: s.origin, notifications: 'allow' }]);
      await app.close();
    } finally { s.server.close(); }
  });

  test('Block denies and remembers without asking again, across a restart', async () => {
    const s = await serve();
    try {
      const first = await launch();
      await go(first.page, s.url);
      await expect.poll(() => pageTitle(first.app)).toBe('ready');
      await runInPage(first.app, "void window.ask('location')");
      await expect(first.page.getByTestId('perm-text')).toContainText('wants to know your location');
      await first.page.getByTestId('perm-block').click();
      await expect.poll(() => pageTitle(first.app)).toBe('l:denied');
      await first.app.close();

      const again = await launch({ profileDir: first.userData });
      await go(again.page, s.url);
      await expect.poll(() => pageTitle(again.app)).toBe('ready');
      await runInPage(again.app, "void window.ask('location')");
      await expect.poll(() => pageTitle(again.app)).toBe('l:denied');
      await expect(again.page.getByTestId('perm-bar')).toBeHidden(); // no second prompt
      await again.app.close();
    } finally { s.server.close(); }
  });

  test('"Not now" denies this time but leaves the site on "ask"', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await go(page, s.url);
      await expect.poll(() => pageTitle(app)).toBe('ready');
      await runInPage(app, "void window.ask('notifications')");
      await page.getByTestId('perm-dismiss').click();
      await expect.poll(() => pageTitle(app)).toMatch(/^n:(denied|default)$/);
      expect(await page.evaluate(() => window.aura.sites.list())).toEqual([]);
      await runInPage(app, "void window.ask('notifications')");
      await expect(page.getByTestId('perm-bar')).toBeVisible(); // asks again
      await app.close();
    } finally { s.server.close(); }
  });

  test('"Block all" for notifications denies silently, but a site you allowed still works', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await page.evaluate(() => window.aura.privacy.set({ notifications: 'block' }));
      await go(page, s.url);
      await expect.poll(() => pageTitle(app)).toBe('ready');
      await runInPage(app, "void window.ask('notifications')");
      await expect.poll(() => pageTitle(app)).toMatch(/^n:(denied|default)$/);
      await expect(page.getByTestId('perm-bar')).toBeHidden();
      await page.evaluate((o) => window.aura.sites.set(o, 'notifications', 'allow'), s.origin);
      await runInPage(app, "void window.ask('notifications')");
      await expect.poll(() => pageTitle(app)).toBe('n:granted');
      await app.close();
    } finally { s.server.close(); }
  });

  test('the page cannot answer for you or write rules; only the browser window can', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await go(page, s.url);
      await expect.poll(() => pageTitle(app)).toBe('ready');
      expect(await runInPage(app, 'typeof window.aura')).toBe('undefined'); // the bridge is not in web pages
      expect(await page.evaluate(() => window.aura.sites.set('file:///x', 'camera', 'allow'))).toBe(false);
      expect(await page.evaluate(() => window.aura.sites.set('https://x.com', 'usb', 'allow'))).toBe(false);
      await page.evaluate(() => window.aura.sites.answer(99999, 'allow')); // an unknown question id does nothing
      expect(await page.evaluate(() => window.aura.sites.list())).toEqual([]);
      await app.close();
    } finally { s.server.close(); }
  });
});

test.describe('site list in Settings', () => {
  test('lists saved sites, changes one kind, removes a site, resets all', async () => {
    const { app, page } = await launch();
    await page.evaluate(async () => {
      await window.aura.sites.set('https://a.example', 'camera', 'allow');
      await window.aura.sites.set('https://a.example', 'notifications', 'block');
      await window.aura.sites.set('https://b.example', 'microphone', 'allow');
    });
    await page.evaluate(() => window.__aura.settingsPage.open('sites'));
    await expect(page.getByTestId('site-https://a.example')).toBeVisible();
    await expect(page.getByTestId('site-https://a.example-camera')).toHaveValue('allow');
    await expect(page.getByTestId('site-https://a.example-notifications')).toHaveValue('block');
    await expect(page.getByTestId('site-https://a.example-location')).toHaveValue('ask');

    await page.getByTestId('site-https://a.example-camera').selectOption('block');
    await expect.poll(() => page.evaluate(() => window.aura.sites.list().then((l) => l.find((x) => x.origin === 'https://a.example').camera))).toBe('block');

    await page.getByTestId('site-https://b.example-remove').click();
    await expect(page.getByTestId('site-https://b.example')).toHaveCount(0);

    page.once('dialog', (d) => d.accept());
    await page.getByTestId('site-clear-all').click();
    await expect(page.getByTestId('site-empty')).toBeVisible();
    expect(await page.evaluate(() => window.aura.sites.list())).toEqual([]);
    await app.close();
  });

  test('search finds the site permissions row by "camera" or "location"', async () => {
    const { app, page } = await launch();
    await page.evaluate(() => window.__aura.settingsPage.open());
    await page.getByTestId('spage-search').fill('camera');
    await expect(page.getByTestId('spage-row-sitelist')).toBeVisible();
    await page.getByTestId('spage-search').fill('location');
    await expect(page.getByTestId('spage-row-sitelist')).toBeVisible();
    await app.close();
  });
});
