'use strict';

const fs = require('fs');
const spell = require('./spell');
const privacy = require('./privacy');
const sites = require('./sites');
const downloads = require('./downloads');
const path = require('path');
const { app, BrowserWindow, ipcMain, session, shell, systemPreferences } = require('electron');
const { registerResourceScheme, serveResources } = require('./resources');
const { registerAiIpc } = require('./ai');

// This browser was called Aura before it became Harx. Its data folder is named after the app, so bring the old
// one along once (settings, bookmarks, sign-ins, the downloaded AI brain). Only a folder that is clearly ours.
function bringOldData(from, to) {
  try {
    if (!fs.existsSync(from)) return;
    // Electron makes an empty folder for the new name before this runs; anything in it means it's already in use.
    if (fs.existsSync(to) && fs.readdirSync(to).length) return;
    const ours = ['.aura-browser', 'ai-settings.json', path.join('Partitions', 'aura')].some((f) => fs.existsSync(path.join(from, f)));
    if (!ours) return;
    if (fs.existsSync(to)) fs.rmdirSync(to);
    fs.renameSync(from, to);
  } catch { /* in use, or on another drive: start fresh and leave the old folder alone */ }
}

// Allow isolated profiles (used by the automated tests, handy for a "guest" profile too).
if (process.env.AURA_USER_DATA) {
  app.setPath('userData', process.env.AURA_USER_DATA);
} else if (process.env.PORTABLE_EXECUTABLE_DIR) {
  // The portable Windows app keeps everything (history, settings, the AI brain) in a folder beside the .exe.
  bringOldData(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Aura Data'), path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Harx Data'));
  app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Harx Data'));
} else {
  bringOldData(path.join(app.getPath('appData'), 'Aura'), app.getPath('userData'));
}

const APP_ID = 'dev.harshal.harx';
if (process.platform === 'win32') app.setAppUserModelId(APP_ID); // taskbar grouping + Start menu pinning

/* Opening links from other apps (when Harx is the default browser, or a link is dropped on its icon).
 * Windows and Linux pass the address on the command line; macOS sends 'open-url'. Only web addresses open. */
let pendingLinks = [];
const linkFrom = (argv) => argv.slice(1).find((a) => /^https?:\/\/\S+$/i.test(a)) || null;

// One Harx at a time per profile folder: a second launch hands its link to the running one and quits.
const primary = app.requestSingleInstanceLock();
if (!primary) {
  app.exit(0); // the running Harx already has the link; nothing else to start up or shut down
} else {
  app.on('second-instance', (_e, argv) => {
    const url = linkFrom(argv);
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    if (!win) {
      if (app.isReady()) createWindow({ url });
      else if (url) pendingLinks.push(url); // still starting up: opened with the first window
      return;
    }
    if (win.isMinimized()) win.restore();
    win.focus();
    if (url) win.webContents.send('browser:open-tab', url);
    else createWindow(); // launching Harx again opens a new window, as browsers do
  });
}

app.on('open-url', (e, url) => {
  e.preventDefault();
  if (!/^https?:\/\//i.test(url)) return;
  const win = app.isReady() && (BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]);
  if (win) { win.focus(); win.webContents.send('browser:open-tab', url); } else pendingLinks.push(url);
});

registerResourceScheme(); // before 'ready'

const isMac = process.platform === 'darwin';
const PARTITION_RE = /^persist:aura(-[a-z0-9]{4,40})?$/;
// Reader view shows an article in a throw-away, in-memory session (no cookies, no logins, no scripts).
const READER_PARTITION = 'harx-reader';
// Each private window gets its own in-memory session; it is forgotten when the window closes.
const privatePartitions = new Set();
const isPrivatePartition = (p) => privatePartitions.has(p);
const PROFILE_RE = /^[a-z0-9]{4,40}$|^default$/;

// Harx is a Chromium browser, so on ordinary sites it identifies as Chrome (like Brave or Vivaldi do)
// instead of advertising "Electron/x" and the app name.
const ELECTRON_UA = app.userAgentFallback;
const CLEAN_UA = ELECTRON_UA
  .replace(/\s*Electron\/\S+/g, '')
  .replace(/\s*harx-browser\/\S+/gi, '')
  .replace(/\s*Harx\/\S+/g, '');
app.userAgentFallback = CLEAN_UA;

// Google's sign-in pages are the exception. A UA that claims "Chrome" while the browser's client hints
// say only "Chromium" is what Google flags as "This browser or app may not be secure"; the honest
// Electron UA is accepted. So sign-in hosts (exact https hosts only) get Harx's real identity.
const SIGN_IN_HOSTS = new Set(['accounts.google.com', 'accounts.youtube.com']);
function isSignInUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && SIGN_IN_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}
const userAgentFor = (url) => (isSignInUrl(url) ? ELECTRON_UA : CLEAN_UA);
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'data:', 'about:', 'file:']);

// Shortcuts we want to work even while focus is inside a web page.
// Key: normalised accelerator string, value: command name understood by the renderer.
const PAGE_SHORTCUTS = {
  'ctrl+t': 'new-tab',
  'ctrl+w': 'close-tab',
  'ctrl+shift+t': 'reopen-tab',
  'ctrl+l': 'focus-address',
  'ctrl+r': 'reload',
  'f5': 'reload',
  'ctrl+f': 'find',
  'ctrl+d': 'bookmark',
  'ctrl+tab': 'next-tab',
  'ctrl+shift+tab': 'prev-tab',
  'ctrl+shift+k': 'themes',
  'ctrl+=': 'zoom-in',
  'ctrl++': 'zoom-in',
  'ctrl+-': 'zoom-out',
  'ctrl+0': 'zoom-reset',
  'alt+arrowleft': 'back',
  'alt+arrowright': 'forward',
  'escape': 'escape',
  'f11': 'fullscreen',
};
for (let i = 1; i <= 9; i++) PAGE_SHORTCUTS[`ctrl+${i}`] = `tab-${i}`;
PAGE_SHORTCUTS['ctrl+k'] = 'palette';
PAGE_SHORTCUTS['ctrl+shift+z'] = 'zen';
PAGE_SHORTCUTS['ctrl+j'] = 'assistant';
PAGE_SHORTCUTS['ctrl+,'] = 'settings';
PAGE_SHORTCUTS['ctrl+shift+l'] = 'passwords';
PAGE_SHORTCUTS['ctrl+alt+r'] = 'reader';
PAGE_SHORTCUTS['ctrl+shift+n'] = 'private-window';
PAGE_SHORTCUTS['ctrl+alt+s'] = 'split';
PAGE_SHORTCUTS['ctrl+alt+ß'] = 'split'; // macOS types ß for Option+S
PAGE_SHORTCUTS['ctrl+alt+®'] = 'reader'; // macOS types ® for Option+R
PAGE_SHORTCUTS['ctrl+shift+ '] = 'talk';

function acceleratorFor(input) {
  const parts = [];
  if (input.control || input.meta) parts.push('ctrl');
  if (input.alt) parts.push('alt');
  if (input.shift) parts.push('shift');
  parts.push(String(input.key).toLowerCase());
  return parts.join('+');
}

function createWindow({ profile, url, private: priv } = {}) {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 760,
    minHeight: 520,
    frame: false,
    titleBarStyle: isMac ? 'hidden' : undefined,
    trafficLightPosition: isMac ? { x: 14, y: 14 } : undefined,
    backgroundColor: '#0d1220',
    show: false,
    title: 'Harx',
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: true,
    },
  });

  const query = {};
  let privatePartition = null;
  if (priv) {
    const pid = require('crypto').randomBytes(6).toString('hex');
    privatePartition = `harx-private-${pid}`;
    privatePartitions.add(privatePartition);
    query.private = pid;
    win.setTitle('Harx — Private');
  } else if (profile && PROFILE_RE.test(profile)) query.profile = profile;
  if (url && /^https?:\/\//i.test(url)) query.url = url;
  win.loadFile(path.join(__dirname, '../renderer/index.html'), { query });
  win.once('ready-to-show', () => win.show());
  if (privatePartition) {
    // Closing the window forgets everything it did: cookies, logins, cache.
    win.on('closed', () => {
      const ses = session.fromPartition(privatePartition);
      Promise.allSettled([ses.clearStorageData(), ses.clearCache()]).finally(() => privatePartitions.delete(privatePartition));
    });
  }

  const sendState = () => {
    if (win.isDestroyed()) return;
    win.webContents.send('win:state', {
      maximized: win.isMaximized(),
      fullscreen: win.isFullScreen(),
    });
  };
  ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach((e) => win.on(e, sendState));

  // Shortcuts while the chrome (not a page) has focus are handled in the renderer;
  // escape-hatch F11 / F12 are handled here so they always work.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  return win;
}

app.on('web-contents-created', (_event, contents) => {
  // Harden every <webview> before it attaches: no node, no custom preload, only web protocols.
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    const reader = params.partition === READER_PARTITION;
    if (!reader && !PARTITION_RE.test(params.partition || '') && !isPrivatePartition(params.partition)) {
      event.preventDefault(); // only Harx's own profile sessions may host pages
      return;
    }
    if (reader && !/^data:text\/html/i.test(params.src || '')) {
      event.preventDefault(); // the reader session only ever shows the article document built by the browser
      return;
    }
    delete webPreferences.preload;
    // Harx's own sign-in detector (isolated from page scripts). The reader view needs none.
    if (!reader) webPreferences.preload = path.join(__dirname, 'guest-login.js');
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    try {
      const { protocol } = new URL(params.src || 'about:blank');
      if (!ALLOWED_PROTOCOLS.has(protocol)) event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });

  if (contents.getType() !== 'webview') return;

  // Keep navigator.userAgent in step with the header: real UA on sign-in pages, clean UA elsewhere.
  // At the start of a navigation a UA change is safe (Chromium re-issues the request with it).
  const matchUa = (details) => {
    if (!details.isMainFrame) return;
    const ua = userAgentFor(details.url);
    if (contents.getUserAgent() !== ua) contents.setUserAgent(ua);
  };
  contents.on('did-start-navigation', matchUa);
  // Changing the UA in the middle of a redirect crashes Electron, and sign-in flows redirect a lot
  // (accounts.google.com → mail.google.com, a site's "Continue with Google" → accounts.google.com).
  // So when a redirect crosses that line, stop it and start a fresh navigation to the same address;
  // the fresh one picks the right identity in did-start-navigation.
  contents.on('will-redirect', (details) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    if (contents.getUserAgent() === userAgentFor(details.url)) return;
    details.preventDefault();
    const target = details.url;
    setImmediate(() => {
      if (!contents.isDestroyed()) contents.loadURL(target);
    });
  });

  // Tell the window which page just got the keyboard focus, so split view can move the address bar to that pane.
  const tellFocus = () => {
    const host = contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents);
    if (host && !host.isDestroyed()) host.webContents.send('browser:view-focus', contents.id);
  };
  contents.on('focus', tellFocus);
  // A click is the clearest sign of which pane is in use (it works even when the window itself has no focus).
  contents.on('before-mouse-event', (_e, mouse) => { if (mouse.type === 'mouseDown') tellFocus(); });

  // Pop-ups / target=_blank open as a new Harx tab instead of a bare window.
  contents.setWindowOpenHandler(({ url }) => {
    const host = BrowserWindow.fromWebContents(contents.hostWebContents);
    if (host) host.webContents.send('browser:open-tab', url);
    return { action: 'deny' };
  });

  // Forward browser shortcuts typed inside a page to the chrome.
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const command = PAGE_SHORTCUTS[acceleratorFor(input)];
    if (!command) return;
    if (command === 'escape') {
      // Let the page have Escape too; just tell the chrome so it can close its own overlays.
      contents.hostWebContents?.send('browser:command', command);
      return;
    }
    event.preventDefault();
    contents.hostWebContents?.send('browser:command', command);
  });
});

ipcMain.on('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
ipcMain.on('win:toggle-maximize', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return;
  win.isMaximized() ? win.unmaximize() : win.maximize();
});
ipcMain.on('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
ipcMain.on('win:toggle-fullscreen', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.setFullScreen(!win.isFullScreen());
});
ipcMain.on('shell:open-external', (_e, url) => {
  try {
    const { protocol } = new URL(url);
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') shell.openExternal(url);
  } catch { /* ignore malformed */ }
});
ipcMain.on('win:new', (_e, { profile, url } = {}) => createWindow({ profile, url }));
ipcMain.on('win:new-private', (e) => { if (isChromeWindow(e.sender)) createWindow({ private: true }); });
ipcMain.handle('browser:clear-data', async (_e, partition, what) => {
  const ses = session.fromPartition(PARTITION_RE.test(partition || '') || isPrivatePartition(partition) ? partition : 'persist:aura');
  // `what` picks 'cookies' (cookies, logins and other site data) and/or 'cache'; with nothing given, both.
  const picks = Array.isArray(what) ? what.filter((w) => w === 'cookies' || w === 'cache') : ['cookies', 'cache'];
  if (picks.includes('cookies')) await ses.clearStorageData();
  if (picks.includes('cache')) await ses.clearCache();
  return true;
});
ipcMain.on('shell:open-default-apps', () => {
  if (process.platform === 'win32') shell.openExternal('ms-settings:defaultapps');
});

ipcMain.handle('privacy:get', () => ({ ...privacy.get(), ...privacy.report() }));
ipcMain.handle('privacy:set', (_e, patch) => ({ ...privacy.set(patch), ...privacy.report() }));
// "Clear everything when Harx starts": each profile asks once per launch, and the answer is yes only if the setting is on.
const startupCleared = new Set();
ipcMain.handle('privacy:startup-clear', (_e, profile) => {
  const key = String(profile || 'default');
  if (startupCleared.has(key)) return false;
  startupCleared.add(key);
  return privacy.get().clearOnQuit;
});

// Every profile gets its own session (cookies, logins, cache). Give each the same rules.
function hardenSession(ses) {
  spell.track(ses);
  ses.setUserAgent(CLEAN_UA);
  // Request headers: every request to a sign-in host carries the real UA (redirects and sub-requests too).
  // A page load anywhere else gets the clean UA, even right after leaving a sign-in page.
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = privacy.decorateHeaders(details.requestHeaders);
    if (isSignInUrl(details.url)) {
      callback({ requestHeaders: { ...headers, 'User-Agent': ELECTRON_UA } });
    } else if (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') {
      callback({ requestHeaders: { ...headers, 'User-Agent': CLEAN_UA } });
    } else {
      callback({ requestHeaders: headers });
    }
  });
  // Privacy settings: tracker blocking and HTTPS-only. The chrome's own pages (file://) are never touched.
  ses.webRequest.onBeforeRequest((details, callback) => callback(privacy.beforeRequest(details)));
  // Files pages download go through the download manager (one handler per session, even if hardened twice).
  if (!downloadSessions.has(ses)) {
    downloadSessions.add(ses);
    downloads.rememberSession(ses);
    ses.on('will-download', (_e, item, wc) => {
      const host = wc && wc.hostWebContents ? BrowserWindow.fromWebContents(wc.hostWebContents) : null;
      downloads.handle(item, ses, host || BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null, wc ? wc.id : 0);
    });
  }
  // Notifications, location, camera and microphone are decided per site: a saved Allow/Block wins, otherwise the
  // person is asked in the browser window. Harx's own window gets the microphone (audio only) for the voice
  // assistant. Everything else is denied, except full screen and copying to the clipboard.
  ses.setPermissionRequestHandler((wc, permission, callback, details = {}) => {
    if (isChromeWindow(wc)) {
      const types = details.mediaTypes || [];
      callback(permission === 'media' && types.length > 0 && types.every((t) => t === 'audio'));
      return;
    }
    const kinds = sites.kindsFor(permission, details);
    if (kinds) {
      decidePermission(wc, details.requestingUrl || wc.getURL(), kinds).then(callback, () => callback(false));
      return;
    }
    callback(['fullscreen', 'clipboard-sanitized-write'].includes(permission));
  });
  // The page asking "do I already have permission?" (Notification.permission, permissions.query) gets the saved answer.
  ses.setPermissionCheckHandler((wc, permission, origin, details = {}) => {
    if (isChromeWindow(wc)) return permission === 'media' && details.mediaType === 'audio';
    const kinds = sites.kindsFor(permission, { mediaTypes: details.mediaType && details.mediaType !== 'unknown' ? [details.mediaType] : ['audio', 'video'] });
    if (kinds) return kinds.every((k) => sites.get(details.requestingUrl || origin, k) === 'allow');
    return ['fullscreen', 'clipboard-sanitized-write'].includes(permission);
  });
}

/* The "Allow / Block" prompt. One question at a time per site and kind; no answer in 90 s counts as "not now". */
const asking = new Map(); // key -> Promise<boolean>
const answers = new Map(); // question id -> resolve(decision)
let questionId = 0;

function decidePermission(wc, url, kinds) {
  const origin = sites.originOf(url);
  if (!origin) return Promise.resolve(false);
  const saved = kinds.map((k) => sites.get(origin, k) || (k === 'notifications' && !privacy.allowNotifications() ? 'block' : null));
  if (saved.includes('block')) return Promise.resolve(false);
  const unknown = kinds.filter((_k, i) => saved[i] === null);
  if (!unknown.length) return Promise.resolve(true);

  const key = `${origin}|${unknown.join(',')}`;
  if (asking.has(key)) return asking.get(key);
  const host = wc.hostWebContents || null;
  const win = host ? BrowserWindow.fromWebContents(host) : null;
  if (!win || win.isDestroyed()) return Promise.resolve(false);

  const id = ++questionId;
  const result = new Promise((resolve) => {
    const timer = setTimeout(() => { answers.delete(id); resolve('dismiss'); }, 90000);
    answers.set(id, (decision) => { clearTimeout(timer); answers.delete(id); resolve(decision); });
    win.webContents.send('sites:ask', { id, origin, kinds: unknown });
  }).then((decision) => {
    asking.delete(key);
    // A private window answers once and remembers nothing.
    if ((decision === 'allow' || decision === 'block') && wc.session.storagePath) unknown.forEach((k) => sites.set(origin, k, decision));
    return decision === 'allow';
  });
  asking.set(key, result);
  return result;
}

ipcMain.on('sites:answer', (e, { id, decision } = {}) => {
  if (!isChromeWindow(e.sender)) return;
  const resolve = answers.get(id);
  if (resolve) resolve(['allow', 'block'].includes(decision) ? decision : 'dismiss');
});
ipcMain.handle('sites:list', (e) => (isChromeWindow(e.sender) ? sites.list() : []));
ipcMain.handle('sites:set', (e, { url, kind, value } = {}) => (isChromeWindow(e.sender) ? sites.set(url, kind, value) : false));
ipcMain.handle('sites:remove', (e, url) => (isChromeWindow(e.sender) ? sites.remove(url) : false));
ipcMain.handle('sites:clear', (e) => { if (isChromeWindow(e.sender)) sites.clear(); return true; });
const downloadSessions = new WeakSet();

// A private window sees only its own downloads, and a normal one never sees them.
const fromPrivateWindow = (wc) => { try { return new URL(wc.getURL()).searchParams.has('private'); } catch { return false; } };
ipcMain.handle('downloads:list', (e) => (isChromeWindow(e.sender) ? downloads.list({ private: fromPrivateWindow(e.sender) }) : []));
ipcMain.handle('downloads:act', (e, { id, what, confirmed } = {}) => {
  if (!isChromeWindow(e.sender) || typeof id !== 'string') return false;
  const entry = downloads.find(id);
  // Files that can run code are only opened after the person confirmed in the panel.
  if (what === 'open' && entry && entry.risky && confirmed !== true) return false;
  return downloads.act(id, what, { shell });
});
ipcMain.handle('downloads:clear', (e) => { if (isChromeWindow(e.sender)) downloads.clearFinished({ private: fromPrivateWindow(e.sender) }); return true; });
ipcMain.handle('downloads:settings', (e) => (isChromeWindow(e.sender) ? downloads.getSettings() : null));
ipcMain.handle('downloads:set-settings', (e, patch) => (isChromeWindow(e.sender) ? downloads.setSettings(patch) : null));
ipcMain.handle('downloads:choose-folder', async (e) => {
  if (!isChromeWindow(e.sender)) return null;
  const win = BrowserWindow.fromWebContents(e.sender);
  const picked = await require('electron').dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: downloads.getSettings().effectiveFolder });
  return picked.canceled || !picked.filePaths[0] ? downloads.getSettings() : downloads.setSettings({ folder: picked.filePaths[0] });
});
ipcMain.handle('downloads:open-folder', async (e) => {
  if (!isChromeWindow(e.sender)) return false;
  return (await shell.openPath(downloads.getSettings().effectiveFolder)) === '';
});

app.on('session-created', hardenSession);
ipcMain.handle('spell:get', (e) => (isChromeWindow(e.sender) ? spell.get() : null));
ipcMain.handle('spell:set', (e, patch) => (isChromeWindow(e.sender) ? spell.set(patch || {}) : null));

function isChromeWindow(wc) {
  if (!wc || wc.getType() !== 'window') return false;
  try {
    return new URL(wc.getURL()).protocol === 'file:';
  } catch {
    return false;
  }
}

// macOS asks the user once for microphone access; elsewhere the OS doesn't gate it.
ipcMain.handle('voice:mic-access', async (e) => {
  if (!isChromeWindow(e.sender)) return false;
  if (!isMac) return true;
  const status = systemPreferences.getMediaAccessStatus('microphone');
  if (status === 'granted') return true;
  if (status === 'denied' || status === 'restricted') return false;
  return systemPreferences.askForMediaAccess('microphone');
});

app.whenReady().then(() => {
  if (!primary) return; // this copy only handed its link to the running Harx
  privacy.init(app.getPath('userData'));
  sites.init(app.getPath('userData'));
  downloads.init({
    userDataDir: app.getPath('userData'),
    downloadsDir: app.getPath('downloads'),
    send: (win, channel, payload) => {
      const targets = win && !win.isDestroyed() ? [win] : BrowserWindow.getAllWindows();
      targets.forEach((w) => { if (!w.isDestroyed()) w.webContents.send(channel, payload); });
    },
  });
  hardenSession(session.defaultSession);
  serveResources(session.defaultSession);
  registerAiIpc();
  spell.init(app.getPath('userData'));
  require('./sync-ipc').register({ userDataDir: app.getPath('userData'), isChromeWindow, isPrivateWindow: fromPrivateWindow });
  require('./vault-ipc').register({ userDataDir: app.getPath('userData'), isChromeWindow, isPrivateWindow: fromPrivateWindow });
  // Marks the data folder as Harx's, so the Windows uninstaller only ever offers to delete a folder that is ours.
  try { fs.writeFileSync(path.join(app.getPath('userData'), '.harx-browser'), 'Harx browser data\n', { flag: 'wx' }); } catch { /* already there */ }

  const first = createWindow({ url: linkFrom(process.argv) || pendingLinks.shift() });
  const more = pendingLinks.splice(0);
  if (more.length) first.webContents.once('did-finish-load', () => more.forEach((url) => first.webContents.send('browser:open-tab', url)));
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
