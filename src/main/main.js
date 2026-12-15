'use strict';

const path = require('path');
const { app, BrowserWindow, ipcMain, session, shell } = require('electron');

// Allow isolated profiles (used by the automated tests, handy for a "guest" profile too).
if (process.env.AURA_USER_DATA) {
  app.setPath('userData', process.env.AURA_USER_DATA);
}

const isMac = process.platform === 'darwin';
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

function acceleratorFor(input) {
  const parts = [];
  if (input.control || input.meta) parts.push('ctrl');
  if (input.alt) parts.push('alt');
  if (input.shift) parts.push('shift');
  parts.push(String(input.key).toLowerCase());
  return parts.join('+');
}

function createWindow() {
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
    title: 'Aura',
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

  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.once('ready-to-show', () => win.show());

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
    delete webPreferences.preload;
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

  // Pop-ups / target=_blank open as a new Aura tab instead of a bare window.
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
ipcMain.handle('browser:clear-data', async () => {
  const ses = session.fromPartition('persist:aura');
  await ses.clearStorageData();
  await ses.clearCache();
  return true;
});

app.whenReady().then(() => {
  // Deny permission prompts we don't surface in the UI yet (camera, mic, geolocation...).
  const ses = session.fromPartition('persist:aura');
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['fullscreen', 'clipboard-sanitized-write', 'notifications'].includes(permission));
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
