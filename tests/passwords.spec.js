// Password manager: the vault on its own (unit), then saving, filling and managing in the real app against a local
// sign-in page. Security checks: nothing readable on disk, exact-site matching, no saving in private windows, pages
// cannot reach the vault, wrong master passwords are slowed down, a tampered file is refused.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { test, expect } = require('@playwright/test');
const { launch, settled } = require('./helpers');
const { createVault, originOf, siteFrom, generate } = require('../src/main/vault');

const MASTER = 'correct horse battery';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'harx-vault-'));

test.describe('vault (unit)', () => {
  test('originOf: https anywhere, http only on this computer', () => {
    expect(originOf('https://Bank.Example.com:443/login?x=1')).toBe('https://bank.example.com');
    expect(originOf('http://127.0.0.1:8080/a')).toBe('http://127.0.0.1:8080');
    expect(originOf('http://localhost/a')).toBe('http://localhost');
    for (const bad of ['http://bank.example.com', 'http://localhost.evil.com', 'file:///etc/passwd', 'data:text/html,x', 'javascript:1', '', null]) expect(originOf(bad)).toBeNull();
    expect(siteFrom('bank.example.com/login')).toBe('https://bank.example.com');
    for (const bad of ['', '  ', 'two words', 'http://insecure.com']) expect(siteFrom(bad)).toBeNull();
  });

  test('generate: length limits and every kind of character', () => {
    expect(generate()).toHaveLength(20);
    expect(generate(1)).toHaveLength(12);
    expect(generate(999)).toHaveLength(64);
    for (let i = 0; i < 50; i++) {
      const p = generate(12);
      for (const set of [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/]) expect(p).toMatch(set);
    }
    expect(new Set(Array.from({ length: 50 }, () => generate())).size).toBe(50);
  });

  test('master password boundaries: 7 refused, 8 and 256 accepted, 257 refused', async () => {
    expect((await createVault(tmp()).create('1234567')).code).toBe('WEAK');
    expect((await createVault(tmp()).create('12345678')).ok).toBe(true);
    expect((await createVault(tmp()).create('a'.repeat(256))).ok).toBe(true);
    expect((await createVault(tmp()).create('a'.repeat(257))).code).toBe('WEAK');
  });

  test('round trip: encrypted on disk, locked means nothing, a second create is refused', async () => {
    const dir = tmp();
    const v = createVault(dir);
    await v.create(MASTER);
    expect(v.save({ origin: 'https://bank.example.com', username: 'harshal', password: 'S3cret!pw' }).ok).toBe(true);
    const onDisk = fs.readFileSync(v.file, 'utf8');
    for (const word of ['S3cret', 'harshal', 'bank.example', MASTER]) expect(onDisk).not.toContain(word);
    v.lock();
    expect(v.list()).toEqual([]);
    expect(v.save({ origin: 'https://a.com', password: 'x' }).code).toBe('LOCKED');
    const again = createVault(dir);
    expect((await again.create(MASTER)).code).toBe('EXISTS');
    expect((await again.unlock(MASTER)).ok).toBe(true);
    expect(again.list()).toHaveLength(1);
    expect(again.get(again.list()[0].id).password).toBe('S3cret!pw');
    expect(JSON.stringify(again.list())).not.toContain('S3cret'); // listing never carries passwords
  });

  test('matching is by exact origin', async () => {
    const v = createVault(tmp());
    await v.create(MASTER);
    v.save({ origin: 'https://bank.example.com', username: 'u', password: 'p' });
    expect(v.matches('https://bank.example.com')).toHaveLength(1);
    for (const other of ['https://example.com', 'https://evil.bank.example.com', 'https://bank.example.com.evil.com', 'https://bank.example.com:8443']) expect(v.matches(other)).toEqual([]);
  });

  test('same site and user updates; bad input is refused; delete works', async () => {
    const v = createVault(tmp());
    await v.create(MASTER);
    v.save({ origin: 'https://a.com', username: 'u', password: 'one' });
    v.save({ origin: 'https://a.com', username: 'u', password: 'two' });
    expect(v.list()).toHaveLength(1);
    expect(v.find('https://a.com', 'u').password).toBe('two');
    expect(v.save({ origin: 'http://a.com', password: 'x' }).code).toBe('BAD_SITE');
    expect(v.save({ origin: 'https://b.com', password: '' }).code).toBe('BAD_PASSWORD');
    expect(v.save({ origin: 'https://b.com', password: 'x'.repeat(501) }).code).toBe('BAD_PASSWORD');
    expect(v.save({ origin: 'https://b.com', username: 'x'.repeat(201), password: 'p' }).code).toBe('BAD_USER');
    expect(v.save({ id: 'nope', origin: 'https://b.com', password: 'p' }).code).toBe('GONE');
    v.save({ origin: 'https://a.com', username: 'other', password: 'p' });
    const other = v.find('https://a.com', 'other');
    expect(v.save({ id: other.id, origin: 'https://a.com', username: 'u' }).code).toBe('DUPLICATE');
    expect(v.remove(other.id)).toBe(true);
    expect(v.remove(other.id)).toBe(false);
  });

  test('wrong tries are slowed down after five', async () => {
    let clock = 0;
    const v = createVault(tmp(), { now: () => clock });
    await v.create(MASTER);
    v.lock();
    for (let i = 0; i < 5; i++) expect((await v.unlock('wrong password')).code).toBe('WRONG');
    expect((await v.unlock(MASTER)).code).toBe('WAIT');
    clock += 1001;
    expect((await v.unlock(MASTER)).ok).toBe(true);
  });

  test('change of master password; a tampered or weakened file is refused', async () => {
    const dir = tmp();
    const v = createVault(dir);
    await v.create(MASTER);
    v.save({ origin: 'https://a.com', password: 'p' });
    expect((await v.changeMaster('not it at all', 'another secret 1')).code).toBe('WRONG');
    expect((await v.changeMaster(MASTER, 'short')).code).toBe('WEAK');
    expect((await v.changeMaster(MASTER, 'another secret 1')).ok).toBe(true);
    v.lock();
    expect((await v.unlock(MASTER)).code).toBe('WRONG');
    expect((await v.unlock('another secret 1')).ok).toBe(true);
    v.lock();
    const good = JSON.parse(fs.readFileSync(v.file, 'utf8'));
    const data = Buffer.from(good.data, 'base64');
    data[0] ^= 1;
    for (const bad of [{ ...good, data: data.toString('base64') }, { ...good, kdf: { ...good.kdf, N: 2 ** 14 } }, { ...good, kdf: { ...good.kdf, N: 2 ** 30 } }]) {
      fs.writeFileSync(v.file, JSON.stringify(bad));
      expect((await createVault(dir).unlock('another secret 1')).ok).toBe(false);
    }
  });

  test('erasing removes the file', async () => {
    const v = createVault(tmp());
    await v.create(MASTER);
    v.destroy();
    expect(v.exists()).toBe(false);
    expect(v.unlocked()).toBe(false);
  });
});

const LOGIN = `<!doctype html><title>Bank</title><body>
<form id="f" action="/home" method="get" >
<input id="u" name="username" autocomplete="username"><input id="p" type="password" autocomplete="current-password">
<button id="go" type="submit">Sign in</button></form></body>`;

async function serve() {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(req.url.startsWith('/home') ? '<title>Home</title><p>Welcome' : LOGIN);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
const go = async (page, url) => {
  await page.getByTestId('address-bar').fill(url);
  await page.getByTestId('address-bar').dispatchEvent('keydown', { key: 'Enter' });
  await settled(page, url);
};
const inPage = (page, code) => page.evaluate((c) => document.querySelector('webview:not(.hidden)').executeJavaScript(c), code);
const openManager = (page) => page.evaluate(() => window.__aura.passwords.open());
const createVaultUi = async (page) => {
  await openManager(page);
  await page.getByTestId('pw-master').fill(MASTER);
  await page.getByTestId('pw-master2').fill(MASTER);
  await page.getByTestId('pw-create').click();
  await expect(page.getByTestId('pw-list')).toBeVisible();
  await page.getByTestId('pw-close').click();
};
// Real key presses inside the page, so the submit is a trusted one.
const signIn = async (page, user, pass) => {
  await expect.poll(() => inPage(page, "!!document.getElementById('p')")).toBe(true);
  await inPage(page, `document.getElementById('u').value=${JSON.stringify(user)};document.getElementById('p').value=${JSON.stringify(pass)};document.getElementById('go').focus()`);
  await page.evaluate(() => {
    const wv = document.querySelector('webview:not(.hidden)');
    wv.focus();
    wv.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
    wv.sendInputEvent({ type: 'char', keyCode: '\r' });
    wv.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
  });
  await expect.poll(() => inPage(page, 'location.pathname')).toBe('/home');
  // Give the keyboard back to the browser window; a key press could hang if it stayed with the page on a slow machine.
  await page.evaluate(() => document.querySelector('webview:not(.hidden)').blur());
};
const addEntry = (page, site, username, password) => page.evaluate(([s, u, p]) => window.aura.vault.save({ site: s, username: u, password: p }), [site, username, password]);

test.describe('in the browser', () => {
  let s;
  test.beforeEach(async () => { s = await serve(); });
  test.afterEach(() => { s.server.close(); });

  test('set up the vault: mismatch and short passwords are refused', async () => {
    const { app, page } = await launch();
    await openManager(page);
    await expect(page.getByTestId('pw-warning')).toContainText('cannot recover');
    await page.getByTestId('pw-master').fill(MASTER);
    await page.getByTestId('pw-master2').fill('something else!');
    await page.getByTestId('pw-create').click();
    await expect(page.getByTestId('pw-message')).toContainText('different');
    await page.getByTestId('pw-master').fill('short');
    await page.getByTestId('pw-master2').fill('short');
    await page.getByTestId('pw-create').click();
    await expect(page.getByTestId('pw-message')).toContainText('at least 8');
    await app.close();
  });

  test('sign in, save, come back, fill', async () => {
    const { app, page, userData } = await launch();
    await createVaultUi(page);
    await go(page, `${s.base}/login`);
    await signIn(page, 'harshal', 'S3cret!pw');
    await expect(page.getByTestId('pwbar-text')).toHaveText(`Save password for harshal on ${s.base}?`);
    await page.getByTestId('pwbar-save').click();
    await expect(page.getByTestId('pwbar')).toBeHidden();
    expect(fs.readFileSync(path.join(userData, 'passwords.vault'), 'utf8')).not.toContain('S3cret');

    await go(page, `${s.base}/again`);
    await expect(page.getByTestId('pwbar-text')).toContainText('as harshal');
    expect(await inPage(page, "document.getElementById('p').value")).toBe(''); // nothing until you click
    await page.getByTestId('pwbar-fill').click();
    await expect.poll(() => inPage(page, "document.getElementById('p').value")).toBe('S3cret!pw');
    expect(await inPage(page, "document.getElementById('u').value")).toBe('harshal');

    // Same password again: no question. A new one: "Update".
    await signIn(page, 'harshal', 'S3cret!pw');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('pwbar-save')).toHaveCount(0);
    await go(page, `${s.base}/again2`);
    await signIn(page, 'harshal', 'N3w-password');
    await expect(page.getByTestId('pwbar-text')).toContainText('Update password');
    await page.getByTestId('pwbar-save').click();
    await openManager(page);
    await expect(page.getByTestId('pw-row')).toHaveCount(1);
    await page.getByTestId('pw-show').click();
    await expect(page.getByTestId('pw-secret')).toHaveText('N3w-password');
    await app.close();
  });

  test('with no vault yet, Save leads to set-up and then saves; "Never here" stops asking', async () => {
    const { app, page } = await launch();
    await go(page, `${s.base}/login`);
    await signIn(page, 'a', 'first-pass');
    await page.getByTestId('pwbar-save').click();
    await page.getByTestId('pw-master').fill(MASTER);
    await page.getByTestId('pw-master2').fill(MASTER);
    await page.getByTestId('pw-create').click();
    await expect(page.getByTestId('pw-row')).toHaveCount(1);
    await page.getByTestId('pw-close').click();

    await go(page, `${s.base}/login2`);
    await signIn(page, 'b', 'second-pass');
    await page.getByTestId('pwbar-never').click();
    await go(page, `${s.base}/login3`);
    await signIn(page, 'c', 'third-pass');
    await page.waitForTimeout(500);
    await expect(page.getByTestId('pwbar-save')).toHaveCount(0);
    await openManager(page);
    await expect(page.getByTestId('pw-never')).toContainText('127.0.0.1');
    await app.close();
  });

  test('a private window never offers to save', async () => {
    const { app, page } = await launch();
    await createVaultUi(page);
    const opened = app.waitForEvent('window');
    await page.evaluate(() => window.aura.newPrivateWindow());
    const priv = await opened;
    await priv.waitForFunction(() => window.__aura && window.__aura.tabs().length > 0);
    await go(priv, `${s.base}/login`);
    await signIn(priv, 'a', 'private-pass');
    await priv.waitForTimeout(500);
    await expect(priv.getByTestId('pwbar-save')).toHaveCount(0);
    await app.close();
  });

  test('locked: the bar asks to unlock, then offers to fill; a wrong password says so', async () => {
    const { app, page } = await launch();
    await createVaultUi(page);
    await addEntry(page, s.base, 'harshal', 'S3cret!pw');
    await addEntry(page, s.base, 'second', 'other-pass');
    await page.evaluate(() => window.aura.vault.lock());
    await go(page, `${s.base}/login`);
    await expect(page.getByTestId('pwbar-text')).toContainText('locked');
    await page.getByTestId('pwbar-unlock').click();
    await page.getByTestId('pw-master').fill('wrong password');
    await page.getByTestId('pw-unlock').click();
    await expect(page.getByTestId('pw-message')).toContainText('Wrong master password');
    await page.getByTestId('pw-master').fill(MASTER);
    await page.getByTestId('pw-unlock').click();
    await page.getByTestId('pw-close').click();
    await page.getByTestId('pwbar-user').selectOption({ label: 'second' });
    await page.getByTestId('pwbar-fill').click();
    await expect.poll(() => inPage(page, "document.getElementById('p').value")).toBe('other-pass');
    await app.close();
  });

  test('another site gets nothing, even when asked directly; pages cannot reach the vault', async () => {
    const other = await serve(); // a different port is a different origin
    const { app, page } = await launch();
    await createVaultUi(page);
    await addEntry(page, s.base, 'harshal', 'S3cret!pw');
    await go(page, `${other.base}/login`);
    await page.waitForTimeout(800);
    await expect(page.getByTestId('pwbar')).toBeHidden();
    const id = (await page.evaluate(() => window.aura.vault.list()))[0].id;
    const filled = await page.evaluate((entry) => window.aura.vault.fill(document.querySelector('webview:not(.hidden)').getWebContentsId(), entry), id);
    expect(filled).toBe(false);
    expect(await inPage(page, "document.getElementById('p').value")).toBe('');
    expect(await inPage(page, "[typeof window.aura, typeof require, typeof window.ipcRenderer].join()")).toBe('undefined,undefined,undefined');
    other.server.close();
    await app.close();
  });

  test('a form submitted by the page itself, without the person, is not recorded as typed', async () => {
    const { app, page } = await launch();
    await createVaultUi(page);
    await go(page, `${s.base}/login`);
    await inPage(page, "document.getElementById('u').value='x';document.getElementById('p').value='y';document.getElementById('f').dispatchEvent(new Event('submit', {cancelable:true}));document.getElementById('go').click()");
    await page.waitForTimeout(500);
    await expect(page.getByTestId('pwbar-save')).toHaveCount(0);
    await app.close();
  });

  test('manage: add, generate, search, edit, delete, lock', async () => {
    const { app, page } = await launch();
    await createVaultUi(page);
    await openManager(page);
    await page.getByTestId('pw-add').click();
    await page.getByTestId('pw-site').fill('http://insecure.example.com');
    await page.getByTestId('pw-username').fill('u1');
    await page.getByTestId('pw-password').fill('p1');
    await page.getByTestId('pw-save').click();
    await expect(page.getByTestId('pw-message')).toContainText('https');
    await page.getByTestId('pw-site').fill('bank.example.com');
    await page.getByTestId('pw-generate').click();
    expect((await page.getByTestId('pw-password').inputValue()).length).toBe(20);
    await page.getByTestId('pw-save').click();
    await expect(page.getByTestId('pw-row-site')).toHaveText('bank.example.com');
    await page.getByTestId('pw-search').fill('nothing-like-this');
    await expect(page.getByTestId('pw-empty')).toBeVisible();
    await page.getByTestId('pw-search').fill('bank');
    await page.getByTestId('pw-edit').click();
    await page.getByTestId('pw-username').fill('renamed');
    await page.getByTestId('pw-save').click();
    await expect(page.getByTestId('pw-row-user')).toHaveText('renamed');
    page.once('dialog', (d) => d.dismiss());
    await page.getByTestId('pw-delete').click();
    await expect(page.getByTestId('pw-row')).toHaveCount(1);
    page.once('dialog', (d) => d.accept());
    await page.getByTestId('pw-delete').click();
    await expect(page.getByTestId('pw-row')).toHaveCount(0);
    await page.getByTestId('pw-lock').click();
    await expect(page.getByTestId('pw-unlock')).toBeVisible();
    await app.close();
  });

  test('opens with Ctrl+Shift+L and closes with Escape', async () => {
    const { app, page } = await launch();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+Shift+L');
    await expect(page.getByTestId('pwpage')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pwpage')).toBeHidden();
    await app.close();
  });
});
