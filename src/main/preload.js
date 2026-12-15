'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aura', {
  platform: process.platform,
  minimize: () => ipcRenderer.send('win:minimize'),
  toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
  close: () => ipcRenderer.send('win:close'),
  toggleFullscreen: () => ipcRenderer.send('win:toggle-fullscreen'),
  openExternal: (url) => ipcRenderer.send('shell:open-external', url),
  clearBrowsingData: (partition) => ipcRenderer.invoke('browser:clear-data', partition),
  newWindow: (profile, url) => ipcRenderer.send('win:new', { profile, url }),
  onWindowState: (fn) => ipcRenderer.on('win:state', (_e, state) => fn(state)),
  onOpenTab: (fn) => ipcRenderer.on('browser:open-tab', (_e, url) => fn(url)),
  onCommand: (fn) => ipcRenderer.on('browser:command', (_e, cmd) => fn(cmd)),
  // The assistant. The API key goes in and is never handed back out: status only says whether one is set.
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    setKey: (key) => ipcRenderer.invoke('ai:set-key', key),
    setSettings: (patch) => ipcRenderer.invoke('ai:set-settings', patch),
    ask: (text, context) => ipcRenderer.invoke('ai:ask', { text, context }),
    stop: () => ipcRenderer.send('ai:stop'),
    reset: () => ipcRenderer.invoke('ai:reset'),
    onDelta: (fn) => ipcRenderer.on('ai:delta', (_e, text) => fn(text)),
    onAction: (fn) => ipcRenderer.on('ai:action', (_e, action) => fn(action)),
    onTool: (fn) => ipcRenderer.on('ai:tool', (_e, call) => fn(call)),
    sendToolResult: (id, result) => ipcRenderer.send('ai:tool-result', { id, result }),
  },
  voice: {
    micAccess: () => ipcRenderer.invoke('voice:mic-access'),
  },
});
