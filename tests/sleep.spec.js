// Sleeping tabs: the rules (unit), then real tabs going to sleep and waking, with a local server that counts how
// many times each page is fetched so "loads again when you click it" is checked for real.
const http = require('http');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');
const Sleep = require('../src/renderer/sleep');

const MIN = 60000;

async function serve() {
  const hits = {};
  const server = http.createServer((req, res) => {
    hits[req.url] = (hits[req.url] || 0) + 1;
    res.setHeader('content-type', 'text/html');
    if (req.url.startsWith('/form')) res.end('<title>Form page</title><textarea id="t"></textarea>');
    else res.end(`<title>Page ${req.url}</title><p>${req.url}</p>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { server, hits, base: `http://127.0.0.1:${port}`, alt: `http://localhost:${port}` };
}
const go = async (page, url) => {
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').press('Enter');
  await expect.poll(() => page.evaluate((u) => window.__aura.tabs().some((t) => t.url === u && !t.loading), url)).toBe(true);
};
const tabs = (page) => page.evaluate(() => window.__aura.tabs());
const sweep = (page, minutesLater) => page.evaluate((m) => window.__aura.sleep.sweep(Date.now() + m * 60000), minutesLater);
const settingsPage = async (page, section) => { await page.evaluate((s) => window.__aura.settingsPage.open(s), section); };

test.describe('rules (unit)', () => {
  test('parseNever keeps hostnames only: addresses reduced to host, lowercase, no duplicates, junk dropped', () => {
    expect(Sleep.parseNever('Example.com\nhttps://Mail.Example.com/inbox?x=1\nexample.com\n\n   \nnot a host\nlocalhost\njavascript:alert(1)')).toEqual(['example.com', 'mail.example.com', 'localhost']);
    expect(Sleep.parseNever('')).toEqual([]);
    expect(Sleep.parseNever(null)).toEqual([]);
    expect(Sleep.parseNever(Array.from({ length: 300 }, (_, i) => `s${i}.example.com`).join('\n'))).toHaveLength(Sleep.MAX_SITES); // boundary
  });

  test('a site on the list also covers its subdomains, but not look-alikes', () => {
    const list = ['example.com'];
    expect(Sleep.onList('https://example.com/a', list)).toBe(true);
    expect(Sleep.onList('https://mail.example.com/', list)).toBe(true);
    expect(Sleep.onList('https://notexample.com/', list)).toBe(false);
    expect(Sleep.onList('https://example.com.evil.net/', list)).toBe(false);
    expect(Sleep.onList('garbage', list)).toBe(false);
  });

  test('blocker explains why a tab may not sleep', () => {
    const base = { id: 2, url: 'https://a.com/', view: {}, loading: false, sleeping: false };
    const ctx = { activeId: 1, never: [] };
    expect(Sleep.blocker(base, ctx)).toBeNull();
    expect(Sleep.blocker({ ...base, id: 1 }, ctx)).toBe('active');
    expect(Sleep.blocker({ ...base, sleeping: true }, ctx)).toBe('asleep');
    expect(Sleep.blocker({ ...base, view: null }, ctx)).toBe('empty');
    expect(Sleep.blocker({ ...base, url: 'aura://newtab' }, ctx)).toBe('internal');
    expect(Sleep.blocker({ ...base, url: 'file:///x' }, ctx)).toBe('internal');
    expect(Sleep.blocker({ ...base, loading: true }, ctx)).toBe('loading');
    expect(Sleep.blocker(base, { ...ctx, never: ['a.com'] })).toBe('excluded');
    expect(Sleep.blocker(null, ctx)).toBe('missing');
  });

  test('idle: exactly the limit counts, one second short does not, 0 and junk mean never', () => {
    const tab = { lastActive: 1000 };
    expect(Sleep.idle(tab, 1000 + 30 * MIN, 30)).toBe(true);
    expect(Sleep.idle(tab, 1000 + 30 * MIN - 1000, 30)).toBe(false);
    expect(Sleep.idle(tab, 1000 + 999 * MIN, 0)).toBe(false);
    expect(Sleep.idle(tab, 1000 + 999 * MIN, 'abc')).toBe(false);
    expect(Sleep.idle(tab, 1000 + 999 * MIN, -5)).toBe(false);
    expect(Sleep.idle(tab, NaN, 30)).toBe(false);
  });
});

test.describe('sleeping and waking', () => {
  test('an unused tab sleeps after the set time, keeps its place, and loads again when clicked', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await go(page, `${s.base}/a`);
      await go(page, `${s.base}/b`); // b is now the active tab, a is idle
      await expect(page.getByTestId('webview-2')).toHaveCount(1);
      expect(s.hits['/a']).toBe(1);

      expect(await sweep(page, 29)).toBe(0); // not idle long enough
      expect((await tabs(page)).filter((t) => t.sleeping)).toHaveLength(0);

      expect(await sweep(page, 31)).toBe(1);
      const after = await tabs(page);
      const a = after.find((t) => t.url === `${s.base}/a`);
      expect(a.sleeping).toBe(true);
      expect(a.hasView).toBe(false);
      expect(a.title).toBe('Page /a'); // keeps its name and address
      await expect(page.getByTestId('webview-2')).toHaveCount(0); // the page itself is gone
      await expect(page.locator('#tabs .tab.sleeping')).toHaveCount(1);
      await expect(page.locator('#tabs .tab.sleeping')).toHaveAttribute('title', /sleeping to save memory/);
      // the active tab never sleeps
      expect(after.find((t) => t.active).sleeping).toBe(false);

      await page.locator('#tabs .tab.sleeping').click();
      await expect.poll(async () => (await tabs(page)).find((t) => t.url === `${s.base}/a`).sleeping).toBe(false);
      await expect(page.getByTestId('webview-2')).toHaveCount(1);
      await expect.poll(() => s.hits['/a']).toBe(2); // fetched again
      await expect(page.locator('#tabs .tab.sleeping')).toHaveCount(0);
      await app.close();
    } finally { s.server.close(); }
  });

  test('turning it off, or a longer time, keeps tabs awake', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await go(page, `${s.base}/a`);
      await go(page, `${s.base}/b`);
      await settingsPage(page, 'performance');
      await page.getByTestId('sp-sleepafter').selectOption('120');
      expect(await sweep(page, 90)).toBe(0);
      expect(await sweep(page, 121)).toBe(1); // boundary just past 2 hours
      await page.getByTestId('spage-close').click();
      await page.locator('#tabs .tab.sleeping').click();
      await expect.poll(async () => (await tabs(page)).some((t) => t.sleeping)).toBe(false);

      await page.getByTestId('btn-settings').click(); await page.getByTestId('set-all').click();
      await page.getByTestId('spage-nav-performance').click();
      await page.getByTestId('sp-sleeptabs').uncheck();
      await expect.poll(() => page.evaluate(() => window.__aura.settings().sleepTabs)).toBe(false);
      await page.evaluate(() => window.__aura.tabs().forEach((t) => window.__aura.sleep.setLastActive(t.id, 0)));
      expect(await sweep(page, 9999)).toBe(0);
      await app.close();
    } finally { s.server.close(); }
  });

  test('sites on the never-sleep list, and tabs with text typed in, stay awake', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await go(page, `${s.alt}/keep`); // localhost host
      await go(page, `${s.base}/form`); // 127.0.0.1 host, has a text box
      await go(page, `${s.base}/plain`);
      await go(page, `${s.base}/active`);

      await settingsPage(page, 'performance');
      await page.getByTestId('sp-sleepnever').fill('localhost');
      await page.getByTestId('sp-sleepnever').press('Tab');
      await expect.poll(() => page.evaluate(() => window.__aura.settings().sleepNever)).toBe('localhost');

      // type into the form page's textarea
      await app.evaluate(({ webContents }) => {
        const wv = webContents.getAllWebContents().filter((w) => w.getType() === 'webview').find((w) => w.getURL().endsWith('/form'));
        return wv.executeJavaScript("document.getElementById('t').value = 'half-written email'");
      });

      expect(await sweep(page, 31)).toBe(1); // only /plain
      const now = await tabs(page);
      const asleep = now.filter((t) => t.sleeping).map((t) => t.url);
      expect(asleep).toEqual([`${s.base}/plain`]);

      // clear the typing: now the form tab may sleep too
      await app.evaluate(({ webContents }) => {
        const wv = webContents.getAllWebContents().filter((w) => w.getType() === 'webview').find((w) => w.getURL().endsWith('/form'));
        return wv.executeJavaScript("document.getElementById('t').value = ''");
      });
      expect(await sweep(page, 31)).toBe(1);
      expect((await tabs(page)).find((t) => t.url === `${s.base}/form`).sleeping).toBe(true);
      expect((await tabs(page)).find((t) => t.url === `${s.alt}/keep`).sleeping).toBe(false); // still excluded
      await app.close();
    } finally { s.server.close(); }
  });

  test('"Sleep other tabs now" skips the current tab and the New Tab page and says what it did', async () => {
    const s = await serve();
    try {
      const { app, page } = await launch();
      await go(page, `${s.base}/a`);
      await go(page, `${s.base}/b`);
      await page.getByTestId('btn-new-tab').click(); // a New Tab page, active
      await settingsPage(page, 'performance');
      await page.getByTestId('sleep-others').click();
      await expect(page.getByTestId('toast')).toContainText('2 tabs put to sleep');
      const now = await tabs(page);
      expect(now.filter((t) => t.sleeping)).toHaveLength(2);
      expect(now.find((t) => t.active).url).toBe('aura://newtab');
      await expect(page.getByTestId('sleep-now')).toHaveText('2');
      await expect(page.getByTestId('sleep-total')).toHaveText('2');
      await page.getByTestId('sleep-others').click(); // nothing left
      await expect(page.getByTestId('toast')).toContainText('No other tabs to sleep');
      await app.close();
    } finally { s.server.close(); }
  });

  test('sleeping tabs survive a restart as ordinary tabs (their addresses are saved)', async () => {
    const s = await serve();
    try {
      const first = await launch();
      await go(first.page, `${s.base}/a`);
      await go(first.page, `${s.base}/b`);
      expect(await sweep(first.page, 31)).toBe(1);
      await first.page.waitForTimeout(500); // session save is debounced
      await first.app.close();

      const again = await launch({ profileDir: first.userData });
      const urls = (await tabs(again.page)).map((t) => t.url);
      expect(urls).toContain(`${s.base}/a`);
      expect(urls).toContain(`${s.base}/b`);
      expect((await tabs(again.page)).some((t) => t.sleeping)).toBe(false);
      await again.app.close();
    } finally { s.server.close(); }
  });

  test('settings page finds it by "memory" and the palette lists the action', async () => {
    const { app, page } = await launch();
    await page.evaluate(() => window.__aura.settingsPage.open());
    await page.getByTestId('spage-search').fill('memory');
    await expect(page.getByTestId('spage-row-sleeptabs')).toBeVisible();
    await page.getByTestId('spage-close').click();
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('sleeping tabs');
    await expect(page.getByTestId('palette').getByText('Put other tabs to sleep')).toBeVisible();
    await app.close();
  });
});
