'use strict';

/* The password manager's doors. The browser window may manage entries; web pages may only say "I have a sign-in
 * form" and "this was submitted". A saved password reaches the window only when the person presses Reveal. */

const fs = require('fs');
const path = require('path');
const { ipcMain, BrowserWindow, clipboard, powerMonitor, webContents } = require('electron');
const { createVault, originOf, siteFrom, generate } = require('./vault');

const PENDING_MS = 3 * 60 * 1000;
const CLIPBOARD_MS = 30 * 1000;
const LOCK_CHOICES = [1, 5, 10, 30, 60];

/** Runs inside the page. Checks the address again there, so a page that navigated gets nothing. */
const fillScript = (origin, username, password) => `((origin, username, password) => {
  if (location.origin !== origin) return false;
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const pass = [...document.querySelectorAll('input[type="password"]')].find((el) => visible(el) && !el.disabled && !el.readOnly && !/new-password/i.test(el.autocomplete || ''));
  if (!pass) return false;
  const set = (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const inputs = [...(pass.form || document).querySelectorAll('input')];
  const user = inputs.slice(0, inputs.indexOf(pass)).reverse().find((el) => visible(el) && !el.disabled && !el.readOnly && ['text', 'email', 'tel', ''].includes(el.getAttribute('type') || ''));
  if (user && username) set(user, username);
  set(pass, password);
  pass.focus();
  return true;
})(${[origin, username, password].map((v) => JSON.stringify(v)).join(',')})`;

function register({ userDataDir, isChromeWindow, isPrivateWindow }) {
  const vault = createVault(userDataDir);
  const prefsFile = path.join(userDataDir, 'password-prefs.json');
  const prefs = { offerSave: true, autoLock: 10, never: [] };
  try {
    const p = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
    if (typeof p.offerSave === 'boolean') prefs.offerSave = p.offerSave;
    if (LOCK_CHOICES.includes(p.autoLock)) prefs.autoLock = p.autoLock;
    if (Array.isArray(p.never)) prefs.never = p.never.filter((o) => originOf(o) === o).slice(0, 500);
  } catch { /* defaults */ }
  const savePrefs = () => { try { fs.writeFileSync(prefsFile, JSON.stringify(prefs)); } catch { /* read-only folder */ } };

  const broadcast = () => BrowserWindow.getAllWindows().forEach((w) => { if (!w.isDestroyed()) w.webContents.send('vault:changed', state()); });
  let lockTimer = null;
  const pending = new Map(); // offer id -> { origin, username, password, hostId, at }
  const usernames = new Map(); // guest id -> { origin, username, at }
  let seq = 0;

  function lock() {
    clearTimeout(lockTimer);
    if (!vault.unlocked()) return;
    vault.lock();
    broadcast();
  }
  function touch() {
    clearTimeout(lockTimer);
    if (vault.unlocked()) lockTimer = setTimeout(lock, prefs.autoLock * 60000);
  }
  powerMonitor.on('suspend', lock);
  powerMonitor.on('lock-screen', lock);

  const state = () => ({ exists: vault.exists(), unlocked: vault.unlocked(), offerSave: prefs.offerSave, autoLock: prefs.autoLock, never: [...prefs.never] });

  const handle = (channel, fn) => ipcMain.handle(channel, async (e, arg) => {
    if (!isChromeWindow(e.sender)) return null;
    const out = await fn(e, arg || {});
    if (vault.unlocked()) touch();
    return out;
  });
  const changed = (r) => { if (r && r.ok !== false) broadcast(); return r; };

  handle('vault:state', () => state());
  handle('vault:create', async (_e, { master }) => changed(await vault.create(master)));
  handle('vault:unlock', async (_e, { master }) => changed(await vault.unlock(master)));
  handle('vault:lock', () => { lock(); return { ok: true }; });
  handle('vault:change-master', (_e, { current, next }) => vault.changeMaster(current, next));
  handle('vault:destroy', (_e, { confirmed }) => (confirmed === true ? changed(vault.destroy()) : { ok: false }));
  handle('vault:list', () => vault.list());
  handle('vault:save', (_e, { id, site, username, password }) => changed(vault.save({ id, origin: siteFrom(site), username, password })));
  handle('vault:remove', (_e, { id }) => changed({ ok: vault.remove(id) }));
  handle('vault:reveal', (_e, { id }) => { const x = vault.get(id); return x ? x.password : null; });
  handle('vault:copy', (_e, { id }) => {
    const x = vault.get(id);
    if (!x) return false;
    clipboard.writeText(x.password);
    setTimeout(() => { if (clipboard.readText() === x.password) clipboard.clear(); }, CLIPBOARD_MS);
    return true;
  });
  handle('vault:generate', () => generate());
  handle('vault:set-prefs', (_e, patch) => {
    if (typeof patch.offerSave === 'boolean') prefs.offerSave = patch.offerSave;
    if (LOCK_CHOICES.includes(patch.autoLock)) prefs.autoLock = patch.autoLock;
    if (typeof patch.allow === 'string') prefs.never = prefs.never.filter((o) => o !== patch.allow);
    savePrefs();
    broadcast();
    return state();
  });

  /* ------------------------------------------------------------ pages */
  const guestOf = (hostId, wcId) => {
    const wc = Number.isInteger(wcId) ? webContents.fromId(wcId) : null;
    return wc && wc.getType() === 'webview' && wc.hostWebContents && wc.hostWebContents.id === hostId ? wc : null;
  };

  handle('vault:matches', (e, { wcId }) => {
    const guest = guestOf(e.sender.id, wcId);
    const origin = guest && originOf(guest.getURL());
    return origin ? { origin, entries: vault.matches(origin) } : null;
  });

  handle('vault:fill', async (e, { wcId, id }) => {
    const guest = guestOf(e.sender.id, wcId);
    const entry = vault.get(id);
    if (!guest || !entry || originOf(guest.getURL()) !== entry.origin) return false; // only ever on its own site
    try { return await guest.executeJavaScript(fillScript(entry.origin, entry.username, entry.password)); } catch { return false; }
  });

  handle('vault:answer', (e, { offerId, decision }) => {
    const p = pending.get(offerId);
    if (!p || p.hostId !== e.sender.id || Date.now() - p.at > PENDING_MS) return { ok: false, error: 'That offer expired. Sign in again to save it.', code: 'EXPIRED' };
    if (decision === 'never') {
      if (!prefs.never.includes(p.origin)) prefs.never.push(p.origin);
      savePrefs();
    } else if (decision === 'save') {
      const r = vault.save(p);
      if (!r.ok) return r; // locked or no vault yet: keep the offer so it can be saved after unlocking
      broadcast();
    }
    pending.delete(offerId);
    return { ok: true };
  });

  // The sender must be the top frame of a web page. Returns where to send the news, or null.
  const fromPage = (e) => {
    const guest = e.sender;
    if (guest.getType() !== 'webview' || !e.senderFrame || e.senderFrame !== guest.mainFrame) return null;
    const origin = originOf(e.senderFrame.url);
    const host = guest.hostWebContents;
    return origin && host && !host.isDestroyed() && isChromeWindow(host) ? { guest, host, origin } : null;
  };

  ipcMain.on('vault:form', (e) => {
    const p = fromPage(e);
    if (p && vault.exists()) p.host.send('vault:form', { wcId: p.guest.id, origin: p.origin });
  });

  ipcMain.on('vault:username', (e, msg) => {
    const p = fromPage(e);
    const username = msg && typeof msg.username === 'string' ? msg.username.slice(0, 200) : '';
    if (p && username) usernames.set(p.guest.id, { origin: p.origin, username, at: Date.now() });
  });

  ipcMain.on('vault:submitted', (e, msg) => {
    const p = fromPage(e);
    if (!p || !msg || typeof msg.password !== 'string' || !msg.password || msg.password.length > 500) return;
    // Private windows fill but never save.
    if (!prefs.offerSave || prefs.never.includes(p.origin) || isPrivateWindow(p.host)) return;
    let username = typeof msg.username === 'string' ? msg.username.slice(0, 200) : '';
    const step = usernames.get(p.guest.id);
    if (!username && step && step.origin === p.origin && Date.now() - step.at < PENDING_MS) ({ username } = step);
    const known = vault.find(p.origin, username);
    if (known && known.password === msg.password) return;
    for (const [id, x] of pending) if (x.hostId === p.host.id && x.origin === p.origin) pending.delete(id);
    for (const [id, x] of pending) if (Date.now() - x.at > PENDING_MS) pending.delete(id);
    const offerId = ++seq;
    pending.set(offerId, { origin: p.origin, username, password: msg.password, hostId: p.host.id, at: Date.now() });
    // No password in this message.
    p.host.send('vault:offer', { offerId, wcId: p.guest.id, origin: p.origin, username, update: !!known });
  });
}

module.exports = { register };
