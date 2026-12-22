'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aura', {
  platform: process.platform,
  minimize: () => ipcRenderer.send('win:minimize'),
  toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
  close: () => ipcRenderer.send('win:close'),
  toggleFullscreen: () => ipcRenderer.send('win:toggle-fullscreen'),
  openExternal: (url) => ipcRenderer.send('shell:open-external', url),
  clearBrowsingData: (partition, what) => ipcRenderer.invoke('browser:clear-data', partition, what),
  openDefaultApps: () => ipcRenderer.send('shell:open-default-apps'),
  newWindow: (profile, url) => ipcRenderer.send('win:new', { profile, url }),
  onWindowState: (fn) => ipcRenderer.on('win:state', (_e, state) => fn(state)),
  onOpenTab: (fn) => ipcRenderer.on('browser:open-tab', (_e, url) => fn(url)),
  translate: {
    status: () => ipcRenderer.invoke('translate:status'),
    batch: (req) => ipcRenderer.invoke('translate:batch', req),
    stop: () => ipcRenderer.send('translate:stop'),
  },
  newPrivateWindow: () => ipcRenderer.send('win:new-private'),
  onViewFocus: (fn) => ipcRenderer.on('browser:view-focus', (_e, id) => fn(id)),
  onCommand: (fn) => ipcRenderer.on('browser:command', (_e, cmd) => fn(cmd)),
  // The assistant: Harx's own brain on this computer (or the user's Ollama). No keys, no accounts.
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    download: (id) => ipcRenderer.invoke('ai:download', id),
    cancelDownload: () => ipcRenderer.invoke('ai:download-cancel'),
    deleteModel: (id) => ipcRenderer.invoke('ai:delete-model', id),
    onDownloadProgress: (fn) => ipcRenderer.on('ai:download-progress', (_e, p) => fn(p)),
    setSettings: (patch) => ipcRenderer.invoke('ai:set-settings', patch),
    ask: (text, context) => ipcRenderer.invoke('ai:ask', { text, context }),
    stop: () => ipcRenderer.send('ai:stop'),
    reset: () => ipcRenderer.invoke('ai:reset'),
    warm: () => ipcRenderer.invoke('ai:warm'),
    onDelta: (fn) => ipcRenderer.on('ai:delta', (_e, text) => fn(text)),
    onAction: (fn) => ipcRenderer.on('ai:action', (_e, action) => fn(action)),
    onTool: (fn) => ipcRenderer.on('ai:tool', (_e, call) => fn(call)),
    sendToolResult: (id, result) => ipcRenderer.send('ai:tool-result', { id, result }),
  },
  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    act: (id, what, confirmed) => ipcRenderer.invoke('downloads:act', { id, what, confirmed }),
    clear: () => ipcRenderer.invoke('downloads:clear'),
    settings: () => ipcRenderer.invoke('downloads:settings'),
    setSettings: (patch) => ipcRenderer.invoke('downloads:set-settings', patch),
    chooseFolder: () => ipcRenderer.invoke('downloads:choose-folder'),
    openFolder: () => ipcRenderer.invoke('downloads:open-folder'),
    onUpdate: (fn) => ipcRenderer.on('downloads:update', (_e, d) => fn(d)),
    onRemoved: (fn) => ipcRenderer.on('downloads:removed', (_e, id) => fn(id)),
  },
  sites: {
    list: () => ipcRenderer.invoke('sites:list'),
    set: (url, kind, value) => ipcRenderer.invoke('sites:set', { url, kind, value }),
    remove: (url) => ipcRenderer.invoke('sites:remove', url),
    clear: () => ipcRenderer.invoke('sites:clear'),
    onAsk: (fn) => ipcRenderer.on('sites:ask', (_e, q) => fn(q)),
    answer: (id, decision) => ipcRenderer.send('sites:answer', { id, decision }),
  },
  privacy: {
    get: () => ipcRenderer.invoke('privacy:get'),
    set: (patch) => ipcRenderer.invoke('privacy:set', patch),
    startupClear: (profile) => ipcRenderer.invoke('privacy:startup-clear', profile),
  },
  voice: {
    micAccess: () => ipcRenderer.invoke('voice:mic-access'),
  },
});
