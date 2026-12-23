// Split view: two tabs side by side. Checks the layout, which pane the address bar follows, the divider (mouse, keys,
// limits), how the pair ends, and that sleeping tabs leave it alone.
const http = require('http');
const { test, expect } = require('@playwright/test');
const { launch, settled } = require('./helpers');

async function serve() {
  const hits = {};
  const server = http.createServer((req, res) => {
    hits[req.url] = (hits[req.url] || 0) + 1;
    res.setHeader('content-type', 'text/html');
    res.end(`<title>Page ${req.url}</title><body style="font:20px sans-serif"><h1>${req.url}</h1><input id="t"></body>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, hits, base: `http://127.0.0.1:${server.address().port}` };
}
const go = async (page, url) => {
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
  await settled(page, url);
};
const tabs = (page) => page.evaluate(() => window.__aura.tabs());
const split = (page) => page.evaluate(() => window.__aura.split.state());
const box = async (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const visibleViews = (page) => page.evaluate(() => [...document.querySelectorAll('#views webview')].filter((w) => !w.classList.contains('hidden')).map((w) => w.dataset.tabId));

/** Page /a on the left, page /b on the right, left pane active. */
async function twoPanes(page, base) {
  await go(page, `${base}/a`);
  await page.getByTestId('btn-split').click();
  await page.getByTestId('address-bar').fill(`${base}/b`);
  await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
  await settled(page, `${base}/b`);
}

/** Click a pane until it becomes the active one: on a slow CI machine the very first click can be lost. */
const clickPane = (page, id) => expect(async () => {
  await page.getByTestId(`webview-${id}`).click();
  expect(await page.evaluate(() => window.__aura.tabs().find((t) => t.active).id)).toBe(id);
}).toPass({ timeout: 15000, intervals: [500, 1000, 2000] });

test.describe('split view', () => {
  let s;
  test.beforeEach(async () => { s = await serve(); });
  test.afterEach(async () => { s.server.close(); });

  test('the button puts a New Tab beside the page; both show side by side', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/a`);
    const before = (await tabs(page)).length;
    await page.getByTestId('btn-split').click();
    const t = await tabs(page);
    expect(t).toHaveLength(before + 1);
    const st = await split(page);
    expect(st).toMatchObject({ ratio: 0.5, showing: true });
    expect(t.findIndex((x) => x.id === st.b)).toBe(t.findIndex((x) => x.id === st.a) + 1); // right next to it
    expect(t.find((x) => x.id === st.b).active).toBe(true); // the new pane has the address bar
    await expect(page.getByTestId('btn-split')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('split-divider')).toBeVisible();
    await expect(page.locator('.tab.in-split')).toHaveCount(2);
    // The New Tab page fills only the right half.
    const stage = await box(page, '#stage');
    const nt = await box(page, '#newtab');
    expect(nt.x).toBeGreaterThan(stage.x + stage.w * 0.45);
    expect(nt.w).toBeLessThan(stage.w * 0.55);
    await app.close();
  });

  test('two pages load side by side at the same size and neither reloads', async () => {
    const { app, page } = await launch();
    await twoPanes(page, s.base);
    const st = await split(page);
    expect(await visibleViews(page).then((v) => v.sort())).toEqual([String(st.a), String(st.b)].sort());
    const stage = await box(page, '#stage');
    const a = await box(page, `[data-testid="webview-${st.a}"]`);
    const b = await box(page, `[data-testid="webview-${st.b}"]`);
    expect(Math.abs(a.w - b.w)).toBeLessThan(10);
    expect(a.x + a.w).toBeLessThanOrEqual(b.x + 1); // side by side, no overlap
    expect(a.w + b.w + 8).toBeGreaterThan(stage.w - 4); // together they fill the stage (8px divider)
    expect(a.h).toBeGreaterThan(200);
    expect(s.hits['/a']).toBe(1);
    expect(s.hits['/b']).toBe(1);
    await app.close();
  });

  test('clicking a pane makes it the active tab and the address bar follows', async () => {
    const { app, page } = await launch();
    await twoPanes(page, s.base);
    const st = await split(page);
    expect(await page.getByTestId('address-bar').inputValue()).toBe(`${s.base}/b`);
    await clickPane(page, st.a);
    await expect(page.getByTestId('address-bar')).toHaveValue(`${s.base}/a`);
    await expect(page.getByTestId('split-indicator')).toBeVisible();
    expect(await page.evaluate(() => document.querySelector('#stage').dataset.activePane)).toBe('a');
    await clickPane(page, st.b);
    expect(await page.evaluate(() => document.querySelector('#stage').dataset.activePane)).toBe('b');
    expect(s.hits['/a']).toBe(1); // moving between panes never reloads
    await app.close();
  });

  test('another tab hides the pair, and coming back restores both', async () => {
    const { app, page } = await launch();
    await twoPanes(page, s.base);
    const st = await split(page);
    await go(page, `${s.base}/c`);
    expect(await visibleViews(page)).toHaveLength(1);
    expect((await split(page)).showing).toBe(false);
    await expect(page.getByTestId('split-divider')).toBeHidden();
    await page.evaluate((id) => document.querySelector(`[data-testid="webview-${id}"]`).focus(), st.a); // not a tab switch...
    await page.getByTestId('tab-1').click(); // ...but this is: tab 1 is the left page
    expect((await split(page)).showing).toBe(true);
    expect(await visibleViews(page)).toHaveLength(2);
    await app.close();
  });

  test('the divider: limits 20 to 80, keys, double-click and dragging', async () => {
    const { app, page } = await launch();
    await twoPanes(page, s.base);
    await page.evaluate(() => window.__aura.split.setRatio(0.05));
    expect((await split(page)).ratio).toBe(0.2); // lower limit
    await page.evaluate(() => window.__aura.split.setRatio(0.99));
    expect((await split(page)).ratio).toBe(0.8); // upper limit
    await page.evaluate(() => window.__aura.split.setRatio(NaN));
    expect((await split(page)).ratio).toBe(0.5); // junk falls back to the middle

    const d = page.getByTestId('split-divider');
    await d.focus();
    await page.keyboard.press('ArrowRight');
    expect((await split(page)).ratio).toBeCloseTo(0.52, 5);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    expect((await split(page)).ratio).toBeCloseTo(0.48, 5);
    await page.keyboard.press('Home');
    expect((await split(page)).ratio).toBe(0.2);
    await page.keyboard.press('End');
    expect((await split(page)).ratio).toBe(0.8);
    await d.dblclick();
    expect((await split(page)).ratio).toBe(0.5);

    const stage = await box(page, '#stage');
    const dv = await box(page, '#split-divider');
    await page.mouse.move(dv.x + dv.w / 2, dv.y + dv.h / 2);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.w * 0.3, dv.y + 100, { steps: 6 });
    await page.mouse.up();
    expect((await split(page)).ratio).toBeCloseTo(0.3, 1);
    await page.mouse.move(stage.x + stage.w * 0.3, dv.y + 100);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.w * 0.97, dv.y + 100, { steps: 6 }); // dragged way past the end
    await page.mouse.up();
    expect((await split(page)).ratio).toBe(0.8);
    const st = await split(page);
    const a = await box(page, `[data-testid="webview-${st.a}"]`);
    expect(a.w / stage.w).toBeCloseTo(0.8, 1);
    await app.close();
  });

  test('closing either tab ends the split; the other stays', async () => {
    const { app, page } = await launch();
    await twoPanes(page, s.base);
    const st = await split(page);
    const idxB = (await tabs(page)).findIndex((t) => t.id === st.b);
    await page.getByTestId(`tab-close-${idxB}`).dispatchEvent('click');
    expect(await split(page)).toBeNull();
    await expect(page.getByTestId('split-divider')).toBeHidden();
    await expect(page.locator('.tab.in-split')).toHaveCount(0);
    const left = (await tabs(page)).find((t) => t.id === st.a);
    expect(left).toBeTruthy();
    expect(left.pane).toBeNull();
    // and the survivor fills the stage again
    await page.getByTestId('tab-1').click();
    const stage = await box(page, '#stage');
    const a = await box(page, `[data-testid="webview-${st.a}"]`);
    expect(a.w).toBeGreaterThan(stage.w - 4);
    await app.close();
  });

  test('the button, the shortcut and the palette leave a split and start one', async () => {
    const { app, page } = await launch();
    await twoPanes(page, s.base);
    await page.getByTestId('btn-split').click(); // toggles off
    expect(await split(page)).toBeNull();
    expect((await tabs(page)).length).toBeGreaterThanOrEqual(3); // both tabs are still there
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+Alt+s');
    expect((await split(page)).showing).toBe(true);
    await page.keyboard.press('Control+Alt+s');
    expect(await split(page)).toBeNull();

    // Palette: split the current page with a tab that is already open.
    await page.keyboard.press('Control+k');
    await page.getByTestId('palette-input').fill('split with');
    await page.getByText(/^Split with Page \/(a|b)$/).first().click();
    expect((await split(page)).showing).toBe(true);
    await app.close();
  });

  test('odd starts are safe: with itself, with a tab that is gone, with a sleeping tab', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/a`);
    const id = (await tabs(page)).find((t) => t.active).id;
    const n = (await tabs(page)).length;
    await page.evaluate((i) => window.__aura.split.enter(i), id); // itself: treated as "a new tab beside it"
    let st = await split(page);
    expect(st.a).toBe(id);
    expect(st.b).not.toBe(id);
    expect((await tabs(page)).length).toBe(n + 1);
    await page.evaluate(() => window.__aura.split.exit());
    const here = (await tabs(page)).find((t) => t.active).id;
    await page.evaluate(() => { window.__aura.split.enter(999999); }); // a tab that does not exist: a new one is made
    st = await split(page);
    expect(st.a).toBe(here);
    expect(st.b).not.toBe(here);
    await page.evaluate(() => window.__aura.split.exit());

    await go(page, `${s.base}/b`);
    const bId = (await tabs(page)).find((t) => t.active).id;
    await page.evaluate((i) => window.__aura.sleep.setLastActive(i, 0), bId);
    await page.getByTestId('tab-1').click();
    await page.evaluate(() => window.__aura.sleep.sweep(Date.now() + 3 * 3600000));
    expect((await tabs(page)).find((t) => t.id === bId).sleeping).toBe(true);
    await page.evaluate((i) => window.__aura.split.enter(i), bId); // joining wakes it
    expect((await tabs(page)).find((t) => t.id === bId).sleeping).toBe(false);
    expect((await split(page)).b).toBe(bId);
    await app.close();
  });

  test('sleeping tabs never put half of a split to sleep', async () => {
    const { app, page } = await launch();
    await twoPanes(page, s.base);
    const st = await split(page);
    await go(page, `${s.base}/c`);
    await page.evaluate(([a, b]) => { window.__aura.sleep.setLastActive(a, 0); window.__aura.sleep.setLastActive(b, 0); }, [st.a, st.b]);
    await page.evaluate(() => window.__aura.sleep.sweep(Date.now() + 5 * 3600000));
    const t = await tabs(page);
    expect(t.find((x) => x.id === st.a).sleeping).toBe(false);
    expect(t.find((x) => x.id === st.b).sleeping).toBe(false);
    await page.evaluate(() => window.__aura.split.exit()); // once the split is gone they may sleep like any other tab
    await page.evaluate(([a, b]) => { window.__aura.sleep.setLastActive(a, 0); window.__aura.sleep.setLastActive(b, 0); }, [st.a, st.b]);
    await page.evaluate(() => window.__aura.sleep.sweep(Date.now() + 5 * 3600000));
    expect((await tabs(page)).find((x) => x.id === st.a).sleeping).toBe(true);
    await app.close();
  });
});
