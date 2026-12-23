// The download manager: file-name safety and settings (unit), then real downloads from a local server that can be
// slow, support ranges, break half-way, or try path tricks. Checks the panel, the files on disk, and what survives a restart.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { launch } = require('./helpers');
const D = require('../src/main/downloads');
const UI = require('../src/renderer/downloads');

const tmp = (p = 'harx-dl-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const BODY = (n) => Buffer.from(Array.from({ length: n }, (_, i) => 65 + (i % 26)));

/** hits counts requests per path; /big is slow (20 chunks, 150 ms apart) and supports Range. */
async function serve() {
  const hits = {};
  const state = { failing: true };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    hits[url.pathname] = (hits[url.pathname] || 0) + 1;
    const attach = (name, extra = {}) => ({ 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"`, ...extra });
    if (url.pathname === '/page') { res.setHeader('content-type', 'text/html'); res.end('<title>Files</title><a id="dl" href="/small">get it</a>'); return; }
    if (url.pathname === '/small') { const b = BODY(5000); res.writeHead(200, attach('small.bin', { 'content-length': b.length })); res.end(b); return; }
    if (url.pathname === '/evil') { const b = BODY(100); res.writeHead(200, attach('../../escape.txt', { 'content-length': b.length })); res.end(b); return; }
    if (url.pathname === '/setup') { const b = BODY(100); res.writeHead(200, attach('setup.exe', { 'content-length': b.length })); res.end(b); return; }
    if (url.pathname === '/big') {
      const total = 200000;
      const all = BODY(total);
      let start = 0;
      const m = /bytes=(\d+)-/.exec(req.headers.range || '');
      if (m) start = Number(m[1]);
      const headers = attach('big.bin', { 'accept-ranges': 'bytes', etag: '"v1"', 'content-length': total - start });
      if (m) { headers['content-range'] = `bytes ${start}-${total - 1}/${total}`; res.writeHead(206, headers); } else res.writeHead(200, headers);
      let pos = start;
      const step = 10000;
      const timer = setInterval(() => {
        if (pos >= total) { clearInterval(timer); res.end(); return; }
        res.write(all.subarray(pos, Math.min(total, pos + step)));
        pos += step;
      }, 150);
      res.on('close', () => clearInterval(timer));
      return;
    }
    if (url.pathname === '/flaky') {
      const total = 50000;
      if (state.failing) { // send half, then break the connection (Chromium retries a few times before giving up)
        res.writeHead(200, attach('flaky.bin', { 'content-length': total }));
        res.write(BODY(total / 2));
        setTimeout(() => res.destroy(), 200);
        return;
      }
      res.writeHead(200, attach('flaky.bin', { 'content-length': total }));
      res.end(BODY(total));
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, hits, state, base: `http://127.0.0.1:${server.address().port}` };
}

async function start({ folder = tmp(), profileDir } = {}) {
  const l = await launch({ profileDir });
  await l.page.evaluate((f) => window.aura.downloads.setSettings({ folder: f }), folder);
  return { ...l, folder };
}
const go = async (page, url) => {
  await page.getByTestId('btn-new-tab').click();
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
};
const rows = (page) => page.evaluate(() => window.aura.downloads.list());
const waitDone = (page, n = 1) => expect.poll(async () => (await rows(page)).filter((d) => d.state === 'completed').length, { timeout: 20000 }).toBeGreaterThanOrEqual(n);

test.describe('helpers (unit)', () => {
  test('safeName strips folders and bad characters, never returns empty, avoids Windows reserved names', () => {
    expect(D.safeName('../../etc/passwd')).toBe('passwd');
    expect(D.safeName('C:\\Windows\\System32\\evil.dll')).toBe('evil.dll');
    expect(D.safeName('a<b>:c?|"d*.txt')).toBe('a_b__c___d_.txt');
    expect(D.safeName('  ..hidden. ')).toBe('hidden');
    expect(D.safeName('...')).toBe('download');
    expect(D.safeName('')).toBe('download');
    expect(D.safeName(null)).toBe('download');
    expect(D.safeName('CON.txt')).toBe('_CON.txt');
    expect(D.safeName('lpt1')).toBe('_lpt1');
    expect(D.safeName('tab\there\u0000.txt')).toBe('tabhere.txt');
    const long = D.safeName(`${'x'.repeat(400)}.tar.gz`);
    expect(long.length).toBe(150);
    expect(long.endsWith('.gz')).toBe(true); // boundary: the extension survives truncation
  });

  test('uniquePath never overwrites: adds (1), (2) before the extension', () => {
    const taken = new Set([path.join('/d', 'a.txt'), path.join('/d', 'a (1).txt'), path.join('/d', 'noext')]);
    const exists = (p) => taken.has(p);
    expect(D.uniquePath('/d', 'b.txt', exists)).toBe(path.join('/d', 'b.txt'));
    expect(D.uniquePath('/d', 'a.txt', exists)).toBe(path.join('/d', 'a (2).txt'));
    expect(D.uniquePath('/d', 'noext', exists)).toBe(path.join('/d', 'noext (1)'));
  });

  test('risky types are flagged, case-insensitively; documents and images are not', () => {
    for (const n of ['setup.exe', 'SETUP.EXE', 'run.bat', 'a.ps1', 'x.jar', 'app.dmg', 'tool.AppImage', 'a.js', 'a.lnk']) expect(D.isRisky(n)).toBe(true);
    for (const n of ['report.pdf', 'photo.png', 'notes.txt', 'archive.zip', 'noext', '', null]) expect(D.isRisky(n)).toBe(false);
  });

  test('settings: only an absolute, existing folder and a real boolean are accepted', () => {
    const dir = tmp();
    expect(D.sanitizeSettings({ folder: dir, askWhere: true })).toEqual({ folder: dir, askWhere: true });
    expect(D.sanitizeSettings({ folder: 'relative/dir' }).folder).toBe('');
    expect(D.sanitizeSettings({ folder: path.join(dir, 'missing') }).folder).toBe('');
    expect(D.sanitizeSettings({ folder: path.join(dir, '..') }).folder).not.toBe(''); // a real folder, normalised path is still absolute
    expect(D.sanitizeSettings({ askWhere: 'yes' }).askWhere).toBe(false);
    expect(D.sanitizeSettings(null)).toEqual(D.DEFAULTS);
    const file = path.join(dir, 'f.txt'); fs.writeFileSync(file, 'x');
    expect(D.sanitizeSettings({ folder: file }).folder).toBe(''); // a file is not a folder
  });

  test('panel text: sizes, speed, estimates, and the buttons each state shows', () => {
    expect(UI.formatBytes(0)).toBe('0 B');
    expect(UI.formatBytes(1023)).toBe('1023 B');
    expect(UI.formatBytes(1024)).toBe('1 KB');
    expect(UI.formatBytes(1536)).toBe('1.5 KB');
    expect(UI.formatBytes(5 * 1024 ** 3)).toBe('5 GB');
    expect(UI.formatBytes(-1)).toBe('—');
    expect(UI.formatBytes(NaN)).toBe('—');
    expect(UI.statusText({ state: 'progressing', received: 1024, total: 4096 }, 1024)).toBe('1 KB of 4 KB · 1 KB/s · 3 sec left');
    expect(UI.statusText({ state: 'progressing', received: 2048, total: 0 }, 0)).toBe('2 KB so far');
    expect(UI.statusText({ state: 'paused', received: 1024, total: 2048 })).toBe('Paused · 1 KB of 2 KB');
    expect(UI.statusText({ state: 'completed', total: 2048, missing: true })).toBe('File moved or deleted');
    expect(UI.statusText({ state: 'completed', total: 2048, risky: true })).toContain('can run code');
    expect(UI.actionsFor({ state: 'progressing' })).toEqual(['pause', 'cancel']);
    expect(UI.actionsFor({ state: 'paused' })).toEqual(['resume', 'cancel']);
    expect(UI.actionsFor({ state: 'interrupted', canResume: false })).toEqual(['retry', 'remove']);
    expect(UI.actionsFor({ state: 'interrupted', canResume: true })).toEqual(['resume', 'retry', 'remove']);
    expect(UI.actionsFor({ state: 'completed' })).toEqual(['open', 'show', 'remove']);
    expect(UI.actionsFor({ state: 'completed', missing: true })).toEqual(['remove']);
  });
});

test.describe('downloading', () => {
  test('a download opens the panel, finishes, and the file on disk has exactly the bytes sent', async () => {
    const s = await serve();
    try {
      const { app, page, folder } = await start();
      await go(page, `${s.base}/small`);
      await expect(page.getByTestId('dl-panel')).toBeVisible();
      await waitDone(page);
      const [d] = await rows(page);
      expect(d).toMatchObject({ name: 'small.bin', state: 'completed', total: 5000, url: `${s.base}/small`, risky: false, missing: false });
      expect(Buffer.compare(fs.readFileSync(path.join(folder, 'small.bin')), BODY(5000))).toBe(0);
      await expect(page.getByTestId(`dl-name-${d.id}`)).toHaveText('small.bin');
      await expect(page.getByTestId(`dl-status-${d.id}`)).toContainText('4.9 KB');
      await expect(page.getByTestId('dl-badge')).toBeHidden();
      await expect(page.getByTestId(`dl-open-${d.id}`)).toBeVisible();
      await expect(page.getByTestId(`dl-show-${d.id}`)).toBeVisible();
      await app.close();
    } finally { s.server.close(); }
  });

  test('a new tab that only became a download is closed, so no empty tab is left behind; a real page stays', async () => {
    const s = await serve();
    try {
      const { app, page } = await start();
      const count = () => page.evaluate(() => window.__aura.tabs().length);
      const before = await count();
      await go(page, `${s.base}/small`);
      await waitDone(page);
      await expect.poll(count).toBe(before);
      expect(await page.evaluate(() => window.__aura.tabs().some((t) => t.url.endsWith('/small')))).toBe(false);
      await app.close();
    } finally { s.server.close(); }
  });

  test('a download started from a page you are viewing leaves that page open', async () => {
    const s = await serve();
    try {
      const { app, page } = await start();
      await go(page, `${s.base}/page`);
      await expect.poll(() => page.evaluate(() => window.__aura.tabs().some((t) => t.title === 'Files'))).toBe(true);
      const before = await page.evaluate(() => window.__aura.tabs().length);
      await app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => w.getType() === 'webview').at(-1).executeJavaScript("document.getElementById('dl').click()"));
      await waitDone(page);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => window.__aura.tabs().length)).toBe(before);
      expect(await page.evaluate(() => window.__aura.tabs().some((t) => t.title === 'Files'))).toBe(true);
      await app.close();
    } finally { s.server.close(); }
  });

  test('the same file twice is saved as "name (1)", never overwritten', async () => {
    const s = await serve();
    try {
      const { app, page, folder } = await start();
      await go(page, `${s.base}/small`);
      await waitDone(page, 1);
      await go(page, `${s.base}/small`);
      await waitDone(page, 2);
      expect(fs.readdirSync(folder).sort()).toEqual(['small (1).bin', 'small.bin']);
      expect((await rows(page)).map((d) => d.name).sort()).toEqual(['small (1).bin', 'small.bin']);
      await app.close();
    } finally { s.server.close(); }
  });

  test('a file name with ../ in it cannot leave the downloads folder', async () => {
    const s = await serve();
    try {
      const parent = tmp('harx-parent-');
      const folder = path.join(parent, 'dl');
      fs.mkdirSync(folder);
      const { app, page } = await start({ folder });
      await go(page, `${s.base}/evil`);
      await waitDone(page);
      const saved = fs.readdirSync(folder);
      expect(saved).toHaveLength(1);
      expect(saved[0]).not.toMatch(/[\\/]/); // a plain file name, inside the folder
      expect(saved[0]).toContain('escape.txt');
      expect(fs.existsSync(path.join(parent, 'escape.txt'))).toBe(false);
      expect(fs.existsSync(path.join(parent, '..', 'escape.txt'))).toBe(false);
      await app.close();
    } finally { s.server.close(); }
  });

  test('pause stops the bytes, resume finishes the file, and the badge shows while it runs', async () => {
    const s = await serve();
    try {
      const { app, page, folder } = await start();
      await go(page, `${s.base}/big`);
      await expect(page.getByTestId('dl-badge')).toHaveText('1');
      await expect.poll(async () => (await rows(page))[0].received).toBeGreaterThan(0);
      const id = (await rows(page))[0].id;
      await page.getByTestId(`dl-pause-${id}`).click();
      await expect(page.getByTestId(`dl-status-${id}`)).toContainText('Paused');
      const frozen = (await rows(page))[0].received;
      await page.waitForTimeout(700);
      expect((await rows(page))[0].received).toBe(frozen);
      expect((await rows(page))[0].state).toBe('paused');
      await expect(page.getByTestId('dl-badge')).toHaveText('1'); // a paused download still counts

      await page.getByTestId(`dl-resume-${id}`).click();
      await waitDone(page);
      expect(Buffer.compare(fs.readFileSync(path.join(folder, 'big.bin')), BODY(200000))).toBe(0);
      await expect(page.getByTestId('dl-badge')).toBeHidden();
      await app.close();
    } finally { s.server.close(); }
  });

  test('cancel removes the row and leaves no file', async () => {
    const s = await serve();
    try {
      const { app, page, folder } = await start();
      await go(page, `${s.base}/big`);
      await expect.poll(async () => (await rows(page)).length).toBe(1);
      const id = (await rows(page))[0].id;
      await page.getByTestId(`dl-cancel-${id}`).click();
      await expect(page.getByTestId(`dl-item-${id}`)).toHaveCount(0);
      await expect.poll(() => rows(page)).toEqual([]);
      await expect(page.getByTestId('dl-empty')).toBeVisible();
      expect(fs.readdirSync(folder).filter((f) => !f.endsWith('.crdownload'))).toEqual([]);
      await app.close();
    } finally { s.server.close(); }
  });

  test('a download that breaks half-way says so, and Retry fetches it again', async () => {
    test.setTimeout(120000);
    const s = await serve();
    try {
      const { app, page, folder } = await start();
      await go(page, `${s.base}/flaky`);
      await expect.poll(async () => (await rows(page))[0]?.state, { timeout: 40000 }).toBe('interrupted');
      const failed = (await rows(page))[0];
      s.state.failing = false; // the server is healthy again
      await expect(page.getByTestId(`dl-retry-${failed.id}`)).toBeVisible();
      await page.getByTestId(`dl-retry-${failed.id}`).click();
      await waitDone(page);
      const after = await rows(page);
      expect(after).toHaveLength(1); // the failed row was replaced by the new attempt
      expect(after[0].id).not.toBe(failed.id);
      expect(s.hits['/flaky']).toBeGreaterThanOrEqual(2);
      expect(fs.statSync(path.join(folder, 'flaky.bin')).size).toBe(50000);
      await app.close();
    } finally { s.server.close(); }
  });
});

test.describe('safety', () => {
  test('files that can run code are flagged, and Open refuses without the confirmation', async () => {
    const s = await serve();
    try {
      const { app, page } = await start();
      await go(page, `${s.base}/setup`);
      await waitDone(page);
      const [d] = await rows(page);
      expect(d.risky).toBe(true);
      await expect(page.getByTestId(`dl-status-${d.id}`)).toContainText('can run code');
      expect(await page.evaluate((id) => window.aura.downloads.act(id, 'open'), d.id)).toBe(false); // no confirmation
      // the button asks first; answering "cancel" opens nothing
      let asked = '';
      page.once('dialog', (dlg) => { asked = dlg.message(); dlg.dismiss(); });
      await page.getByTestId(`dl-open-${d.id}`).click();
      await expect.poll(() => asked).toContain('setup.exe');
      await app.close();
    } finally { s.server.close(); }
  });

  test('actions work only on downloads Harx knows by id: unknown ids, paths and odd values do nothing', async () => {
    const { app, page } = await start();
    for (const bad of ['nope', '', '/etc/passwd', '../../x', 42, null, undefined, { a: 1 }]) {
      for (const what of ['open', 'show', 'remove', 'cancel', 'retry', 'pause', 'resume', 'format-disk']) {
        expect(await page.evaluate(([id, w]) => window.aura.downloads.act(id, w), [bad, what])).toBe(false);
      }
    }
    await app.close();
  });

  test('the download folder setting refuses relative paths, missing folders and files', async () => {
    const { app, page, folder } = await start();
    const set = (v) => page.evaluate((x) => window.aura.downloads.setSettings(x), v);
    expect((await set({ folder: 'relative' })).folder).toBe('');
    expect((await set({ folder: path.join(folder, 'nope') })).folder).toBe('');
    expect((await set({ folder: 42, askWhere: 'yes' })).askWhere).toBe(false);
    expect((await set({ folder })).folder).toBe(folder);
    expect((await set({ evil: true })).evil).toBeUndefined();
    await app.close();
  });
});

test.describe('history and settings', () => {
  test('finished downloads are still listed after a restart; a deleted file says so; Remove forgets the entry only', async () => {
    const s = await serve();
    try {
      const first = await start();
      await go(first.page, `${s.base}/small`);
      await waitDone(first.page);
      await first.app.close();

      const again = await start({ folder: first.folder, profileDir: first.userData });
      const [d] = await rows(again.page);
      expect(d).toMatchObject({ name: 'small.bin', state: 'completed', missing: false });
      fs.unlinkSync(path.join(first.folder, 'small.bin'));
      await again.page.getByTestId('btn-downloads').click();
      await expect(again.page.getByTestId('dl-panel')).toBeVisible();
      await expect(again.page.getByTestId(`dl-status-${(await rows(again.page))[0].id}`)).toContainText('File moved or deleted');
      const id = (await rows(again.page))[0].id;
      await expect(again.page.getByTestId(`dl-open-${id}`)).toHaveCount(0);
      await again.page.getByTestId(`dl-remove-${id}`).click();
      await expect(again.page.getByTestId('dl-empty')).toBeVisible();
      await again.app.close();

      const third = await start({ folder: first.folder, profileDir: first.userData });
      expect(await rows(third.page)).toEqual([]);
      await third.app.close();
    } finally { s.server.close(); }
  });

  test('"Clear finished" keeps what is still downloading; Esc and clicking outside close the panel', async () => {
    const s = await serve();
    try {
      const { app, page } = await start();
      await go(page, `${s.base}/small`);
      await waitDone(page);
      await go(page, `${s.base}/big`);
      await expect.poll(async () => (await rows(page)).filter((d) => d.state === 'progressing').length).toBe(1);
      await page.getByTestId('dl-clear').click();
      await expect.poll(async () => (await rows(page)).map((d) => d.name)).toEqual(['big.bin']);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('dl-panel')).toBeHidden();
      await page.getByTestId('btn-downloads').click();
      await expect(page.getByTestId('dl-panel')).toBeVisible();
      await page.getByTestId('btn-bookmark').click({ force: true }).catch(() => {});
      await page.mouse.click(600, 500);
      await expect(page.getByTestId('dl-panel')).toBeHidden();
      await waitDone(page);
      await app.close();
    } finally { s.server.close(); }
  });

  test('Settings shows the folder, can reset it to the default, and finds the page by "download"', async () => {
    const { app, page, folder } = await start();
    await page.evaluate(() => window.__aura.settingsPage.open('downloads'));
    await expect(page.getByTestId('dl-path')).toHaveText(folder);
    await expect(page.getByTestId('sp-dlask')).not.toBeChecked();
    await page.getByTestId('sp-dlask').check();
    await expect.poll(() => page.evaluate(() => window.aura.downloads.settings().then((x) => x.askWhere))).toBe(true);
    await page.getByTestId('dl-default').click();
    await expect(page.getByTestId('dl-path')).not.toHaveText(folder);
    await page.getByTestId('spage-search').fill('download');
    await expect(page.getByTestId('spage-row-dlfolder')).toBeVisible();
    await app.close();
  });
});
