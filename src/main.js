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
const updater = require('./update');
const identityLib = require('./identity');

const VERSION = '1.0.3';
const REPO = 'Makerxm800/Appcrate';
const IS_PROOF = !!process.env.APPCRATE_PROOF_DIR;
if (process.env.APPCRATE_USER_DATA) app.setPath('userData', process.env.APPCRATE_USER_DATA);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Proof harness in this VM only: its TLS-intercepting proxy CA is not in
// Electron's store, so real sites fail cert checks here (never in use).
if (IS_PROOF && process.env.APPCRATE_PROOF_IGNORE_CERT) {
  app.commandLine.appendSwitch('ignore-certificate-errors');
}
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');

const uid = () => crypto.randomUUID().slice(0, 12);
// One consistent Chrome identity everywhere (UA string, Sec-CH-UA
// headers, navigator.userAgentData): Google cross-checks all three on
// sign-in and refuses embedded browsers whose stories disagree.
let cachedIdentity = null;
function browserIdentity() {
  if (!cachedIdentity) {
    cachedIdentity = identityLib.chromeIdentity({
      platform: process.platform, arch: process.arch,
      chromeVersion: process.versions.chrome,
      locale: (() => { try { return app.getLocale(); } catch { return 'en-US'; } })(),
    });
  }
  return cachedIdentity;
}
try { app.userAgentFallback = browserIdentity().userAgent; } catch { /* older Electron */ }
function armIdentity(wc) {
  try { wc.setUserAgent(browserIdentity().userAgent); } catch { /* view gone */ }
}

// ---------- persistent state ----------
const stateFile = () => path.join(app.getPath('userData'), 'appcrate-state.json');
let state = { settings: core.migrateSettings(null), installed: [], history: [], session: null, usage: core.emptyUsage() };
function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    state.settings = core.migrateSettings(raw.settings);
    // Temporary (paste-a-link, open-once) apps never survive a restart.
    state.installed = core.sanitizeInstalled(raw.installed).filter((a) => !a.temporary);
    // v1.0.2 migration: page-title names ("Muse — Your Personal AI
    // Agent…") become the app's real name. Shortcut files keep working
    // (they launch by id); Refresh icons renames them to match.
    for (const inst of state.installed) {
      if (!inst.catalogId && inst.name.length > 28) inst.name = core.cleanSiteName(inst.name, inst.url);
    }
    state.history = Array.isArray(raw.history) ? raw.history.slice(0, 500) : [];
    state.session = raw.session || null;
    state.usage = core.sanitizeUsage(raw.usage);
    state.pendingUpdate = (raw.pendingUpdate && typeof raw.pendingUpdate === 'object') ? raw.pendingUpdate : null;
  } catch { /* first run */ }
}
let saveTimer = null;
function writeStateNow() {
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    const payload = { ...state, session: serializeAllWindows() };
    fs.writeFileSync(stateFile(), JSON.stringify(payload, null, 2));
  } catch (e) { console.error('save failed', e); }
}
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeStateNow, 250);
}
// Settings (Light/Dark above all) and quit must not lose the last change
// to the 250ms debounce: picking Light then closing fast used to reopen
// in Dark because the write never landed.
function saveStateNow() { clearTimeout(saveTimer); writeStateNow(); }

// ---------- windows & tabs ----------
const windows = new Map(); // winId -> W
const tabs = new Map();    // tabId -> T
let mainWinId = null;
let tray = null;
let quitting = false;

function scheme() { return core.resolveScheme(state.settings, nativeTheme.shouldUseDarkColors); }
// Frame/page colors come from core and equal the CSS --frame/--bg tokens,
// so the native frame, Windows caption overlay, web-view background and
// chrome DOM are one color story in Light and Dark (they used to drift:
// a near-white caption band over the light tab bar, white page flash in
// Dark while a site loaded).
function frameBg() { return core.THEME_FRAME[scheme()][state.settings.style] || core.THEME_FRAME.dark.default; }
function pageBg() { return core.THEME_BG[scheme()][state.settings.style] || core.THEME_BG.dark.default; }
function symbolColor() { return scheme() === 'light' ? '#111111' : '#ffffff'; }
function applyFrameTheme() {
  for (const W of windows.values()) {
    if (!W.win || W.win.isDestroyed()) continue;
    W.win.setBackgroundColor(frameBg());
    if (process.platform === 'win32' && typeof W.win.setTitleBarOverlay === 'function') {
      try {
        W.win.setTitleBarOverlay({ color: frameBg(), symbolColor: symbolColor(), height: 46 });
      } catch { /* overlay unsupported on this build */ }
    }
  }
  for (const tab of tabs.values()) {
    if (tab.view && typeof tab.view.setBackgroundColor === 'function') {
      try { tab.view.setBackgroundColor(pageBg()); } catch { /* view gone */ }
    }
  }
}

function chromeUrl(isMain) {
  // Scheme/style/platform ride along so boot.js paints the saved theme on
  // the FIRST frame. Without this every window opened Dark-Default and
  // flipped to Light a beat later. Default style = real neutral Dark/Light.
  const q = new URLSearchParams({
    main: isMain ? '1' : '0', scheme: scheme(),
    style: state.settings.style, platform: process.platform,
  });
  return 'file://' + path.join(__dirname, 'renderer', 'index.html') + '?' + q.toString();
}

function createWindow({ isMain = false, bounds = null, instanceId = null } = {}) {
  const appInst = instanceId ? installedById(instanceId) : null;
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
            symbolColor: symbolColor(),
            height: 46,
          },
        }
      : process.platform === 'darwin'
        ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 15 } }
        : { frame: false }),
    show: false,
    backgroundColor: frameBg(), // no white flash; frame follows theme
    // Per-app window/taskbar icon: an app window shows ITS site icon,
    // not a generic Appcrate/blank icon.
    icon: appInst ? (iconFileFor(appInst) || path.join(__dirname, '..', 'assets', 'icon.png'))
      : path.join(__dirname, '..', 'assets', 'icon.png'),
    title: appInst ? appInst.name : 'Appcrate',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  if (appInst && process.platform === 'win32' && typeof win.setAppUserModelId === 'function') {
    try { win.setAppUserModelId(appUserModelId(appInst)); } catch { /* older Electron */ }
  }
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
    // A real Chrome UA (platform + this Chromium major) so sites —
    // Google sign-in above all — serve the normal desktop web app
    // instead of "this browser may not be secure". Stripping Electron
    // tokens alone was not enough.
    const id = browserIdentity();
    ses.setUserAgent(id.userAgent, id.acceptLanguage);
    // Sec-CH-UA must say Google Chrome (same version as the UA), not
    // Chromium-only, or accounts.google.com refuses sign-in. Cookies
    // and third-party storage stay fully allowed for auth flows.
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      callback({ requestHeaders: identityLib.rewriteHeaders(details.requestHeaders, details.url, id) });
    });
    try {
      ses.registerPreloadScript({
        type: 'frame', id: 'appcrate-identity',
        filePath: path.join(__dirname, 'web-identity-preload.js'),
      });
    } catch { /* older Electron: UA + headers still consistent */ }
    const decide = (wc, permission) => {
      const tab = [...tabs.values()].find((t) => t.view && t.view.webContents === wc);
      const inst = tab && installedById(tab.instanceId);
      return { tab, inst, decision: core.permissionDecision(permission, state.settings, inst) };
    };
    ses.setPermissionCheckHandler((wc, permission) => {
      const { decision } = decide(wc, permission);
      return decision === 'allow';
    });
    ses.setPermissionRequestHandler(async (wc, permission, callback) => {
      const { tab, inst, decision } = decide(wc, permission);
      if (decision !== 'prompt') { callback(decision === 'allow'); return; }
      // Camera/mic/location: ask once per app, remember the answer.
      const label = { media: 'use your camera and microphone', geolocation: 'see your location',
        'display-capture': 'share your screen', 'clipboard-read': 'read your clipboard',
        midi: 'use MIDI devices', midiSysex: 'use MIDI devices' }[permission] || ('use ' + permission);
      const W = tab && windows.get(tab.winId);
      try {
        const res = await dialog.showMessageBox(W ? W.win : undefined, {
          type: 'question', buttons: ['Allow', 'Block'], defaultId: 0, cancelId: 1,
          title: (inst ? inst.name : 'This site') + ' permission',
          message: `${inst ? inst.name : 'This site'} wants to ${label}.`,
          detail: 'Appcrate remembers your choice for this app only. Change it any time in the app settings.',
        });
        const allowed = res.response === 0;
        if (inst) {
          inst.permissions = { ...(inst.permissions || {}), [permission]: allowed ? 'allow' : 'deny' };
          saveState();
        }
        callback(allowed);
      } catch { callback(false); }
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
      const n = new Notification({ title, body, icon: (inst && iconFileFor(inst)) || path.join(__dirname, '..', 'assets', 'icon.png') });
      n.on('click', () => shell.showItemInFolder(target));
      n.show();
    }
  };
  item.on('done', (e, downloadState) => {
    if (downloadState === 'completed') notify('Download finished', `${path.basename(target)}${inst ? ' · ' + inst.name : ''}`);
    else if (downloadState !== 'cancelled') notify('Download failed', path.basename(target));
  });
}

function createTab(W, { instanceId, url, pinned = false, groupId = null, muted = false, activate = true, sleeping = false, title = '', insertAfterId = null, kind = 'web' }) {
  const inst = installedById(instanceId);
  const tab = {
    id: uid(), winId: W.id, instanceId, kind,
    url: url || (inst && inst.url) || 'about:blank',
    title: title || (inst && inst.name) || 'New tab',
    favicon: inst ? displayIcon(inst) : core.faviconUrl(url || ''),
    pinned, groupId, muted, audible: false, badge: 0,
    sleeping: false, view: null, lastActiveAt: Date.now(), thumbnail: null, loading: false,
  };
  tabs.set(tab.id, tab);
  // A link opened in a new tab lands right after the tab it came from,
  // like a real browser — not at the far end of the strip.
  const existing = W.tabs.map((id) => tabs.get(id)).filter(Boolean);
  const afterIdx = insertAfterId ? existing.findIndex((t) => t.id === insertAfterId) : -1;
  if (afterIdx >= 0 && !pinned) existing.splice(afterIdx + 1, 0, tab);
  else existing.push(tab);
  W.tabs = tabLogic.sortTabs(existing).map((t) => t.id);
  if (kind === 'newtab') { /* chrome-rendered page, no web view */ }
  else if (!sleeping) attachView(W, tab);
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
      // contextIsolation off so the identity preload can set
      // navigator.userAgentData in the main world (Google sign-in);
      // sandbox stays on and pages get no Node/Electron globals.
      contextIsolation: false, nodeIntegration: false, sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  tab.view = view; tab.sleeping = false;
  if (typeof view.setBackgroundColor === 'function') view.setBackgroundColor(pageBg());
  W.win.contentView.addChildView(view);
  const wc = view.webContents;
  armIdentity(wc);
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
    // Only a favicon that belongs to this page's own host may replace
    // the app icon, and never for bundled-icon sites: Gmail's sign-in
    // page declares the generic Google "G", which used to overwrite
    // the real Gmail M in the tab/address bar (the missing icon).
    if (favicons && favicons[0] && core.acceptPageFavicon(tab.url, favicons[0])) {
      tab.favicon = favicons[0]; pushWindowState(W);
    } else if (inst) {
      const want = displayIcon(inst);
      if (tab.favicon !== want) { tab.favicon = want; pushWindowState(W); }
    }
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
    const decision = core.windowOpenDecision({ url, disposition });
    if (decision === 'external') { shell.openExternal(url).catch(() => {}); return { action: 'deny' }; }
    if (decision === 'popup') {
      // Sign-in/OAuth: a REAL popup in the same isolated session with
      // its opener intact, so Google/Apple/Microsoft login completes
      // and hands back to the page. Turning it into a tab broke that.
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520, height: 680, autoHideMenuBar: true, backgroundColor: pageBg(),
          title: inst ? inst.name + ' sign-in' : 'Sign-in',
          icon: (inst && iconFileFor(inst)) || path.join(__dirname, '..', 'assets', 'icon.png'),
          webPreferences: {
            session: sessionFor(tab.instanceId),
            contextIsolation: false, nodeIntegration: false, sandbox: true,
          },
        },
      };
    }
    // Ctrl/middle-click a video, target=_blank, window.open: a new tab
    // of the SAME app/session, right after this tab. Never the external
    // browser, never lost, normal click still navigates in place.
    createTab(W, {
      instanceId: tab.instanceId, url, groupId: tab.groupId,
      insertAfterId: tab.id, activate: decision !== 'background-tab',
    });
    return { action: 'deny' };
  });
  // A popup that itself opens a window (nested auth) follows the same rule.
  wc.on('did-create-window', (child) => {
    try { child.setBackgroundColor(pageBg()); } catch { /* popup gone */ }
    armIdentity(child.webContents); // auth popup: same session, same UA
    child.webContents.setWindowOpenHandler(({ url }) => {
      if (!/^https?:\/\//.test(url)) { shell.openExternal(url).catch(() => {}); return { action: 'deny' }; }
      createTab(W, { instanceId: tab.instanceId, url, groupId: tab.groupId, insertAfterId: tab.id });
      return { action: 'deny' };
    });
  });
  wc.on('did-finish-load', async () => {
    if (!identityLib.isGoogleAuthUrl(wc.getURL())) return;
    try {
      const text = await wc.executeJavaScript(
        'document.body ? document.body.innerText.slice(0, 2000) : ""');
      if (!identityLib.isBlockedSignIn({ url: wc.getURL(), title: wc.getTitle(), text })) return;
      const now = Date.now();
      if (tab.blockedSignInAt && now - tab.blockedSignInAt < 10 * 60 * 1000) return;
      tab.blockedSignInAt = now;
      const { response } = await dialog.showMessageBox(W.win, {
        type: 'warning',
        buttons: ['Try again', 'Open in my browser', 'Dismiss'],
        defaultId: 0, cancelId: 2,
        title: 'Google blocked sign-in here',
        message: 'Google refused sign-in inside Appcrate for this account.',
        detail: 'Appcrate presents as Chrome with matching client hints, and most accounts sign in fine. '
          + 'Google still blocks some accounts in embedded browsers. "Try again" reloads the sign-in page. '
          + '"Open in my browser" signs you in there instead \u2014 that login stays in your browser and does not transfer into Appcrate.',
      });
      if (response === 0) wc.reload();
      else if (response === 1) shell.openExternal(wc.getURL()).catch(() => {});
    } catch { /* page gone */ }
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
  updateBadge();
  // An open-once (pasted link) app disappears when its last tab closes;
  // it was never added to My Apps.
  const inst = installedById(tab.instanceId);
  if (inst && inst.temporary && ![...tabs.values()].some((t) => t.instanceId === inst.instanceId)) {
    state.installed = state.installed.filter((a) => a.instanceId !== inst.instanceId);
    pushAppState();
  }
  saveState();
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
      id: t.id, instanceId: t.instanceId, kind: t.kind || 'web', url: t.url, title: t.title,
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
    updateAvailable: updateInfo && !updateInfo.upToDate ? updateInfo.latestVersion : null,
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
    tabs: W.tabs.map((id) => tabs.get(id)).filter((t) => t && t.kind !== 'newtab' && !(installedById(t.instanceId) || {}).temporary),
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
  else if (mod && key === 't') { eat(); createNewTabPage(W); }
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
// + / Ctrl+T (Haidar confirmed): a NEW TAB PAGE in this same window —
// Explore shortcuts, search and paste-a-link. Never a blank tab, never
// an extra Explore window. If a new-tab page is already active, just
// focus it instead of stacking identical pages.
function createNewTabPage(W) {
  const active = tabs.get(W.activeId);
  if (active && active.kind === 'newtab') {
    W.win.show(); W.win.focus();
    W.win.webContents.send('shortcut', 'new-tab-focus');
    return active;
  }
  const tab = createTab(W, {
    instanceId: null, kind: 'newtab', url: 'appcrate://newtab', title: 'New tab',
    favicon: '../../assets/icon.png', insertAfterId: active ? active.id : null,
  });
  if (W.win.isMinimized()) W.win.restore();
  W.win.show(); W.win.focus();
  return tab;
}
// Right-click + / Duplicate: another tab of the site you are on (its
// home page, same login).
function newTabOfSite(W, tab) {
  if (tab && tab.kind !== 'newtab' && installedById(tab.instanceId)) {
    const inst = installedById(tab.instanceId);
    createTab(W, { instanceId: tab.instanceId, url: inst.url, groupId: tab.groupId, insertAfterId: tab.id });
    W.win.show(); W.win.focus();
    return true;
  }
  createNewTabPage(W);
  return false;
}
function focusTab(tab) {
  const W = windows.get(tab.winId);
  if (!W) return false;
  activateTab(W, tab.id);
  if (W.win.isMinimized()) W.win.restore();
  W.win.show(); W.win.focus();
  return true;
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
      { label: 'Open link in new tab', click: () => createTab(W, { instanceId: tab.instanceId, url: params.linkURL, groupId: tab.groupId, insertAfterId: tab.id }) },
      { label: 'Open link in new tab in background', click: () => createTab(W, { instanceId: tab.instanceId, url: params.linkURL, groupId: tab.groupId, insertAfterId: tab.id, activate: false }) },
      { label: 'Open link in new window', click: () => {
        const NW = createWindow({ isMain: false, instanceId: tab.instanceId });
        createTab(NW, { instanceId: tab.instanceId, url: params.linkURL });
        NW.win.show(); NW.win.focus();
      } },
      { label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) },
      { label: 'Open link in browser', click: () => shell.openExternal(params.linkURL) },
      { type: 'separator' },
    );
  }
  if (params.srcURL && params.mediaType === 'image') {
    items.push(
      { label: 'Open image in new tab', click: () => createTab(W, { instanceId: tab.instanceId, url: params.srcURL, groupId: tab.groupId, insertAfterId: tab.id }) },
      { label: 'Copy image address', click: () => clipboard.writeText(params.srcURL) },
      { type: 'separator' },
    );
  }
  items.push(
    { label: 'Back', enabled: tab.view.webContents.navigationHistory.canGoBack(), click: () => navTab(W, tab.id, 'back') },
    { label: 'Forward', enabled: tab.view.webContents.navigationHistory.canGoForward(), click: () => navTab(W, tab.id, 'forward') },
    { label: 'Reload', click: () => reloadTab(W, tab.id) },
    { type: 'separator' },
    { label: 'New tab of this site', click: () => newTabOfSite(W, tab) },
    { label: 'Duplicate tab', click: () => createTab(W, { instanceId: tab.instanceId, url: tab.url, groupId: tab.groupId, insertAfterId: tab.id }) },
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
  // A known catalog site added as "custom" (paste link, history, Add
  // website) is that catalog app: heal its identity so every surface
  // shows the bundled real icon (Gmail M), never a fetched generic.
  if (!catalogId) {
    const match = core.matchCatalogForUrl(catalog, check.url);
    if (match && core.hostScore(core.domainOf(check.url), core.domainOf(match.url)) >= 80) {
      catalogId = match.id;
      if (!name || name === core.prettyNameFromUrl(check.url)) name = match.name;
    }
  }
  if (catalogId && (!icon || /^https?:/.test(icon))) icon = bundledIconData(catalogId) || icon;
  const inst = {
    instanceId: uid(), catalogId,
    name: ((name && name.length > 28 && !catalogId)
      ? core.cleanSiteName(name, check.url)
      : (name || core.prettyNameFromUrl(check.url))).slice(0, 60),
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
// ---------- real per-app icons + shortcuts ----------
// Windows .lnk IconLocation must be a .ico — pointing it at a .png (the
// old code) is silently ignored and Explorer shows the blank white
// document icon. Same on macOS: a bundle needs icon.icns, not icon.png.
// So every app gets real generated icon files: multi-size .ico, .icns
// and .png, from its bundled/fetched site icon.
function appUserModelId(inst) { return 'com.makerxm800.appcrate.' + inst.instanceId; }
function iconsDir() { return path.join(app.getPath('userData'), 'icons'); }
function iconPaths(inst) {
  const dir = iconsDir();
  return {
    png: path.join(dir, inst.instanceId + '.png'),
    ico: path.join(dir, inst.instanceId + '.ico'),
    icns: path.join(dir, inst.instanceId + '.icns'),
  };
}
function iconSourceBuffer(inst) {
  try {
    // Bundled real icon FIRST for catalog/known sites: a stale fetched
    // generic (Google "G" for Gmail) stored in inst.icon must never
    // become the desktop/taskbar shortcut icon.
    const bundled = bundledIconFile(inst.catalogId)
      || bundledIconFile(core.bundledIconIdForUrl(inst.url));
    if (bundled) return fs.readFileSync(bundled);
    if (inst.icon && inst.icon.startsWith('data:')) {
      return Buffer.from(inst.icon.split(',')[1] || '', 'base64');
    }
    const cachedPng = iconPaths(inst).png;
    if (fs.existsSync(cachedPng)) return fs.readFileSync(cachedPng);
  } catch { /* no source yet */ }
  return null;
}
// Generate .png/.ico/.icns from the best source we have. Synchronous so
// a window opening right now already carries its real icon.
function ensureIconFiles(inst, sourceBuf, useFallback) {
  const paths = iconPaths(inst);
  try { fs.mkdirSync(iconsDir(), { recursive: true }); } catch { /* exists */ }
  let buf = sourceBuf || iconSourceBuffer(inst);
  if ((!buf || !buf.length) && useFallback) {
    // Last resort is the original Appcrate icon — a shortcut/bundle
    // must never be left blank or a white document page.
    try { buf = fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon.png')); } catch { return null; }
  }
  // Source already an .ico: keep it as the .ico, derive the rest if we can.
  const isIco = buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0;
  let img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty() && isIco) {
    try { fs.writeFileSync(paths.ico, buf); } catch { return null; }
    return { ...paths, sizes: core.icoSizes(buf), sourceSize: 0 };
  }
  if (img.isEmpty()) return null;
  const sourceSize = Math.max(img.getSize().width, img.getSize().height);
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const entries = sizes.map((size) => ({
    size, png: img.resize({ width: size, height: size, quality: 'best' }).toPNG(),
  })).filter((e) => e.png && e.png.length);
  const ico = core.buildIco(entries);
  const icns = core.buildIcns(entries.concat(
    sourceSize >= 512 ? [{ size: 512, png: img.resize({ width: 512, height: 512, quality: 'best' }).toPNG() }] : []));
  try {
    fs.writeFileSync(paths.png, img.resize({ width: 256, height: 256, quality: 'best' }).toPNG());
    if (ico) fs.writeFileSync(paths.ico, ico);
    if (icns) fs.writeFileSync(paths.icns, icns);
  } catch { return null; }
  return { ...paths, sizes: core.icoSizes(ico), sourceSize };
}
function iconFileFor(inst) {
  if (!inst) return null;
  const paths = iconPaths(inst);
  const preferred = process.platform === 'win32' ? paths.ico : paths.png;
  if (fs.existsSync(preferred)) return preferred;
  const made = ensureIconFiles(inst);
  if (made && fs.existsSync(preferred)) return preferred;
  return bundledIconFile(inst.catalogId) || bundledIconFile(core.bundledIconIdForUrl(inst.url))
    || path.join(__dirname, '..', 'assets', 'icon.png');
}
async function saveIconFile(inst) {
  let made = ensureIconFiles(inst);
  if (!made) {
    const data = await fetchIconData(inst.url);
    if (data && data.startsWith('data:')) {
      made = ensureIconFiles(inst, Buffer.from(data.split(',')[1] || '', 'base64'));
    }
  }
  if (!made) made = ensureIconFiles(inst, null, true); // Appcrate glyph, never blank
  return made ? made.png : null;
}
function shortcutSafeName(inst) {
  return (core.cleanSiteName(inst.name, inst.url) || 'Web App').replace(/[\\/:*?"<>|]/g, '').trim() || 'Web App';
}
function windowsShortcutDirs() {
  return [
    app.getPath('desktop'),
    path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];
}
async function createShortcut(inst) {
  if (!state.settings.createShortcuts) return { ok: true, skipped: true };
  const made = ensureIconFiles(inst) || (await saveIconFile(inst), ensureIconFiles(inst, null, true));
  const iconPath = made ? made.png : null;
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
      // Desktop copy too, like Windows/macOS get one.
      try {
        const desktopFile = path.join(app.getPath('desktop'), `appcrate-${inst.instanceId}.desktop`);
        fs.copyFileSync(file, desktopFile); fs.chmodSync(desktopFile, 0o755);
      } catch { /* no Desktop folder: app menu entry still made */ }
      inst.shortcutPath = file;
      return { ok: true, path: file, icon: iconPath };
    }
    if (process.platform === 'win32') {
      // Electron's own shortcut writer: real .ico icon + AppUserModelID
      // so the taskbar groups under this app with its own icon.
      const safe = shortcutSafeName(inst);
      const oldName = inst.shortcutPath && inst.shortcutPath.endsWith('.lnk')
        ? inst.shortcutPath.slice(0, -4) : null;
      for (const dir of windowsShortcutDirs()) {
        fs.mkdirSync(dir, { recursive: true });
        if (oldName && oldName !== safe) {
          try { fs.unlinkSync(path.join(dir, oldName + '.lnk')); } catch { /* already gone */ }
        }
        const ok = shell.writeShortcutLink(path.join(dir, safe + '.lnk'), 'create', {
          target: process.execPath,
          args: shortcutArgs(inst.instanceId),
          description: `${safe} — web app in Appcrate`,
          icon: made ? made.ico : process.execPath,
          iconIndex: 0,
          appUserModelId: appUserModelId(inst),
        });
        if (!ok) throw new Error('Windows refused to write the shortcut in ' + dir);
      }
      inst.shortcutPath = safe + '.lnk';
      return { ok: true, path: inst.shortcutPath, icon: made ? made.ico : null };
    }
    if (process.platform === 'darwin') {
      const safe = shortcutSafeName(inst);
      const bundle = path.join(app.getPath('home'), 'Applications', safe + '.app');
      const macos = path.join(bundle, 'Contents', 'MacOS');
      const resources = path.join(bundle, 'Contents', 'Resources');
      fs.mkdirSync(macos, { recursive: true });
      fs.mkdirSync(resources, { recursive: true });
      fs.writeFileSync(path.join(bundle, 'Contents', 'Info.plist'),
        core.macInfoPlist({ name: inst.name, bundleId: appUserModelId(inst) }));
      const launch = path.join(macos, 'launch');
      const target = app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`;
      fs.writeFileSync(launch, `#!/bin/sh\nexec ${target} --app=${inst.instanceId}\n`);
      fs.chmodSync(launch, 0o755);
      if (made && fs.existsSync(made.icns)) fs.copyFileSync(made.icns, path.join(resources, 'icon.icns'));
      if (iconPath) fs.copyFileSync(iconPath, path.join(resources, 'icon.png'));
      // Touch the bundle so Finder/Dock drop any cached blank icon.
      try { const now = new Date(); fs.utimesSync(bundle, now, now); } catch { /* best effort */ }
      inst.shortcutPath = bundle;
      return { ok: true, path: bundle, icon: iconPath };
    }
  } catch (err) {
    return { ok: false, error: 'App installed, but the shortcut could not be created: ' + String(err.message || err) };
  }
  return { ok: true, skipped: true };
}
function removeShortcut(inst) {
  try {
    if (process.platform === 'linux') {
      for (const f of [inst.shortcutPath,
        path.join(app.getPath('desktop'), `appcrate-${inst.instanceId}.desktop`)]) {
        if (f && fs.existsSync(f)) fs.unlinkSync(f);
      }
    } else if (process.platform === 'darwin' && inst.shortcutPath && fs.existsSync(inst.shortcutPath)) {
      fs.rmSync(inst.shortcutPath, { recursive: true, force: true });
    } else if (process.platform === 'win32' && inst.shortcutPath) {
      for (const dir of windowsShortcutDirs()) {
        const f = path.join(dir, inst.shortcutPath);
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
    for (const f of Object.values(iconPaths(inst))) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  } catch { /* best effort */ }
}
// "Refresh app icons": refetch each site's real icon (largest wins),
// regenerate .ico/.icns/.png, rewrite shortcuts, drop the icon cache.
// For when icons look blank/wrong. Honest counts back to the UI.
async function refreshIcons(instanceId) {
  try {
    const cacheDir = path.join(app.getPath('userData'), 'icon-cache');
    if (fs.existsSync(cacheDir)) fs.rmSync(cacheDir, { recursive: true, force: true });
  } catch { /* cache clear is best-effort */ }
  const targets = state.installed.filter((a) => !a.temporary
    && (!instanceId || a.instanceId === instanceId));
  let refreshed = 0; const failed = [];
  for (const inst of targets) {
    try {
      // Long page-title names from before v1.0.2 ("Muse — Your Personal
      // AI Agent…") become the real app name, shortcut renamed to match.
      if (!inst.catalogId) {
        const cleaned = core.cleanSiteName(inst.name, inst.url);
        if (cleaned && cleaned !== inst.name && inst.name.length > 28) inst.name = cleaned;
      }
      // Catalog/known sites: the bundled real icon IS the icon. A
      // fetched larger generic (Google "G" at 128px) must never beat
      // the bundled Gmail M at 64px by size alone.
      if (!inst.catalogId) {
        const match = core.matchCatalogForUrl(catalog, inst.url);
        if (match && core.hostScore(core.domainOf(inst.url), core.domainOf(match.url)) >= 80) {
          inst.catalogId = match.id;
        }
      }
      const bundled = bundledIconFile(inst.catalogId)
        || bundledIconFile(core.bundledIconIdForUrl(inst.url));
      let best = null; let bestSize = -1;
      if (bundled) {
        best = fs.readFileSync(bundled);
        const img = nativeImage.createFromBuffer(best);
        bestSize = img.isEmpty() ? 0 : Math.max(img.getSize().width, img.getSize().height);
      } else {
        const fetched = await fetchIconData(inst.url);
        const candidates = [];
        if (fetched && fetched.startsWith('data:')) candidates.push(Buffer.from(fetched.split(',')[1] || '', 'base64'));
        if (inst.icon && inst.icon.startsWith('data:')) candidates.push(Buffer.from(inst.icon.split(',')[1] || '', 'base64'));
        for (const buf of candidates) {
          const img = nativeImage.createFromBuffer(buf);
          const size = img.isEmpty() ? 0 : Math.max(img.getSize().width, img.getSize().height);
          if (size > bestSize) { bestSize = size; best = buf; }
        }
      }
      const made = best ? ensureIconFiles(inst, best) : ensureIconFiles(inst, null, true);
      if (!made) { failed.push(inst.name); continue; }
      if (bestSize > 0) {
        const img = nativeImage.createFromBuffer(best);
        inst.icon = 'data:image/png;base64,'
          + img.resize({ width: Math.min(256, Math.max(64, bestSize)), height: Math.min(256, Math.max(64, bestSize)), quality: 'best' }).toPNG().toString('base64');
      }
      const shortcut = await createShortcut(inst);
      if (!shortcut.ok) { failed.push(inst.name); continue; }
      // Fallback glyph written so the shortcut is never blank, but the
      // real icon still could not be fetched: report it honestly.
      if (!best) { failed.push(inst.name); continue; }
      // Open windows of this app get the fresh icon/title right away.
      for (const W of windows.values()) {
        if (W.tabs.some((id) => (tabs.get(id) || {}).instanceId === inst.instanceId)) {
          try { W.win.setIcon(iconFileFor(inst)); } catch { /* platform without window icons */ }
        }
      }
      refreshed++;
    } catch { failed.push(inst.name); }
  }
  saveState(); pushAppState(); refreshTrayMenu();
  return {
    ok: failed.length === 0, refreshed, failed, total: targets.length,
    shortcuts: !!state.settings.createShortcuts,
  };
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
function openApp(instanceId, modeOverride = null, fromWinId = null, opts = {}) {
  const inst = installedById(instanceId);
  if (!inst) return { ok: false, error: 'App not found.' };
  const entry = catalog.APPS.find((a) => a.id === inst.catalogId);
  recordUsage('open', inst.catalogId, entry && entry.category);
  const mode = modeOverride || inst.openMode || state.settings.openMode;
  // Exactly this app, exactly once: Open/Show/Tab/Window/shortcut all
  // focus the existing tab/window when the app is already open, in
  // whatever mode it was opened. (Tab/Window used to skip this check
  // and spawn a second copy; the window branch also never focused, so
  // Explore stayed in front and it looked like another app opened.)
  const plan = core.planOpenApp({
    tabs: [...tabs.values()], instanceId, mode,
    fromWinId, mainWinId, forceNew: !!opts.forceNew,
  });
  if (plan.action === 'focus' && !opts.url) {
    const tab = tabs.get(plan.tabId);
    if (tab && focusTab(tab)) return { ok: true, focused: true, tabId: tab.id, winId: tab.winId };
  }
  const url = opts.url || inst.url;
  if (plan.action === 'new-tab' || (opts.url && plan.action === 'focus')) {
    // Pasted link into an already-open app: new tab in its window.
    const W = windows.get(plan.winId) || windows.get(fromWinId)
      || windows.get(mainWinId) || createWindow({ isMain: true });
    const tab = createTab(W, { instanceId, url, insertAfterId: plan.insertAfterId || null });
    if (W.win.isMinimized()) W.win.restore();
    W.win.show(); W.win.focus();
    return { ok: true, tabId: tab.id, winId: W.id };
  }
  const W = createWindow({ isMain: false, bounds: inst.bounds, instanceId });
  if (inst.alwaysOnTop || inst.mini) W.win.setAlwaysOnTop(true);
  if (inst.mini) W.win.setSize(480, 320);
  const tab = createTab(W, { instanceId, url });
  W.win.on('close', () => { inst.bounds = W.win.getBounds(); saveState(); });
  W.win.show(); W.win.focus();
  return { ok: true, tabId: tab.id, winId: W.id };
}

// Paste a link: open it in the app it belongs to as a new tab (focusing
// that exact page if already open), or report what it could become so
// the UI can offer "add as app" / "open once".
function openPastedLink(rawText, fromWinId, choice) {
  const parsed = core.parsePastedLink(rawText);
  if (!parsed.ok) return { ok: false, error: 'That does not look like a link.' };
  const url = parsed.url;
  const exact = [...tabs.values()].find((t) => t.url === url);
  if (exact && focusTab(exact)) return { ok: true, focused: true, url };
  const inst = core.matchInstalledForUrl(state.installed, url);
  if (inst && choice !== 'once') {
    const res = openApp(inst.instanceId, 'tab', fromWinId, { forceNew: true, url });
    return { ...res, url, appName: inst.name };
  }
  const catalogEntry = core.matchCatalogForUrl(catalog, url);
  if (!choice) {
    return {
      ok: false, needsChoice: true, url, hostname: parsed.hostname,
      catalogId: catalogEntry ? catalogEntry.id : null,
      catalogName: catalogEntry ? catalogEntry.name : null,
      suggestedName: catalogEntry ? catalogEntry.name : core.prettyNameFromUrl(url),
    };
  }
  if (choice === 'add') {
    // Add as a real app (catalog entry when it is one), then open the
    // pasted page inside it — not just its home page.
    let target = catalogEntry
      ? state.installed.find((a) => a.catalogId === catalogEntry.id) : null;
    if (!target) {
      const res = installApp(catalogEntry
        ? { catalogId: catalogEntry.id, name: catalogEntry.name, url: catalogEntry.url, icon: bundledIconData(catalogEntry.id) }
        : { name: core.prettyNameFromUrl(url), url: new URL(url).origin + '/', icon: core.faviconUrl(url) });
      if (!res.ok) return res;
      target = res.instance;
      createShortcut(target).then(() => { saveState(); pushAppState(); });
    }
    const res = openApp(target.instanceId, 'tab', fromWinId, { forceNew: true, url });
    return { ...res, url, appName: target.name, added: true };
  }
  // choice === 'once': a temporary app with its own session that is
  // never added to My Apps and vanishes when its tab closes.
  const res = installApp({ name: core.prettyNameFromUrl(url), url: new URL(url).origin + '/', icon: core.faviconUrl(url) });
  if (!res.ok) return res;
  res.instance.temporary = true;
  const opened = openApp(res.instance.instanceId, 'tab', fromWinId, { forceNew: true, url });
  pushAppState();
  return { ...opened, url, appName: res.instance.name, temporary: true };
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
  if (!inst) return '../../assets/icon.png';
  const bundledId = (inst.catalogId && bundledIconFile(inst.catalogId) && inst.catalogId)
    || core.bundledIconIdForUrl(inst.url);
  if (bundledId) return core.bundledCatalogIcon(bundledId);
  return core.faviconForUrl(inst.url, inst.icon) || '../../assets/icon.png';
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
  const bundledId = core.bundledIconIdForUrl(check.url);
  if (bundledId) return Promise.resolve(bundledIconData(bundledId));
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
    // Try every candidate and keep the LARGEST real icon. First-that-
    // loads gave tiny 16px favicons stretched into blurry tiles (and
    // blank-looking shortcut icons); the site's apple-touch / 256px
    // favicon is the one that looks right everywhere.
    const found = await Promise.all(core.iconCandidates(check.url).map(async (candidate) => {
      try {
        const res = await net.fetch(candidate.url, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) return null; // e.g. Google's 404 generic globe: skip it
        const buf = Buffer.from(await res.arrayBuffer());
        const type = imageType(buf);
        if (!type) return null;
        const img = nativeImage.createFromBuffer(buf);
        const size = img.isEmpty() ? 0 : Math.max(img.getSize().width, img.getSize().height);
        if (!size) return null; // undecodable (some .ico): not an icon
        return { buf, type, size, priority: candidate.priority };
      } catch { return null; }
    }));
    const best = core.pickIconCandidate(found.filter(Boolean));
    if (!best) return ''; // not cached: retried next launch
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, best.buf);
    } catch { /* cache is best-effort */ }
    return `data:${best.type};base64,` + best.buf.toString('base64');
  }).finally(() => iconInflight.delete(host));
  iconInflight.set(host, job);
  return job;
}

async function fetchSiteInfo(rawUrl) {
  const check = core.normalizeCustomUrl(rawUrl);
  if (!check.ok) return check;
  const catalogMatch = core.matchCatalogForUrl(catalog, check.url);
  if (catalogMatch && core.hostScore(core.domainOf(check.url), core.domainOf(catalogMatch.url)) >= 80) {
    return { ok: true, url: check.url, name: catalogMatch.name,
      icon: bundledIconData(catalogMatch.id) || core.bundledCatalogIcon(catalogMatch.id) };
  }
  let name = core.prettyNameFromUrl(check.url);
  // Real site icon via the local cache + candidate chain (site icon,
  // favicon service with the right domain, DuckDuckGo, /favicon.ico).
  let icon = await fetchIconData(check.url);
  try {
    const res = await net.fetch(check.url, { signal: AbortSignal.timeout(8000) });
    const html = (await res.text()).slice(0, 60000);
    const m = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
    if (m) name = core.cleanSiteName(m[1], check.url);
    // Icons the site itself declares (apple-touch, sized favicons)
    // compete with the generic candidates; largest real one wins.
    const hrefs = [...html.matchAll(/<link[^>]+rel=["'][^"']*(?:apple-touch-icon|icon)[^"']*["'][^>]*>/gi)]
      .map((tag) => {
        const href = (tag[0].match(/href=["']([^"']+)["']/i) || [])[1];
        const sizes = (tag[0].match(/sizes=["'](\d+)/i) || [])[1];
        return href ? { href, size: Number(sizes) || 0 } : null;
      }).filter(Boolean).sort((a, b) => b.size - a.size).slice(0, 4);
    for (const { href } of hrefs) {
      try {
        const iconUrl = new URL(href, check.url).toString();
        const r2 = await net.fetch(iconUrl, { signal: AbortSignal.timeout(6000) });
        if (!r2.ok) continue;
        const buf = Buffer.from(await r2.arrayBuffer());
        const type = imageType(buf);
        if (!type) continue;
        const img = nativeImage.createFromBuffer(buf);
        const size = img.isEmpty() ? 0 : Math.max(img.getSize().width, img.getSize().height);
        const current = icon && icon.startsWith('data:')
          ? nativeImage.createFromBuffer(Buffer.from(icon.split(',')[1] || '', 'base64')) : null;
        const currentSize = current && !current.isEmpty()
          ? Math.max(current.getSize().width, current.getSize().height) : 0;
        if (size > currentSize) icon = `data:${type};base64,` + buf.toString('base64');
        if (size >= 180) break; // big enough, stop fetching
      } catch { /* try next declared icon */ }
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
    updateAvailable: updateInfo && !updateInfo.upToDate ? updateInfo.latestVersion : null,
  };
});
ipcMain.on('content-bounds', (e, bounds) => {
  const W = winOf(e); if (!W) return;
  W.contentBounds = bounds; layoutViews(W);
});
ipcMain.handle('set-settings', (e, patch) => {
  // A style in the patch came from the user tapping it: record that, so
  // an explicitly picked Graphite survives the Default migration.
  if (patch && patch.style) patch = { ...patch, styleChosen: true };
  state.settings = core.migrateSettings({ ...state.settings, ...patch });
  nativeTheme.themeSource = state.settings.mode === 'device' ? 'system' : state.settings.mode;
  applyFrameTheme();
  applyLaunchOnStartup();
  saveStateNow(); pushAppState();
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
ipcMain.handle('refresh-icons', (e, instanceId) => refreshIcons(instanceId || null));
ipcMain.handle('open-pasted-link', (e, { text, choice }) => {
  const W = winOf(e);
  return openPastedLink(text, W && W.id, choice || null);
});
ipcMain.handle('update-instance', (e, { instanceId, patch }) => {
  const inst = installedById(instanceId);
  if (!inst) return { ok: false };
  const allowed = ['name', 'icon', 'pinned', 'zoom', 'alwaysOnTop', 'mini', 'notifications', 'autoOpen', 'openMode', 'url', 'permissions'];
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
  if ('name' in patch || 'icon' in patch) {
    ensureIconFiles(inst);
    createShortcut(inst).then(() => { saveState(); pushAppState(); });
  }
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
      if (tab) createTab(W, { instanceId: tab.instanceId, url: tab.url, groupId: tab.groupId, insertAfterId: tab.id });
      break;
    case 'new-tab-of-site': newTabOfSite(W, tab); break;
    case 'new-tab-page': createNewTabPage(W); break;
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
    case 'new-tab': createNewTabPage(W); break;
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
        const NW = createWindow({ isMain: false, instanceId });
        createTab(NW, { instanceId, url });
        NW.win.show(); NW.win.focus();
      }
      break;
    }
    case 'move-to-main': {
      if (tab && !W.isMain) {
        const instanceId = tab.instanceId; const url = tab.url;
        destroyTab(tab, { recordClosed: false });
        const MW = windows.get(mainWinId) || createWindow({ isMain: true });
        createTab(MW, { instanceId, url });
        MW.activeId = MW.tabs[MW.tabs.length - 1];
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
    title: tab.title, url: tab.url, favicon: core.faviconForUrl(tab.url, tab.favicon),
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
        favicon: core.faviconForUrl(t.url, t.favicon), appName: inst ? inst.name : '', sleeping: t.sleeping };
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
  const pasted = core.parsePastedLink(q);
  const link = pasted.ok ? [{
    kind: 'link', title: 'Open this link', url: pasted.url,
    favicon: core.faviconForUrl(pasted.url),
    appName: (core.matchInstalledForUrl(state.installed, pasted.url) || {}).name || '',
  }] : [];
  const history = core.searchHistory(state.history, q, 8)
    .map((h) => ({ kind: 'history', title: h.title, url: h.url, instanceId: h.instanceId,
      appName: h.appName || '', at: h.at,
      favicon: core.faviconForUrl(h.url, h.favicon) }));
  return { link, openTabs, installed, apps, history };
});
function openHistoryEntry(W, item) {
  const exact = [...tabs.values()].find((t) => t.url === item.url);
  if (exact && focusTab(exact)) return { ok: true, focused: true };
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
    openApp(item.instanceId, 'tab', W.id);
  } else if (item.kind === 'catalog') {
    let inst = state.installed.find((a) => a.catalogId === item.catalogId);
    if (!inst) {
      const entry = catalog.APPS.find((a) => a.id === item.catalogId);
      inst = installApp({ catalogId: entry.id, name: entry.name, url: entry.url,
        icon: bundledIconData(entry.id) || core.faviconUrl(entry.url) }).instance;
      W.win.webContents.send('toast', entry.name + ' added to My Apps and opened.');
    }
    openApp(inst.instanceId, 'tab', W.id);
  } else if (item.kind === 'history') {
    openHistoryEntry(W, item);
  } else if (item.kind === 'link') {
    const res = openPastedLink(item.url, W.id);
    if (res.needsChoice) W.win.webContents.send('paste-choice', res);
  }
});
ipcMain.handle('history-list', (e, query) => core.searchHistory(state.history, query || '', 120)
  .map((h) => ({ ...h, favicon: core.faviconForUrl(h.url, h.favicon) })));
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
  const menuIcon = (file) => {
    try {
      const img = nativeImage.createFromPath(file).resize({ width: 16, height: 16 });
      return img.isEmpty() ? undefined : img;
    } catch { return undefined; }
  };
  const items = [
    { label: 'Open Appcrate', icon: menuIcon(path.join(__dirname, '..', 'assets', 'icon.png')),
      click: () => { const W = windows.get(mainWinId) || createWindow({ isMain: true }); W.win.show(); W.win.focus(); } },
    { type: 'separator' },
    ...(pinned.length ? pinned : state.installed.slice(0, 8)).map((a) => ({
      label: a.name, icon: menuIcon(iconFileFor(a)), click: () => openApp(a.instanceId),
    })),
    { type: 'separator' },
    { label: 'Quit Appcrate', click: () => { quitting = true; app.quit(); } },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(items));
}
function createTray() {
  try {
    const trayFile = process.platform === 'darwin'
      ? path.join(__dirname, '..', 'assets', 'tray-template.png')
      : path.join(__dirname, '..', 'assets', 'tray.png');
    const icon = nativeImage.createFromPath(trayFile).resize({ width: 18, height: 18 });
    if (process.platform === 'darwin' && icon.setTemplateImage) icon.setTemplateImage(true);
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
        fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=Appcrate\nExec=${process.execPath}\nIcon=appcrate\nX-GNOME-Autostart-enabled=true\n`);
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

// ---------- updates (GitHub latest, silent install, data kept) ----------
// v1.0.3: this existed before but was manual-only, buried at the bottom
// of Settings with no badge/toast/notes, always handed Linux the
// AppImage (even .deb installs) and claimed "silent" on macOS while
// just opening the dmg. Now: auto-check on launch + interval, gear
// badge + one toast per version, exact asset for platform/arch/install
// type, size+digest verify, disk guard, silent NSIS/AppImage install
// with automatic relaunch, honest fallback elsewhere. The updater
// NEVER touches userData (installed apps, per-app logins, settings,
// history, shortcuts): it downloads to temp, saves the open session,
// installs over the program only, and the new version restores it.
let updateInfo = null;      // last interpretRelease() result (available only)
let updateBusy = false;
let proofMockRelease;       // proof harness only (IS_PROOF), never normal use
let proofInstallType = null;
const installType = () => (IS_PROOF && proofInstallType) || updater.detectInstallType({
  platform: process.platform, isPackaged: app.isPackaged,
  env: process.env, execPath: process.execPath,
});
const openTabCount = () => [...tabs.values()].filter((t) => t.kind !== 'newtab').length;

async function fetchLatestRelease() {
  if (IS_PROOF && proofMockRelease !== undefined) {
    if (proofMockRelease === 'network-fail') throw new Error('mock network failure');
    return proofMockRelease;
  }
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Appcrate' },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json();
}

async function checkForUpdates({ automatic = false } = {}) {
  try {
    const rel = await fetchLatestRelease();
    state.settings = core.migrateSettings({ ...state.settings, updateLastCheck: Date.now() });
    saveState();
    if (!rel) {
      updateInfo = null;
      return { ok: true, upToDate: true, status: 'up-to-date', currentVersion: VERSION, latestVersion: VERSION, version: VERSION, installType: installType(), openTabs: openTabCount() };
    }
    const info = updater.interpretRelease(rel, {
      currentVersion: VERSION, platform: process.platform,
      arch: process.arch, installType: installType(),
    });
    if (!info.ok) return { ...info, currentVersion: VERSION, installType: installType(), openTabs: openTabCount() };
    updateInfo = info.upToDate ? null : info;
    const out = {
      ...info, asset: undefined, openTabs: openTabCount(),
      assetSizeText: info.assetSize ? space.formatBytes(info.assetSize) : null,
      checkedAt: Date.now(),
    };
    if (!info.upToDate) {
      broadcast('update-available', out);
      // One toast per version; after that only the gear badge speaks.
      if (updater.shouldToastUpdate(state.settings, info.latestVersion)) {
        broadcast('toast', `Appcrate ${info.latestVersion} is available — Settings → Updates. Your apps and logins stay put.`);
        state.settings = core.migrateSettings({ ...state.settings, dismissedUpdateVersion: info.latestVersion });
        saveState();
      }
    }
    pushAppState();
    return out;
  } catch (err) {
    // Automatic checks fail quietly (offline is normal); a manual
    // check gets the honest error + retry in Settings.
    return { ok: false, status: 'error', currentVersion: VERSION, installType: installType(), openTabs: openTabCount(),
      error: 'Could not reach GitHub to check for updates. Check your connection and try again.' };
  }
}

function scheduleAutoUpdateChecks() {
  const run = () => { if (updater.shouldAutoCheck(state.settings)) checkForUpdates({ automatic: true }); };
  setTimeout(run, 8000);                 // after first paint, never blocking launch
  setInterval(run, 60 * 60 * 1000);      // hourly tick, interval setting decides
}

async function downloadAndInstallUpdate(sender) {
  if (updateBusy) return { ok: false, error: 'An update is already downloading.' };
  if (!updateInfo || updateInfo.upToDate) {
    const fresh = await checkForUpdates();
    if (!fresh.ok) return fresh;
    if (fresh.upToDate) return { ok: false, upToDate: true, error: `You are already on the latest version (${VERSION}).` };
  }
  const info = updateInfo;
  if (!info || !info.asset) {
    return { ok: false, fallback: info && info.htmlUrl,
      error: 'No installer for this platform/architecture in the latest release. Open the release page instead — nothing was changed.' };
  }
  const asset = info.asset;
  const dest = path.join(app.getPath('temp'), asset.name);
  const needed = Math.ceil((asset.size || 150 * 1024 * 1024) * 2.2);
  const spaceCheck = checkSpace(needed);
  if (spaceCheck.level === 'insufficient') {
    return { ok: false, error: `Not enough space to update: ${spaceCheck.freeText} free on ${spaceCheck.drive}, about ${spaceCheck.neededText} needed. Free some space and try again. Nothing was changed.` };
  }
  const send = (payload) => { try { sender.send('update-progress', payload); } catch { /* window gone */ } };
  updateBusy = true;
  try {
    const res = await net.fetch(asset.browser_download_url, { signal: AbortSignal.timeout(600000) });
    if (!res.ok || !res.body) return { ok: false, error: `Download failed (${res.status}). Your current version and data are untouched — try again.` };
    const total = Number(res.headers.get('content-length')) || asset.size || 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(dest);
    let received = 0;
    for await (const chunk of res.body) {
      hash.update(chunk); received += chunk.length;
      await new Promise((resolve, reject) => out.write(chunk, (e) => (e ? reject(e) : resolve())));
      send({ phase: 'download', percent: total ? Math.round((received / total) * 100) : 0,
        receivedText: space.formatBytes(received), totalText: total ? space.formatBytes(total) : '' });
    }
    await new Promise((resolve) => out.end(resolve));
    const verified = updater.verifyDownload({
      received, expectedSize: asset.size,
      digestHex: hash.digest('hex'), expectedDigest: asset.digest,
    });
    if (!verified.ok) { space.cleanupPartial(dest); return { ok: false, error: verified.error }; }
    send({ phase: 'install', percent: 100, receivedText: space.formatBytes(received), totalText: space.formatBytes(total || received) });

    const plan = updater.installPlan({
      platform: process.platform, installType: installType(), asset, dest,
      appImagePath: process.env.APPIMAGE || '',
    });
    if (plan.action === 'open-installer') {
      // macOS dmg / Linux deb: honest hand-off, data untouched.
      await shell.openPath(dest);
      return { ok: true, fallbackOpened: true, error: plan.reason };
    }
    if (plan.action !== 'spawn' && plan.action !== 'replace-appimage') {
      return { ok: false, fallback: info.htmlUrl, error: 'This copy cannot update itself silently. Open the release page instead — nothing was changed.' };
    }
    // Save EVERYTHING before restarting: open tabs/groups/pins ride in
    // pendingUpdate (restored by the new version even if restore-on-
    // launch is off); installed apps/logins/settings/history already
    // live in userData, which the installer never touches.
    state.pendingUpdate = updater.makePendingUpdate({
      toVersion: info.latestVersion, session: serializeAllWindows(),
    });
    saveStateNow();
    if (plan.action === 'spawn') {
      // Windows NSIS silent install (/S, no wizard/console), then
      // --force-run relaunches Appcrate into the new version.
      const child = spawn(plan.command, plan.args, { detached: true, stdio: 'ignore', windowsHide: true });
      child.on('error', () => { /* old version stays; pendingUpdate restores session next launch */ });
      child.unref();
    } else {
      // AppImage: swap the program file only, relaunch after this
      // process exits (single-instance lock would kill an instant
      // relaunch), userData untouched.
      fs.copyFileSync(dest, plan.target + '.new');
      fs.renameSync(plan.target + '.new', plan.target);
      fs.chmodSync(plan.target, 0o755);
      try { app.releaseSingleInstanceLock(); } catch { /* older Electron */ }
      const child = spawn('/bin/sh', ['-c', 'sleep 1; exec "$0"', plan.target],
        { detached: true, stdio: 'ignore' });
      child.unref();
    }
    quitting = true;
    setTimeout(() => app.quit(), plan.quitAfterMs || 600);
    return { ok: true, installing: true, silent: true };
  } catch (err) {
    space.cleanupPartial(dest); // never leave a partial installer behind
    return { ok: false, error: 'Update failed: ' + String(err.message || err) + '. Your current version, apps and logins are untouched — try again.' };
  } finally {
    updateBusy = false;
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
  const perApp = state.installed.filter((a) => !a.temporary).map((inst) => {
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
  // A shortcut click while Appcrate runs: focus that one app (openApp
  // dedupes), never a second copy and never Explore on top of it.
  if (openFromArg(core.parseAppArg(argv))) return;
  const W = windows.get(mainWinId) || createWindow({ isMain: true });
  if (W.win.isMinimized()) W.win.restore();
  W.win.show(); W.win.focus();
});
nativeTheme.on('updated', () => {
  applyFrameTheme();
  pushAppState();
});

app.whenReady().then(() => {
  loadState();
  nativeTheme.themeSource = state.settings.mode === 'device' ? 'system' : state.settings.mode;
  // Shortcut launch (--app=<id>): ONLY that app opens. No Explore
  // window in front, no restored session resurrecting the last apps,
  // no auto-open pile — that pile was "it opens 2 apps".
  const argId = core.parseAppArg(process.argv);
  const argInst = argId
    ? (installedById(argId) || state.installed.find((a) => a.catalogId === argId)) : null;
  const boot = core.planBoot({
    appArgInstanceId: argInst ? argInst.instanceId : null,
    restoreSession: state.settings.restoreSession && !IS_PROOF,
    autoOpenIds: state.installed.filter((a) => a.autoOpen).map((a) => a.instanceId),
  });
  // Update restart: hand back exactly what was open before the silent
  // install, even if restore-on-launch is off, then clear the flag.
  const pending = updater.consumePendingUpdate(state);
  state = pending.state;
  const updateSession = pending.session;
  let main = null;
  if (boot.createMain || updateSession) main = createWindow({ isMain: true });
  createTray();
  applyLaunchOnStartup();

  const sessionToRestore = updateSession || (boot.restore ? state.session : null);
  if (sessionToRestore) {
    const restored = tabLogic.restoreSession(
      sessionToRestore, state.installed.map((a) => a.instanceId));
    let restoredMain = false;
    for (const savedWin of restored) {
      const W = savedWin.isMain && !restoredMain && main
        ? main : createWindow({ isMain: false, bounds: savedWin.bounds,
            instanceId: savedWin.tabs[0] && savedWin.tabs[0].instanceId });
      if (savedWin.isMain) restoredMain = true;
      W.groups = savedWin.groups;
      savedWin.tabs.forEach((t, i) => {
        createTab(W, { ...t, activate: false, sleeping: i !== savedWin.activeIndex });
      });
      const active = W.tabs[savedWin.activeIndex];
      if (active) activateTab(W, active);
    }
  }
  for (const instanceId of boot.autoOpen) {
    if (![...tabs.values()].some((t) => t.instanceId === instanceId)) openApp(instanceId);
  }
  if (boot.openInstanceId) openApp(boot.openInstanceId, 'window');
  else if (argId && !argInst && main) {
    // Shortcut for an app that no longer exists: Explore, with a word.
    main.win.webContents.once('did-finish-load', () => {
      main.win.webContents.send('toast', 'That app is no longer in My Apps.');
    });
  }
  pushAppState();
  trimCaches();
  if (!IS_PROOF) scheduleAutoUpdateChecks();
  if (updateSession) saveStateNow(); // pending flag cleared above

  if (IS_PROOF) {
    require('./proof').run({
      app, windows, tabs, state, createWindow, createTab, activateTab,
      installApp, downloadApp, createShortcut, openApp, openPastedLink,
      refreshIcons, ensureIconFiles, iconPaths, newTabOfSite, createNewTabPage, removeShortcut, focusTab,
      pushAppState, saveState, layoutViews, captureThumbnail, recordHistory, destroyTab,
      setSettings: (patch) => {
        if (patch && patch.style) patch = { ...patch, styleChosen: true };
        state.settings = core.migrateSettings({ ...state.settings, ...patch });
        nativeTheme.themeSource = state.settings.mode === 'device' ? 'system' : state.settings.mode;
        applyFrameTheme();
        pushAppState();
      },
      get mainWinId() { return mainWinId; },
      checkForUpdates, setUpdateMock: (rel, type) => { proofMockRelease = rel; if (type) proofInstallType = type; },
    }).catch((e) => { console.error('PROOF FAILED', e); app.exit(2); });
  }
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { quitting = true; saveStateNow(); });
app.on('activate', () => {
  if (!windows.size) createWindow({ isMain: true });
});
