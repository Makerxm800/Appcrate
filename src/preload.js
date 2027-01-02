'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('appcrate', {
  getState: () => ipcRenderer.invoke('get-state'),
  setSettings: (patch) => ipcRenderer.invoke('set-settings', patch),
  installCatalog: (id, force) => ipcRenderer.invoke('install-catalog', { id, force: !!force }),
  installCatalogDuplicate: (id) => ipcRenderer.invoke('install-catalog-duplicate', id),
  fetchSiteInfo: (url) => ipcRenderer.invoke('fetch-site-info', url),
  iconData: (url) => ipcRenderer.invoke('icon-data', url),
  installCustom: (data) => ipcRenderer.invoke('install-custom', data),
  openApp: (instanceId, mode) => ipcRenderer.invoke('open-app', { instanceId, mode }),
  updateInstance: (instanceId, patch) => ipcRenderer.invoke('update-instance', { instanceId, patch }),
  uninstall: (instanceId) => ipcRenderer.invoke('uninstall', instanceId),
  clearSession: (instanceId) => ipcRenderer.invoke('clear-session', instanceId),
  duplicateAccount: (instanceId) => ipcRenderer.invoke('duplicate-account', instanceId),
  tabThumbnail: (tabId) => ipcRenderer.invoke('tab-thumbnail', tabId),
  paletteSearch: (q) => ipcRenderer.invoke('palette-search', q),
  freezeFrame: () => ipcRenderer.invoke('freeze-frame'),
  historyList: (q) => ipcRenderer.invoke('history-list', q),
  historyClear: () => ipcRenderer.invoke('history-clear'),
  copyText: (text) => ipcRenderer.invoke('copy-text', text),
  chooseDownloadDir: () => ipcRenderer.invoke('choose-download-dir'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  spaceStatus: () => ipcRenderer.invoke('space-status'),
  storageInfo: () => ipcRenderer.invoke('storage-info'),
  clearCache: (instanceId) => ipcRenderer.invoke('clear-cache', instanceId),
  resetUsage: () => ipcRenderer.invoke('reset-usage'),
  refreshIcons: (instanceId) => ipcRenderer.invoke('refresh-icons', instanceId || null),
  openPastedLink: (text, choice) => ipcRenderer.invoke('open-pasted-link', { text, choice: choice || null }),
  send: (channel, payload) => {
    const allowed = ['content-bounds', 'tab-activate', 'tab-close', 'tab-reorder',
      'tab-action', 'split-ratio', 'nav', 'find', 'palette-open', 'window-control', 'open-external', 'usage-search', 'chrome-overlay', 'history-open'];
    if (allowed.includes(channel)) ipcRenderer.send(channel, payload);
  },
  on: (channel, fn) => {
    const allowed = ['app-state', 'window-state', 'shortcut', 'download', 'update-progress', 'update-available', 'install-progress', 'toast', 'paste-choice'];
    if (allowed.includes(channel)) ipcRenderer.on(channel, (e, payload) => fn(payload));
  },
});
