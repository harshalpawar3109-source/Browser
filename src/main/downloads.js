'use strict';

/* The download manager. Every file a page downloads is saved to the downloads folder under a safe, unused name,
   shown in a panel with progress, and listed afterwards. Pause, resume, cancel, retry, open and "show in folder" all
   work on a download's id: the window never sends a path, so a page or a bug cannot make Harx open an arbitrary file. */

const fs = require('fs');
const path = require('path');

const DEFAULTS = { folder: '', askWhere: false };
const MAX_KEPT = 200;
const MAX_NAME = 150;
// Opening these runs code, so the panel asks first.
const RISKY = new Set(['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'hta', 'lnk', 'reg', 'jar', 'dll',
  'sh', 'command', 'app', 'dmg', 'pkg', 'appimage', 'deb', 'rpm', 'apk', 'iso']);
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

let dataFile = null;
let settingsFile = null;
let defaultDir = null;
let settings = { ...DEFAULTS };
let entries = []; // newest first
const live = new Map(); // id -> { item, ses, win }
const sessionOf = new Map(); // id -> the session it came from (kept after it finishes, for Retry)
let nextId = 1;
let notify = () => {};

/* ----------------------------------------------------------------- pure helpers (unit-tested) */

/** A file name that is safe to create: no folders, no characters Windows refuses, never empty, never too long. */
function safeName(raw) {
  let name = String(raw == null ? '' : raw).replace(/[\u0000-\u001f]/g, '');
  name = name.split(/[\\/]/).pop();
  name = name.replace(/[<>:"|?*]/g, '_').replace(/^[. ]+|[. ]+$/g, '');
  if (!name) name = 'download';
  if (WINDOWS_RESERVED.test(name)) name = `_${name}`;
  if (name.length > MAX_NAME) {
    const ext = path.extname(name).slice(0, 20);
    name = name.slice(0, MAX_NAME - ext.length) + ext;
  }
  return name;
}

/** `dir/name`, or `dir/name (1).ext`, `(2)`... when that already exists. Never overwrites. */
function uniquePath(dir, name, exists = fs.existsSync) {
  const ext = path.extname(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  let candidate = path.join(dir, name);
  for (let i = 1; exists(candidate) && i < 10000; i++) candidate = path.join(dir, `${stem} (${i})${ext}`);
  return candidate;
}

function isRisky(name) {
  return RISKY.has(path.extname(String(name || '')).slice(1).toLowerCase());
}

function sanitizeSettings(raw, isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } }) {
  const out = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  if (typeof raw.askWhere === 'boolean') out.askWhere = raw.askWhere;
  if (typeof raw.folder === 'string' && raw.folder && path.isAbsolute(raw.folder) && raw.folder.length < 1000 && isDir(raw.folder)) out.folder = raw.folder;
  return out;
}

/* ----------------------------------------------------------------- state */

function init({ userDataDir, downloadsDir, send }) {
  dataFile = path.join(userDataDir, 'downloads.json');
  settingsFile = path.join(userDataDir, 'download-settings.json');
  defaultDir = downloadsDir;
  notify = send || (() => {});
  try { settings = sanitizeSettings(JSON.parse(fs.readFileSync(settingsFile, 'utf8'))); } catch { settings = { ...DEFAULTS }; }
  try {
    const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    entries = (Array.isArray(saved) ? saved : []).filter(validEntry).slice(0, MAX_KEPT).map((e) => ({ ...e, id: `d${nextId++}` }));
  } catch { entries = []; }
}

function validEntry(e) {
  return e && typeof e === 'object' && typeof e.name === 'string' && typeof e.path === 'string' && e.state === 'completed'
    && Number.isFinite(e.total) && Number.isFinite(e.endedAt) && typeof e.url === 'string';
}

function saveSettings() { try { fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2)); } catch { /* read-only */ } }
function saveEntries() {
  const keep = entries.filter((e) => e.state === 'completed' && !e.private).slice(0, MAX_KEPT) // private downloads leave no list behind
    .map(({ name, path: p, url, total, endedAt, startedAt, risky }) => ({ name, path: p, url, total, endedAt, startedAt, risky, state: 'completed' }));
  try { fs.writeFileSync(dataFile, JSON.stringify(keep, null, 2)); } catch { /* read-only */ }
}

const getSettings = () => ({ ...settings, effectiveFolder: targetDir() });
function setSettings(patch) {
  settings = sanitizeSettings({ ...settings, ...(patch && typeof patch === 'object' ? patch : {}) });
  saveSettings();
  return getSettings();
}

function targetDir() {
  const dir = settings.folder || defaultDir;
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* reported when the save fails */ }
  return dir;
}

function snapshot(e) {
  const { path: p, ...rest } = e;
  return { ...rest, folder: p ? path.dirname(p) : '', missing: e.state === 'completed' && !!p && !fs.existsSync(p) };
}
const list = ({ private: priv = false } = {}) => entries.filter((e) => !!e.private === !!priv).map(snapshot);

/* ----------------------------------------------------------------- downloads from pages */

/** Call from a session's `will-download`. `win` is the browser window that owns the tab (null if none). */
function handle(item, ses, win, sourceId = 0) {
  const name = safeName(item.getFilename());
  const entry = {
    id: `d${nextId++}`, name, url: item.getURL(), path: '', total: item.getTotalBytes(), received: 0,
    state: 'progressing', startedAt: Date.now(), endedAt: 0, risky: isRisky(name), canResume: false, sourceId,
    private: !ses.storagePath, // a private window's session lives in memory only
  };
  if (settings.askWhere) {
    item.setSaveDialogOptions({ defaultPath: path.join(targetDir(), name) }); // Electron shows the save dialog
  } else {
    entry.path = uniquePath(targetDir(), name);
    entry.name = path.basename(entry.path);
    item.setSavePath(entry.path);
  }
  entries.unshift(entry);
  live.set(entry.id, { item, ses, win });
  sessionOf.set(entry.id, ses);
  notify(win, 'downloads:update', snapshot(entry));

  let last = 0;
  item.on('updated', (_e, state) => {
    entry.received = item.getReceivedBytes();
    entry.total = item.getTotalBytes();
    entry.canResume = item.canResume();
    const before = entry.state;
    entry.state = state === 'interrupted' ? 'interrupted' : item.isPaused() ? 'paused' : 'progressing';
    if (!entry.path && item.getSavePath()) { entry.path = item.getSavePath(); entry.name = path.basename(entry.path); entry.risky = isRisky(entry.name); }
    const now = Date.now();
    // Progress ticks are throttled; a change of state (paused, interrupted...) is always sent at once.
    if (entry.state !== before || now - last > 200) { last = now; notify(win, 'downloads:update', snapshot(entry)); }
  });
  item.once('done', (_e, state) => {
    entry.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted';
    entry.received = state === 'completed' ? item.getTotalBytes() || item.getReceivedBytes() : item.getReceivedBytes();
    entry.total = item.getTotalBytes() || entry.received;
    entry.endedAt = Date.now();
    entry.canResume = false;
    if (item.getSavePath()) { entry.path = item.getSavePath(); entry.name = path.basename(entry.path); entry.risky = isRisky(entry.name); }
    live.delete(entry.id);
    // A cancelled download has nothing worth listing.
    saveEntries();
    if (entry.state === 'cancelled') {
      entries = entries.filter((x) => x !== entry);
      sessionOf.delete(entry.id);
      notify(win, 'downloads:removed', entry.id);
      return;
    }
    notify(win, 'downloads:update', snapshot(entry));
  });
}

/* ----------------------------------------------------------------- actions by id */

const find = (id) => entries.find((e) => e.id === id) || null;

function act(id, what, { shell } = {}) {
  const e = find(id);
  if (!e) return false;
  const l = live.get(id);
  switch (what) {
    case 'pause':
      if (l && !l.item.isPaused() && e.state === 'progressing') {
        l.item.pause();
        e.state = 'paused'; // Electron sends no update for the pause itself
        notify(l.win, 'downloads:update', snapshot(e));
        return true;
      }
      return false;
    case 'resume':
      if (l && l.item.canResume()) {
        l.item.resume();
        e.state = 'progressing';
        notify(l.win, 'downloads:update', snapshot(e));
        return true;
      }
      return false;
    case 'cancel': if (l) { l.item.cancel(); return true; } return false;
    case 'retry': {
      if (!/^https?:/i.test(e.url) || (l && e.state !== 'interrupted')) return false; // only a failed attempt can be retried
      const ses = sessionOf.get(id) || retrySession;
      if (!ses || typeof ses.downloadURL !== 'function') return false;
      if (l) l.item.cancel(); // a broken download is still open inside Electron until it is cancelled
      ses.downloadURL(e.url);
      entries = entries.filter((x) => x !== e); // the new attempt gets its own row
      sessionOf.delete(id);
      notify(null, 'downloads:removed', id);
      return true;
    }
    case 'show': if (e.path && fs.existsSync(e.path) && shell) { shell.showItemInFolder(e.path); return true; } return false;
    case 'open': {
      if (e.state !== 'completed' || !e.path || !fs.existsSync(e.path) || !shell) return false;
      shell.openPath(e.path);
      return true;
    }
    case 'remove': {
      if (l) l.item.cancel();
      entries = entries.filter((x) => x !== e);
      saveEntries();
      return true;
    }
    default: return false;
  }
}

function clearFinished({ private: priv = false } = {}) {
  entries = entries.filter((e) => live.has(e.id) || !!e.private !== !!priv);
  saveEntries();
}

// The session a retry goes through when the original is gone (set by the first window that attaches).
let retrySession = null;
function rememberSession(ses) { if (!retrySession) retrySession = ses; }

module.exports = { DEFAULTS, MAX_KEPT, safeName, uniquePath, isRisky, sanitizeSettings, init, getSettings, setSettings, list, handle, act, clearFinished, rememberSession, find };
