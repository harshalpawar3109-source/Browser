// Reader view: the pure helpers (unit), then a real article page from a local server: extraction, isolation (no
// script may run in the reader), links, size / font / tone settings and the ways the reader closes.
const http = require('http');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');
const R = require('../src/renderer/reader');

const PARA = 'Banks move money between ledgers in batches, and every batch needs to balance before the day can close, which is why reconciliation is the quiet backbone of a payment system. ';
const ARTICLE = `<!doctype html><html lang="en"><head><title>How ledgers balance</title></head><body>
<nav id="menu"><a href="/home">Home</a> <a href="/shop">Shop NAV-MARKER</a></nav>
<div class="ad">BUY-NOW-AD</div>
<article><h1>How ledgers balance</h1><p class="by">By Asha Rao</p>
${Array.from({ length: 8 }, () => `<p>${PARA}</p>`).join('\n')}
<p><a id="more" href="/more-reading">Read more</a></p>
<img src="/pic.png" alt="a ledger" onerror="window.pwned = 'img'">
<p onclick="window.pwned = 'click'" id="clicky">Click me.</p>
</article><footer>FOOTER-MARKER</footer>
<script>window.pagescript = true</script></body></html>`;

async function serve() {
  const hits = {};
  const server = http.createServer((req, res) => {
    hits[req.url] = (hits[req.url] || 0) + 1;
    if (req.url === '/pic.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')); return; }
    res.setHeader('content-type', 'text/html');
    if (req.url === '/article') res.end(ARTICLE);
    else if (req.url === '/short') res.end('<title>Tiny</title><body><p>Just a few words here.</p></body>');
    else res.end(`<title>Page ${req.url}</title><p>${req.url}</p>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, hits, base: `http://127.0.0.1:${server.address().port}` };
}
const go = async (page, url) => {
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').press('Enter');
  await expect.poll(() => page.evaluate((u) => window.__aura.tabs().some((t) => t.url === u && !t.loading), url)).toBe(true);
};
const inReader = (page, code) => page.evaluate((c) => document.querySelector('#reader-view').executeJavaScript(c), code);
const openReader = async (page) => {
  await page.getByTestId('btn-reader').click();
  await expect(page.getByTestId('reader')).toBeVisible();
  await expect(page.getByTestId('reader-view')).toBeVisible();
  await expect.poll(() => inReader(page, 'document.readyState').catch(() => '')).toBe('complete');
};

test.describe('helpers (unit)', () => {
  test('sanitizePrefs always returns a valid trio', () => {
    expect(R.sanitizePrefs({ size: 20, font: 'sans', tone: 'sepia' })).toEqual({ size: 20, font: 'sans', tone: 'sepia' });
    expect(R.sanitizePrefs(undefined)).toEqual({ size: 19, font: 'serif', tone: 'match' });
    expect(R.sanitizePrefs({ size: 'huge', font: 'comic', tone: 'neon' })).toEqual({ size: 19, font: 'serif', tone: 'match' });
    expect(R.sanitizePrefs({ size: 13, font: 'serif', tone: 'dark' }).size).toBe(14); // boundary: just under
    expect(R.sanitizePrefs({ size: 14 }).size).toBe(14);
    expect(R.sanitizePrefs({ size: 28 }).size).toBe(28);
    expect(R.sanitizePrefs({ size: 29 }).size).toBe(28); // boundary: just over
    expect(R.sanitizePrefs({ size: -5 }).size).toBe(14);
    expect(R.sanitizePrefs({ size: NaN }).size).toBe(19);
  });

  test('"match" follows the theme; fixed tones do not', () => {
    expect(R.effectiveTone('match', 'dark')).toBe('dark');
    expect(R.effectiveTone('match', 'light')).toBe('light');
    expect(R.effectiveTone('sepia', 'dark')).toBe('sepia');
    expect(R.effectiveTone('bogus', 'dark')).toBe('dark');
  });

  test('reading time: at least a minute, about 200 words a minute', () => {
    expect(R.readingMinutes('')).toBe(1);
    expect(R.readingMinutes(null)).toBe(1);
    expect(R.readingMinutes('word '.repeat(200))).toBe(1);
    expect(R.readingMinutes('word '.repeat(1000))).toBe(5);
    expect(R.wordCount('  a  b\n c ')).toBe(3);
  });

  test('isArticle needs real text', () => {
    expect(R.isArticle(null)).toBe(false);
    expect(R.isArticle({ content: '<p>x</p>', text: 'x'.repeat(199) })).toBe(false); // boundary
    expect(R.isArticle({ content: '<p>x</p>', text: 'x'.repeat(200) })).toBe(true);
    expect(R.isArticle({ text: 'x'.repeat(500) })).toBe(false);
  });

  test('buildDocument: no scripts are allowed, titles are escaped, only web links become the base', () => {
    const doc = R.buildDocument({ title: '<script>alert(1)</script>', byline: 'A & B', content: '<p>Hi</p>' }, 'https://example.com/a?b=1', {}, 'dark');
    expect(doc).toContain("default-src 'none'");
    expect(doc).not.toMatch(/script-src/);
    expect(doc).not.toContain('<script>alert(1)</script>');
    expect(doc).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(doc).toContain('A &amp; B');
    expect(doc).toContain('<base href="https://example.com/a?b=1" target="_blank">');
    expect(doc).toContain('data-tone="dark"');
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'not a url', '']) expect(R.buildDocument({ title: 't', content: '' }, bad, {}, 'light')).not.toContain('<base');
    expect(R.buildDocument({ title: 't', content: '', lang: '"><x', dir: 'weird' }, 'https://a.com', {}, 'light')).toContain('lang="en" dir="ltr"');
  });

  test('prefScript only ever contains validated values', () => {
    const s = R.prefScript({ size: "99'; alert(1); '", font: "x'); evil(", tone: '</script>' }, 'light');
    expect(s).toContain("'light'");
    expect(s).toContain("'serif'");
    expect(s).toContain("'19px'");
    expect(s).not.toMatch(/alert|evil|script/);
  });
});

test.describe('reader view', () => {
  let s;
  test.beforeEach(async () => { s = await serve(); });
  test.afterEach(async () => { s.server.close(); });

  test('shows the article without the page clutter, with its reading time', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/article`);
    await openReader(page);
    await expect(page.getByTestId('reader-title')).toHaveText('How ledgers balance');
    await expect(page.getByTestId('reader-time')).toHaveText(/^\d+ min read$/);
    await expect(page.getByTestId('btn-reader')).toHaveAttribute('aria-pressed', 'true');
    const text = await inReader(page, 'document.body.innerText');
    expect(text).toContain('reconciliation is the quiet backbone');
    expect(text).toContain('Asha Rao');
    expect(text).not.toContain('BUY-NOW-AD');
    expect(text).not.toContain('NAV-MARKER');
    expect(text).not.toContain('FOOTER-MARKER');
    await app.close();
  });

  test('nothing in the article can run: scripts and inline handlers are blocked', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/article`);
    await openReader(page);
    expect(await inReader(page, 'window.pagescript')).toBeUndefined();
    expect(await inReader(page, 'window.pwned')).toBeUndefined(); // the broken image's onerror never ran
    await inReader(page, "document.querySelector('#clicky') && document.querySelector('#clicky').click()");
    expect(await inReader(page, 'window.pwned')).toBeUndefined(); // neither does an inline onclick
    expect(await inReader(page, "document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]').content")).not.toMatch(/script-src/);
    await app.close();
  });

  test('a link in the article opens as a normal tab and the reader stays', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/article`);
    await openReader(page);
    const before = (await page.evaluate(() => window.__aura.tabs())).length;
    await inReader(page, "document.querySelector('a[href*=\"more-reading\"]').click()");
    await expect.poll(() => page.evaluate(() => window.__aura.tabs().length)).toBe(before + 1);
    expect(await page.evaluate(() => window.__aura.tabs().some((t) => t.url === `${location.origin}` || /more-reading$/.test(t.url)))).toBe(true);
    await app.close();
  });

  test('a page that is not an article says so and opens nothing', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/short`);
    await page.getByTestId('btn-reader').click();
    await expect(page.getByTestId('toast')).toContainText('doesn’t look like an article');
    await expect(page.getByTestId('reader')).toBeHidden();
    expect(await page.evaluate(() => window.__aura.reader.isOpen())).toBe(false);
    await app.close();
  });

  test('the button is off on a new tab, and the shortcut does nothing there', async () => {
    const { app, page } = await launch();
    await expect(page.getByTestId('btn-reader')).toBeDisabled();
    await page.keyboard.press('Control+Alt+r');
    await expect(page.getByTestId('reader')).toBeHidden();
    await app.close();
  });

  test('Ctrl+Alt+R opens it and again closes it; Esc and the back button close it too', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/article`);
    await page.locator('body').click({ position: { x: 5, y: 5 } }); // focus the browser window, not the page
    await page.keyboard.press('Control+Alt+r');
    await expect(page.getByTestId('reader')).toBeVisible();
    await page.keyboard.press('Control+Alt+r');
    await expect(page.getByTestId('reader')).toBeHidden();
    await openReader(page);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('reader')).toBeHidden();
    await openReader(page);
    await page.getByTestId('reader-back').click();
    await expect(page.getByTestId('reader')).toBeHidden();
    await expect(page.getByTestId('btn-reader')).toHaveAttribute('aria-pressed', 'false');
    await app.close();
  });

  test('size is kept inside 14 to 28 and survives a restart', async () => {
    const { app, page, userData } = await launch();
    await go(page, `${s.base}/article`);
    await openReader(page);
    await page.getByTestId('reader-bigger').click();
    await expect(page.getByTestId('reader-size')).toHaveText('20px');
    expect(await inReader(page, "getComputedStyle(document.documentElement).getPropertyValue('--size').trim()")).toBe('20px');
    for (let i = 0; i < 20; i++) if (await page.getByTestId('reader-smaller').isEnabled()) await page.getByTestId('reader-smaller').click();
    await expect(page.getByTestId('reader-size')).toHaveText('14px');
    await expect(page.getByTestId('reader-smaller')).toBeDisabled(); // lower boundary
    for (let i = 0; i < 20; i++) if (await page.getByTestId('reader-bigger').isEnabled()) await page.getByTestId('reader-bigger').click();
    await expect(page.getByTestId('reader-size')).toHaveText('28px');
    await expect(page.getByTestId('reader-bigger')).toBeDisabled(); // upper boundary
    await page.getByTestId('reader-smaller').click(); // 27, so something is saved that is not a boundary
    await app.close();

    const again = await launch({ profileDir: userData });
    expect(await again.page.evaluate(() => window.__aura.settings().readerSize)).toBe(27);
    await again.app.close();
  });

  test('font and colour change the open article at once', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/article`);
    await openReader(page);
    await page.getByTestId('reader-font-sans').click();
    expect(await inReader(page, "document.documentElement.getAttribute('data-font')")).toBe('sans');
    await expect(page.getByTestId('reader-font-sans')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('reader-tone-sepia').click();
    expect(await inReader(page, "document.documentElement.getAttribute('data-tone')")).toBe('sepia');
    expect(await inReader(page, "getComputedStyle(document.body).backgroundColor || getComputedStyle(document.documentElement).backgroundColor")).toBeTruthy();
    await page.getByTestId('reader-tone-dark').click();
    expect(await inReader(page, "document.documentElement.getAttribute('data-tone')")).toBe('dark');
    expect(await page.evaluate(() => window.__aura.settings().readerTone)).toBe('dark');
    await app.close();
  });

  test('switching tab, navigating, or closing the tab closes the reader', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/article`);
    await openReader(page);
    await page.getByTestId('btn-new-tab').click();
    await expect(page.getByTestId('reader')).toBeHidden();

    await go(page, `${s.base}/article`);
    await openReader(page);
    await page.evaluate((u) => document.querySelector('webview[data-testid^="webview-"]:not(.hidden)').loadURL(u), `${s.base}/other`);
    await expect(page.getByTestId('reader')).toBeHidden();

    await go(page, `${s.base}/article`);
    await openReader(page);
    const id = await page.evaluate(() => window.__aura.tabs().findIndex((t) => t.active)); // the close button is numbered by position
    await page.evaluate((i) => document.querySelector(`[data-testid="tab-close-${i}"]`) && document.querySelector(`[data-testid="tab-close-${i}"]`).click(), id);
    await expect(page.getByTestId('reader')).toBeHidden();
    await app.close();
  });

  test('the reader session hosts only the article: a web address is refused, other partitions stay refused', async () => {
    const { app, page } = await launch();
    const attached = await page.evaluate(async (u) => {
      const out = {};
      for (const [name, partition, src] of [['web', 'harx-reader', u], ['other', 'persist:evil', 'data:text/html,hi'], ['ok', 'harx-reader', 'data:text/html,hi']]) {
        const wv = document.createElement('webview');
        wv.setAttribute('partition', partition);
        wv.src = src;
        document.body.appendChild(wv);
        await new Promise((r) => setTimeout(r, 1500));
        try { wv.getWebContentsId(); out[name] = true; } catch { out[name] = false; }
        wv.remove();
      }
      return out;
    }, s.base);
    expect(attached).toEqual({ web: false, other: false, ok: true });
    await app.close();
  });

  test('the palette offers Reader view', async () => {
    const { app, page } = await launch();
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('reader');
    await expect(page.getByText('Reader view').first()).toBeVisible();
    await app.close();
  });
});
