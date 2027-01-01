'use strict';
const {
  app, BrowserWindow, WebContentsView, ipcMain, session, shell, Tray, Menu,
  nativeImage, nativeTheme, Notification, dialog, net, screen,
} = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const core = require('./core');
const catalog = require('./catalog');
const tabLogic = require('./tabs');
const space = require('./space');

const VERSION = '1.0.1';
const REPO = 'Makerxm800/Appcrate';
const IS_PROOF = !!process.env.APPCRATE_PROOF_DIR;
if (process.env.APPCRATE_USER_DATA) app.setPath('userData', process.env.APPCRATE_USER_DATA);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Respect a system proxy when one is configured (env), including its login.
const proxyEnv = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy || '';
let proxyAuth = null;
try {
  if (proxyEnv) {
    const p = new URL(proxyEnv);
    app.commandLine.appendSwitch('proxy-server', `${p.protocol}//${p.hostname}:${p.port || 3128}`);
    if (p.username) proxyAuth = { username: decodeURIComponent(p.username), password: decodeURIComponent(p.password) };
  }
} catch { /* malformed proxy env: direct connection */ }
app.on('login', (event, webContents, request, authInfo, callback) => {
  if (authInfo.isProxy && proxyAuth) { event.preventDefault(); callback(proxyAuth.username, proxyAuth.password); }
});
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');

const uid = () => crypto.randomUUID().slice(0, 12);

// ---------- persistent state ----------
const stateFile = () => path.join(app.getPath('userData'), 'appcrate-state.json');
let state = { settings: core.migrateSettings(null), installed: [], history: [], session: null, usage: core.emptyUsage() };
function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    state.settings = core.migrateSettings(raw.settings);
    state.installed = core.sanitizeInstalled(raw.installed);
    state.history = Array.isArray(raw.history) ? raw.history.slice(0, 500) : [];
    state.session = raw.session || null;
    state.usage = core.sanitizeUsage(raw.usage);
  } catch { /* first run */ }
}
let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
      const payload = { ...state, session: serializeAllWindows() };
      fs.writeFileSync(stateFile(), JSON.stringify(payload, null, 2));
    } catch (e) { console.error('save failed', e); }
  }, 250);
}

// ---------- windows & tabs ----------
const windows = new Map(); // winId -> W
const tabs = new Map();    // tabId -> T
let mainWinId = null;
let tray = null;
let quitting = false;

function scheme() { return core.resolveScheme(state.settings, nativeTheme.shouldUseDarkColors); }
const FRAME_BG = {
  dark: { graphite: '#17191d', crimson: '#1d1216', ocean: '#101820', violet: '#17131f', sunset: '#1e1512', forest: '#111a14', ice: '#121a20', rose: '#1e1218', amber: '#1d1710', meadow: '#141a12' },
  light: { graphite: '#f4f5f7', crimson: '#fdf3f4', ocean: '#eef5fa', violet: '#f4f1fb', sunset: '#fdf4ee', forest: '#eff6f0', ice: '#eef6fa', rose: '#fdf1f5', amber: '#fdf6ea', meadow: '#f2f7ee' },
};
function frameBg() { return FRAME_BG[scheme()][state.settings.style] || FRAME_BG.dark.graphite; }
function applyFrameTheme() {
  for (const W of windows.values()) {
    if (!W.win || W.win.isDestroyed()) continue;
    W.win.setBackgroundColor(frameBg());
    if (process.platform === 'win32' && typeof W.win.setTitleBarOverlay === 'function') {
      try {
        W.win.setTitleBarOverlay({
          color: frameBg(),
          symbolColor: scheme() === 'light' ? '#17203a' : '#f2f5fb',
          height: 46,
        });
      } catch { /* overlay unsupported on this build */ }
    }
  }
}

function chromeUrl(isMain) {
  return 'file://' + path.join(__dirname, 'renderer', 'index.html') + (isMain ? '?main=1' : '?main=0');
}

function createWindow({ isMain = false, bounds = null } = {}) {
  const win = new BrowserWindow({
    width: (bounds && bounds.width) || (isMain ? 1180 : 1100),
    height: (bounds && bounds.height) || (isMain ? 760 : 720),
    x: bounds && bounds.x, y: bounds && bounds.y,
    minWidth: 480, minHeight: 380,
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: {
            color: frameBg(),
            symbolColor: scheme() === 'light' ? '#17203a' : '#f2f5fb',
            height: 46,
          },
        }
      : process.platform === 'darwin'
        ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 15 } }
        : { frame: false }),
    show: false,
    backgroundColor: frameBg(), // no white flash; frame follows theme
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    title: 'Appcrate',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  const W = {
    id: win.id, win, isMain, tabs: [], activeId: isMain ? 'home' : null,
    splitId: null, splitRatio: 0.5, groups: [], closedStack: [],
    contentBounds: { x: 0, y: 92, width: 1180, height: 668 }, fullscreenTabId: null, overlayOpen: false,
  };
  windows.set(win.id, W);
  if (isMain) mainWinId = win.id;
  win.loadURL(chromeUrl(isMain));
  win.once('ready-to-show', () => win.show());
  win.on('resize', () => layoutViews(W));
  win.on('maximize', () => { layoutViews(W); pushWindowState(W); });
  win.on('unmaximize', () => { layoutViews(W); pushWindowState(W); });
  win.on('enter-full-screen', () => { layoutViews(W); pushWindowState(W); });
  win.on('leave-full-screen', () => { layoutViews(W); pushWindowState(W); });
  win.on('move', saveState);
  win.on('close', (e) => {
    if (W.isMain && state.settings.minimizeToTray && !quitting) {
      e.preventDefault(); win.hide(); return;
    }
    for (const t of [...W.tabs]) destroyTab(t, { recordClosed: false });
    windows.delete(win.id);
    if (mainWinId === win.id) mainWinId = null;
    saveState();
    if (!windows.size && process.platform !== 'darwin') app.quit();
  });
  win.webContents.on('before-input-event', (e, input) => handleShortcut(W, null, e, input));
  return W;
}

function installedById(instanceId) { return state.installed.find((a) => a.instanceId === instanceId); }

const configuredSessions = new Set();
function sessionFor(instanceId) {
  const ses = session.fromPartition(core.partitionFor(instanceId));
  if (!configuredSessions.has(instanceId)) {
    configuredSessions.add(instanceId);
    // Chrome-like UA (strip Electron/Appcrate tokens) so sites serve the
    // normal desktop web app instead of a blocked/legacy page.
    const ua = ses.getUserAgent().replace(/\sElectron\/[\d.]+/, '').replace(/\sAppcrate\/[\d.]+/, '');
    ses.setUserAgent(ua);
    ses.setPermissionRequestHandler((wc, permission, callback) => {
      const tab = [...tabs.values()].find((t) => t.view && t.view.webContents === wc);
      const inst = tab && installedById(tab.instanceId);
      if (permission === 'notifications') {
        callback(!!(state.settings.notifications && (!inst || inst.notifications)));
      } else if (permission === 'media' || permission === 'fullscreen' || permission === 'pointerLock') {
        callback(true);
      } else callback(false);
    });
    ses.on('will-download', (event, item) => handleDownload(instanceId, item));
  }
  return ses;
}

function handleDownload(instanceId, item) {
  const dir = state.settings.downloadDir || app.getPath('downloads');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* exists */ }
  let target = path.join(dir, item.getFilename());
  if (fs.existsSync(target)) {
    const ext = path.extname(target); const base = target.slice(0, -ext.length);
    let n = 1; while (fs.existsSync(`${base} (${n})${ext}`)) n++;
    target = `${base} (${n})${ext}`;
  }
  item.setSavePath(target);
  const inst = installedById(instanceId);
  const notify = (title, body) => {
    broadcast('download', { instanceId, name: path.basename(target), state: title });
    if (Notification.isSupported() && state.settings.notifications) {
      const n = new Notification({ title, body });
      n.on('click', () => shell.showItemInFolder(target));
      n.show();
    }
  };
  item.on('done', (e, downloadState) => {
    if (downloadState === 'completed') notify('Download finished', `${path.basename(target)}${inst ? ' · ' + inst.name : ''}`);
    else if (downloadState !== 'cancelled') notify('Download failed', path.basename(target));
  });
}

function createTab(W, { instanceId, url, pinned = false, groupId = null, muted = false, activate = true, sleeping = false, title = '' }) {
  const inst = installedById(instanceId);
  const tab = {
    id: uid(), winId: W.id, instanceId,
    url: url || (inst && inst.url) || 'about:blank',
    title: title || (inst && inst.name) || 'New tab',
    favicon: inst ? displayIcon(inst) : core.faviconUrl(url || ''),
    pinned, groupId, muted, audible: false, badge: 0,
    sleeping: false, view: null, lastActiveAt: Date.now(), thumbnail: null, loading: false,
  };
  tabs.set(tab.id, tab);
  W.tabs = tabLogic.sortTabs([...W.tabs.map((id) => tabs.get(id)).filter(Boolean), tab]).map((t) => t.id);
  if (!sleeping) attachView(W, tab);
  else tab.sleeping = true;
  if (activate) activateTab(W, tab.id);
  else { layoutViews(W); pushWindowState(W); }
  saveState();
  return tab;
}

function attachView(W, tab) {
  const inst = installedById(tab.instanceId);
  const view = new WebContentsView({
    webPreferences: {
      session: sessionFor(tab.instanceId), // isolated login per app instance
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  tab.view = view; tab.sleeping = false;
  W.win.contentView.addChildView(view);
  const wc = view.webContents;
  wc.setAudioMuted(!!tab.muted);
  if (inst) wc.setZoomFactor(core.clampZoom(inst.zoom || 1));
  wc.loadURL(tab.url);

  wc.on('page-title-updated', (e, title) => {
    tab.title = title; tab.badge = core.parseBadgeCount(title);
    // The real title arrives after navigation: patch history so search
    // finds the page by what it is actually called.
    state.history = core.updateHistoryTitle(state.history, tab.url, title, tab.favicon);
    updateBadge(); pushWindowState(W); scheduleThumbnail(tab, 1200);
  });
  wc.on('page-favicon-updated', (e, favicons) => {
    if (favicons && favicons[0]) { tab.favicon = favicons[0]; pushWindowState(W); }
  });
  wc.on('did-start-loading', () => { tab.loading = true; pushWindowState(W); });
  wc.on('did-stop-loading', () => { tab.loading = false; pushWindowState(W); scheduleThumbnail(tab, 800); });
  const onNav = (e, navUrl) => {
    const urlChanged = tab.url !== navUrl;
    tab.url = navUrl;
    if (urlChanged && tab.thumbnailUrl !== navUrl) { /* old thumb now stale: preview falls back honestly */ }
    const inst = installedById(tab.instanceId);
    recordHistory(navUrl, tab.title, tab);
    if (inst) tab.appName = inst.name;
    pushWindowState(W); saveState();
  };
  wc.on('did-navigate', onNav);
  wc.on('did-navigate-in-page', (e, navUrl, isMainFrame) => { if (isMainFrame) onNav(e, navUrl); });
  wc.on('media-started-playing', () => { tab.audible = true; pushWindowState(W); scheduleThumbnail(tab, 1500); });
  wc.on('media-paused', () => { tab.audible = false; pushWindowState(W); });
  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (!/^https?:\/\//.test(url)) { shell.openExternal(url).catch(() => {}); return { action: 'deny' }; }
    // Popups (sign-in flows, target=_blank) become tabs in the same window
    // with the same isolated session, so logins actually complete.
    createTab(W, { instanceId: tab.instanceId, url, groupId: tab.groupId, activate: disposition !== 'background-tab' });
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, navUrl) => {
    if (!/^https?:\/\//.test(navUrl)) { e.preventDefault(); shell.openExternal(navUrl).catch(() => {}); }
  });
  wc.on('before-input-event', (e, input) => handleShortcut(W, tab, e, input));
  wc.on('enter-html-full-screen', () => { W.fullscreenTabId = tab.id; W.win.setFullScreen(true); layoutViews(W); });
  wc.on('leave-html-full-screen', () => { W.fullscreenTabId = null; W.win.setFullScreen(false); layoutViews(W); });
  wc.on('context-menu', (e, params) => showPageContextMenu(W, tab, params));
  layoutViews(W);
}

function wakeTab(W, tab) {
  if (!tab.sleeping) return;
  attachView(W, tab);
}
function sleepTab(W, tab) {
  if (!tab.view) { tab.sleeping = true; return; }
  captureThumbnail(tab).finally(() => {
    if (tab.view) { W.win.contentView.removeChildView(tab.view); tab.view.webContents.close(); tab.view = null; }
    tab.sleeping = true; tab.audible = false;
    layoutViews(W); pushWindowState(W);
  });
}
async function captureThumbnail(tab, { force = false } = {}) {
  if (!tab.view || tab.sleeping) return;
  const W = windows.get(tab.winId);
  // Only a painted, visible, finished-loading page makes an honest
  // thumbnail. Capturing a hidden or still-loading view is how the old
  // preview ended up showing a black loading skeleton forever.
  const visible = W && !W.overlayOpen
    && (W.activeId === tab.id || W.splitId === tab.id) && W.activeId !== 'home';
  if (!force && (!visible || tab.loading)) return;
  const urlAtCapture = tab.url;
  try {
    const img = await tab.view.webContents.capturePage();
    const size = img.getSize();
    if (!size.width || !size.height) return;
    const small = img.resize({ width: 384 });
    const png = small.toPNG();
    if (png.length < 1200) return; // blank frame: keep the honest fallback
    if (tab.url !== urlAtCapture) return; // navigated mid-capture: stale
    tab.thumbnail = 'data:image/png;base64,' + png.toString('base64');
    tab.thumbnailUrl = urlAtCapture;
    tab.thumbnailAt = Date.now();
  } catch { /* view not painted yet */ }
}
const thumbTimers = new Map();
function scheduleThumbnail(tab, delay = 900) {
  clearTimeout(thumbTimers.get(tab.id));
  thumbTimers.set(tab.id, setTimeout(() => captureThumbnail(tab), delay));
}

function activateTab(W, tabId) {
  const prev = tabs.get(W.activeId);
  if (prev && prev.id !== tabId) captureThumbnail(prev);
  W.activeId = tabId;
  const tab = tabs.get(tabId);
  if (tab) {
    tab.lastActiveAt = Date.now();
    if (tab.sleeping) wakeTab(W, tab); // honest wake-on-click: page reloads
  }
  layoutViews(W); pushWindowState(W); saveState();
}

function destroyTab(tab, { recordClosed = true } = {}) {
  const W = windows.get(tab.winId);
  if (W && recordClosed) {
    W.closedStack = tabLogic.pushClosed(W.closedStack, {
      instanceId: tab.instanceId, url: tab.url, title: tab.title,
      pinned: tab.pinned, groupId: tab.groupId, muted: tab.muted,
    });
  }
  if (tab.view && W) { W.win.contentView.removeChildView(tab.view); tab.view.webContents.close(); }
  tabs.delete(tab.id);
  if (W) {
    W.tabs = W.tabs.filter((id) => id !== tab.id);
    if (W.splitId === tab.id) W.splitId = null;
    if (W.activeId === tab.id) {
      const remaining = W.tabs.map((id) => tabs.get(id)).filter(Boolean);
      const next = tabLogic.nextActiveAfterClose([...remaining, tab], tab.id);
      W.activeId = next || (W.isMain ? 'home' : null);
      const nextTab = tabs.get(W.activeId);
      if (nextTab && nextTab.sleeping) wakeTab(W, nextTab);
    }
    layoutViews(W); pushWindowState(W);
  }
  updateBadge(); saveState();
}

function layoutViews(W) {
  if (!W.win || W.win.isDestroyed()) return;
  const [winW, winH] = W.win.getContentSize();
  let b = { ...W.contentBounds };
  // Clamp to the real window so a stale renderer rect during a resize
  // can never paint a view over the tab bar or off the edge.
  b.x = Math.min(Math.max(0, b.x), winW); b.y = Math.min(Math.max(0, b.y), winH);
  b.width = Math.max(0, Math.min(b.width, winW - b.x));
  b.height = Math.max(0, Math.min(b.height, winH - b.y));
  if (W.fullscreenTabId) b = { x: 0, y: 0, width: winW, height: winH };
  if (W.overlayOpen && !W.fullscreenTabId) {
    // A chrome surface (Settings, palette, history, menu, preview) is
    // open. Native views always paint above the chrome DOM, so they
    // hide and the renderer shows a freeze-frame of the page instead:
    // the surface is fully visible and clickable over any site.
    for (const id of W.tabs) {
      const tab = tabs.get(id);
      if (tab && tab.view) tab.view.setVisible(false);
    }
    return;
  }
  const visible = new Set();
  const place = (tabId, bounds) => {
    const tab = tabs.get(tabId);
    if (!tab || !tab.view) return;
    tab.view.setBounds(bounds); tab.view.setVisible(true); visible.add(tabId);
  };
  if (W.splitId && tabs.has(W.splitId) && W.activeId !== 'home' && W.splitId !== W.activeId && !W.fullscreenTabId) {
    const leftW = Math.round(b.width * W.splitRatio);
    place(W.activeId, { x: b.x, y: b.y, width: leftW - 3, height: b.height });
    place(W.splitId, { x: b.x + leftW + 3, y: b.y, width: b.width - leftW - 3, height: b.height });
  } else if (W.activeId && W.activeId !== 'home') {
    place(W.activeId, { x: b.x, y: b.y, width: b.width, height: b.height });
  }
  for (const id of W.tabs) {
    const tab = tabs.get(id);
    if (tab && tab.view && !visible.has(id)) tab.view.setVisible(false);
  }
}

function windowState(W) {
  return {
    winId: W.id, isMain: W.isMain, activeId: W.activeId, splitId: W.splitId,
    isMaximized: !!(W.win && !W.win.isDestroyed() && W.win.isMaximized()),
    isFullScreen: !!(W.win && !W.win.isDestroyed() && W.win.isFullScreen()),
    splitRatio: W.splitRatio, groups: W.groups,
    tabs: W.tabs.map((id) => tabs.get(id)).filter(Boolean).map((t) => ({
      id: t.id, instanceId: t.instanceId, url: t.url, title: t.title,
      favicon: t.favicon, pinned: t.pinned, groupId: t.groupId, muted: t.muted,
      audible: t.audible, badge: t.badge, sleeping: t.sleeping, loading: t.loading,
      canGoBack: !!(t.view && t.view.webContents.navigationHistory.canGoBack()),
      canGoForward: !!(t.view && t.view.webContents.navigationHistory.canGoForward()),
    })),
  };
}
function pushWindowState(W) {
  if (W.win && !W.win.isDestroyed()) W.win.webContents.send('window-state', windowState(W));
}
function broadcast(channel, payload) {
  for (const W of windows.values()) {
    if (!W.win.isDestroyed()) W.win.webContents.send(channel, payload);
  }
}
function pushAppState() {
  broadcast('app-state', {
    settings: state.settings, installed: state.installed, usage: state.usage,
    scheme: scheme(), version: VERSION, platform: process.platform,
    running: [...new Set([...tabs.values()].map((t) => t.instanceId))],
  });
  for (const W of windows.values()) pushWindowState(W);
}
function updateBadge() {
  const total = [...tabs.values()].reduce((sum, t) => sum + (t.badge || 0), 0);
  try { app.setBadgeCount(total); } catch { /* unsupported platform */ }
  if (tray) tray.setToolTip(total ? `Appcrate · ${total} unread` : 'Appcrate');
}
function recordHistory(url, title, tab) {
  const inst = tab && installedById(tab.instanceId);
  state.history = core.recordHistoryEntry(state.history, {
    url, title: title || url, at: Date.now(),
    instanceId: tab ? tab.instanceId : null,
    appName: inst ? inst.name : '',
    favicon: tab ? tab.favicon : '',
  });
}

function serializeAllWindows() {
  return tabLogic.serializeSession([...windows.values()].map((W) => ({
    isMain: W.isMain,
    bounds: W.win && !W.win.isDestroyed() ? W.win.getBounds() : null,
    activeId: W.activeId, groups: W.groups,
    tabs: W.tabs.map((id) => tabs.get(id)).filter(Boolean),
  })));
}

// ---------- shortcuts ----------
function handleShortcut(W, tab, event, input) {
  if (input.type !== 'keyDown') return;
  const mod = process.platform === 'darwin' ? input.meta : input.control;
  const key = (input.key || '').toLowerCase();
  const send = (action) => W.win.webContents.send('shortcut', action);
  const eat = () => event.preventDefault();
  if (mod && key === 't' && input.shift) { eat(); reopenClosed(W); }
  else if (mod && key === 't') { eat(); send('palette'); }
  else if (mod && key === 'k') { eat(); send('palette'); }
  else if (mod && key === 'l') { eat(); send('palette'); }
  else if (mod && key === 'h') { eat(); send('history'); }
  else if (mod && (key === 'pageup' || key === 'pagedown')) {
    eat();
    const list = W.tabs.map((id) => tabs.get(id)).filter(Boolean);
    const next = tabLogic.cycleTab(list, W.activeId, key === 'pageup' ? -1 : 1);
    if (next) activateTab(W, next);
  }
  else if (mod && key === 'w') { eat(); if (W.activeId !== 'home' && tabs.has(W.activeId)) send('close-active-tab'); }
  else if (mod && key === 'tab') {
    eat();
    const list = W.tabs.map((id) => tabs.get(id)).filter(Boolean);
    const next = tabLogic.cycleTab(list, W.activeId, input.shift ? -1 : 1);
    if (next) activateTab(W, next);
  } else if (mod && /^[1-9]$/.test(key)) {
    eat();
    const list = W.tabs.map((id) => tabs.get(id)).filter(Boolean);
    const idx = tabLogic.tabIndexForShortcut(tabLogic.sortTabs(list), Number(key));
    if (idx >= 0) activateTab(W, tabLogic.sortTabs(list)[idx].id);
  } else if (mod && key === 'f') { eat(); send('find'); }
  else if (mod && key === 'r') { eat(); reloadTab(W, W.activeId); }
  else if (mod && (key === '=' || key === '+')) { eat(); zoomTab(W, W.activeId, 0.1); }
  else if (mod && key === '-') { eat(); zoomTab(W, W.activeId, -0.1); }
  else if (mod && key === '0') { eat(); zoomTab(W, W.activeId, 0, true); }
  else if (input.alt && key === 'arrowleft') { eat(); navTab(W, W.activeId, 'back'); }
  else if (input.alt && key === 'arrowright') { eat(); navTab(W, W.activeId, 'forward'); }
  else if (key === 'f11') { eat(); W.win.setFullScreen(!W.win.isFullScreen()); }
}
function reopenClosed(W) {
  const { stack, entry } = tabLogic.popClosed(W.closedStack);
  W.closedStack = stack;
  if (entry && installedById(entry.instanceId)) createTab(W, { ...entry, activate: true });
}
function reloadTab(W, tabId) {
  const t = tabs.get(tabId);
  if (t && t.view) t.view.webContents.reload();
  else if (t && t.sleeping) activateTab(W, tabId);
}
function navTab(W, tabId, dir) {
  const t = tabs.get(tabId);
  if (!t || !t.view) return;
  const h = t.view.webContents.navigationHistory;
  if (dir === 'back' && h.canGoBack()) h.goBack();
  if (dir === 'forward' && h.canGoForward()) h.goForward();
}
function zoomTab(W, tabId, delta, reset = false) {
  const t = tabs.get(tabId); if (!t) return;
  const inst = installedById(t.instanceId); if (!inst) return;
  inst.zoom = reset ? 1 : core.clampZoom((inst.zoom || 1) + delta);
  if (t.view) t.view.webContents.setZoomFactor(inst.zoom);
  saveState(); pushAppState();
}

function showPageContextMenu(W, tab, params) {
  const items = [];
  const clipboard = require('electron').clipboard;
  if (params.selectionText && params.selectionText.trim()) {
    const sel = params.selectionText.trim().slice(0, 200);
    items.push(
      { label: 'Copy', accelerator: 'CmdOrCtrl+C', click: () => clipboard.writeText(params.selectionText) },
      { label: 'Search for “' + sel.slice(0, 40) + '” in a new tab',
        click: () => createTab(W, { instanceId: tab.instanceId,
          url: 'https://www.google.com/search?q=' + encodeURIComponent(sel), groupId: tab.groupId }) },
      { type: 'separator' },
    );
  }
  if (params.linkURL) {
    items.push(
      { label: 'Open link in new tab', click: () => createTab(W, { instanceId: tab.instanceId, url: params.linkURL, groupId: tab.groupId }) },
      { label: 'Open link in browser', click: () => shell.openExternal(params.linkURL) },
      { label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) },
      { type: 'separator' },
    );
  }
  if (params.srcURL && params.mediaType === 'image') {
    items.push(
      { label: 'Open image in new tab', click: () => createTab(W, { instanceId: tab.instanceId, url: params.srcURL, groupId: tab.groupId }) },
      { label: 'Copy image address', click: () => clipboard.writeText(params.srcURL) },
      { type: 'separator' },
    );
  }
  items.push(
    { label: 'Back', enabled: tab.view.webContents.navigationHistory.canGoBack(), click: () => navTab(W, tab.id, 'back') },
    { label: 'Forward', enabled: tab.view.webContents.navigationHistory.canGoForward(), click: () => navTab(W, tab.id, 'forward') },
    { label: 'Reload', click: () => reloadTab(W, tab.id) },
    { type: 'separator' },
    { label: 'Copy page address', click: () => clipboard.writeText(tab.url) },
    { label: 'Search tabs, apps and history', accelerator: 'CmdOrCtrl+K', click: () => sendPalette(W) },
    { label: 'History', accelerator: 'CmdOrCtrl+H', click: () => W.win.webContents.send('shortcut', 'history') },
    { label: 'Open page in browser', click: () => shell.openExternal(tab.url) },
  );
  Menu.buildFromTemplate(items).popup({ window: W.win });
}

// ---------- install / open ----------
function installApp({ catalogId = null, name, url, icon = '' }) {
  const check = core.normalizeCustomUrl(url);
  if (!check.ok) return { ok: false, error: check.error };
  const inst = {
    instanceId: uid(), catalogId,
    name: (name || core.prettyNameFromUrl(check.url)).slice(0, 60),
    url: check.url, icon: icon || core.faviconUrl(check.url),
    pinned: false, zoom: 1, alwaysOnTop: false, mini: false,
    notifications: true, autoOpen: false, openMode: null, bounds: null,
    createdAt: Date.now(),
  };
  state.installed.push(inst);
  const catEntry = catalog.APPS.find((a) => a.id === catalogId);
  recordUsage('install', catalogId, catEntry && catEntry.category);
  saveState(); pushAppState(); refreshTrayMenu();
  return { ok: true, instance: inst };
}


// ---------- "Download this app": real install with progress + shortcut ----------
function shortcutExec() {
  // Packaged: the Appcrate binary itself. Dev: electron + app path.
  return app.isPackaged ? process.execPath : process.execPath;
}
function shortcutArgs(instanceId) {
  return app.isPackaged ? `--app=${instanceId}` : `"${app.getAppPath()}" --app=${instanceId}`;
}
async function saveIconFile(inst) {
  const dir = path.join(app.getPath('userData'), 'icons');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, inst.instanceId + '.png');
  try {
    if (inst.icon && inst.icon.startsWith('data:')) {
      fs.writeFileSync(file, Buffer.from(inst.icon.split(',')[1], 'base64'));
      return file;
    }
    const bundled = bundledIconFile(inst.catalogId);
    if (bundled) { fs.copyFileSync(bundled, file); return file; }
    const data = await fetchIconData(inst.url);
    if (data && data.startsWith('data:')) {
      fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
      return file;
    }
  } catch { /* fall through */ }
  return null;
}
async function createShortcut(inst) {
  if (!state.settings.createShortcuts) return { ok: true, skipped: true };
  const iconPath = await saveIconFile(inst);
  try {
    if (process.platform === 'linux') {
      const dir = path.join(app.getPath('home'), '.local', 'share', 'applications');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `appcrate-${inst.instanceId}.desktop`);
      const exec = app.isPackaged ? process.execPath : `${process.execPath} "${app.getAppPath()}"`;
      fs.writeFileSync(file, core.linuxDesktopEntry({
        name: inst.name, exec, instanceId: inst.instanceId, iconPath,
      }));
      fs.chmodSync(file, 0o755);
      inst.shortcutPath = file;
      return { ok: true, path: file };
    }
    if (process.platform === 'win32') {
      // Start Menu + Desktop .lnk via WScript.Shell, silent (no console flash).
      const safe = inst.name.replace(/[\\/:*?"<>|]/g, '');
      const ps = `
$ws = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
  $lnk = $ws.CreateShortcut((Join-Path $dir '${safe}.lnk'))
  $lnk.TargetPath = '${process.execPath.replace(/'/g, "''")}'
  $lnk.Arguments = '${shortcutArgs(inst.instanceId).replace(/'/g, "''")}'
  ${iconPath ? `$lnk.IconLocation = '${iconPath.replace(/'/g, "''")}'` : ''}
  $lnk.Description = '${safe} — web app in Appcrate'
  $lnk.Save()
}`;
      await new Promise((resolve, reject) => {
        const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
          { windowsHide: true, stdio: 'ignore' });
        child.on('error', reject);
        child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('shortcut exit ' + code))));
      });
      inst.shortcutPath = safe + '.lnk';
      return { ok: true, path: inst.shortcutPath };
    }
    if (process.platform === 'darwin') {
      const safe = inst.name.replace(/[/:]/g, '');
      const bundle = path.join(app.getPath('home'), 'Applications', safe + '.app');
      const macos = path.join(bundle, 'Contents', 'MacOS');
      const resources = path.join(bundle, 'Contents', 'Resources');
      fs.mkdirSync(macos, { recursive: true });
      fs.mkdirSync(resources, { recursive: true });
      fs.writeFileSync(path.join(bundle, 'Contents', 'Info.plist'),
        core.macInfoPlist({ name: inst.name, bundleId: 'com.makerxm800.appcrate.' + inst.instanceId }));
      const launch = path.join(macos, 'launch');
      const target = app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`;
      fs.writeFileSync(launch, `#!/bin/sh\nexec ${target} --app=${inst.instanceId}\n`);
      fs.chmodSync(launch, 0o755);
      if (iconPath) fs.copyFileSync(iconPath, path.join(resources, 'icon.png'));
      inst.shortcutPath = bundle;
      return { ok: true, path: bundle };
    }
  } catch (err) {
    return { ok: false, error: 'App installed, but the shortcut could not be created: ' + String(err.message || err) };
  }
  return { ok: true, skipped: true };
}
function removeShortcut(inst) {
  try {
    if (!inst.shortcutPath) return;
    if (process.platform === 'linux' && fs.existsSync(inst.shortcutPath)) fs.unlinkSync(inst.shortcutPath);
    else if (process.platform === 'darwin' && fs.existsSync(inst.shortcutPath)) {
      fs.rmSync(inst.shortcutPath, { recursive: true, force: true });
    } else if (process.platform === 'win32') {
      const ps = `
foreach ($dir in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
  $f = Join-Path $dir '${String(inst.shortcutPath).replace(/'/g, "''")}'
  if (Test-Path $f) { Remove-Item $f -Force }
}`;
      spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
        { windowsHide: true, stdio: 'ignore' }).unref();
    }
    const icon = path.join(app.getPath('userData'), 'icons', inst.instanceId + '.png');
    if (fs.existsSync(icon)) fs.unlinkSync(icon);
  } catch { /* best effort */ }
}

// Download -> install with honest progress. Failure = no library entry,
// no fake success; the card offers Retry.
function driveLabel(dir) {
  if (process.platform === 'win32') return (dir.match(/^[A-Za-z]:/) || ['This PC'])[0] + ' drive';
  return 'this drive';
}
function checkSpace(neededBytes) {
  const dir = app.getPath('userData');
  const { freeBytes, totalBytes } = space.getFreeSpace(dir);
  const assessed = space.assessSpace(freeBytes, neededBytes);
  return {
    ...assessed, totalBytes, drive: driveLabel(dir),
    freeText: space.formatBytes(freeBytes), neededText: space.formatBytes(neededBytes),
  };
}
async function downloadApp(sender, { key, catalogId = null, name, url, icon = '', allowDuplicate = false, force = false }) {
  // Disk-space guard BEFORE any download starts.
  const spaceCheck = checkSpace(space.APP_INSTALL_ESTIMATE);
  if (!force && (spaceCheck.level === 'insufficient' || spaceCheck.level === 'low')) {
    return { ok: false, spaceWarning: spaceCheck };
  }
  const send = (phase, percent, extra = {}) =>
    sender && sender.send('install-progress', { key, phase, percent, ...extra });
  if (catalogId && !allowDuplicate) {
    const existing = state.installed.find((a) => a.catalogId === catalogId);
    if (existing) return { ok: true, alreadyInstalled: true, instance: existing };
  }
  const check = core.normalizeCustomUrl(url);
  if (!check.ok) { send('failed', 0, { error: check.error }); return { ok: false, error: check.error }; }
  send('downloading', 15);
  // Download the app's real icon (this is the visible "download" step).
  let iconData = icon && icon.startsWith('data:') ? icon : '';
  if (!iconData && catalogId) iconData = bundledIconData(catalogId);
  if (!iconData) {
    const info = await fetchSiteInfo(check.url);
    if (!info.ok || !info.icon) {
      const error = 'Could not download this app (site unreachable). Check your connection and retry.';
      send('failed', 0, { error });
      return { ok: false, error };
    }
    iconData = info.icon;
    if (!name) name = info.name;
  }
  send('installing', 55);
  const res = installApp({ catalogId, name, url: check.url, icon: iconData });
  if (!res.ok) { send('failed', 0, { error: res.error }); return res; }
  // Create its isolated profile/session now so first open is signed-in-ready.
  sessionFor(res.instance.instanceId);
  send('installing', 80);
  const shortcut = await createShortcut(res.instance);
  saveState(); pushAppState(); refreshTrayMenu();
  send('installed', 100, { instanceId: res.instance.instanceId, shortcut: shortcut.ok });
  return { ok: true, instance: res.instance, shortcut };
}

function recordUsage(type, catalogId, category) {
  if (!state.settings.personalize) return;
  state.usage = core.recordUsage(state.usage, { type, catalogId, category, at: Date.now() });
  saveState();
}
function openApp(instanceId, modeOverride = null, fromWinId = null) {
  const inst = installedById(instanceId);
  if (!inst) return { ok: false, error: 'App not found.' };
  const entry = catalog.APPS.find((a) => a.id === inst.catalogId);
  recordUsage('open', inst.catalogId, entry && entry.category);
  const mode = modeOverride || inst.openMode || state.settings.openMode;
  // Already open? Focus its tab instead of duplicating (unless forced new).
  if (!modeOverride) {
    for (const t of tabs.values()) {
      if (t.instanceId === instanceId && t.url === inst.url) {
        const W = windows.get(t.winId);
        if (W) { activateTab(W, t.id); W.win.show(); W.win.focus(); return { ok: true, focused: true }; }
      }
    }
  }
  if (mode === 'tab') {
    const W = windows.get(fromWinId) || windows.get(mainWinId) || createWindow({ isMain: true });
    const tab = createTab(W, { instanceId, url: inst.url });
    W.win.show(); W.win.focus();
    return { ok: true, tabId: tab.id };
  }
  const W = createWindow({ isMain: false, bounds: inst.bounds });
  if (inst.alwaysOnTop || inst.mini) W.win.setAlwaysOnTop(true);
  if (inst.mini) W.win.setSize(480, 320);
  const tab = createTab(W, { instanceId, url: inst.url });
  W.win.on('close', () => { inst.bounds = W.win.getBounds(); saveState(); });
  return { ok: true, tabId: tab.id, winId: W.id };
}


// ---------- app icons: bundled catalog icons + local cache ----------
// Catalog icons ship with the app (assets/catalog-icons/, ~260KB total)
// so Explore is instant and offline. Custom-site icons are fetched once,
// validated, and cached small on disk; failures are NOT cached, so the
// next launch retries instead of remembering a blank.
function bundledIconFile(catalogId) {
  if (!catalogId || !/^[a-z0-9-]+$/.test(catalogId)) return null;
  const file = path.join(__dirname, '..', 'assets', 'catalog-icons', catalogId + '.png');
  return fs.existsSync(file) ? file : null;
}
function bundledIconData(catalogId) {
  const file = bundledIconFile(catalogId);
  if (!file) return '';
  try { return 'data:image/png;base64,' + fs.readFileSync(file).toString('base64'); }
  catch { return ''; }
}
function displayIcon(inst) {
  if (inst && inst.catalogId && bundledIconFile(inst.catalogId)) {
    return core.bundledCatalogIcon(inst.catalogId);
  }
  return (inst && inst.icon) || core.faviconUrl((inst && inst.url) || '');
}
function imageType(buf) {
  if (!buf || buf.length < 100 || buf.length > 512 * 1024) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF') return 'image/webp';
  if ((buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0)) return 'image/x-icon';
  return null;
}
const iconInflight = new Map();
let iconSlots = 6;
const iconWaiters = [];
async function withIconSlot(fn) {
  if (iconSlots <= 0) await new Promise((r) => iconWaiters.push(r));
  iconSlots--;
  try { return await fn(); } finally {
    iconSlots++;
    const next = iconWaiters.shift(); if (next) next();
  }
}
function fetchIconData(rawUrl) {
  const check = core.normalizeCustomUrl(rawUrl || '');
  if (!check.ok) return Promise.resolve('');
  const host = core.iconDomain(check.url);
  if (iconInflight.has(host)) return iconInflight.get(host);
  const job = withIconSlot(async () => {
    const dir = path.join(app.getPath('userData'), 'icon-cache');
    const file = path.join(dir, crypto.createHash('sha1').update(host).digest('hex') + '.img');
    try {
      const cached = fs.readFileSync(file);
      const type = imageType(cached);
      if (type) return `data:${type};base64,` + cached.toString('base64');
    } catch { /* not cached yet */ }
    for (const candidate of core.iconCandidates(check.url)) {
      try {
        const res = await net.fetch(candidate, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) continue; // e.g. Google's 404 generic globe: skip it
        const buf = Buffer.from(await res.arrayBuffer());
        const type = imageType(buf);
        if (!type) continue;
        try {
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(file, buf);
        } catch { /* cache is best-effort */ }
        return `data:${type};base64,` + buf.toString('base64');
      } catch { /* try next candidate */ }
    }
    return ''; // not cached: retried next launch
  }).finally(() => iconInflight.delete(host));
  iconInflight.set(host, job);
  return job;
}

async function fetchSiteInfo(rawUrl) {
  const check = core.normalizeCustomUrl(rawUrl);
  if (!check.ok) return check;
  let name = core.prettyNameFromUrl(check.url);
  // Real site icon via the local cache + candidate chain (site icon,
  // favicon service with the right domain, DuckDuckGo, /favicon.ico).
  let icon = await fetchIconData(check.url);
  try {
    const res = await net.fetch(check.url, { signal: AbortSignal.timeout(8000) });
    const html = (await res.text()).slice(0, 60000);
    const m = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
    if (m) name = m[1].trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!icon) {
      const link = html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i)
        || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*icon[^"']*["']/i);
      if (link) {
        try {
          const iconUrl = new URL(link[1], check.url).toString();
          const r2 = await net.fetch(iconUrl, { signal: AbortSignal.timeout(6000) });
          if (r2.ok) {
            const buf = Buffer.from(await r2.arrayBuffer());
            const type = imageType(buf);
            if (type) icon = `data:${type};base64,` + buf.toString('base64');
          }
        } catch { /* glyph/cache fallback in the UI */ }
      }
    }
  } catch { /* name/icon fallbacks already set */ }
  return { ok: true, url: check.url, name, icon: icon || core.faviconUrl(check.url) };
}

// ---------- IPC ----------
function winOf(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  return win ? windows.get(win.id) : null;
}
ipcMain.handle('get-state', (e) => {
  const W = winOf(e);
  return {
    settings: state.settings, installed: state.installed, usage: state.usage, catalog,
    scheme: scheme(), version: VERSION, platform: process.platform,
    window: W ? windowState(W) : null,
    running: [...new Set([...tabs.values()].map((t) => t.instanceId))],
  };
});
ipcMain.on('content-bounds', (e, bounds) => {
  const W = winOf(e); if (!W) return;
  W.contentBounds = bounds; layoutViews(W);
});
ipcMain.handle('set-settings', (e, patch) => {
  state.settings = core.migrateSettings({ ...state.settings, ...patch });
  nativeTheme.themeSource = state.settings.mode === 'device' ? 'system' : state.settings.mode;
  applyFrameTheme();
  applyLaunchOnStartup();
  saveState(); pushAppState();
  return state.settings;
});
ipcMain.handle('install-catalog', (e, payload) => {
  const catalogId = typeof payload === 'string' ? payload : payload.id;
  const force = typeof payload === 'object' && !!payload.force;
  const entry = catalog.APPS.find((a) => a.id === catalogId);
  if (!entry) return { ok: false, error: 'Not in catalog.' };
  return downloadApp(e.sender, { key: 'catalog:' + catalogId, catalogId, name: entry.name, url: entry.url, force });
});
ipcMain.handle('install-catalog-duplicate', (e, catalogId) => {
  const entry = catalog.APPS.find((a) => a.id === catalogId);
  if (!entry) return { ok: false, error: 'Not in catalog.' };
  const count = state.installed.filter((a) => a.catalogId === catalogId).length;
  return downloadApp(e.sender, {
    key: 'catalog:' + catalogId, catalogId, allowDuplicate: true,
    name: entry.name + (count ? ` (${count + 1}nd account)` : ''), url: entry.url,
  });
});
ipcMain.handle('fetch-site-info', (e, url) => fetchSiteInfo(url));
ipcMain.handle('icon-data', (e, url) => fetchIconData(url));
ipcMain.handle('install-custom', (e, { name, url, icon, force }) => downloadApp(e.sender, { key: 'custom:' + url, name, url, icon, force: !!force }));
ipcMain.handle('open-app', (e, { instanceId, mode }) => {
  const W = winOf(e);
  return openApp(instanceId, mode || null, W && W.id);
});
ipcMain.handle('update-instance', (e, { instanceId, patch }) => {
  const inst = installedById(instanceId);
  if (!inst) return { ok: false };
  const allowed = ['name', 'icon', 'pinned', 'zoom', 'alwaysOnTop', 'mini', 'notifications', 'autoOpen', 'openMode', 'url'];
  for (const k of allowed) if (k in patch) inst[k] = patch[k];
  inst.zoom = core.clampZoom(inst.zoom || 1);
  for (const t of tabs.values()) {
    if (t.instanceId === instanceId && t.view) {
      t.view.webContents.setZoomFactor(inst.zoom);
      const W = windows.get(t.winId);
      if (W && W.tabs.length === 1) {
        W.win.setAlwaysOnTop(!!(inst.alwaysOnTop || inst.mini));
        if (inst.mini) W.win.setSize(480, 320);
      }
    }
  }
  saveState(); pushAppState(); refreshTrayMenu();
  return { ok: true, instance: inst };
});
ipcMain.handle('uninstall', async (e, instanceId) => {
  const inst = installedById(instanceId);
  if (!inst) return { ok: false };
  for (const t of [...tabs.values()]) if (t.instanceId === instanceId) destroyTab(t, { recordClosed: false });
  try {
    const ses = sessionFor(instanceId);
    await ses.clearStorageData(); await ses.clearCache();
  } catch { /* session may not exist yet */ }
  removeShortcut(inst);
  state.installed = state.installed.filter((a) => a.instanceId !== instanceId);
  saveState(); pushAppState(); refreshTrayMenu();
  return { ok: true };
});
ipcMain.handle('clear-session', async (e, instanceId) => {
  try {
    const ses = sessionFor(instanceId);
    await ses.clearStorageData(); await ses.clearCache();
    for (const t of tabs.values()) if (t.instanceId === instanceId) reloadTab(windows.get(t.winId), t.id);
    return { ok: true };
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});
ipcMain.handle('duplicate-account', (e, instanceId) => {
  const inst = installedById(instanceId);
  if (!inst) return { ok: false };
  return installApp({ catalogId: inst.catalogId, name: inst.name + ' (2nd account)', url: inst.url, icon: inst.icon });
});

function sendPalette(W) { if (W && !W.win.isDestroyed()) W.win.webContents.send('shortcut', 'palette'); }
// tabs
ipcMain.on('tab-activate', (e, tabId) => { const W = winOf(e); if (W) { if (tabId === 'home') { W.activeId = 'home'; layoutViews(W); pushWindowState(W); } else activateTab(W, tabId); } });
ipcMain.on('tab-close', (e, tabId) => { const t = tabs.get(tabId); if (t) destroyTab(t); });
ipcMain.on('tab-reorder', (e, { tabId, toIndex }) => {
  const W = winOf(e); if (!W) return;
  const list = W.tabs.map((id) => tabs.get(id)).filter(Boolean);
  W.tabs = tabLogic.reorder(list, tabId, toIndex).map((t) => t.id);
  pushWindowState(W); saveState();
});
ipcMain.on('tab-action', (e, { action, tabId, value }) => {
  const W = winOf(e); if (!W) return;
  const tab = tabs.get(tabId);
  const list = () => W.tabs.map((id) => tabs.get(id)).filter(Boolean);
  switch (action) {
    case 'pin': case 'unpin': {
      if (tab) { tab.pinned = action === 'pin'; W.tabs = tabLogic.setPinned(list(), tabId, tab.pinned).map((t) => t.id); }
      break;
    }
    case 'mute': case 'unmute':
      if (tab) { tab.muted = action === 'mute'; if (tab.view) tab.view.webContents.setAudioMuted(tab.muted); }
      break;
    case 'reload': reloadTab(W, tabId); break;
    case 'duplicate':
      if (tab) createTab(W, { instanceId: tab.instanceId, url: tab.url, groupId: tab.groupId });
      break;
    case 'duplicate-account': {
      if (tab) {
        const inst = installedById(tab.instanceId);
        const res = installApp({ catalogId: inst.catalogId, name: inst.name + ' (2nd account)', url: inst.url, icon: inst.icon });
        if (res.ok) createTab(W, { instanceId: res.instance.instanceId, url: tab.url, groupId: tab.groupId });
      }
      break;
    }
    case 'close-others': {
      const keep = new Set(tabLogic.closeOthers(list(), tabId).map((t) => t.id));
      for (const t of list()) if (!keep.has(t.id)) destroyTab(t);
      break;
    }
    case 'close-right': {
      const keep = new Set(tabLogic.closeToRight(list(), tabId).map((t) => t.id));
      for (const t of list()) if (!keep.has(t.id)) destroyTab(t);
      break;
    }
    case 'sleep': {
      if (tab) {
        if (W.activeId === tabId) {
          const rest = list().filter((t) => t.id !== tabId && !t.sleeping);
          if (rest.length) activateTab(W, rest[rest.length - 1].id);
          else if (W.isMain) { W.activeId = 'home'; }
        }
        if (W.splitId === tabId) W.splitId = null;
        sleepTab(W, tab);
      }
      break;
    }
    case 'copy-url': if (tab) require('electron').clipboard.writeText(tab.url); break;
    case 'open-browser': if (tab) shell.openExternal(tab.url); break;
    case 'new-tab': sendPalette(W); break;
    case 'split':
      W.splitId = W.splitId === tabId ? null : tabId;
      if (W.splitId && tab && tab.sleeping) wakeTab(W, tab);
      layoutViews(W);
      break;
    case 'unsplit': W.splitId = null; layoutViews(W); break;
    case 'pop-out': {
      if (tab) {
        const instanceId = tab.instanceId; const url = tab.url;
        destroyTab(tab, { recordClosed: false });
        const NW = createWindow({ isMain: false });
        createTab(NW, { instanceId, url });
      }
      break;
    }
    case 'move-to-main': {
      if (tab && !W.isMain) {
        const instanceId = tab.instanceId; const url = tab.url;
        destroyTab(tab, { recordClosed: false });
        const MW = windows.get(mainWinId) || createWindow({ isMain: true });
        createTab(MW, { instanceId, url });
        MW.win.show(); MW.win.focus();
      }
      break;
    }
    case 'group': {
      if (tab) tab.groupId = value || null;
      break;
    }
    case 'new-group': {
      const group = { id: uid(), name: value.name, color: value.color, collapsed: false };
      W.groups.push(group);
      if (tab) tab.groupId = group.id;
      break;
    }
    case 'rename-group': {
      const g = W.groups.find((x) => x.id === value.groupId);
      if (g) { g.name = value.name; g.color = value.color; }
      break;
    }
    case 'delete-group': {
      const res = tabLogic.removeGroup(list(), W.groups, value.groupId);
      W.groups = res.groups;
      for (const t of res.tabs) { const real = tabs.get(t.id); if (real) real.groupId = t.groupId; }
      break;
    }
    case 'collapse-group': {
      const g = W.groups.find((x) => x.id === value.groupId);
      if (g) g.collapsed = !g.collapsed;
      break;
    }
    case 'reopen-closed': reopenClosed(W); break;
    default: break;
  }
  pushWindowState(W); saveState();
});
ipcMain.handle('tab-thumbnail', async (e, tabId) => {
  const tab = tabs.get(tabId);
  if (!tab) return null;
  const W = windows.get(tab.winId);
  if (!tab.sleeping && tab.view && W && (W.activeId === tabId || W.splitId === tabId)) {
    await captureThumbnail(tab);
  }
  const inst = installedById(tab.instanceId);
  return {
    // Never hand back a stale skeleton: only a capture of this exact URL.
    thumbnail: core.thumbnailIsFresh(tab) ? tab.thumbnail : null,
    title: tab.title, url: tab.url, favicon: tab.favicon,
    sleeping: tab.sleeping, audible: tab.audible, muted: tab.muted,
    loading: tab.loading, appName: inst ? inst.name : '',
  };
});
// Freeze-frame + overlay visibility: the renderer asks for a still of the
// visible page(s), then tells us a chrome surface is open so native views
// hide underneath it instead of painting over Settings/search/menus.
ipcMain.handle('freeze-frame', async (e) => {
  const W = winOf(e);
  if (!W || W.activeId === 'home') return [];
  const frames = [];
  for (const id of [W.activeId, W.splitId]) {
    const tab = id && tabs.get(id);
    if (!tab || !tab.view || tab.sleeping) continue;
    try {
      const img = await tab.view.webContents.capturePage();
      const bounds = tab.view.getBounds();
      frames.push({
        dataUrl: 'data:image/jpeg;base64,' + img.resize({ width: Math.min(1100, bounds.width) }).toJPEG(74).toString('base64'),
        x: bounds.x - W.contentBounds.x, y: bounds.y - W.contentBounds.y,
        width: bounds.width, height: bounds.height,
      });
    } catch { /* unpainted view: plain backdrop is honest */ }
  }
  return frames;
});
ipcMain.on('chrome-overlay', (e, open) => {
  const W = winOf(e); if (!W) return;
  W.overlayOpen = !!open;
  layoutViews(W);
  if (open) { try { W.win.webContents.focus(); } catch { /* noop */ } }
  else {
    const tab = tabs.get(W.activeId);
    if (tab && tab.view && !tab.sleeping) {
      try { tab.view.webContents.focus(); } catch { /* noop */ }
      scheduleThumbnail(tab, 600);
    }
  }
});
ipcMain.handle('copy-text', (e, text) => {
  require('electron').clipboard.writeText(String(text || ''));
  return { ok: true };
});
ipcMain.on('split-ratio', (e, ratio) => {
  const W = winOf(e); if (!W) return;
  W.splitRatio = Math.min(0.8, Math.max(0.2, ratio));
  layoutViews(W);
});
ipcMain.on('nav', (e, action) => {
  const W = winOf(e); if (!W) return;
  const tab = tabs.get(W.activeId);
  if (action === 'back' || action === 'forward') navTab(W, W.activeId, action);
  else if (action === 'reload') reloadTab(W, W.activeId);
  else if (action === 'home' && tab) { const inst = installedById(tab.instanceId); if (inst && tab.view) tab.view.webContents.loadURL(inst.url); }
  else if (action === 'external' && tab) shell.openExternal(tab.url);
  else if (action === 'zoom-in') zoomTab(W, W.activeId, 0.1);
  else if (action === 'zoom-out') zoomTab(W, W.activeId, -0.1);
  else if (action === 'library') { const MW = windows.get(mainWinId) || createWindow({ isMain: true }); MW.win.show(); MW.win.focus(); }
});
ipcMain.on('find', (e, { text, forward = true, findNext = false }) => {
  const W = winOf(e); if (!W) return;
  const tab = tabs.get(W.activeId);
  if (!tab || !tab.view) return;
  if (!text) { tab.view.webContents.stopFindInPage('clearSelection'); return; }
  tab.view.webContents.findInPage(text, { forward, findNext });
});
ipcMain.handle('palette-search', (e, query) => {
  const q = query || '';
  const openTabs = [...tabs.values()]
    .filter((t) => {
      const inst = installedById(t.instanceId);
      return core.paletteMatches(q, [t.title, t.url, inst && inst.name]);
    })
    .slice(0, 8)
    .map((t) => {
      const inst = installedById(t.instanceId);
      return { kind: 'tab', tabId: t.id, winId: t.winId, title: t.title, url: t.url,
        favicon: t.favicon, appName: inst ? inst.name : '', sleeping: t.sleeping };
    });
  const installed = state.installed
    .filter((a) => core.paletteMatches(q, [a.name, a.url]))
    .slice(0, 6)
    .map((a) => ({ kind: 'installed', instanceId: a.instanceId, title: a.name, url: a.url,
      favicon: displayIcon(a) }));
  const installedCatalogIds = new Set(state.installed.map((a) => a.catalogId).filter(Boolean));
  const apps = catalog.APPS
    .filter((a) => !installedCatalogIds.has(a.id)
      && core.paletteMatches(q, [a.name, a.category, a.description, a.url]))
    .slice(0, 8)
    .map((a) => ({ kind: 'catalog', catalogId: a.id, title: a.name, url: a.url,
      favicon: core.bundledCatalogIcon(a.id), category: a.category }));
  const history = core.searchHistory(state.history, q, 8)
    .map((h) => ({ kind: 'history', title: h.title, url: h.url, instanceId: h.instanceId,
      appName: h.appName || '', at: h.at,
      favicon: h.favicon || core.faviconUrl(h.url) }));
  return { openTabs, installed, apps, history };
});
function openHistoryEntry(W, item) {
  // Reopen in the app it came from, so its isolated login is restored.
  if (item.instanceId && installedById(item.instanceId)) {
    createTab(W, { instanceId: item.instanceId, url: item.url });
    return { ok: true };
  }
  const tab = tabs.get(W.activeId);
  if (tab && tab.view) { tab.view.webContents.loadURL(item.url); return { ok: true }; }
  // From the library with no owning app left: add it as a custom app
  // rather than silently doing nothing (the old history click bug).
  const res = installApp({ name: core.prettyNameFromUrl(item.url), url: item.url, icon: core.faviconUrl(item.url) });
  if (res.ok) {
    createTab(W, { instanceId: res.instance.instanceId, url: item.url });
    W.win.webContents.send('toast', res.instance.name + ' added to My Apps and opened.');
    return { ok: true };
  }
  return res;
}
ipcMain.on('palette-open', (e, item) => {
  const W = winOf(e); if (!W || !item) return;
  if (item.kind === 'tab') {
    const TW = windows.get(item.winId);
    if (TW) { activateTab(TW, item.tabId); TW.win.show(); TW.win.focus(); }
  } else if (item.kind === 'installed') {
    createTab(W, { instanceId: item.instanceId, url: item.url });
  } else if (item.kind === 'catalog') {
    let inst = state.installed.find((a) => a.catalogId === item.catalogId);
    if (!inst) {
      const entry = catalog.APPS.find((a) => a.id === item.catalogId);
      inst = installApp({ catalogId: entry.id, name: entry.name, url: entry.url,
        icon: bundledIconData(entry.id) || core.faviconUrl(entry.url) }).instance;
      W.win.webContents.send('toast', entry.name + ' added to My Apps and opened.');
    }
    createTab(W, { instanceId: inst.instanceId, url: inst.url });
  } else if (item.kind === 'history') {
    openHistoryEntry(W, item);
  }
});
ipcMain.handle('history-list', (e, query) => core.searchHistory(state.history, query || '', 120)
  .map((h) => ({ ...h, favicon: h.favicon || core.faviconUrl(h.url) })));
ipcMain.handle('history-clear', () => { state.history = []; saveState(); return { ok: true }; });
ipcMain.on('history-open', (e, item) => {
  const W = winOf(e); if (W && item) openHistoryEntry(W, item);
});
ipcMain.on('window-control', (e, action) => {
  const W = winOf(e); if (!W) return;
  if (action === 'minimize') W.win.minimize();
  else if (action === 'maximize') W.win.isMaximized() ? W.win.unmaximize() : W.win.maximize();
  else if (action === 'close') W.win.close();
});
ipcMain.handle('choose-download-dir', async (e) => {
  const W = winOf(e);
  const res = await dialog.showOpenDialog(W ? W.win : null, { properties: ['openDirectory'] });
  return res.canceled ? null : res.filePaths[0];
});

// ---------- tray / startup / sleep ----------
function refreshTrayMenu() {
  if (!tray) return;
  const pinned = state.installed.filter((a) => a.pinned);
  const items = [
    { label: 'Open Appcrate', click: () => { const W = windows.get(mainWinId) || createWindow({ isMain: true }); W.win.show(); W.win.focus(); } },
    { type: 'separator' },
    ...(pinned.length ? pinned : state.installed.slice(0, 8)).map((a) => ({
      label: a.name, click: () => openApp(a.instanceId),
    })),
    { type: 'separator' },
    { label: 'Quit Appcrate', click: () => { quitting = true; app.quit(); } },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(items));
}
function createTray() {
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'icon.png')).resize({ width: 18, height: 18 });
    tray = new Tray(icon);
    tray.setToolTip('Appcrate');
    tray.on('click', () => {
      const W = windows.get(mainWinId) || createWindow({ isMain: true });
      W.win.isVisible() ? W.win.hide() : (W.win.show(), W.win.focus());
    });
    refreshTrayMenu();
  } catch (e) { console.error('tray unavailable', e.message); }
}
function applyLaunchOnStartup() {
  const enabled = !!state.settings.launchOnStartup;
  if (process.platform === 'win32' || process.platform === 'darwin') {
    app.setLoginItemSettings({ openAtLogin: enabled });
  } else if (process.platform === 'linux') {
    const dir = path.join(app.getPath('home'), '.config', 'autostart');
    const file = path.join(dir, 'appcrate.desktop');
    try {
      if (enabled) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=Appcrate\nExec=${process.execPath}\nX-GNOME-Autostart-enabled=true\n`);
      } else if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch { /* autostart is best-effort on Linux */ }
  }
}
async function trimCaches() {
  const limit = state.settings.cacheLimitMB * 1024 * 1024;
  for (const inst of state.installed) {
    try {
      const ses = sessionFor(inst.instanceId);
      const size = await ses.getCacheSize();
      if (size > limit) await ses.clearCache();
    } catch { /* session not created yet */ }
  }
}
setInterval(() => {
  // Keep the active tab's preview thumbnail real and current.
  for (const W of windows.values()) {
    const tab = tabs.get(W.activeId);
    if (tab && !W.overlayOpen) captureThumbnail(tab);
  }
}, 5000);
setInterval(() => {
  trimCaches();
  if (!state.settings.sleepTabs) return;
  const idleMs = state.settings.sleepMinutes * 60000;
  for (const W of windows.values()) {
    for (const id of W.tabs) {
      const tab = tabs.get(id);
      if (tab && tabLogic.sleepEligible(tab, { activeId: W.activeId, splitId: W.splitId, now: Date.now(), idleMs })) {
        sleepTab(W, tab);
      }
    }
  }
}, 60000);

// ---------- updates (GitHub latest, silent install) ----------
let updateInfo = null;
async function checkForUpdates() {
  try {
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Appcrate' },
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 404) return { ok: false, error: 'No published release yet. Appcrate is up to date on this build.' };
    if (!res.ok) return { ok: false, error: `Update check failed (GitHub ${res.status}).` };
    const rel = await res.json();
    const latest = String(rel.tag_name || '').replace(/^v/, '');
    if (core.compareVersions(latest, VERSION) <= 0) return { ok: true, upToDate: true, version: VERSION };
    const asset = core.selectUpdateAsset(rel.assets, process.platform, process.arch);
    updateInfo = { version: latest, asset, htmlUrl: rel.html_url };
    return { ok: true, upToDate: false, version: latest, hasAsset: !!asset, assetName: asset && asset.name };
  } catch (err) {
    return { ok: false, error: 'Could not reach GitHub. Check your connection and try again.' };
  }
}
async function downloadAndInstallUpdate(sender) {
  if (!updateInfo || !updateInfo.asset) return { ok: false, error: 'No installer for this platform in the latest release. Open the download page instead.', fallback: updateInfo && updateInfo.htmlUrl };
  const asset = updateInfo.asset;
  const dest = path.join(app.getPath('temp'), asset.name);
  const needed = Math.ceil((asset.size || 150 * 1024 * 1024) * 2.2);
  const spaceCheck = checkSpace(needed);
  if (spaceCheck.level === 'insufficient') {
    return { ok: false, error: `Not enough space to update: ${spaceCheck.freeText} free on ${spaceCheck.drive}, about ${spaceCheck.neededText} needed. Free some space and try again.` };
  }
  const send = (payload) => sender.send('update-progress', payload);
  try {
    const res = await net.fetch(asset.browser_download_url, { signal: AbortSignal.timeout(600000) });
    if (!res.ok || !res.body) return { ok: false, error: `Download failed (${res.status}).` };
    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(dest);
    let received = 0;
    for await (const chunk of res.body) {
      hash.update(chunk); received += chunk.length;
      await new Promise((resolve, reject) => out.write(chunk, (e) => (e ? reject(e) : resolve())));
      send({ phase: 'download', percent: total ? Math.round((received / total) * 100) : 0 });
    }
    await new Promise((resolve) => out.end(resolve));
    if (asset.size && received !== asset.size) { space.cleanupPartial(dest); return { ok: false, error: 'Downloaded file size does not match the release. Nothing was installed.' }; }
    if (asset.digest && asset.digest.startsWith('sha256:')) {
      const digest = 'sha256:' + hash.digest('hex');
      if (digest !== asset.digest) { space.cleanupPartial(dest); return { ok: false, error: 'Downloaded file failed its checksum. Nothing was installed.' }; }
    }
    send({ phase: 'install', percent: 100 });
    // Silent install, no wizard, no console flash; then relaunch.
    if (process.platform === 'win32') {
      const child = spawn(dest, ['/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      quitting = true; setTimeout(() => app.quit(), 400);
      return { ok: true, installing: true };
    }
    if (process.platform === 'linux' && process.env.APPIMAGE) {
      const current = process.env.APPIMAGE;
      fs.copyFileSync(dest, current + '.new');
      fs.renameSync(current + '.new', current);
      fs.chmodSync(current, 0o755);
      const child = spawn(current, [], { detached: true, stdio: 'ignore' });
      child.unref();
      quitting = true; setTimeout(() => app.quit(), 400);
      return { ok: true, installing: true };
    }
    // macOS / portable: honest fallback — open the installer for the user.
    await shell.openPath(dest);
    return { ok: true, fallbackOpened: true, error: 'Silent install is not available for this copy, so the installer was opened for you.' };
  } catch (err) {
    space.cleanupPartial(dest); // never leave a partial installer behind
    return { ok: false, error: 'Update failed: ' + String(err.message || err) };
  }
}
ipcMain.on('usage-search', (e, catalogId) => {
  const entry = catalog.APPS.find((a) => a.id === catalogId);
  if (entry) { recordUsage('search', catalogId, entry.category); pushAppState(); }
});
ipcMain.handle('reset-usage', () => { state.usage = core.emptyUsage(); saveState(); pushAppState(); return { ok: true }; });
ipcMain.handle('space-status', () => checkSpace(space.APP_INSTALL_ESTIMATE));
ipcMain.handle('storage-info', () => {
  const userData = app.getPath('userData');
  const partitionsDir = path.join(userData, 'Partitions');
  const perApp = state.installed.map((inst) => {
    const dir = path.join(partitionsDir, 'appcrate-' + inst.instanceId);
    const bytes = space.dirSize(dir);
    return { instanceId: inst.instanceId, name: inst.name, icon: displayIcon(inst), bytes, sizeText: space.formatBytes(bytes) };
  }).sort((a, b) => b.bytes - a.bytes);
  const totalBytes = space.dirSize(userData);
  return {
    perApp, totalBytes, totalText: space.formatBytes(totalBytes),
    space: checkSpace(space.APP_INSTALL_ESTIMATE),
  };
});
ipcMain.handle('clear-cache', async (e, instanceId) => {
  try {
    if (instanceId) await sessionFor(instanceId).clearCache();
    else for (const inst of state.installed) await sessionFor(inst.instanceId).clearCache();
    return { ok: true };
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});
ipcMain.handle('update-check', () => checkForUpdates());
ipcMain.handle('update-install', (e) => downloadAndInstallUpdate(e.sender));
ipcMain.on('open-external', (e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

// ---------- boot ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !IS_PROOF) app.quit();
function openFromArg(arg) {
  if (!arg) return false;
  const inst = installedById(arg) || state.installed.find((a) => a.catalogId === arg);
  if (!inst) return false;
  openApp(inst.instanceId, 'window');
  return true;
}
app.on('second-instance', (e, argv) => {
  if (openFromArg(core.parseAppArg(argv))) return;
  const W = windows.get(mainWinId);
  if (W) { W.win.show(); W.win.focus(); }
});
nativeTheme.on('updated', () => {
  applyFrameTheme();
  pushAppState();
});

app.whenReady().then(() => {
  loadState();
  nativeTheme.themeSource = state.settings.mode === 'device' ? 'system' : state.settings.mode;
  const main = createWindow({ isMain: true });
  createTray();
  applyLaunchOnStartup();

  // Restore saved tabs/groups/session (sleeping, wake on click — except the
  // active tab of each window, which loads right away).
  let restored = [];
  if (state.settings.restoreSession && state.session && !IS_PROOF) {
    restored = tabLogic.restoreSession(state.session, state.installed.map((a) => a.instanceId));
  }
  let restoredMain = false;
  for (const savedWin of restored) {
    const W = savedWin.isMain && !restoredMain ? main : createWindow({ isMain: false, bounds: savedWin.bounds });
    if (savedWin.isMain) restoredMain = true;
    W.groups = savedWin.groups;
    savedWin.tabs.forEach((t, i) => {
      createTab(W, { ...t, activate: false, sleeping: i !== savedWin.activeIndex });
    });
    const active = W.tabs[savedWin.activeIndex];
    if (active) activateTab(W, active);
  }
  // Apps the user chose to auto-open.
  for (const inst of state.installed.filter((a) => a.autoOpen)) {
    if (![...tabs.values()].some((t) => t.instanceId === inst.instanceId)) openApp(inst.instanceId);
  }
  pushAppState();
  trimCaches();
  openFromArg(core.parseAppArg(process.argv));

  if (IS_PROOF) {
    require('./proof').run({
      app, windows, tabs, state, createWindow, createTab, activateTab,
      installApp, downloadApp, createShortcut, openApp, pushAppState, saveState, layoutViews, captureThumbnail, recordHistory, destroyTab,
      setSettings: (patch) => {
        state.settings = core.migrateSettings({ ...state.settings, ...patch });
        nativeTheme.themeSource = state.settings.mode === 'device' ? 'system' : state.settings.mode;
        applyFrameTheme();
        pushAppState();
      },
      get mainWinId() { return mainWinId; },
    }).catch((e) => { console.error('PROOF FAILED', e); app.exit(2); });
  }
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { quitting = true; saveState(); });
app.on('activate', () => {
  if (!windows.size) createWindow({ isMain: true });
});
