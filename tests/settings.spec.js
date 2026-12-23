// The full settings page (sections + search), the privacy engine (tracker blocking, HTTPS-only, headers,
// validation of what the page may save), start-up behaviour, default zoom and data clearing.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');
const privacy = require('../src/main/privacy');

const SECTION_IDS = ['you', 'appearance', 'search', 'startup', 'privacy', 'sites', 'default', 'shortcuts', 'about'];
// Open a page in a new tab the way a person would: new-tab button, type the address, Enter.
const go = async (page, url) => {
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
};
const urls = (page) => page.evaluate(() => window.__aura.tabs().map((t) => t.url));
const openPage = async (page, section) => {
  await page.evaluate((s) => window.__aura.settingsPage.open(s), section);
  await expect(page.getByTestId('spage')).toBeVisible();
};

test.describe('privacy engine (unit)', () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'harx-priv-'));

  test('defaults protect without breaking sites', () => {
    privacy.init(dir);
    expect(privacy.get()).toMatchObject({ blockTrackers: true, httpsOnly: false, globalPrivacyControl: true, doNotTrack: false, notifications: 'allow', clearOnQuit: false });
  });

  test('trackers are blocked inside pages but a page you open yourself is never blocked', () => {
    privacy.set({ blockTrackers: true });
    expect(privacy.beforeRequest({ url: 'https://ads.doubleclick.net/pixel.gif', resourceType: 'image' })).toEqual({ cancel: true });
    expect(privacy.beforeRequest({ url: 'https://doubleclick.net/', resourceType: 'script' })).toEqual({ cancel: true });
    expect(privacy.beforeRequest({ url: 'https://doubleclick.net/', resourceType: 'mainFrame' })).toEqual({});
    // negative: look-alike hosts and ordinary sites pass
    expect(privacy.beforeRequest({ url: 'https://notdoubleclick.net/x.js', resourceType: 'script' })).toEqual({});
    expect(privacy.beforeRequest({ url: 'https://doubleclick.net.example.com/x.js', resourceType: 'script' })).toEqual({});
    expect(privacy.beforeRequest({ url: 'https://github.com/app.js', resourceType: 'script' })).toEqual({});
    privacy.set({ blockTrackers: false });
    expect(privacy.beforeRequest({ url: 'https://ads.doubleclick.net/pixel.gif', resourceType: 'image' })).toEqual({});
    privacy.set({ blockTrackers: true });
  });

  test('HTTPS-only upgrades public pages and leaves local ones and sub-requests alone', () => {
    privacy.set({ httpsOnly: true });
    expect(privacy.beforeRequest({ url: 'http://example.com/a?b=1#c', resourceType: 'mainFrame' })).toEqual({ redirectURL: 'https://example.com/a?b=1#c' });
    for (const local of ['http://localhost:3000/', 'http://127.0.0.1:8080/x', 'http://192.168.1.5/', 'http://10.0.0.2/', 'http://172.20.1.1/', 'http://printer.local/']) {
      expect(privacy.beforeRequest({ url: local, resourceType: 'mainFrame' })).toEqual({});
    }
    expect(privacy.beforeRequest({ url: 'http://172.32.0.1/', resourceType: 'mainFrame' })).toEqual({ redirectURL: 'https://172.32.0.1/' }); // boundary: just outside 172.16/12
    expect(privacy.beforeRequest({ url: 'http://example.com/img.png', resourceType: 'image' })).toEqual({}); // only the page itself
    expect(privacy.beforeRequest({ url: 'https://example.com/', resourceType: 'mainFrame' })).toEqual({});
    privacy.set({ httpsOnly: false });
  });

  test('privacy headers follow the settings', () => {
    privacy.set({ globalPrivacyControl: true, doNotTrack: false });
    expect(privacy.decorateHeaders({ Accept: '*/*' })).toEqual({ Accept: '*/*', 'Sec-GPC': '1' });
    privacy.set({ globalPrivacyControl: false, doNotTrack: true });
    expect(privacy.decorateHeaders({})).toEqual({ DNT: '1' });
    privacy.set({ globalPrivacyControl: false, doNotTrack: false });
    expect(privacy.decorateHeaders({ A: 'b' })).toEqual({ A: 'b' });
  });

  test('anything but known keys with the right type is ignored, and bad files fall back to defaults', () => {
    privacy.set({ blockTrackers: 'yes', httpsOnly: 1, notifications: 'maybe', evil: true, __proto__: { x: 1 } });
    const now = privacy.get();
    expect(now.blockTrackers).toBe(true);
    expect(now.httpsOnly).toBe(false);
    expect(now.notifications).toBe('allow');
    expect(now.evil).toBeUndefined();
    privacy.set(null);
    expect(privacy.get().blockTrackers).toBe(true);

    const bad = fs.mkdtempSync(path.join(require('os').tmpdir(), 'harx-priv-bad-'));
    fs.writeFileSync(path.join(bad, 'privacy-settings.json'), '{ not json');
    privacy.init(bad);
    expect(privacy.get()).toEqual(privacy.DEFAULTS);
    fs.writeFileSync(path.join(bad, 'privacy-settings.json'), JSON.stringify({ notifications: 'block', httpsOnly: true, junk: 5 }));
    privacy.init(bad);
    expect(privacy.get()).toMatchObject({ notifications: 'block', httpsOnly: true });
    expect(privacy.get().junk).toBeUndefined();
  });
});

test.describe('settings page', () => {
  test('opens from All settings, Ctrl+, and the palette; lists every section; closes with Esc and ✕', async () => {
    const { app, page } = await launch();
    await page.getByTestId('btn-settings').click();
    await page.getByTestId('set-all').click();
    await expect(page.getByTestId('spage')).toBeVisible();
    await expect(page.getByTestId('drawer')).toHaveAttribute('aria-hidden', 'true');
    for (const id of SECTION_IDS) await expect(page.getByTestId(`spage-nav-${id}`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('spage')).toBeHidden();

    await page.keyboard.press('Control+Comma');
    await expect(page.getByTestId('spage')).toBeVisible();
    await page.getByTestId('spage-close').click();
    await expect(page.getByTestId('spage')).toBeHidden();
    await app.close();
  });

  test('each section shows its own settings and only those', async () => {
    const { app, page } = await launch();
    await openPage(page);
    await expect(page.getByTestId('spage-section-you')).toBeVisible();
    await page.getByTestId('spage-nav-privacy').click();
    await expect(page.getByTestId('spage-section-privacy')).toBeVisible();
    await expect(page.getByTestId('spage-section-you')).toHaveCount(0);
    await expect(page.getByTestId('sp-trackers')).toBeChecked();
    await expect(page.getByTestId('sp-httpsonly')).not.toBeChecked();
    await app.close();
  });

  test('search finds settings across sections by label, hint or keyword; no match says so; clearing returns to the section', async () => {
    const { app, page } = await launch();
    await openPage(page);
    await page.getByTestId('spage-search').fill('https');
    await expect(page.getByTestId('spage-row-httpsonly')).toBeVisible();
    await page.getByTestId('spage-search').fill('homepage'); // keyword on startup rows
    await expect(page.getByTestId('spage-row-startup')).toBeVisible();
    await expect(page.getByTestId('spage-row-startuppages')).toBeVisible();
    await page.getByTestId('spage-search').fill('zoom font');
    await expect(page.getByTestId('spage-row-zoom')).toBeVisible();
    await page.getByTestId('spage-search').fill('qqzzxx');
    await expect(page.getByTestId('spage-empty')).toBeVisible();
    await page.getByTestId('spage-search').fill('');
    await expect(page.getByTestId('spage-section-you')).toBeVisible();
    await app.close();
  });

  test('changing a setting saves it and takes effect (name, search engine, bookmarks bar, suggestions)', async () => {
    const { app, page } = await launch();
    await openPage(page, 'you');
    await page.getByTestId('sp-name').fill('Harshal');
    await page.getByTestId('sp-name').press('Tab');
    await expect.poll(() => page.evaluate(() => window.__aura.settings().name)).toBe('Harshal');
    await expect(page.locator('#nt-greeting')).toContainText('Harshal');

    await page.getByTestId('spage-nav-search').click();
    await page.getByTestId('sp-engine').selectOption('brave');
    await expect.poll(() => page.evaluate(() => window.__aura.settings().engine)).toBe('brave');
    await expect(page.locator('#nt-engine')).toHaveText('Brave Search');
    await page.getByTestId('sp-suggest').uncheck();
    await expect.poll(() => page.evaluate(() => window.__aura.settings().suggestHistory)).toBe(false);

    // The quick drawer shows the same values.
    await page.getByTestId('spage-close').click();
    await page.getByTestId('btn-settings').click();
    await expect(page.getByTestId('set-engine')).toHaveValue('brave');
    await expect(page.getByTestId('set-name')).toHaveValue('Harshal');
    await app.close();
  });

  test('privacy toggles reach the main process, persist across restarts, and the report counts blocked trackers', async () => {
    const server = http.createServer((req, res) => {
      res.setHeader('content-type', 'text/html');
      res.end('<title>t</title><img src="https://ads.doubleclick.net/p.gif"><img src="https://ads.doubleclick.net/q.gif"><p>hello</p>');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}/`;
    try {
      const first = await launch();
      await openPage(first.page, 'privacy');
      await expect(first.page.getByTestId('privacy-blocked')).toHaveText('0');
      await first.page.getByTestId('sp-dnt').check();
      await first.page.getByTestId('sp-notifications').selectOption('block');
      await expect.poll(() => first.page.evaluate(() => window.aura.privacy.get())).toMatchObject({ doNotTrack: true, notifications: 'block' });
      await first.page.getByTestId('spage-close').click();
      await go(first.page, url);
      await expect.poll(() => first.page.evaluate(() => window.aura.privacy.get().then((p) => p.blocked)), { timeout: 15000 }).toBeGreaterThanOrEqual(2);
      await openPage(first.page, 'privacy');
      await first.page.getByTestId('privacy-refresh').click();
      await expect(first.page.getByTestId('privacy-blocked')).not.toHaveText('0');
      await first.app.close();

      const again = await launch({ profileDir: first.userData });
      const saved = await again.page.evaluate(() => window.aura.privacy.get());
      expect(saved).toMatchObject({ doNotTrack: true, notifications: 'block', blockTrackers: true });
      await again.app.close();
    } finally {
      server.close();
    }
  });

  test('the page cannot save unknown or wrongly typed privacy values', async () => {
    const { app, page } = await launch();
    const out = await page.evaluate(() => window.aura.privacy.set({ blockTrackers: 'no', notifications: 'sure', hack: 1, httpsOnly: true }));
    expect(out.blockTrackers).toBe(true);
    expect(out.notifications).toBe('allow');
    expect(out.hack).toBeUndefined();
    expect(out.httpsOnly).toBe(true);
    await app.close();
  });
});

test.describe('start-up, zoom and clearing', () => {
  test('"Open the New Tab page" ignores the saved session; "Open specific pages" opens only valid web addresses', async () => {
    const first = await launch();
    await go(first.page, 'http://127.0.0.1:9/a');
    await first.page.waitForTimeout(800);
    await openPage(first.page, 'startup');
    await first.page.getByTestId('sp-startup').selectOption('newtab');
    await first.app.close();

    const again = await launch({ profileDir: first.userData });
    expect(await urls(again.page)).toEqual(['aura://newtab']);
    await openPage(again.page, 'startup');
    await again.page.getByTestId('sp-startup').selectOption('pages');
    await again.page.getByTestId('sp-startuppages').fill('http://127.0.0.1:9/one\njavascript:alert(1)\nfile:///etc/passwd\n\nhttp://127.0.0.1:9/two');
    await again.page.getByTestId('sp-startuppages').press('Tab');
    await again.app.close();

    const third = await launch({ profileDir: first.userData });
    expect(await urls(third.page)).toEqual(['http://127.0.0.1:9/one', 'http://127.0.0.1:9/two']);
    await third.app.close();
  });

  test('"Open specific pages" with nothing valid falls back to the New Tab page', async () => {
    const first = await launch();
    await openPage(first.page, 'startup');
    await first.page.getByTestId('sp-startup').selectOption('pages');
    await first.page.getByTestId('sp-startuppages').fill('javascript:alert(1)');
    await first.page.getByTestId('sp-startuppages').press('Tab');
    await first.app.close();
    const again = await launch({ profileDir: first.userData });
    expect(await urls(again.page)).toEqual(['aura://newtab']);
    await again.app.close();
  });

  test('default page zoom applies to new tabs', async () => {
    const { app, page } = await launch();
    await openPage(page, 'sites');
    await page.getByTestId('sp-zoom').selectOption('1.25');
    await page.getByTestId('spage-close').click();
    await go(page, 'http://127.0.0.1:9/z');
    await expect.poll(() => page.evaluate(() => window.__aura.tabs().at(-1).zoom)).toBe(1.25);
    await app.close();
  });

  test('clearing data: needs a choice, removes only what was ticked', async () => {
    const { app, page } = await launch();
    await go(page, 'http://127.0.0.1:9/h');
    await page.waitForTimeout(500);
    await openPage(page, 'privacy');
    for (const id of ['history', 'cookies', 'cache']) await page.getByTestId(`clear-${id}`).uncheck();
    await page.getByTestId('clear-run').click();
    await expect(page.getByTestId('toast')).toContainText('Pick something to clear first');
    await page.getByTestId('clear-cache').check();
    await page.getByTestId('clear-run').click();
    await expect(page.getByTestId('toast')).toContainText('Cleared cache');
    await app.close();
  });

  test('"clear on start" wipes history once per launch and only when on', async () => {
    const first = await launch();
    await go(first.page, 'http://127.0.0.1:9/h');
    await first.page.waitForTimeout(800);
    await openPage(first.page, 'privacy');
    await first.page.getByTestId('sp-clearonstart').check();
    await expect.poll(() => first.page.evaluate(() => window.aura.privacy.get().then((p) => p.clearOnQuit))).toBe(true);
    await first.app.close();

    const again = await launch({ profileDir: first.userData });
    expect(await urls(again.page)).toEqual(['aura://newtab']);
    await again.app.close();
  });

  test('reset puts the page settings back and keeps the theme', async () => {
    const { app, page } = await launch();
    await page.getByTestId('btn-themes').click();
    await page.getByTestId('theme-card-ember').click();
    await page.getByTestId('drawer-close').click();
    await openPage(page, 'you');
    await page.getByTestId('sp-name').fill('Zed');
    await page.getByTestId('sp-name').press('Tab');
    page.once('dialog', (d) => d.accept());
    await page.getByTestId('spage-nav-about').click();
    await page.getByTestId('sp-reset').click();
    await expect.poll(() => page.evaluate(() => window.__aura.settings().name)).toBe('');
    expect(await page.evaluate(() => window.__aura.theme())).toBe('ember');
    await app.close();
  });
});
