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
});
