'use strict';

/* The sync doors. The folder can only be one the person picked in the system dialog. The passphrase is kept for
 * later launches only if the system can encrypt it (Windows, macOS, a Linux keyring); otherwise it is asked again. */

const fs = require('fs');
const path = require('path');
const { ipcMain, BrowserWindow, dialog, safeStorage } = require('electron');
const sync = require('./sync');

const BAD = 'That passphrase does not open the file in this folder (or the file is damaged).';

function register({ userDataDir, isChromeWindow, isPrivateWindow }) {
  const prefsFile = path.join(userDataDir, 'sync-prefs.json');
  let prefs = {};
  try { prefs = JSON.parse(fs.readFileSync(prefsFile, 'utf8')) || {}; } catch { prefs = {}; }
  const savePrefs = () => { try { fs.writeFileSync(prefsFile, JSON.stringify(prefs), { mode: 0o600 }); } catch { /* read-only folder */ } };

  const memory = new Map(); // profile -> passphrase
  const picked = new Map(); // window id -> folder chosen but not yet connected
  const last = new Map(); // profile -> time of the last good sync
  let queue = Promise.resolve(); // one sync at a time

  const canKeep = () => safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text');
  const passphraseFor = (profile) => {
    if (memory.has(profile)) return memory.get(profile);
    const p = prefs[profile];
    if (p && p.secret && canKeep()) {
      try { const s = safeStorage.decryptString(Buffer.from(p.secret, 'base64')); memory.set(profile, s); return s; } catch { /* another user or computer */ }
    }
    return null;
  };
  const status = (profile) => ({
    folder: (prefs[profile] && prefs[profile].folder) || '',
    ready: !!(prefs[profile] && passphraseFor(profile)),
    remembers: canKeep(),
    lastSync: last.get(profile) || null,
  });

  const handle = (channel, fn) => ipcMain.handle(channel, async (e, arg = {}) => {
    if (!isChromeWindow(e.sender) || isPrivateWindow(e.sender)) return null;
    if (typeof arg.profile !== 'string' || !/^[\w:.-]{1,80}$/.test(arg.profile) || arg.profile === '__proto__') return null;
    return fn(e, arg);
  });

  handle('sync:status', (_e, { profile }) => status(profile));

  handle('sync:choose-folder', async (e) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Choose a folder for Harx sync', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return '';
    picked.set(e.sender.id, r.filePaths[0]);
    return r.filePaths[0];
  });

  handle('sync:connect', async (e, { profile, passphrase }) => {
    const chosen = picked.get(e.sender.id);
    const folder = chosen || (prefs[profile] && prefs[profile].folder);
    if (!folder) return { ok: false, error: 'Choose a folder first.' };
    if (typeof passphrase !== 'string' || passphrase.length < sync.MIN_PASSPHRASE || passphrase.length > 256) return { ok: false, error: `The passphrase needs at least ${sync.MIN_PASSPHRASE} characters.` };
    try {
      if (!fs.statSync(folder).isDirectory()) throw new Error('not a folder');
    } catch { return { ok: false, error: 'That folder cannot be opened.' }; }
    try { await sync.readFile(folder, passphrase); } catch { return { ok: false, error: BAD }; }
    memory.set(profile, passphrase);
    prefs[profile] = { folder };
    if (canKeep()) prefs[profile].secret = safeStorage.encryptString(passphrase).toString('base64');
    savePrefs();
    picked.delete(e.sender.id);
    return { ok: true, fresh: !!chosen };
  });

  handle('sync:disconnect', (e, { profile }) => {
    delete prefs[profile];
    memory.delete(profile);
    last.delete(profile);
    picked.delete(e.sender.id);
    savePrefs();
    return { ok: true }; // the file in the folder is left where it is
  });

  handle('sync:run', (_e, { profile, local, base }) => {
    const job = async () => {
      const passphrase = passphraseFor(profile);
      const folder = prefs[profile] && prefs[profile].folder;
      if (!passphrase || !folder) return { ok: false, error: 'Sync is not set up.' };
      let remote;
      try {
        if (!fs.statSync(folder).isDirectory()) throw new Error('not a folder');
        remote = await sync.readFile(folder, passphrase);
      } catch (err) {
        return { ok: false, error: err.code === 'ENOENT' ? 'The sync folder is not there.' : BAD };
      }
      const merged = sync.merge(base, local, remote);
      try {
        if (!remote || !sync.same(merged, sync.clean(remote))) await sync.writeFile(folder, passphrase, merged);
      } catch { return { ok: false, error: 'Could not write to the sync folder.' }; }
      last.set(profile, Date.now());
      return { ok: true, merged };
    };
    const result = queue.then(job, job);
    queue = result.catch(() => {});
    return result;
  });
}

module.exports = { register };
