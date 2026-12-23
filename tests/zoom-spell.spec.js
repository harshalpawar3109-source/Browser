// Zoom remembered per site, and the spell-check setting.
const http = require('http');
const { test, expect } = require('@playwright/test');
const { launch, settled } = require('./helpers');
const Z = require('../src/renderer/zoom');

test.describe('zoom helpers (unit)', () => {
  test('sites are web origins only, and junk is dropped', () => {
    expect(Z.siteOf('https://a.com/x?y')).toBe('https://a.com');
    for (const bad of ['file:///x', 'data:text/html,x', 'aura://newtab', '', null]) expect(Z.siteOf(bad)).toBeNull();
    expect(Z.clean({ 'https://a.com': 1.5, 'https://b.com/path': 2, 'https://c.com': 99, 'https://d.com': '2', junk: 1 })).toEqual({ 'https://a.com': 1.5 });
    for (const bad of [null, 5, 'x', []]) expect(Z.clean(bad)).toEqual({});
  });
  test('the default is not stored; level limits 0.25 and 5; the oldest site goes at 501', () => {
    let m = Z.remember({}, 'https://a.com/', 1.5, 1);
    expect(Z.levelFor(m, 'https://a.com/other', 1)).toBe(1.5);
    expect(Z.levelFor(m, 'https://b.com', 1.25)).toBe(1.25);
    expect(Z.remember(m, 'https://a.com', 1, 1)).toEqual({});
    expect(Z.remember({}, 'https://a.com', 0.25, 1)['https://a.com']).toBe(0.25);
    expect(Z.remember({}, 'https://a.com', 5, 1)['https://a.com']).toBe(5);
    for (const z of [0.24, 5.01, NaN]) expect(Z.remember({}, 'https://a.com', z, 1)).toEqual({});
    m = {};
    for (let i = 0; i <= Z.MAX_SITES; i++) m = Z.remember(m, `https://s${i}.com`, 2, 1);
    expect(Object.keys(m)).toHaveLength(Z.MAX_SITES);
    expect(m['https://s0.com']).toBeUndefined();
  });
});

test.describe('in the browser', () => {
  let server;
  let a;
  let b;
  test.beforeAll(async () => {
    server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end('<title>z</title><p>zoom me</p><textarea></textarea>'); });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    a = `http://127.0.0.1:${server.address().port}`;
    b = `http://localhost:${server.address().port}`;
  });
  test.afterAll(() => server.close());

  const go = async (page, url) => {
    await page.getByTestId('address-bar').fill(url);
    await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
    await settled(page, url);
  };
  const zoomOf = (page) => page.evaluate(() => window.__aura.tabs().find((t) => t.active).zoom);
  const factor = (page) => page.evaluate(() => document.querySelector('webview:not(.hidden)').getZoomFactor());
  const press = async (page, key) => { await page.locator('body').click({ position: { x: 5, y: 5 } }); await page.keyboard.press(key); };

  test('a site keeps its zoom across visits and restarts; another site does not get it', async () => {
    let { app, page, userData } = await launch();
    await go(page, `${a}/one`);
    await press(page, 'Control+=');
    const level = await zoomOf(page);
    expect(level).toBeGreaterThan(1);
    await go(page, `${b}/two`);
    await expect.poll(() => factor(page)).toBe(1);
    await go(page, `${a}/three`);
    await expect.poll(async () => Math.round((await factor(page)) * 100)).toBe(Math.round(level * 100));
    await app.close();
    ({ app, page } = await launch({ profileDir: userData }));
    await page.getByTestId('btn-new-tab').click();
    await go(page, `${a}/four`);
    await expect.poll(() => zoomOf(page)).toBe(level);
    await page.evaluate(() => window.__aura.settingsPage.open('sites'));
    await expect(page.getByTestId('zoom-count')).toContainText('1 site');
    await page.getByTestId('zoom-forget').click();
    await expect(page.getByTestId('zoom-count')).toHaveText('No sites yet');
    expect(await zoomOf(page)).toBe(1);
    await app.close();
  });

  test('a second tab on the same site follows; reset forgets the site', async () => {
    const { app, page } = await launch();
    await go(page, `${a}/one`);
    await page.getByTestId('btn-new-tab').click();
    await go(page, `${a}/two`);
    await press(page, 'Control+=');
    const both = await page.evaluate(() => window.__aura.tabs().map((t) => t.zoom));
    expect(both[0]).toBe(both[1]);
    expect(both[0]).toBeGreaterThan(1);
    await press(page, 'Control+0');
    expect(await page.evaluate(() => window.__aura.tabs().map((t) => t.zoom))).toEqual([1, 1]);
    await page.evaluate(() => window.__aura.settingsPage.open('sites'));
    await expect(page.getByTestId('zoom-count')).toHaveText('No sites yet');
    await app.close();
  });

  test('spell-check can be switched off, a language picked, and both survive a restart', async () => {
    let { app, page, userData } = await launch();
    const get = () => page.evaluate(() => window.aura.spell.get());
    expect((await get()).enabled).toBe(true);
    await page.evaluate(() => window.__aura.settingsPage.open('sites'));
    await page.getByTestId('sp-spell').click();
    await expect.poll(async () => (await get()).enabled).toBe(false);
    await page.getByTestId('sp-spell').click();
    await page.getByTestId('sp-spelllang').selectOption('en-GB');
    await expect.poll(async () => (await get()).language).toBe('en-GB');
    expect((await page.evaluate(() => window.aura.spell.set({ language: 'xx-NOPE' }))).language).toBe('en-GB');
    await app.close();
    ({ app, page } = await launch({ profileDir: userData }));
    expect(await get()).toMatchObject({ enabled: true, language: 'en-GB' });
    await app.close();
  });
});
