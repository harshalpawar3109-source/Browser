// Sync through a chosen folder: the merge rules and file format (unit), then two separate Harx computers sharing one
// folder. Checks that nothing is readable in the file, deletions travel, a wrong passphrase never overwrites, and
// private windows stay out.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');
const S = require('../src/main/sync');

const PASS = 'our sync passphrase';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'harx-sync-'));
const bm = (url, title = url) => ({ url, title });
const data = (bookmarks = [], settings = {}) => ({ bookmarks, quickLinks: [], settings, zooms: {} });
const urls = (d) => d.bookmarks.map((b) => b.url);

test.describe('merge and file (unit)', () => {
  const A = bm('https://a.com');
  const B = bm('https://b.com');

  test('first join combines lists, and the folder settings win', () => {
    const m = S.merge(null, data([A], { engine: 'duckduckgo', name: 'me' }), data([B], { engine: 'brave' }));
    expect(urls(m)).toEqual(['https://a.com', 'https://b.com']);
    expect(m.settings).toEqual({ engine: 'brave', name: 'me' });
  });

  test('a deletion travels in both directions; an edit beats no change', () => {
    const base = data([A, B]);
    expect(urls(S.merge(base, data([A, B]), data([A])))).toEqual(['https://a.com']); // deleted elsewhere
    expect(urls(S.merge(base, data([A]), data([A, B])))).toEqual(['https://a.com']); // deleted here
    expect(S.merge(base, data([A, B]), data([bm('https://a.com', 'new'), B])).bookmarks[0].title).toBe('new');
    expect(S.merge(base, data([bm('https://a.com', 'mine'), B]), data([bm('https://a.com', 'theirs'), B])).bookmarks[0].title).toBe('mine');
  });

  test('a missing file never deletes anything', () => {
    expect(urls(S.merge(data([A, B]), data([A, B]), null))).toEqual(['https://a.com', 'https://b.com']);
  });

  test('unsafe addresses and junk are dropped', () => {
    const d = S.clean({ bookmarks: [bm('javascript:alert(1)'), bm('data:text/html,x'), null, 5, { url: 7 }, A, A], settings: { ok: 1, bad: {}, list: [] }, zooms: 'x' });
    expect(urls(d)).toEqual(['https://a.com']);
    expect(d.settings).toEqual({ ok: 1 });
    expect(d.zooms).toEqual({});
  });

  test('the file is encrypted; wrong passphrase and tampering are refused; no file reads as null', async () => {
    const dir = tmp();
    expect(await S.readFile(dir, PASS)).toBeNull();
    await S.writeFile(dir, PASS, data([bm('https://secretbank.example', 'My bank')]));
    const file = path.join(dir, S.FILE_NAME);
    const text = fs.readFileSync(file, 'utf8');
    expect(text).not.toContain('secretbank');
    expect(text).not.toContain('My bank');
    expect((await S.readFile(dir, PASS)).bookmarks).toHaveLength(1);
    await expect(S.readFile(dir, 'wrong passphrase')).rejects.toThrow();
    const j = JSON.parse(text);
    const body = Buffer.from(j.data, 'base64');
    body[0] ^= 1;
    fs.writeFileSync(file, JSON.stringify({ ...j, data: body.toString('base64') }));
    await expect(S.readFile(dir, PASS)).rejects.toThrow();
  });
});

const openSync = (page) => page.evaluate(() => window.__aura.settingsPage.open('sync'));
const connect = async ({ app, page }, folder, passphrase = PASS) => {
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, folder);
  await openSync(page);
  await page.getByTestId('sync-choose').click();
  await page.getByTestId('sync-pass').fill(passphrase);
  await page.getByTestId('sync-connect').click();
};
const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(`aura:${k}`) || 'null'), key);
const bookmark = async (page, url) => {
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+d');
  await expect.poll(async () => ((await stored(page, 'bookmarks')) || []).some((b) => b.url === url)).toBe(true);
};
const sync = (page) => page.evaluate(() => window.AuraSync.now());
const marks = async (page) => ((await stored(page, 'bookmarks')) || []).map((b) => b.url);

test.describe('two computers', () => {
  const A = 'http://127.0.0.1:9/from-first';
  const B = 'http://127.0.0.1:9/from-second';

  test('bookmarks and settings meet in the folder, and a removal travels', async () => {
    const folder = tmp();
    const first = await launch();
    const second = await launch();
    await bookmark(first.page, A);
    await connect(first, folder);
    await expect(first.page.getByTestId('sync-last')).toContainText('Last synced');
    await first.page.getByTestId('spage-nav-search').click();
    await first.page.getByTestId('sp-engine').selectOption('brave');
    await first.page.getByTestId('spage-close').click();
    await sync(first.page);

    await bookmark(second.page, B);
    await connect(second, folder);
    await expect.poll(() => marks(second.page)).toEqual(expect.arrayContaining([A, B]));
    expect((await stored(second.page, 'settings')).engine).toBe('brave');
    await sync(first.page);
    expect(await marks(first.page)).toEqual(expect.arrayContaining([A, B]));

    // Remove A on the second computer: it goes from the first one too, and B stays.
    await second.page.getByTestId('spage-close').click();
    await second.page.getByTestId('address-bar').fill(A);
    await second.page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
    await second.page.locator('body').click({ position: { x: 5, y: 5 } });
    await second.page.keyboard.press('Control+d');
    await expect.poll(() => marks(second.page)).not.toContain(A);
    await sync(second.page);
    await sync(first.page);
    expect(await marks(first.page)).not.toContain(A);
    expect(await marks(first.page)).toContain(B);
    expect(fs.readFileSync(path.join(folder, S.FILE_NAME), 'utf8')).not.toContain('from-second');
    await first.app.close();
    await second.app.close();
  });

  test('a short or wrong passphrase is refused and the file is left alone; turning off keeps the file', async () => {
    const folder = tmp();
    await S.writeFile(folder, PASS, data([bm(B)]));
    const before = fs.readFileSync(path.join(folder, S.FILE_NAME), 'utf8');
    const pc = await launch();
    await connect(pc, folder, 'short');
    await expect(pc.page.getByTestId('sync-error')).toContainText('at least 8');
    await pc.page.getByTestId('sync-pass').fill('not the passphrase');
    await pc.page.getByTestId('sync-connect').click();
    await expect(pc.page.getByTestId('sync-error')).toContainText('does not open');
    expect(fs.readFileSync(path.join(folder, S.FILE_NAME), 'utf8')).toBe(before);
    await pc.page.getByTestId('sync-pass').fill(PASS);
    await pc.page.getByTestId('sync-connect').click();
    await expect(pc.page.getByTestId('sync-last')).toContainText('Last synced');
    expect(await marks(pc.page)).toContain(B);
    await pc.page.getByTestId('sync-off').click();
    await expect(pc.page.getByTestId('sync-choose')).toBeVisible();
    expect(fs.existsSync(path.join(folder, S.FILE_NAME))).toBe(true);
    expect(await marks(pc.page)).toContain(B);
    await pc.app.close();
  });

  test('a private window has no sync', async () => {
    const { app, page } = await launch();
    const opened = app.waitForEvent('window');
    await page.evaluate(() => window.aura.newPrivateWindow());
    const priv = await opened;
    await priv.waitForFunction(() => window.__aura && window.__aura.tabs().length > 0);
    await openSync(priv);
    await expect(priv.getByTestId('sync-box')).toContainText('Not available in a private window');
    expect(await priv.evaluate(() => window.aura.sync.status('aura:'))).toBeNull();
    await app.close();
  });
});
