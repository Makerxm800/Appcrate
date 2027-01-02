'use strict';
const api = window.appcrate;
const core = window.AppcrateCore;
const IS_MAIN = new URLSearchParams(location.search).get('main') === '1';
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};


// ---- Appcrate's own icon set -------------------------------------------
// Every UI icon is drawn here for Appcrate: one stroke weight, squarish
// rounded corners echoing Appcrate Sans letterforms and the crate logo,
// currentColor so every theme repaints them. No emoji, no icon font, no
// copied set. (Catalog tiles keep each site's real icon for identification.)
const APP_ICONS = {
  crate: 'M4 9.5h16V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v4H3z M9.5 13h5',
  search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M15 15l5.5 5.5',
  history: 'M4.5 5.5A8.5 8.5 0 1 1 3.5 12 M3.5 4v4.5H8 M12 8v4.5l3 1.8',
  gear: 'M18.7 10.1 21.1 10.6 21.1 13.4 18.7 13.9 18.1 15.4 19.4 17.4 17.4 19.4 15.4 18.1 13.9 18.7 13.4 21.1 10.6 21.1 10.1 18.7 8.6 18.1 6.6 19.4 4.6 17.4 5.9 15.4 5.3 13.9 2.9 13.4 2.9 10.6 5.3 10.1 5.9 8.6 4.6 6.6 6.6 4.6 8.6 5.9 10.1 5.3 10.6 2.9 13.4 2.9 13.9 5.3 15.4 5.9 17.4 4.6 19.4 6.6 18.1 8.6z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M14.5 5 8 12l6.5 7',
  forward: 'M9.5 5 16 12l-6.5 7',
  chevUp: 'M5.5 14.5 12 8l6.5 6.5',
  chevDown: 'M5.5 9.5 12 16l6.5-6.5',
  chevRight: 'M9.5 5.5 16 12l-6.5 6.5',
  reload: 'M20 12a8 8 0 1 1-2.3-5.6L20 8.5 M20 3.5v5h-5',
  home: 'M4 11 12 4l8 7 M6 9.5V20h12V9.5 M10 20v-5h4v5',
  external: 'M13.5 4.5H20V11 M20 4.5 11 13.5 M19.5 13.5v6a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1h6',
  zoomIn: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M15 15l5.5 5.5 M10.5 8v5M8 10.5h5',
  zoomOut: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z M15 15l5.5 5.5 M8 10.5h5',
  pin: 'M9 4h6l-.8 6.2 3.3 3.3H6.5l3.3-3.3z M12 13.5V21',
  mic: 'M9.5 3.5h5A1.5 1.5 0 0 1 16 5v6a4 4 0 0 1-8 0V5a1.5 1.5 0 0 1 1.5-1.5z M5.5 11a6.5 6.5 0 0 0 13 0 M12 17.5V21 M8.5 21h7',
  sound: 'M4 9.5v5h3.5L13 19V5L7.5 9.5z M16 9.5a3.8 3.8 0 0 1 0 5 M18.5 7a7 7 0 0 1 0 10',
  mute: 'M4 9.5v5h3.5L13 19V5L7.5 9.5z M16.5 9.5l5 5M21.5 9.5l-5 5',
  sleep: 'M20 13.5A8.5 8.5 0 1 1 10.5 4 6.8 6.8 0 0 0 20 13.5z M17 4.5h3.5L17 8h3.5',
  tab: 'M4.5 6A1.5 1.5 0 0 1 6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18z M4.5 9h15 M7 6.8h.01M10 6.8h.01',
  window: 'M4.5 5.5A1.5 1.5 0 0 1 6 4h12a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5z M4.5 9h15 M7 6.5h.01M10 6.5h.01',
  split: 'M4.5 5.5A1.5 1.5 0 0 1 6 4h12a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5z M12 4v16',
  download: 'M12 4v11 M7 10.5l5 5 5-5 M4.5 19.5h15',
  copy: 'M9 9.5A1.5 1.5 0 0 1 10.5 8h8A1.5 1.5 0 0 1 20 9.5v9A1.5 1.5 0 0 1 18.5 20h-8A1.5 1.5 0 0 1 9 18.5z M5.5 15h-1A1.5 1.5 0 0 1 3 13.5v-8A1.5 1.5 0 0 1 4.5 4h8A1.5 1.5 0 0 1 14 5.5v1',
  duplicate: 'M8.5 8.5A1.5 1.5 0 0 1 10 7h8.5A1.5 1.5 0 0 1 20 8.5v10A1.5 1.5 0 0 1 18.5 20H10a1.5 1.5 0 0 1-1.5-1.5z M5.5 16.5h-1A1.5 1.5 0 0 1 3 15V5.5A1.5 1.5 0 0 1 4.5 4h10A1.5 1.5 0 0 1 16 5.5v1',
  account: 'M12 11a3.8 3.8 0 1 0 0-7.6A3.8 3.8 0 0 0 12 11z M4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5 M18.5 4v5M16 6.5h5',
  group: 'M4 7.5A1.5 1.5 0 0 1 5.5 6h4L12 8.5h6.5A1.5 1.5 0 0 1 20 10v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z',
  trash: 'M4.5 6.5h15 M9.5 6V4.5A.5.5 0 0 1 10 4h4a.5.5 0 0 1 .5.5V6 M6.5 6.5l.8 12A1.5 1.5 0 0 0 8.8 20h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12 M10 10.5v6M14 10.5v6',
  closeOthers: 'M4.5 6.5h15 M6.5 6.5l.8 12A1.5 1.5 0 0 0 8.8 20h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12 M9.5 11l5 5M14.5 11l-5 5',
  reopen: 'M4.5 5.5A8.5 8.5 0 1 1 3.5 12 M3.5 4v4.5H8 M12 8v4.5l3 1.8',
  open: 'M5 12h13.5 M13 6l6 6-6 6',
  rename: 'M16.5 4.5a2.1 2.1 0 0 1 3 3L8.5 18.5 4 20l1.5-4.5z M14.5 6.5l3 3',
  color: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 1.9-.9 1.9-1.9 0-.9-.5-1.4.4-2.3.8-.8 2-1.3 3.7-1.3a2.8 2.8 0 0 0 2.5-2.7C20.2 7.6 16.5 3.5 12 3.5z M7.5 10h.01M11 7h.01M15.5 8.5h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4 21 20H3z M12 10v4.5M12 17.2h.01',
  storage: 'M5 5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5z M5 9.5h14 M8 14.5h.01M8 17h.01',
  update: 'M12 20V9 M7 14l5-5 5 5 M4.5 4.5h15',
  appearance: 'M12 3.5a8.5 8.5 0 1 0 0 17z M12 3.5v17 M7.5 8h.01M7.5 12h.01M7.5 16h.01',
  sliders: 'M5 7h9M18 7h1.5M5 12h3M12 12h7.5M5 17h11M20 17h-.5 M16 4.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z M10 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z M18 14.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  shield: 'M12 3.5 19 6v6c0 4.5-3 7.3-7 8.5C8 19.3 5 16.5 5 12V6z M9 12l2.2 2.2L15.5 10',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 8v4.5l3 1.8',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15z M10 21a2.2 2.2 0 0 0 4 0',
  tray: 'M4 13.5h4l1.8 2.5h4.4L16 13.5h4v5A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z M12 4v6.5M8.8 7.8 12 11l3.2-3.2',
  sun: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6',
  monitor: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16h-13A1.5 1.5 0 0 1 4 14.5z M9.5 20.5h5M12 16v4.5',
  video: 'M4.5 6A1.5 1.5 0 0 1 6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18z M10 9.5v5l4.5-2.5z',
  sparkle: 'M12 3l1.8 5.7L19.5 10l-5.7 1.8L12 17.5l-1.8-5.7L4.5 10l5.7-1.3z M19 16.5l.8 2.2 2.2.8-2.2.8L19 22.5l-.8-2.2-2.2-.8 2.2-.8z',
  chat: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H9l-5 4z',
  mail: 'M3.5 6A1.5 1.5 0 0 1 5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z M4 7l8 6 8-6',
  music: 'M9.5 18V6l10-2v11 M9.5 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M19.5 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  news: 'M5 4.5h13v15H5z M18 8.5h1.5v9a2 2 0 0 1-2 2 M8 8.5h7M8 12h7M8 15.5h4.5',
  cart: 'M4 5h2l2.4 11h9.8L20 8H7 M10 20a1 1 0 1 0 0 .01 M17 20a1 1 0 1 0 0 .01',
  folder: 'M4 7.5A1.5 1.5 0 0 1 5.5 6h4L12 8.5h6.5A1.5 1.5 0 0 1 20 10v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z',
  power: 'M12 3.5V12 M6.3 6.5a8 8 0 1 0 11.4 0',
  motion: 'M4 12h4l2.5-6 4 12L17 12h3',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 1 0-6.4-6.4l-1.5 1.5 M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 1 0 6.4 6.4l1.5-1.5',
  key: 'M15 10a5.5 5.5 0 1 1-5.5-5.5A5.5 5.5 0 0 1 15 10z M11 14L4 21 M7.5 17.5h3M5 20h3',
  expand: 'M9 4.5H4.5V9 M15 4.5h4.5V9 M9 19.5H4.5V15 M15 19.5h4.5V15',
};
function iconSvg(name, size = 17) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9'); svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'app-icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', APP_ICONS[name] || APP_ICONS.crate);
  svg.appendChild(path);
  return svg;
}
function hydrateIcons(scope = document) {
  scope.querySelectorAll('[data-icon]').forEach((node) => {
    if (node.dataset.hydrated) return;
    node.dataset.hydrated = '1';
    node.appendChild(iconSvg(node.dataset.icon, 17));
  });
}
window.AppcrateIcons = { paths: APP_ICONS, make: iconSvg };

let S = null;          // app state
let W = null;          // window state
let category = 'All';
let searchText = '';
let paletteItems = [];
let paletteIndex = 0;
let toastTimer = null;
const installStates = new Map(); // key -> {phase, percent, error}
// Update UI state survives Settings re-renders (app-state pushes), so a
// check result / progress bar never vanishes mid-flow.
let updateUi = { result: null, busy: false, confirmInstall: false, progress: null };
function syncGearBadge() {
  const dot = $('#gear-update-dot');
  if (!dot) return;
  const available = (S && S.updateAvailable) ||
    (updateUi.result && !updateUi.result.upToDate && updateUi.result.ok
      ? updateUi.result.latestVersion : null);
  dot.hidden = !available;
  const gear = $('#gear');
  if (gear) gear.title = available ? 'Settings — Appcrate ' + available + ' update available' : 'Settings';
}
const loadedIconSrcs = new Set(); // icons already painted once: no glyph flicker on re-render
api.on('install-progress', (p) => { installStates.set(p.key, p); renderHome(); });

function toast(msg) {
  const t = $('#toast');
  t.innerHTML = '';
  t.append(iconSvg('check', 16), el('span', '', msg));
  t.hidden = false; t.classList.remove('closing');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.add('closing');
    setTimeout(() => { t.hidden = true; t.classList.remove('closing'); }, 170);
  }, 3400);
}
api.on('toast', (msg) => toast(msg));

// Transient surfaces (Settings, palette, history, dialogs, menus, tab
// preview) live in the chrome DOM, but native web views paint ABOVE that
// DOM. So while any surface is open the views hide and a freeze-frame of
// the page shows in their place: the surface is fully visible/clickable
// over YouTube or any site, and the page still looks like itself behind
// it. A refcount stack lets surfaces nest (menu over preview, warning
// over a dialog) without the page flashing back early.
const surfaces = core.createSurfaceStack();
let freezeToken = 0;
async function acquireSurface(owner) {
  const first = surfaces.acquire(owner);
  if (!first) return;
  const token = ++freezeToken;
  let frames = [];
  try { frames = await api.freezeFrame(); } catch { frames = []; }
  if (token !== freezeToken || surfaces.size === 0) return;
  const holder = $('#freeze-frame');
  holder.innerHTML = '';
  for (const f of frames || []) {
    const img = el('img'); img.src = f.dataUrl; img.alt = '';
    img.style.left = f.x + 'px'; img.style.top = f.y + 'px';
    img.style.width = f.width + 'px'; img.style.height = f.height + 'px';
    holder.appendChild(img);
  }
  holder.hidden = !(frames && frames.length);
  api.send('chrome-overlay', true);
}
function releaseSurface(owner) {
  const last = surfaces.release(owner);
  if (!last) return;
  freezeToken++;
  api.send('chrome-overlay', false);
  // Let the live view paint first, then drop the still.
  setTimeout(() => {
    if (surfaces.size === 0) { const h = $('#freeze-frame'); h.hidden = true; h.innerHTML = ''; }
  }, 90);
}
const openOverlays = [];
async function showOverlay(id) {
  const node = $('#' + id);
  if (!node.hidden) return;
  if (!openOverlays.includes(id)) openOverlays.push(id);
  await acquireSurface('overlay:' + id);
  node.classList.remove('closing');
  node.hidden = false;
}
function closeOverlay(id) {
  const node = $('#' + id);
  const idx = openOverlays.indexOf(id);
  if (idx >= 0) openOverlays.splice(idx, 1);
  if (node.hidden) { releaseSurface('overlay:' + id); return; }
  node.classList.add('closing');
  setTimeout(() => {
    node.hidden = true; node.classList.remove('closing');
    releaseSurface('overlay:' + id);
  }, 150);
}
function closeTopOverlay() {
  const id = openOverlays[openOverlays.length - 1];
  if (id) { closeOverlay(id); return true; }
  return false;
}
// Ask dialog: prompt()/confirm() do not exist in Electron renderers, so
// group naming / uninstall / clear-data use this animated dialog instead.
let askResolve = null;
function ask({ title, text = '', label = null, value = '', okText = 'OK', danger = false, colors = null, extraText = null }) {
  return new Promise((resolve) => {
    askResolve = resolve;
    $('#ask-title').textContent = title;
    $('#ask-text').textContent = text;
    const field = $('#ask-field');
    field.style.display = label ? '' : 'none';
    if (label) { $('#ask-label').textContent = label; $('#ask-input').value = value; }
    const colorBox = $('#ask-colors');
    colorBox.innerHTML = ''; colorBox.hidden = !colors;
    let picked = colors ? colors.selected : null;
    if (colors) {
      for (const c of colors.list) {
        const b = el('button', 'ask-color' + (c === picked ? ' selected' : ''));
        b.style.background = c; b.title = c; b.setAttribute('aria-label', 'Color ' + c);
        b.addEventListener('click', () => {
          picked = c;
          colorBox.querySelectorAll('.ask-color').forEach((n) => n.classList.toggle('selected', n === b));
        });
        colorBox.appendChild(b);
      }
    }
    const ok = $('#ask-ok');
    let extra = $('#ask-extra');
    if (!extra) {
      extra = el('button', 'ghost-btn'); extra.id = 'ask-extra';
      ok.parentElement.insertBefore(extra, ok);
    }
    extra.hidden = !extraText;
    if (extraText) {
      extra.textContent = extraText;
      extra.onclick = () => done({ value: 'extra', color: picked });
    }
    ok.textContent = okText;
    ok.className = danger ? 'danger-btn' : 'primary-btn';
    const done = (result) => { askResolve = null; closeOverlay('ask-overlay'); resolve(result); };
    ok.onclick = () => done(label ? { value: $('#ask-input').value.trim(), color: picked } : { value: true, color: picked });
    $('#ask-cancel').onclick = () => done(null);
    showOverlay('ask-overlay').then(() => { if (label) setTimeout(() => { $('#ask-input').focus(); $('#ask-input').select(); }, 60); });
  });
}
$('#ask-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('#ask-ok').click();
});
function applyTheme() {
  document.documentElement.dataset.platform = S.platform || 'linux';
  document.documentElement.dataset.scheme = S.scheme;
  document.documentElement.dataset.style = S.settings.style;
  document.documentElement.style.colorScheme = S.scheme;
  document.body.classList.toggle('reduce-motion', !!S.settings.reduceMotion);
  const side = S.settings.tabStrip === 'side';
  $('#sidetabs').hidden = !side;
  $('#tabstrip').style.display = side ? 'none' : '';
  $('#new-tab').style.display = side ? 'none' : '';
  reportBounds();
}
function activeTab() { return W && W.tabs.find((t) => t.id === W.activeId); }
function reportBounds() {
  const content = $('#content');
  if (content.hidden) return;
  const r = content.getBoundingClientRect();
  api.send('content-bounds', {
    x: Math.round(r.x), y: Math.round(r.y),
    width: Math.round(r.width), height: Math.round(r.height),
  });
  const divider = $('#split-divider');
  if (W && W.splitId) {
    divider.hidden = false;
    divider.style.left = (r.width * W.splitRatio) + 'px';
  } else divider.hidden = true;
}
window.addEventListener('resize', reportBounds);

// ---------- tabs ----------
const knownTabIds = new Set();
const tabNodes = new Map(); // tabId -> DOM node, reused across renders so
// hover/preview/X states survive the frequent window-state pushes.
function closeTabAnimated(node, tabId) {
  hidePreview();
  if (node && !node.classList.contains('closing')) {
    node.classList.add('closing');
    setTimeout(() => api.send('tab-close', tabId), 165);
  } else api.send('tab-close', tabId);
}
function updateTabNode(node, tab) {
  node._tab = tab;
  const refs = node._refs;
  const closing = node.classList.contains('closing');
  node.className = 'tab' + (tab.id === W.activeId ? ' active' : '')
    + (tab.pinned ? ' pinned' : '') + (tab.sleeping ? ' sleeping' : '')
    + (closing ? ' closing' : '');
  node.setAttribute('aria-selected', String(tab.id === W.activeId));
  node.title = tab.title + '\n' + core.domainOf(tab.url)
    + (tab.sleeping ? '\nSleeping — click to wake' : '')
    + (tab.muted ? '\nMuted' : tab.audible ? '\nPlaying audio' : '');
  const favSrc = tab.kind === 'newtab' ? '../../assets/icon.png'
    : core.faviconForUrl(tab.url, tab.favicon) || '../../assets/icon.png';
  if (refs.img.getAttribute('src') !== favSrc) {
    refs.img.style.visibility = '';
    refs.img.src = favSrc;
  }
  refs.titleEl.textContent = tab.title;
  refs.sleepIcon.hidden = !tab.sleeping;
  const audioKey = tab.muted ? 'mute' : tab.audible ? 'sound' : '';
  if (refs.audioKey !== audioKey) {
    refs.audioKey = audioKey;
    refs.audio.innerHTML = '';
    refs.audio.hidden = !audioKey;
    if (audioKey) refs.audio.appendChild(iconSvg(audioKey, 15));
    refs.audio.title = tab.muted ? 'Unmute tab' : 'Mute tab';
    refs.audio.setAttribute('aria-label', refs.audio.title);
  }
  refs.badge.hidden = !tab.badge;
  refs.badge.textContent = tab.badge ? String(tab.badge) : '';
}
function tabElement(tab) {
  const cached = tabNodes.get(tab.id);
  if (cached) { updateTabNode(cached, tab); return cached; }
  const isNew = !knownTabIds.has(tab.id);
  knownTabIds.add(tab.id);
  const node = el('div', 'tab' + (isNew ? ' tab-new' : ''));
  node.dataset.tabId = tab.id;
  node.draggable = true;
  node.setAttribute('role', 'tab');
  const img = el('img', 'fav'); img.alt = '';
  img.onerror = () => { if (!img.src.endsWith('assets/icon.png')) img.src = '../../assets/icon.png'; };
  const sleepIcon = el('span', 'tab-sleep');
  sleepIcon.appendChild(iconSvg('sleep', 14));
  sleepIcon.title = 'Sleeping — click to wake';
  const audio = el('button', 'audio');
  audio.addEventListener('click', (e) => {
    e.stopPropagation();
    api.send('tab-action', { action: node._tab.muted ? 'unmute' : 'mute', tabId: node._tab.id });
  });
  const titleEl = el('span', 'tab-title');
  const badge = el('span', 'badge');
  const x = el('button', 'tab-x');
  x.appendChild(iconSvg('close', 13));
  x.title = 'Close tab (Ctrl+W)';
  x.setAttribute('aria-label', 'Close tab');
  x.addEventListener('click', (e) => { e.stopPropagation(); closeTabAnimated(node, node._tab.id); });
  node.append(img, sleepIcon, audio, titleEl, badge, x);
  node._refs = { img, sleepIcon, audio, audioKey: null, titleEl, badge };
  node.addEventListener('click', () => { hidePreview(); api.send('tab-activate', node._tab.id); });
  node.addEventListener('mousedown', (e) => {
    if (e.button === 1) { e.preventDefault(); closeTabAnimated(node, node._tab.id); }
  });
  node.addEventListener('contextmenu', (e) => {
    e.preventDefault(); hidePreview(); showTabMenu(e.clientX, e.clientY, node._tab);
  });
  node.addEventListener('dragstart', (e) => {
    hidePreview();
    node.classList.add('dragging');
    e.dataTransfer.setData('text/appcrate-tab', node._tab.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  node.addEventListener('dragend', () => node.classList.remove('dragging'));
  node.addEventListener('dragover', (e) => { e.preventDefault(); node.classList.add('drop-before'); });
  node.addEventListener('dragleave', () => node.classList.remove('drop-before'));
  node.addEventListener('drop', (e) => {
    e.preventDefault(); node.classList.remove('drop-before');
    const dragId = e.dataTransfer.getData('text/appcrate-tab');
    const index = W.tabs.findIndex((t) => t.id === node._tab.id);
    if (dragId && index >= 0) api.send('tab-reorder', { tabId: dragId, toIndex: index });
  });
  let hoverTimer = null;
  const schedulePreview = () => {
    if (hoverTimer || previewOwner === node._tab.id) return;
    hoverTimer = setTimeout(() => { hoverTimer = null; showPreview(node, node._tab); }, 480);
  };
  node.addEventListener('mouseenter', schedulePreview);
  // Backup: if the tab shifted under a stationary pointer (title/badge
  // change), mouseenter can be missed; movement inside still previews.
  node.addEventListener('mousemove', schedulePreview);
  node.addEventListener('mouseleave', (e) => {
    const r = node.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
    clearTimeout(hoverTimer); hoverTimer = null; hidePreview();
  });
  tabNodes.set(tab.id, node);
  updateTabNode(node, tab);
  if (isNew) setTimeout(() => node.classList.remove('tab-new'), 320);
  return node;
}
function reconcileChildren(parent, children) {
  children.forEach((child, i) => {
    if (parent.children[i] !== child) parent.insertBefore(child, parent.children[i] || null);
  });
  while (parent.children.length > children.length) parent.lastChild.remove();
}

// Tab hover preview: a REAL captured thumbnail of that exact page, or an
// honest icon/title/state card when no capture exists yet (sleeping tab,
// page still loading). Never a fake skeleton.
let previewOwner = null;
let previewSeq = 0;
async function showPreview(node, tab) {
  if (!node.isConnected || !$('#tab-menu').hidden || openOverlays.length) return;
  const seq = ++previewSeq;
  let info = null;
  try { info = await api.tabThumbnail(tab.id); } catch { info = null; }
  if (seq !== previewSeq || !node.isConnected) return;
  const prev = $('#tab-preview');
  const media = prev.querySelector('#tab-preview-media > img');
  const fallback = $('#tab-preview-fallback');
  const title = (info && info.title) || tab.title;
  const url = (info && info.url) || tab.url;
  $('#tab-preview-title').textContent = title;
  $('#tab-preview-url').textContent = core.domainOf(url)
    + (info && info.appName ? ' · ' + info.appName : '')
    + (tab.sleeping ? ' · sleeping' : tab.muted ? ' · muted' : tab.audible ? ' · playing audio' : '');
  if (info && info.thumbnail) {
    media.src = info.thumbnail; media.hidden = false; fallback.hidden = true;
  } else {
    media.removeAttribute('src'); media.hidden = true; fallback.hidden = false;
    const pvIcon = $('#tab-preview-icon');
    pvIcon.onerror = () => { if (!pvIcon.src.endsWith('assets/icon.png')) pvIcon.src = '../../assets/icon.png'; };
    pvIcon.src = core.faviconForUrl(tab.url, (info && info.favicon) || tab.favicon) || '../../assets/icon.png';
    $('#tab-preview-state').textContent = tab.sleeping
      ? 'Sleeping — click to wake'
      : (info && info.loading) ? 'Loading…' : 'No preview yet — open the tab once';
  }
  previewOwner = tab.id;
  prev.hidden = false;
  requestAnimationFrame(() => { if (seq === previewSeq) prev.classList.add('show'); });
  const r = node.getBoundingClientRect();
  const pos = core.previewPosition(
    { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width },
    prev.offsetWidth || 308, prev.offsetHeight || 220,
    innerWidth, innerHeight, S.settings.tabStrip === 'side');
  prev.style.left = pos.left + 'px';
  prev.style.top = pos.top + 'px';
  await acquireSurface('preview');
}
function hidePreview() {
  previewSeq++;
  const prev = $('#tab-preview');
  if (!prev.hidden) {
    prev.classList.remove('show');
    prev.hidden = true;
  }
  if (previewOwner) { previewOwner = null; releaseSurface('preview'); }
}

let homeTabNode = null;
function renderTabs() {
  if (!W) return;
  const strip = S.settings.tabStrip === 'side' ? $('#sidetabstrip') : $('#tabstrip');
  const children = [];
  if (IS_MAIN) {
    if (!homeTabNode) {
      homeTabNode = el('div', 'tab pinned');
      homeTabNode.title = 'Library & catalog';
      const img = el('img', 'fav'); img.src = '../../assets/icon.png'; img.alt = '';
      homeTabNode.append(img, el('span', 'tab-title', 'Library'));
      homeTabNode.addEventListener('click', () => api.send('tab-activate', 'home'));
      homeTabNode.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showMenu(e.clientX, e.clientY, [
          { label: 'Search tabs, apps and history', icon: 'search', kbd: 'Ctrl+K', click: openPalette },
          { label: 'History', icon: 'history', kbd: 'Ctrl+H', click: openHistory },
          { label: 'Add website as app', icon: 'plus', click: () => $('#add-custom').click() },
          '-',
          { label: 'Settings', icon: 'gear', click: () => { renderSettings(); showOverlay('settings-overlay'); } },
        ], 'Library');
      });
    }
    homeTabNode.className = 'tab pinned' + (W.activeId === 'home' ? ' active' : '');
    children.push(homeTabNode);
  }
  const seenGroups = new Set();
  for (const tab of W.tabs) {
    if (tab.groupId && !seenGroups.has(tab.groupId)) {
      seenGroups.add(tab.groupId);
      const group = W.groups.find((g) => g.id === tab.groupId);
      if (group) {
        const chip = el('button', 'group-chip');
        chip.appendChild(iconSvg(group.collapsed ? 'chevRight' : 'group', 12));
        chip.appendChild(el('span', '', group.name));
        chip.style.background = group.color;
        chip.style.color = core.readableTextOn(group.color);
        chip.title = group.name + ' — click to ' + (group.collapsed ? 'expand' : 'collapse') + ', right-click for options';
        chip.addEventListener('click', () => api.send('tab-action', { action: 'collapse-group', value: { groupId: group.id } }));
        chip.addEventListener('contextmenu', (e) => { e.preventDefault(); showGroupMenu(e.clientX, e.clientY, group); });
        children.push(chip);
      }
    }
    const group = tab.groupId && W.groups.find((g) => g.id === tab.groupId);
    if (group && group.collapsed && tab.id !== W.activeId) continue;
    const node = tabElement(tab);
    node.style.boxShadow = group
      ? `inset 0 -3px 0 ${group.color}` + (tab.id === W.activeId ? ', inset 0 3px 0 var(--accent)' : '')
      : '';
    children.push(node);
  }
  for (const id of [...knownTabIds]) {
    if (!W.tabs.some((t) => t.id === id)) { knownTabIds.delete(id); tabNodes.delete(id); }
  }
  // Many tabs: they shrink to a readable floor, then the strip scrolls;
  // a count chip (click = search tabs) makes the overflow obvious.
  const overflowChip = $('#tab-overflow');
  if (overflowChip) {
    const showChip = S.settings.tabStrip !== 'side' && W.tabs.length > 7;
    overflowChip.hidden = !showChip;
    if (showChip && overflowChip.dataset.count !== String(W.tabs.length)) {
      overflowChip.dataset.count = String(W.tabs.length);
      overflowChip.innerHTML = '';
      overflowChip.append(el('span', '', W.tabs.length + ' tabs'), iconSvg('search', 12));
      overflowChip.title = 'Search open tabs (Ctrl+K)';
      overflowChip.onclick = openPalette;
    }
  }
  reconcileChildren(strip, children);
  // Window controls (Linux custom set): maximize/restore icon swap.
  const maxBtn = $('#wc-max');
  if (maxBtn && W.isMaximized !== maxBtn.dataset.max) {
    maxBtn.dataset.max = String(!!W.isMaximized);
    maxBtn.title = W.isMaximized ? 'Restore' : 'Maximize';
    maxBtn.setAttribute('aria-label', maxBtn.title);
    maxBtn.innerHTML = W.isMaximized
      ? '<svg viewBox="0 0 12 12"><path d="M4 4h6v6H4z M2.5 8.5v-6h6" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>'
      : '<svg viewBox="0 0 12 12"><rect x="2.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
  }
  // toolbar + content visibility
  const tab = activeTab();
  const onNewTab = !!(tab && tab.kind === 'newtab');
  const onHome = W.activeId === 'home' || !tab;
  $('#home').style.display = onHome && IS_MAIN ? '' : 'none';
  $('#newtab').hidden = !onNewTab;
  if (onNewTab) renderNewTab();
  $('#content').hidden = onHome || onNewTab;
  $('#toolbar').hidden = onHome || onNewTab;
  if (tab && !onNewTab) {
    const addrIcon = $('#address-icon');
    addrIcon.onerror = () => { if (!addrIcon.src.endsWith('assets/icon.png')) addrIcon.src = '../../assets/icon.png'; };
    addrIcon.src = core.faviconForUrl(tab.url, tab.favicon) || '../../assets/icon.png';
    $('#address-text').textContent = tab.title + '  ·  ' + core.domainOf(tab.url);
    $('#address').title = tab.url + '\nClick to search tabs, apps and history · right-click for options';
    const badge = $('#address-badge');
    badge.hidden = !tab.badge;
    badge.textContent = tab.badge || '';
    $('#nav-back').disabled = !tab.canGoBack;
    $('#nav-forward').disabled = !tab.canGoForward;
    document.title = tab.title + ' — Appcrate';
  } else document.title = 'Appcrate';
  requestAnimationFrame(reportBounds);
}

// ---------- context menus (tab, group, cards, address, home) ----------
// One menu system: icons, hover + keyboard highlight, clamped to the
// window, animated, and frozen over web pages like every other surface.
function menuIcon(name) {
  const wrap = el('span', 'mi');
  wrap.appendChild(iconSvg(name, 16));
  return wrap;
}
let menuFocusIndex = -1;
async function showMenu(x, y, items, head = '') {
  hidePreview();
  const menu = $('#tab-menu');
  menu.innerHTML = '';
  menuFocusIndex = -1;
  if (head) menu.appendChild(el('div', 'menu-head', head));
  for (const item of items) {
    if (item === '-') { menu.appendChild(el('hr')); continue; }
    const b = el('button', item.danger ? 'danger' : '');
    b.setAttribute('role', 'menuitem');
    b.appendChild(menuIcon(item.icon));
    b.appendChild(el('span', 'ml', item.label));
    if (item.kbd) b.appendChild(el('span', 'kbd', item.kbd));
    if (item.disabled) { b.disabled = true; if (item.title) b.title = item.title; }
    b.addEventListener('click', () => { hideMenu(); item.click(); });
    b.addEventListener('mouseenter', () => setMenuFocus([...menu.querySelectorAll('button:not(:disabled)')].indexOf(b)));
    menu.appendChild(b);
  }
  await acquireSurface('menu');
  menu.hidden = false;
  menu.classList.remove('closing');
  const pos = core.clampSurface(x, y, menu.offsetWidth, menu.offsetHeight, innerWidth, innerHeight, 8);
  menu.style.left = pos.left + 'px';
  menu.style.top = pos.top + 'px';
  menu.style.maxHeight = pos.height + 'px';
}
function menuButtons() { return [...$('#tab-menu').querySelectorAll('button:not(:disabled)')]; }
function setMenuFocus(idx) {
  const btns = menuButtons();
  menuFocusIndex = btns.length ? ((idx % btns.length) + btns.length) % btns.length : -1;
  btns.forEach((b, i) => b.classList.toggle('focused', i === menuFocusIndex));
  if (btns[menuFocusIndex]) btns[menuFocusIndex].scrollIntoView({ block: 'nearest' });
}
function hideMenu() {
  const menu = $('#tab-menu');
  if (menu.hidden) return;
  menu.classList.add('closing');
  setTimeout(() => {
    menu.hidden = true; menu.classList.remove('closing');
    releaseSurface('menu');
  }, 110);
}
document.addEventListener('mousedown', (e) => {
  if (!e.target.closest('#tab-menu')) hideMenu();
});
document.addEventListener('keydown', (e) => {
  const menu = $('#tab-menu');
  if (menu.hidden) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); setMenuFocus(menuFocusIndex + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); setMenuFocus(menuFocusIndex - 1); }
  else if (e.key === 'Home') { e.preventDefault(); setMenuFocus(0); }
  else if (e.key === 'End') { e.preventDefault(); setMenuFocus(menuButtons().length - 1); }
  else if (e.key === 'Enter' && menuFocusIndex >= 0) { e.preventDefault(); menuButtons()[menuFocusIndex].click(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideMenu(); }
}, true);
window.addEventListener('resize', () => { hideMenu(); hidePreview(); reportBounds(); });

const GROUP_COLORS = ['#e5484d', '#f0762b', '#d9a50d', '#2fbf71', '#1f9dcc', '#6c8cff', '#8b5cf6', '#ec4899'];
const GROUP_COLOR_NAMES = { '#e5484d': 'Red', '#f0762b': 'Orange', '#d9a50d': 'Gold', '#2fbf71': 'Green', '#1f9dcc': 'Blue', '#6c8cff': 'Indigo', '#8b5cf6': 'Violet', '#ec4899': 'Pink' };
function showTabMenu(x, y, tab) {
  const act = (action, value) => () => api.send('tab-action', { action, tabId: tab.id, value });
  const others = W.tabs.filter((t) => t.id !== tab.id && !t.pinned).length;
  const right = W.tabs.slice(W.tabs.findIndex((t) => t.id === tab.id) + 1).filter((t) => !t.pinned).length;
  const items = [
    { label: tab.pinned ? 'Unpin tab' : 'Pin tab', icon: 'pin', click: act(tab.pinned ? 'unpin' : 'pin') },
    { label: tab.muted ? 'Unmute tab' : 'Mute tab', icon: tab.muted ? 'sound' : 'mute', click: act(tab.muted ? 'unmute' : 'mute') },
    { label: 'Reload', icon: 'reload', kbd: 'Ctrl+R', click: act('reload') },
    { label: 'Another tab of this site', icon: 'plus', click: act('new-tab-of-site') },
    { label: 'Duplicate tab', icon: 'duplicate', click: act('duplicate') },
    { label: 'Duplicate as 2nd account', icon: 'account', click: act('duplicate-account') },
    '-',
    { label: W.splitId === tab.id ? 'Exit split view' : 'Split view with this tab', icon: 'split',
      disabled: W.activeId === tab.id && W.splitId !== tab.id,
      title: 'Pick a different tab to split with the active one', click: act('split') },
    { label: 'Open in its own window', icon: 'window', click: act('pop-out') },
  ];
  if (!IS_MAIN) items.push({ label: 'Move tab to main window', icon: 'home', click: act('move-to-main') });
  items.push('-');
  for (const g of W.groups) {
    if (tab.groupId !== g.id) items.push({ label: 'Add to group “' + g.name + '”', icon: 'group', click: act('group', g.id) });
  }
  items.push({
    label: 'New group…', icon: 'plus',
    click: async () => {
      const res = await ask({
        title: 'New tab group', label: 'Group name', value: '',
        okText: 'Create group',
        colors: { list: GROUP_COLORS, selected: GROUP_COLORS[W.groups.length % GROUP_COLORS.length] },
      });
      if (res && res.value) act('new-group', { name: res.value.slice(0, 40), color: res.color })();
    },
  });
  if (tab.groupId) items.push({ label: 'Remove from group', icon: 'group', click: act('group', null) });
  items.push('-',
    { label: tab.sleeping ? 'Wake tab' : 'Sleep tab to save RAM', icon: 'sleep',
      click: () => (tab.sleeping ? api.send('tab-activate', tab.id) : act('sleep')()) },
    { label: 'Copy page address', icon: 'copy', click: async () => { await api.copyText(tab.url); toast('Address copied.'); } },
    { label: 'Open page in your browser', icon: 'external', click: act('open-browser') },
    '-',
    { label: 'Search tabs, apps and history', icon: 'search', kbd: 'Ctrl+K', click: openPalette },
    { label: 'History', icon: 'history', kbd: 'Ctrl+H', click: openHistory },
    '-',
    { label: 'Close other tabs', icon: 'closeOthers', disabled: !others, title: 'No other unpinned tabs', click: act('close-others') },
    { label: 'Close tabs to the right', icon: 'closeOthers', disabled: !right, title: 'No unpinned tabs to the right', click: act('close-right') },
    { label: 'Reopen closed tab', icon: 'reopen', kbd: 'Ctrl+Shift+T', click: act('reopen-closed') },
    '-',
    { label: 'Close tab', icon: 'close', kbd: 'Ctrl+W', danger: true,
      click: () => closeTabAnimated(document.querySelector(`.tab[data-tab-id="${tab.id}"]`), tab.id) });
  showMenu(x, y, items, tab.title);
}
function showGroupMenu(x, y, group) {
  showMenu(x, y, [
    {
      label: 'Rename group…', icon: 'rename',
      click: async () => {
        const res = await ask({
          title: 'Rename group', label: 'Group name', value: group.name, okText: 'Save',
          colors: { list: GROUP_COLORS, selected: group.color },
        });
        if (res && res.value) {
          api.send('tab-action', { action: 'rename-group',
            value: { groupId: group.id, name: res.value.slice(0, 40), color: res.color || group.color } });
        }
      },
    },
    ...GROUP_COLORS.map((c) => ({
      label: 'Color: ' + GROUP_COLOR_NAMES[c], icon: 'color',
      click: () => api.send('tab-action', { action: 'rename-group', value: { groupId: group.id, name: group.name, color: c } }),
    })),
    '-',
    { label: group.collapsed ? 'Expand group' : 'Collapse group', icon: 'group',
      click: () => api.send('tab-action', { action: 'collapse-group', value: { groupId: group.id } }) },
    { label: 'Delete group (tabs stay open)', icon: 'trash', danger: true,
      click: () => api.send('tab-action', { action: 'delete-group', value: { groupId: group.id } }) },
  ], 'Group · ' + group.name);
}
function showCatalogMenu(x, y, appEntry) {
  const installed = S.installed.filter((a) => a.catalogId === appEntry.id);
  const items = [];
  if (installed.length) {
    items.push(
      { label: 'Open ' + appEntry.name, icon: 'open', click: () => api.openApp(installed[0].instanceId) },
      { label: 'Open as tab', icon: 'tab', click: () => api.openApp(installed[0].instanceId, 'tab') },
      { label: 'Open in its own window', icon: 'window', click: () => api.openApp(installed[0].instanceId, 'window') },
      { label: 'Add 2nd account', icon: 'account', click: async () => {
        const res = await api.installCatalogDuplicate(appEntry.id);
        if (res.ok) toast('Another ' + appEntry.name + ' account added to My Apps.');
      } },
      { label: 'Refresh icon & shortcut', icon: 'reload', click: () => refreshIcons(installed[0]) },
    { label: 'App settings', icon: 'gear', click: () => openAppSettings(installed[0]) },
    );
  } else {
    items.push({ label: 'Download this app', icon: 'download', click: () => {
      const row = [...document.querySelectorAll('.rank-row,.card')]
        .find((n) => n.querySelector('.card-name span')?.textContent === appEntry.name);
      const btn = row && [...row.querySelectorAll('button')].find((b) => b.textContent === 'Download this app');
      if (btn) btn.click();
    } });
  }
  items.push('-',
    { label: 'Copy website address', icon: 'copy', click: async () => { await api.copyText(appEntry.url); toast('Address copied.'); } },
    { label: 'Open website in your browser', icon: 'external', click: () => api.send('open-external', appEntry.url) });
  showMenu(x, y, items, appEntry.name);
}
function showInstalledMenu(x, y, inst) {
  showMenu(x, y, [
    { label: 'Open', icon: 'open', click: () => api.openApp(inst.instanceId) },
    { label: 'Open as tab', icon: 'tab', click: () => api.openApp(inst.instanceId, 'tab') },
    { label: 'Open in its own window', icon: 'window', click: () => api.openApp(inst.instanceId, 'window') },
    '-',
    { label: inst.pinned ? 'Unpin from top & tray' : 'Pin to top & tray', icon: 'pin',
      click: () => api.updateInstance(inst.instanceId, { pinned: !inst.pinned }) },
    { label: 'Add 2nd account', icon: 'account', click: async () => {
      const res = await api.duplicateAccount(inst.instanceId);
      if (res.ok) toast('Second account added with its own separate login.');
    } },
    { label: 'Refresh icon & shortcut', icon: 'reload', click: () => refreshIcons(inst) },
    { label: 'App settings', icon: 'gear', click: () => openAppSettings(inst) },
    '-',
    { label: 'Copy website address', icon: 'copy', click: async () => { await api.copyText(inst.url); toast('Address copied.'); } },
    { label: 'Uninstall', icon: 'trash', danger: true, click: async () => {
      const res = await ask({
        title: 'Uninstall ' + inst.name + '?', okText: 'Uninstall', danger: true,
        text: 'This removes it from My Apps, deletes its shortcut, and deletes its login and site data.',
      });
      if (res) { await api.uninstall(inst.instanceId); toast(inst.name + ' uninstalled.'); }
    } },
  ], inst.name);
}

// ---------- refresh icons / paste a link ----------
async function refreshIcons(inst) {
  toast(inst ? 'Refreshing ' + inst.name + ' icon…' : 'Refreshing app icons…');
  try {
    const res = await api.refreshIcons(inst ? inst.instanceId : null);
    if (res.failed && res.failed.length) {
      toast('Icons refreshed for ' + res.refreshed + ' app(s). Could not refresh: ' + res.failed.join(', ') + '.');
    } else if (!res.total) toast('No apps yet — download one first, then refresh its icon.');
    else toast(res.shortcuts
      ? 'App icons and shortcuts refreshed (' + res.refreshed + ').'
      : 'App icons refreshed (' + res.refreshed + '). Shortcuts are off in Settings.');
    renderHome();
  } catch { toast('Icon refresh failed. Check your connection and try again.'); }
}
async function handlePastedLink(text) {
  const parsed = core.parsePastedLink(text);
  if (!parsed.ok) return false;
  let res = await api.openPastedLink(parsed.url);
  if (res && res.needsChoice) {
    const choice = await ask({
      title: 'Open this link?',
      text: parsed.url + '\n\nThis site is not in My Apps yet. Add it as an app (its own login and shortcut), or open it once in a tab without adding it.',
      okText: 'Add as app & open', extraText: 'Open once',
    });
    if (!choice) return true;
    res = await api.openPastedLink(parsed.url, choice.value === 'extra' ? 'once' : 'add');
  }
  if (res && res.ok) {
    toast(res.focused ? 'That page is already open — showing it.'
      : res.added ? res.appName + ' added to My Apps and opened.'
        : 'Opened in ' + (res.appName || 'its app') + '.');
  } else if (res && res.error) toast(res.error);
  return true;
}
api.on('paste-choice', (res) => { if (res && res.url) handlePastedLink(res.url); });
// Paste a link anywhere in Appcrate chrome (Explore, address area) and
// it opens in its app. Pasting into a text field stays normal typing —
// the palette/search fields turn a pasted link into an "Open" result.
document.addEventListener('paste', (e) => {
  const target = e.target;
  const editable = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
    || target.isContentEditable);
  if (editable) return;
  const text = e.clipboardData && e.clipboardData.getData('text');
  if (text && core.parsePastedLink(text).ok) {
    e.preventDefault();
    handlePastedLink(text);
  }
});

// ---------- disk-space warning ----------
function showSpaceWarning(warning, appName, onContinue) {
  const insufficient = warning.level === 'insufficient';
  $('#space-title').textContent = insufficient ? 'Not enough space on this PC' : 'Space is getting low';
  $('#space-text').textContent = insufficient
    ? `There is only ${warning.freeText} free on ${warning.drive}, and ${appName} needs about ${warning.neededText} (app profile and cache). Free some space first — nothing was downloaded.`
    : `Only ${warning.freeText} is free on ${warning.drive}. ${appName} needs about ${warning.neededText}, so it will fit, but this PC is running low on space.`;
  const actions = $('#space-actions');
  actions.innerHTML = '';
  const cancel = el('button', 'ghost-btn', insufficient ? 'OK' : 'Cancel');
  cancel.addEventListener('click', () => closeOverlay('space-overlay'));
  actions.appendChild(cancel);
  if (!insufficient && onContinue) {
    const go = el('button', 'primary-btn', 'Download anyway');
    go.addEventListener('click', () => { closeOverlay('space-overlay'); onContinue(); });
    actions.appendChild(go);
  }
  showOverlay('space-overlay');
}
async function downloadWithSpaceCheck(appName, doDownload) {
  const res = await doDownload(false);
  if (res && res.spaceWarning) {
    showSpaceWarning(res.spaceWarning, appName, async () => {
      const retry = await doDownload(true);
      if (retry && retry.ok) toast(appName + ' installed — it is in My Apps.');
      else if (retry && !retry.ok && retry.error) toast(retry.error);
      renderHome();
    });
    return res;
  }
  return res;
}
async function refreshSpaceBanner() {
  if (!IS_MAIN) return;
  try {
    const st = await api.spaceStatus();
    const banner = $('#space-banner');
    if (st.level === 'low' || st.level === 'insufficient') {
      banner.hidden = false;
      banner.innerHTML = '';
      banner.append(iconSvg('alert', 17), el('span', '', st.level === 'insufficient'
        ? `This PC is almost out of space — only ${st.freeText} free on ${st.drive}. New apps cannot be downloaded until you free space.`
        : `Space is getting low on this PC — ${st.freeText} free on ${st.drive}.`));
    } else banner.hidden = true;
  } catch { /* banner is advisory */ }
}

// ---------- library & catalog ----------
// Real site icon with a category glyph underneath: the tile is never
// blank and never a letter. Catalog apps use their bundled icon (instant,
// offline); anything remote goes through the main-process disk cache and
// a candidate chain, retrying on the next render/launch if it fails.
function glyphSvg(category) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'icon-glyph');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7'); svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', core.categoryGlyph(category));
  svg.appendChild(path);
  return svg;
}
function iconImg(src, cls, opts = {}) {
  const wrap = el('div', cls || 'card-icon');
  wrap.appendChild(glyphSvg(opts.category));
  const img = el('img'); img.alt = '';
  img.loading = opts.eager ? 'eager' : 'lazy';
  if (opts.eager) img.fetchPriority = 'high';
  const chain = [src, ...(opts.fallbacks || [])].filter(Boolean);
  let step = 0;
  const tryNext = () => {
    if (step >= chain.length) { img.remove(); return; } // glyph stays
    img.src = chain[step++];
    if (loadedIconSrcs.has(img.src)) img.classList.add('loaded');
  };
  img.onload = () => { if (img.naturalWidth > 0) { loadedIconSrcs.add(img.src); img.classList.add('loaded'); } else tryNext(); };
  img.onerror = tryNext;
  wrap.appendChild(img);
  if (opts.url && (!src || /^https?:/.test(src)) && api.iconData) {
    // Remote icon: main process serves it from the local cache (fetching
    // and caching on first use). Glyph shows until it arrives.
    api.iconData(opts.url).then((data) => {
      if (data && img.isConnected) { step = chain.length; img.src = data; if (loadedIconSrcs.has(data)) img.classList.add('loaded'); }
      else if (img.isConnected && !img.classList.contains('loaded')) tryNext();
    }).catch(() => { if (img.isConnected) tryNext(); });
  } else tryNext();
  return wrap;
}
function catalogIcon(appEntry, eager) {
  return iconImg(core.bundledCatalogIcon(appEntry.id), null, {
    category: appEntry.category, eager: !!eager,
  });
}
function matches(name, extra) {
  const q = searchText.trim().toLowerCase();
  return !q || name.toLowerCase().includes(q) || (extra || '').toLowerCase().includes(q);
}
function catalogActions(appEntry) {
  const installedCount = S.installed.filter((a) => a.catalogId === appEntry.id).length;
  const actions = el('div', 'card-actions');
  const key = 'catalog:' + appEntry.id;
  const prog = installStates.get(key);
  const busy = prog && (prog.phase === 'downloading' || prog.phase === 'installing');
  if (busy) {
    const btn = el('button', 'primary-btn', (prog.phase === 'downloading' ? 'Downloading… ' : 'Installing… ') + prog.percent + '%');
    btn.disabled = true;
    actions.appendChild(btn);
    const bar = el('div', 'progress'); bar.style.flex = '1';
    const fill = el('div'); fill.style.width = prog.percent + '%';
    bar.appendChild(fill); actions.appendChild(bar);
  } else if (prog && prog.phase === 'failed' && !installedCount) {
    const retry = el('button', 'primary-btn', 'Retry download');
    retry.title = prog.error || '';
    retry.addEventListener('click', () => api.installCatalog(appEntry.id));
    actions.appendChild(retry);
    actions.appendChild(el('span', 'tag drm', 'Failed'));
  } else if (installedCount) {
    const inst = S.installed.find((a) => a.catalogId === appEntry.id);
    const open = el('button', 'primary-btn', S.running.includes(inst.instanceId) ? 'Show' : 'Open');
    open.title = S.running.includes(inst.instanceId)
      ? 'Already running — show it (never a second copy)' : 'Open ' + appEntry.name;
    open.addEventListener('click', () => api.openApp(inst.instanceId));
    const again = el('button', 'ghost-btn', '2nd account');
    again.title = 'Download another copy with its own separate login';
    again.addEventListener('click', async () => {
      const res = await api.installCatalogDuplicate(appEntry.id);
      if (res.ok) toast('Another ' + appEntry.name + ' account added to My Apps.');
    });
    actions.append(open, again);
  } else {
    const install = el('button', 'primary-btn', 'Download this app');
    install.addEventListener('click', async () => {
      const res = await downloadWithSpaceCheck(appEntry.name, async (force) => {
        installStates.set(key, { phase: 'downloading', percent: 5 });
        renderHome();
        return api.installCatalog(appEntry.id, force);
      });
      if (res && res.ok && !res.alreadyInstalled) toast(appEntry.name + ' installed — it is in My Apps, with its own shortcut.');
      else if (res && !res.ok && res.error) toast(res.error);
      if (res && res.spaceWarning) { installStates.delete(key); renderHome(); }
    });
    actions.appendChild(install);
  }
  return actions;
}
function rankedRow(appEntry, rank) {
  const row = el('div', 'rank-row' + (rank <= 3 ? ' top3' : ''));
  row.appendChild(el('div', 'rank-num', String(rank)));
  row.appendChild(catalogIcon(appEntry, true));
  const info = el('div', 'rank-info');
  const name = el('div', 'card-name');
  name.appendChild(el('span', '', appEntry.name));
  if (appEntry.drm) {
    const tag = el('span', 'tag drm', 'DRM');
    tag.title = 'This service uses DRM (Widevine) for playback, which Appcrate cannot provide — browsing works, video/music may be refused by the service.';
    name.appendChild(tag);
  }
  info.appendChild(name);
  info.appendChild(el('div', 'card-cat', appEntry.category));
  row.appendChild(info);
  row.appendChild(catalogActions(appEntry));
  row.title = appEntry.name + ' — ' + appEntry.description;
  row.addEventListener('contextmenu', (e) => { e.preventDefault(); showCatalogMenu(e.clientX, e.clientY, appEntry); });
  return row;
}
let popularExpanded = false;
function renderExplore() {
  // Sections that make sense, no repeats: My Apps holds what you have;
  // Most popular / Popular for you only suggest apps you do NOT have
  // yet, and never repeat each other. Searching or picking a category
  // hides both — then My Apps + All apps are the whole story.
  const searching = searchText.trim().length > 0;
  const browsing = !searching && category === 'All';
  $('#popular-section').style.display = browsing ? '' : 'none';
  $('#foryou-section').style.display = 'none';
  if (!browsing) return;
  const byId = (id) => S.catalog.APPS.find((a) => a.id === id);
  const installedIds = new Set(S.installed.map((a) => a.catalogId).filter(Boolean));
  const popularNotInstalled = S.catalog.POPULAR.filter((id) => !installedIds.has(id));
  const popularIds = popularExpanded ? popularNotInstalled : popularNotInstalled.slice(0, 8);
  const list = $('#popular-list');
  list.innerHTML = '';
  // True rank numbers: gaps are the apps already in My Apps.
  popularIds.forEach((id) => {
    const e = byId(id);
    if (e) list.appendChild(rankedRow(e, S.catalog.POPULAR.indexOf(id) + 1));
  });
  $('#popular-see-all').textContent = popularExpanded ? 'Show less' : 'See all';
  if (!popularIds.length) {
    const e = el('p', 'empty empty-state'); e.append(iconSvg('check', 16), el('span', '', 'You already have the most popular apps — they are in My Apps above.')); list.appendChild(e);
  }
  if (!S.settings.personalize) return; // off: no duplicate of Most popular
  const forYou = core.popularForYou(S.catalog, S.usage || core.emptyUsage(),
    [...installedIds], 16);
  if (!forYou.personalized) return; // nothing learned yet: say nothing twice
  const fyIds = forYou.ids.filter((id) => !popularIds.includes(id)).slice(0, 6);
  if (!fyIds.length) return;
  $('#foryou-section').style.display = '';
  $('#foryou-note').textContent = '';
  const fy = $('#foryou-list');
  fy.innerHTML = '';
  fyIds.forEach((id, i) => { const e = byId(id); if (e) fy.appendChild(rankedRow(e, i + 1)); });
}
function renderHome() {
  if (!IS_MAIN) return;
  const row = $('#category-row');
  row.innerHTML = '';
  const CAT_ICONS = { All: 'crate', Video: 'video', AI: 'sparkle', 'Chat & Social': 'chat',
    'Mail & Productivity': 'mail', Music: 'music', 'News & Reading': 'news', 'Shopping & More': 'cart' };
  for (const cat of ['All', ...S.catalog.CATEGORIES]) {
    const chip = el('button', 'chip' + (category === cat ? ' active' : ''));
    chip.append(iconSvg(CAT_ICONS[cat] || 'crate', 15), el('span', '', cat));
    chip.addEventListener('click', () => { category = cat; renderHome(); });
    row.appendChild(chip);
  }
  // Pasted link in search: offer to open it right there.
  const pasteBanner = $('#paste-banner');
  const pasted = core.parsePastedLink(searchText);
  if (pasted.ok) {
    pasteBanner.hidden = false;
    pasteBanner.innerHTML = '';
    const match = core.matchInstalledForUrl(S.installed, pasted.url);
    pasteBanner.append(
      iconSvg('external', 16),
      el('span', '', match
        ? 'Open this link in ' + match.name + ': ' + pasted.url
        : 'Open this link: ' + pasted.url));
    const go = el('button', 'primary-btn', match ? 'Open in ' + match.name : 'Open link');
    go.addEventListener('click', () => handlePastedLink(pasted.url));
    pasteBanner.appendChild(go);
  } else pasteBanner.hidden = true;
  // installed — category buttons filter My Apps too, so the chips and
  // the sections below them always tell the same story.
  const lib = $('#library-grid');
  lib.innerHTML = '';
  const installed = S.installed.filter((a) => {
    const entry = S.catalog.APPS.find((x) => x.id === a.catalogId);
    const inCategory = category === 'All' || (entry && entry.category === category);
    return inCategory && matches(a.name, a.url);
  }).sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name));
  $('#installed-count').textContent = S.installed.length ? `· ${S.installed.length}` : '';
  const searching = searchText.trim().length > 0;
  $('#library-section').style.display =
    (installed.length || (!searching && category === 'All')) ? '' : 'none';
  $('#library-empty').hidden = installed.length > 0 || S.installed.length > 0;
  for (const inst of installed) {
    const entry = S.catalog.APPS.find((a) => a.id === inst.catalogId);
    const card = el('div', 'card');
    const top = el('div', 'card-top');
    top.appendChild(iconImg(
      // Bundled real icon first for catalog/known sites: a stale
      // fetched generic (Google "G" for Gmail) in inst.icon must
      // never show in My Apps.
      inst.catalogId ? core.bundledCatalogIcon(inst.catalogId)
        : core.faviconForUrl(inst.url, inst.icon && !/^https?:/.test(inst.icon) ? inst.icon : ''),
      null, {
        category: entry ? entry.category : undefined, eager: true,
        url: (!inst.catalogId && !core.bundledIconIdForUrl(inst.url)
          && (!inst.icon || inst.icon.includes('google.com/s2'))) ? inst.url : undefined,
      }));
    const nameWrap = el('div');
    const name = el('div', 'card-name');
    name.appendChild(el('span', '', inst.name));
    if (S.running.includes(inst.instanceId)) {
      const dot = el('span', 'running-dot'); dot.title = 'Running now'; name.appendChild(dot);
    }
    nameWrap.appendChild(name);
    nameWrap.appendChild(el('div', 'card-cat', entry ? entry.category : core.domainOf(inst.url)));
    top.appendChild(nameWrap);
    card.appendChild(top);
    card.appendChild(el('p', 'card-desc', entry ? entry.description : inst.url));
    const actions = el('div', 'card-actions');
    const open = el('button', 'primary-btn', S.running.includes(inst.instanceId) ? 'Show' : 'Open');
    open.addEventListener('click', () => api.openApp(inst.instanceId));
    const openTab = el('button', 'ghost-btn', 'Tab');
    openTab.title = 'Open as a tab in this window';
    openTab.addEventListener('click', () => api.openApp(inst.instanceId, 'tab'));
    const openWin = el('button', 'ghost-btn', 'Window');
    openWin.title = 'Open in its own window';
    openWin.addEventListener('click', () => api.openApp(inst.instanceId, 'window'));
    const pin = el('button', 'icon-btn' + (inst.pinned ? ' on' : ''));
    pin.appendChild(iconSvg('pin', 16)); pin.setAttribute('aria-label', 'Pin app');
    pin.title = inst.pinned ? 'Unpin from top & tray' : 'Pin to top & tray';
    pin.addEventListener('click', () => api.updateInstance(inst.instanceId, { pinned: !inst.pinned }));
    const gear = el('button', 'icon-btn');
    gear.appendChild(iconSvg('gear', 16)); gear.setAttribute('aria-label', 'App settings');
    gear.title = 'App settings';
    gear.addEventListener('click', () => openAppSettings(inst));
    actions.append(open, openTab, openWin, pin, gear);
    card.appendChild(actions);
    card.title = inst.name + ' — right-click for options';
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); showInstalledMenu(e.clientX, e.clientY, inst); });
    lib.appendChild(card);
  }
  // catalog
  const grid = $('#catalog-grid');
  grid.innerHTML = '';
  const apps = S.catalog.APPS.filter((a) =>
    (category === 'All' || a.category === category) && matches(a.name, a.category + ' ' + a.description));
  $('#catalog-count').textContent = `· ${S.catalog.APPS.length} apps`;
  $('#catalog-section').querySelector('h2').firstChild.textContent =
    searching ? 'Apps matching your search ' : category === 'All' ? 'All apps ' : category + ' apps ';
  renderExplore();
  const emptyEl = $('#catalog-empty');
  emptyEl.hidden = apps.length > 0;
  if (!apps.length && searchText.trim()) {
    emptyEl.innerHTML = '';
    emptyEl.append(iconSvg('search', 16),
      el('span', '', 'No app called “' + searchText.trim() + '” in the catalog yet.'));
    const addBtn = el('button', 'primary-btn', 'Add as custom app');
    addBtn.style.height = '34px';
    addBtn.addEventListener('click', () => {
      $('#add-custom').click();
      const guess = searchText.trim().toLowerCase().replace(/\s+/g, '');
      $('#custom-url').value = guess.includes('.') ? guess : guess + '.com';
    });
    emptyEl.appendChild(addBtn);
  }
  for (const appEntry of apps) {
    const installedCount = S.installed.filter((a) => a.catalogId === appEntry.id).length;
    const card = el('div', 'card');
    const top = el('div', 'card-top');
    top.appendChild(catalogIcon(appEntry, false));
    const nameWrap = el('div');
    const name = el('div', 'card-name');
    name.appendChild(el('span', '', appEntry.name));
    if (appEntry.drm) {
      const tag = el('span', 'tag drm', 'DRM');
      tag.title = 'This service uses DRM (Widevine) for playback, which Appcrate cannot provide — browsing works, video/music may be refused by the service.';
      name.appendChild(tag);
    }
    if (installedCount) name.appendChild(el('span', 'tag', installedCount > 1 ? `Installed ×${installedCount}` : 'Installed'));
    nameWrap.appendChild(name);
    nameWrap.appendChild(el('div', 'card-cat', appEntry.category));
    top.appendChild(nameWrap);
    card.appendChild(top);
    card.appendChild(el('p', 'card-desc', appEntry.description));
    card.appendChild(catalogActions(appEntry));
    card.title = appEntry.name + ' — ' + appEntry.description;
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); showCatalogMenu(e.clientX, e.clientY, appEntry); });
    grid.appendChild(card);
  }
}

// ---------- settings popup ----------
function rowLeft(icon, label, desc) {
  const left = el('div', 'setting-left');
  const ic = el('span', 'setting-icon');
  ic.appendChild(iconSvg(icon || 'crate', 17));
  const text = el('div');
  text.appendChild(el('div', 'label', label));
  if (desc) text.appendChild(el('div', 'desc', desc));
  left.append(ic, text);
  return left;
}
function toggleRow(label, desc, value, onChange, icon) {
  const row = el('div', 'setting-row');
  const left = rowLeft(icon, label, desc);
  const t = el('button', 'toggle' + (value ? ' on' : ''));
  t.setAttribute('role', 'switch'); t.setAttribute('aria-checked', String(!!value));
  t.addEventListener('click', () => onChange(!value));
  row.append(left, t);
  return row;
}
function segRow(label, desc, options, value, onChange, icon) {
  const row = el('div', 'setting-row');
  const left = rowLeft(icon, label, desc);
  const seg = el('div', 'seg');
  for (const [val, text] of options) {
    const b = el('button', value === val ? 'selected' : '', text);
    b.addEventListener('click', () => onChange(val));
    seg.appendChild(b);
  }
  row.append(left, seg);
  return row;
}
const STYLE_SWATCH = {
  default: 'linear-gradient(135deg,#111111 50%,#ffffff 50%)',
  graphite: '#8b93a7', crimson: '#e5484d', ocean: '#1f9dcc', violet: '#8b5cf6',
  sunset: '#f0762b', forest: '#2f9e63', ice: '#38b6d3', rose: '#ec4899',
  amber: '#d97706', meadow: '#65a30d',
};
function renderSettings() {
  const body = $('#settings-body');
  const keepScroll = body.scrollTop;
  body.innerHTML = '';
  const set = async (patch) => {
    // Appearance switches paint NOW, in this click — no waiting on the
    // IPC round-trip, no tab reload. Main then persists + repaints the
    // native frame/overlay and broadcasts the same values back.
    if (patch.mode || patch.style) {
      S.settings = { ...S.settings, ...patch };
      S.scheme = core.resolveScheme(S.settings, systemDarkQuery.matches);
      applyTheme(); renderSettings();
    }
    S.settings = await api.setSettings(patch);
    renderSettings();
  };
  const sectionHead = (icon, text) => {
    const h = el('h3', 'section-head');
    h.dataset.section = text.toLowerCase().replace(/[^a-z]+/g, '-');
    h.append(iconSvg(icon, 15), el('span', '', text));
    if (text === 'Updates' && S.updateAvailable) {
      h.appendChild(el('span', 'tag update-tag', S.updateAvailable + ' available'));
    }
    return h;
  };
  // Jump chips: Updates used to be buried under Storage with no way to
  // find it ("forgot about app updater"). One tap scrolls to it.
  const nav = el('div', 'settings-nav');
  for (const name of ['Appearance', 'Tabs', 'General', 'Storage', 'Updates', 'About']) {
    const chip = el('button', 'settings-nav-chip', name);
    if (name === 'Updates' && S.updateAvailable) chip.classList.add('has-update');
    chip.addEventListener('click', () => {
      const target = body.querySelector('[data-section="' + name.toLowerCase() + '"]');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    nav.appendChild(chip);
  }
  body.appendChild(nav);
  body.appendChild(sectionHead('appearance', 'Appearance'));
  const modeRow = el('div', 'mode-row');
  const MODES_UI = [
    ['dark', 'Dark', 'sleep', 'Always dark'],
    ['light', 'Light', 'sun', 'Always light'],
    ['device', 'Device', 'monitor', 'Follows your system'],
  ];
  for (const [mode, text, icon, hint] of MODES_UI) {
    const selected = S.settings.mode === mode;
    const b = el('button', 'mode-btn' + (selected ? ' selected' : ''));
    b.setAttribute('aria-pressed', String(selected));
    b.dataset.mode = mode;
    const preview = el('span', 'mode-preview mp-' + mode);
    const mpFrame = el('span', 'mp-frame');
    mpFrame.append(el('span', 'mp-dot'), el('span', 'mp-dot'), el('span', 'mp-dot'));
    const mpBody = el('span', 'mp-body');
    mpBody.append(el('span', 'mp-line'), el('span', 'mp-line short'));
    preview.append(mpFrame, mpBody);
    const label = el('span', 'mode-label');
    const check = el('span', 'mode-check');
    check.appendChild(iconSvg('check', 14));
    label.append(iconSvg(icon, 16), el('span', '', text), check);
    b.append(preview, label, el('span', 'mode-hint', hint));
    b.addEventListener('click', () => set({ mode }));
    modeRow.appendChild(b);
  }
  body.appendChild(modeRow);
  body.appendChild(sectionHead('color', 'Style · Optional'));
  body.appendChild(el('p', 'section-sub',
    'Default is real Dark and real Light with no tint. Pick a style only if you want one.'));
  const grid = el('div', 'style-grid');
  for (const style of core.STYLES) {
    const b = el('button', 'style-btn' + (S.settings.style === style.id ? ' selected' : ''));
    b.setAttribute('aria-pressed', String(S.settings.style === style.id));
    b.dataset.style = style.id;
    const sw = el('span', 'style-swatch'); sw.style.background = STYLE_SWATCH[style.id];
    b.append(sw, el('span', '', style.name));
    if (style.isNew) b.appendChild(el('span', 'tag', 'NEW'));
    const check = el('span', 'style-check');
    check.appendChild(iconSvg('check', 13));
    b.appendChild(check);
    b.addEventListener('click', () => set({ style: style.id }));
    grid.appendChild(b);
  }
  body.appendChild(grid);

  body.appendChild(sectionHead('tab', 'Tabs'));
  body.appendChild(segRow('Open apps as', 'Each app can override this in its own settings.',
    [['window', 'Own window'], ['tab', 'Tab']], S.settings.openMode, (v) => set({ openMode: v }), 'window'));
  body.appendChild(segRow('Tab strip', 'Horizontal on top, or vertical on the side.',
    [['top', 'Top'], ['side', 'Side']], S.settings.tabStrip, (v) => set({ tabStrip: v }), 'tab'));
  body.appendChild(toggleRow('Restore tabs on launch', 'Reopen your tabs, pins and groups where you left them. Restored tabs sleep until clicked.',
    S.settings.restoreSession, (v) => set({ restoreSession: v }), 'history'));
  body.appendChild(toggleRow('Sleep idle tabs', 'Frees RAM after 30 minutes idle. Tabs playing audio or video never sleep.',
    S.settings.sleepTabs, (v) => set({ sleepTabs: v }), 'sleep'));

  body.appendChild(sectionHead('sliders', 'General'));
  body.appendChild(toggleRow('Notifications', 'Let web apps show desktop notifications (per-app switch in app settings).',
    S.settings.notifications, (v) => set({ notifications: v }), 'bell'));
  body.appendChild(toggleRow('Minimize to tray on close', 'Closing the main window keeps Appcrate in the tray instead of quitting.',
    S.settings.minimizeToTray, (v) => set({ minimizeToTray: v }), 'tray'));
  body.appendChild(toggleRow('Create shortcut when installing', 'Add a launcher for each downloaded app (Start Menu/Desktop, Applications, or app menu) that opens it directly.',
    S.settings.createShortcuts, (v) => set({ createShortcuts: v }), 'link'));
  const refreshRow = el('div', 'setting-row');
  const refreshLeft = rowLeft('reload', 'Refresh app icons',
    'Icons or desktop shortcuts look blank or wrong? This refetches every app\'s real icon and rewrites its shortcut.');
  const refreshBtn = el('button', 'ghost-btn', 'Refresh icons');
  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true; refreshBtn.textContent = 'Refreshing…';
    await refreshIcons(null);
    refreshBtn.disabled = false; refreshBtn.textContent = 'Refresh icons';
  });
  refreshRow.append(refreshLeft, refreshBtn);
  body.appendChild(refreshRow);
  body.appendChild(toggleRow('Launch Appcrate on startup', '', S.settings.launchOnStartup,
    (v) => set({ launchOnStartup: v }), 'power'));
  body.appendChild(toggleRow('Popular for you', 'Rank suggestions from what you install, open and search. Stored only on this PC, never sent anywhere.',
    S.settings.personalize, (v) => set({ personalize: v }), 'sparkle'));
  const resetRow = el('div', 'setting-row');
  const resetLeft = rowLeft('sparkle', 'Reset suggestions', 'Forget what Appcrate learned about what you use.');
  const resetBtn = el('button', 'ghost-btn', 'Reset');
  resetBtn.addEventListener('click', async () => { await api.resetUsage(); toast('Suggestions reset.'); });
  resetRow.append(resetLeft, resetBtn);
  body.appendChild(resetRow);
  body.appendChild(toggleRow('Reduce motion', 'Turn off interface animations.', S.settings.reduceMotion,
    (v) => set({ reduceMotion: v }), 'motion'));
  const dlRow = el('div', 'setting-row');
  const dlLeft = rowLeft('folder', 'Downloads folder', S.settings.downloadDir || 'Your system Downloads folder');
  const dlBtn = el('button', 'ghost-btn', 'Choose…');
  dlBtn.addEventListener('click', async () => {
    const dir = await api.chooseDownloadDir();
    if (dir) set({ downloadDir: dir });
  });
  dlRow.append(dlLeft, dlBtn);
  body.appendChild(dlRow);

  body.appendChild(sectionHead('storage', 'Storage'));
  const storageBox = el('div');
  storageBox.appendChild(el('p', 'hint', 'Measuring…'));
  body.appendChild(storageBox);
  api.storageInfo().then((info) => {
    storageBox.innerHTML = '';
    const head = el('div', 'setting-row');
    const hl = rowLeft('storage', 'Appcrate uses ' + info.totalText, info.space.freeText + ' free on ' + info.space.drive);
    const clearAll = el('button', 'ghost-btn', 'Clear all caches');
    clearAll.addEventListener('click', async () => {
      await api.clearCache(null);
      toast('Caches cleared. Logins stay signed in.');
      renderSettings();
    });
    head.append(hl, clearAll);
    storageBox.appendChild(head);
    for (const appInfo of info.perApp) {
      const row = el('div', 'storage-row');
      const img = el('img'); img.src = appInfo.icon || '../../assets/icon.png'; img.alt = '';
      img.onerror = () => { if (!img.src.endsWith('assets/icon.png')) img.src = '../../assets/icon.png'; };
      row.append(img, el('span', 'nm', appInfo.name), el('span', 'sz', appInfo.sizeText));
      const clear = el('button', 'ghost-btn', 'Clear cache');
      clear.addEventListener('click', async () => {
        await api.clearCache(appInfo.instanceId);
        toast(appInfo.name + ' cache cleared.');
        renderSettings();
      });
      row.appendChild(clear);
      storageBox.appendChild(row);
    }
    if (!info.perApp.length) storageBox.appendChild(el('p', 'hint', 'No apps downloaded yet.'));
  }).catch(() => { storageBox.innerHTML = ''; });

  body.appendChild(segRow('Cache limit per app', 'Caches bigger than this are trimmed automatically so Appcrate stays small on disk.',
    [[100, '100 MB'], [250, '250 MB'], [500, '500 MB'], [1024, '1 GB']],
    S.settings.cacheLimitMB, (v) => set({ cacheLimitMB: v }), 'storage'));
  body.appendChild(sectionHead('update', 'Updates'));
  body.appendChild(toggleRow('Check for updates automatically',
    'Checks GitHub when Appcrate starts, then on the schedule below. Nothing downloads or installs without you tapping install.',
    S.settings.autoUpdateCheck !== false, (v) => set({ autoUpdateCheck: v }), 'update'));
  body.appendChild(segRow('Automatic check every', '',
    [[6, '6 hours'], [24, 'Daily'], [168, 'Weekly']],
    S.settings.updateCheckHours || 24, (v) => set({ updateCheckHours: v }), 'history'));
  const box = el('div', 'update-box');
  const res = updateUi.result;
  const row = el('div', 'row');
  const info = el('div');
  info.appendChild(el('div', 'label',
    'Appcrate ' + S.version + (res && res.latestVersion && !res.upToDate
      ? '  →  ' + res.latestVersion + ' available' : '')));
  let statusText = 'Updates install silently, restart Appcrate, and keep everything: installed apps, logins, tabs, groups, settings and history.';
  if (updateUi.busy) statusText = 'Checking GitHub…';
  else if (res && !res.ok) statusText = res.error;
  else if (res && res.upToDate) statusText = 'You are on the latest version (' + S.version + '). Checked just now.';
  else if (res && !res.upToDate) {
    statusText = 'Version ' + res.latestVersion + ' is available'
      + (res.assetSizeText ? ' (' + res.assetSizeText + ')' : '')
      + (res.hasAsset
        ? (res.canSilent
          ? '. It installs silently — no wizard — then Appcrate restarts itself.'
          : '. ' + (res.installReason || 'This copy installs from the downloaded file.'))
        : ', but there is no installer for this platform/architecture — use the release page.')
      + (res.openTabs ? ' ' + res.openTabs + ' open tab(s) will be saved and reopened after the restart.' : '')
      + ' Your apps, logins and data stay put either way.';
  }
  const status = el('div', 'desc update-status', statusText);
  info.appendChild(status);
  const btns = el('div', 'update-btns');
  const checkBtn = el('button', 'primary-btn',
    updateUi.busy ? 'Checking…'
      : res && !res.ok ? 'Try again'
      : res && !res.upToDate && res.hasAsset
        ? (updateUi.confirmInstall ? 'Install now & restart'
          : res.canSilent ? 'Download & install silently' : 'Download update')
        : res && !res.upToDate ? 'Open release page'
        : 'Check for updates');
  checkBtn.disabled = updateUi.busy;
  const recheckBtn = el('button', 'ghost-btn', 'Check again');
  recheckBtn.hidden = !(res && res.ok && !res.upToDate);
  recheckBtn.addEventListener('click', async () => {
    updateUi.busy = true; renderSettings();
    updateUi.result = await api.updateCheck();
    updateUi.busy = false; updateUi.confirmInstall = false;
    syncGearBadge(); renderSettings();
    const t = $('#settings-body').querySelector('[data-section="updates"]');
    if (t) t.scrollIntoView({ block: 'start' });
  });
  const releaseBtn = el('button', 'ghost-btn', 'Release page');
  releaseBtn.addEventListener('click', () => api.send('open-external',
    (res && res.htmlUrl) || 'https://github.com/Makerxm800/Appcrate/releases/latest'));
  btns.append(checkBtn, recheckBtn, releaseBtn);
  row.append(info, btns);
  box.appendChild(row);
  if (res && res.notes && !res.upToDate) {
    const notes = el('details', 'update-notes');
    notes.open = true;
    notes.appendChild(el('summary', '', 'What\u2019s new in ' + res.latestVersion));
    notes.appendChild(el('div', 'update-notes-body', res.notes));
    box.appendChild(notes);
  }
  const progress = el('div', 'progress');
  progress.hidden = !updateUi.progress;
  const bar = el('div');
  bar.style.width = (updateUi.progress ? updateUi.progress.percent : 0) + '%';
  progress.appendChild(bar);
  box.appendChild(progress);
  const progressText = el('div', 'desc update-progress-text',
    updateUi.progress
      ? (updateUi.progress.phase === 'install'
        ? 'Verified. Installing silently — Appcrate will restart…'
        : 'Downloading… ' + updateUi.progress.percent + '%'
          + (updateUi.progress.totalText
            ? ' (' + updateUi.progress.receivedText + ' of ' + updateUi.progress.totalText + ')' : ''))
      : '');
  box.appendChild(progressText);
  box.appendChild(el('p', 'hint update-apps-note',
    'Your downloaded apps (YouTube, Gmail…) are websites, so they are always on their latest version — there is nothing to update per app. This updater is for Appcrate itself.'));
  checkBtn.addEventListener('click', async () => {
    const cur = updateUi.result;
    if (cur && cur.ok && !cur.upToDate && cur.hasAsset) {
      // Warn once when tabs are open; they are saved + restored.
      if (cur.canSilent && cur.openTabs && !updateUi.confirmInstall) {
        updateUi.confirmInstall = true;
        toast(cur.openTabs + ' open tab(s) will be saved and reopened after Appcrate restarts.');
        renderSettings();
        const t = body.querySelector('[data-section="updates"]');
        if (t) t.scrollIntoView({ block: 'start' });
        return;
      }
      updateUi.busy = true; updateUi.progress = { phase: 'download', percent: 0 };
      renderSettings();
      const done = await api.updateInstall();
      updateUi.busy = false; updateUi.confirmInstall = false;
      if (!done.ok) {
        updateUi.progress = null;
        updateUi.result = { ...cur, ok: false, error: done.error, htmlUrl: done.fallback || cur.htmlUrl };
      } else if (done.fallbackOpened) {
        updateUi.progress = null;
        updateUi.result = { ...cur, ok: false, error: done.error };
      } else {
        updateUi.progress = { phase: 'install', percent: 100 };
        toast('Installing silently — Appcrate will restart. Your apps and logins stay put.');
      }
      renderSettings();
      return;
    }
    if (cur && cur.ok && !cur.upToDate && !cur.hasAsset) {
      api.send('open-external', cur.htmlUrl || 'https://github.com/Makerxm800/Appcrate/releases/latest');
      return;
    }
    updateUi.busy = true; renderSettings();
    const t = body.querySelector('[data-section="updates"]');
    if (t) t.scrollIntoView({ block: 'start' });
    updateUi.result = await api.updateCheck();
    updateUi.busy = false; updateUi.confirmInstall = false;
    syncGearBadge();
    renderSettings();
    const t2 = $('#settings-body').querySelector('[data-section="updates"]');
    if (t2) t2.scrollIntoView({ block: 'start' });
  });
  body.appendChild(box);
  body.appendChild(sectionHead('crate', 'About'));
  const aboutRow = el('div', 'setting-row about-row');
  const aboutLeft = el('div', 'about-left');
  const aboutLogo = el('img'); aboutLogo.src = '../../assets/icon.png'; aboutLogo.alt = '';
  aboutLogo.className = 'about-logo';
  const aboutText = el('div');
  aboutText.appendChild(el('div', 'label', 'Appcrate ' + S.version));
  aboutText.appendChild(el('div', 'desc', 'Turn any website into its own app — own window or tab, own login. Free and open source.'));
  aboutLeft.append(aboutLogo, aboutText);
  const aboutBtns = el('div', 'about-btns');
  const ghBtn = el('button', 'ghost-btn', 'GitHub');
  ghBtn.addEventListener('click', () =>
    api.send('open-external', 'https://github.com/Makerxm800/Appcrate'));
  const licBtn = el('button', 'ghost-btn', 'Licenses');
  licBtn.title = 'MIT license, Appcrate Sans (Oxanium, SIL OFL 1.1), and catalog icon credits';
  licBtn.addEventListener('click', () =>
    api.send('open-external', 'https://github.com/Makerxm800/Appcrate/blob/main/LICENSE'));
  aboutBtns.append(ghBtn, licBtn);
  aboutRow.append(aboutLeft, aboutBtns);
  body.appendChild(aboutRow);
  requestAnimationFrame(() => { body.scrollTop = keepScroll; });
}
api.on('update-progress', (p) => {
  updateUi.progress = p;
  const bar = document.querySelector('.update-box .progress > div');
  if (bar) {
    bar.parentElement.hidden = false;
    bar.style.width = p.percent + '%';
  }
  const text = document.querySelector('.update-progress-text');
  if (text) text.textContent = p.phase === 'install'
    ? 'Verified. Installing silently \u2014 Appcrate will restart\u2026'
    : 'Downloading\u2026 ' + p.percent + '%'
      + (p.totalText ? ' (' + p.receivedText + ' of ' + p.totalText + ')' : '');
});
api.on('update-available', (res) => {
  updateUi.result = res;
  if (S) S.updateAvailable = res.latestVersion;
  syncGearBadge();
  if (!$('#settings-overlay').hidden) renderSettings();
});

// ---------- per-app settings ----------
function openAppSettings(inst) {
  $('#app-dialog-title').textContent = inst.name;
  const body = $('#app-dialog-body');
  body.innerHTML = '';
  body.appendChild(el('p', 'hint',
    inst.name + ' is a website, so it is always on its latest version \u2014 no per-app update needed. Appcrate itself updates in Settings \u2192 Updates.'));
  const update = async (patch) => {
    const res = await api.updateInstance(inst.instanceId, patch);
    if (res.ok) { Object.assign(inst, res.instance); openAppSettings(inst); }
  };
  const nameField = el('label', 'field');
  nameField.appendChild(el('span', '', 'App name'));
  const nameInput = el('input'); nameInput.value = inst.name;
  nameInput.addEventListener('change', () => update({ name: nameInput.value.trim() || inst.name }));
  nameField.appendChild(nameInput);
  body.appendChild(nameField);
  const iconField = el('label', 'field');
  iconField.appendChild(el('span', '', 'Custom icon (image address)'));
  const iconInput = el('input'); iconInput.placeholder = 'https://…/icon.png'; iconInput.value = inst.icon.startsWith('http') ? inst.icon : '';
  iconInput.addEventListener('change', () => { if (iconInput.value.trim()) update({ icon: iconInput.value.trim() }); });
  iconField.appendChild(iconInput);
  body.appendChild(iconField);

  body.appendChild(segRow('Open as', '', [['window', 'Own window'], ['tab', 'Tab']],
    inst.openMode || S.settings.openMode, (v) => update({ openMode: v }), 'window'));
  const zoomRow = el('div', 'setting-row');
  const zoomLeft = rowLeft('zoomIn', 'Zoom', Math.round((inst.zoom || 1) * 100) + '%');
  const zoom = el('input'); zoom.type = 'range'; zoom.min = '0.5'; zoom.max = '2'; zoom.step = '0.05';
  zoom.value = inst.zoom || 1;
  zoom.addEventListener('change', () => update({ zoom: Number(zoom.value) }));
  zoomRow.append(zoomLeft, zoom);
  body.appendChild(zoomRow);
  body.appendChild(toggleRow('Always on top', 'Keep this app window above others.', inst.alwaysOnTop,
    (v) => update({ alwaysOnTop: v }), 'pin'));
  body.appendChild(toggleRow('Mini player', 'Small always-on-top window — handy for video and music.', inst.mini,
    (v) => update({ mini: v }), 'video'));
  body.appendChild(toggleRow('Notifications', 'Allow this app to show desktop notifications.', inst.notifications,
    (v) => update({ notifications: v }), 'bell'));
  body.appendChild(toggleRow('Open when Appcrate starts', '', inst.autoOpen, (v) => update({ autoOpen: v }), 'power'));
  body.appendChild(toggleRow('Pin to library top & tray', '', inst.pinned, (v) => update({ pinned: v }), 'pin'));

  const iconRow = el('div', 'setting-row');
  const iconLeft = rowLeft('reload', 'App icon & shortcut', 'Blank or wrong icon on your desktop/taskbar? Refetch the real one and rewrite the shortcut.');
  const iconBtn = el('button', 'ghost-btn', 'Refresh icon');
  iconBtn.addEventListener('click', async () => {
    iconBtn.disabled = true; iconBtn.textContent = 'Refreshing…';
    await refreshIcons(inst);
    iconBtn.disabled = false; iconBtn.textContent = 'Refresh icon';
  });
  iconRow.append(iconLeft, iconBtn);
  body.appendChild(iconRow);
  if (inst.permissions && Object.keys(inst.permissions).length) {
    const permRow = el('div', 'setting-row');
    const permLeft = rowLeft('shield', 'Site permissions',
      Object.entries(inst.permissions).map(([k, v]) => k + ': ' + v).join(' · '));
    const permBtn = el('button', 'ghost-btn', 'Reset');
    permBtn.addEventListener('click', () => update({ permissions: {} }));
    permRow.append(permLeft, permBtn);
    body.appendChild(permRow);
  }
  const actions = el('div', 'dialog-actions');
  actions.style.justifyContent = 'space-between';
  const left = el('div'); left.style.display = 'flex'; left.style.gap = '9px';
  const dup = el('button', 'ghost-btn', 'Add 2nd account');
  dup.addEventListener('click', async () => {
    const res = await api.duplicateAccount(inst.instanceId);
    if (res.ok) { toast('Second account added with its own separate login.'); closeOverlay('app-overlay'); }
  });
  const clear = el('button', 'ghost-btn', 'Clear login & data');
  clear.addEventListener('click', async () => {
    const ok = await ask({ title: 'Clear ' + inst.name + ' data?', okText: 'Clear data', danger: true,
      text: 'This deletes its login and site data. You will be signed out of this app only.' });
    if (!ok) return;
    const res = await api.clearSession(inst.instanceId);
    toast(res.ok ? inst.name + ' data cleared.' : res.error);
  });
  left.append(dup, clear);
  const uninstall = el('button', 'danger-btn', 'Uninstall');
  uninstall.addEventListener('click', async () => {
    if (S.settings.confirmUninstall) {
      const ok = await ask({ title: 'Uninstall ' + inst.name + '?', okText: 'Uninstall', danger: true,
        text: 'This removes it from My Apps, deletes its shortcut, and deletes its login and site data.' });
      if (!ok) return;
    }
    await api.uninstall(inst.instanceId);
    closeOverlay('app-overlay');
    toast(inst.name + ' uninstalled.');
  });
  actions.append(left, uninstall);
  body.appendChild(actions);
  showOverlay('app-overlay');
}

// ---------- overlays (manager defined with the freeze-frame above) ----
document.querySelectorAll('[data-close]').forEach((b) =>
  b.addEventListener('click', () => {
    if (b.dataset.close === 'ask-overlay' && askResolve) { const r = askResolve; askResolve = null; r(null); }
    closeOverlay(b.dataset.close);
  }));
document.querySelectorAll('.overlay').forEach((o) =>
  o.addEventListener('mousedown', (e) => { if (e.target === o) closeOverlay(o.id); }));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#tab-menu').hidden) return; // menu handler owns this Escape
  if (previewOwner) { hidePreview(); return; }
  if (closeTopOverlay()) return;
  if (!$('#findbar').hidden) {
    $('#findbar').hidden = true;
    api.send('find', { text: '' });
    reportBounds();
  }
});

// ---------- custom website ----------
let customInfo = null;
$('#add-custom').addEventListener('click', () => {
  customInfo = null;
  $('#custom-url').value = ''; $('#custom-name').value = '';
  $('#custom-preview').hidden = true; $('#custom-error').hidden = true;
  $('#custom-add').disabled = true;
  showOverlay('custom-overlay');
  setTimeout(() => $('#custom-url').focus(), 60);
});
async function fetchCustom() {
  const url = $('#custom-url').value;
  const err = $('#custom-error');
  $('#custom-fetch').disabled = true;
  const res = await api.fetchSiteInfo(url);
  $('#custom-fetch').disabled = false;
  if (!res.ok) { err.textContent = res.error; err.hidden = false; return; }
  err.hidden = true;
  customInfo = res;
  const ci = $('#custom-icon');
  ci.onerror = () => { if (!ci.src.endsWith('assets/icon.png')) ci.src = '../../assets/icon.png'; };
  ci.src = res.icon || '../../assets/icon.png';
  $('#custom-name').value = res.name;
  $('#custom-preview').hidden = false;
  $('#custom-add').disabled = false;
}
$('#custom-fetch').addEventListener('click', fetchCustom);
$('#custom-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchCustom(); });
$('#custom-url').addEventListener('paste', () => setTimeout(fetchCustom, 60));
$('#custom-add').addEventListener('click', async () => {
  if (!customInfo) return;
  const name = $('#custom-name').value.trim() || customInfo.name;
  const res = await downloadWithSpaceCheck(name, (force) => api.installCustom({
    name, url: customInfo.url, icon: customInfo.icon, force,
  }));
  if (res && res.ok) {
    closeOverlay('custom-overlay');
    toast(res.instance.name + ' added to My Apps.');
  }
});

// ---------- palette: search tabs, apps and history ----------
let paletteSeq = 0;
async function openPalette() {
  hideMenu(); hidePreview();
  await showOverlay('palette-overlay');
  const input = $('#palette-input');
  input.value = ''; paletteIndex = 0;
  await renderPalette('');
  setTimeout(() => input.focus(), 40);
}
const PALETTE_KIND = { link: 'Open link', tab: 'Open tab', installed: 'My app', catalog: 'Download', history: 'History' };
async function renderPalette(q) {
  const seq = ++paletteSeq;
  const res = await api.paletteSearch(q);
  if (seq !== paletteSeq) return;
  paletteItems = [];
  const box = $('#palette-results');
  box.innerHTML = '';
  const groups = [['Pasted link', res.link], ['Open tabs', res.openTabs], ['My Apps', res.installed],
    ['Apps you can download', res.apps], ['History', res.history]];
  for (const [label, items] of groups) {
    if (!items || !items.length) continue;
    box.appendChild(el('div', 'palette-group', label));
    for (const item of items) {
      const idx = paletteItems.length;
      paletteItems.push(item);
      const node = el('div', 'palette-item' + (idx === paletteIndex ? ' selected' : ''));
      node.style.animationDelay = Math.min(idx * 18, 160) + 'ms';
      const img = el('img'); img.src = core.faviconForUrl(item.url, item.favicon) || '../../assets/icon.png'; img.alt = '';
      img.onerror = () => { if (!img.src.endsWith('assets/icon.png')) img.src = '../../assets/icon.png'; };
      const text = el('div');
      text.appendChild(el('div', 't', item.title));
      text.appendChild(el('div', 'u', (item.appName ? item.appName + ' · ' : '')
        + (item.category ? item.category + ' · ' : '') + core.domainOf(item.url)
        + (item.sleeping ? ' · sleeping' : '')));
      node.append(img, text, el('span', 'palette-kind', PALETTE_KIND[item.kind] || ''));
      node.addEventListener('mouseenter', () => selectPalette(idx));
      node.addEventListener('click', () => { closeOverlay('palette-overlay'); api.send('palette-open', item); });
      box.appendChild(node);
    }
  }
  if (!paletteItems.length) {
    const e = el('div', 'palette-group empty-state');
    e.append(iconSvg('search', 16), el('span', '', 'No matches — try an app name, a tab title, or a site you visited'));
    box.appendChild(e);
  }
}
function selectPalette(idx) {
  paletteIndex = Math.max(0, Math.min(paletteItems.length - 1, idx));
  document.querySelectorAll('.palette-item').forEach((n, i) => {
    n.classList.toggle('selected', i === paletteIndex);
    if (i === paletteIndex) n.scrollIntoView({ block: 'nearest' });
  });
}
$('#palette-input').addEventListener('input', (e) => { paletteIndex = 0; renderPalette(e.target.value); });
$('#palette-input').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); selectPalette(paletteIndex + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); selectPalette(paletteIndex - 1); }
  else if (e.key === 'Home') { e.preventDefault(); selectPalette(0); }
  else if (e.key === 'End') { e.preventDefault(); selectPalette(paletteItems.length - 1); }
  else if (e.key === 'Enter' && paletteItems[paletteIndex]) {
    closeOverlay('palette-overlay');
    api.send('palette-open', paletteItems[paletteIndex]);
  }
});

// ---------- history ----------
let historyItems = [];
let historyIndex = 0;
let historySeq = 0;
function whenText(at) {
  if (!at) return '';
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + 'm ago';
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours + 'h ago';
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : days + 'd ago';
}
async function openHistory() {
  hideMenu(); hidePreview();
  await showOverlay('history-overlay');
  $('#history-search').value = ''; historyIndex = 0;
  await renderHistory('');
  setTimeout(() => $('#history-search').focus(), 40);
}
async function renderHistory(q) {
  const seq = ++historySeq;
  const items = await api.historyList(q);
  if (seq !== historySeq) return;
  historyItems = items || [];
  const box = $('#history-results');
  box.innerHTML = '';
  if (!historyItems.length) {
    const e = el('div', 'history-empty empty-state');
    e.append(iconSvg('history', 16), el('span', '', q
      ? 'Nothing in history matches “' + q + '”.'
      : 'No history yet. Open an app or a site and it will show up here, ready to reopen.'));
    box.appendChild(e);
    return;
  }
  historyItems.forEach((item, idx) => {
    const node = el('div', 'history-item' + (idx === historyIndex ? ' selected' : ''));
    node.style.animationDelay = Math.min(idx * 16, 160) + 'ms';
    const img = el('img'); img.src = core.faviconForUrl(item.url, item.favicon) || '../../assets/icon.png'; img.alt = '';
    img.onerror = () => { if (!img.src.endsWith('assets/icon.png')) img.src = '../../assets/icon.png'; };
    const text = el('div');
    text.appendChild(el('div', 't', item.title));
    text.appendChild(el('div', 'u', (item.appName ? item.appName + ' · ' : '') + item.url));
    node.append(img, text, el('span', 'when', whenText(item.at)));
    node.addEventListener('mouseenter', () => selectHistory(idx));
    node.addEventListener('click', () => { closeOverlay('history-overlay'); api.send('history-open', item); });
    node.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showMenu(e.clientX, e.clientY, [
        { label: 'Open in a new tab', icon: 'tab', click: () => { closeOverlay('history-overlay'); api.send('history-open', item); } },
        { label: 'Copy address', icon: 'copy', click: async () => { await api.copyText(item.url); toast('Address copied.'); } },
        { label: 'Open in your browser', icon: 'external', click: () => api.send('open-external', item.url) },
      ], item.title);
    });
    box.appendChild(node);
  });
}
function selectHistory(idx) {
  historyIndex = Math.max(0, Math.min(historyItems.length - 1, idx));
  document.querySelectorAll('.history-item').forEach((n, i) => {
    n.classList.toggle('selected', i === historyIndex);
    if (i === historyIndex) n.scrollIntoView({ block: 'nearest' });
  });
}
$('#history-search').addEventListener('input', (e) => { historyIndex = 0; renderHistory(e.target.value); });
$('#history-search').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); selectHistory(historyIndex + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); selectHistory(historyIndex - 1); }
  else if (e.key === 'Enter' && historyItems[historyIndex]) {
    closeOverlay('history-overlay');
    api.send('history-open', historyItems[historyIndex]);
  }
});
$('#history-clear').addEventListener('click', async () => {
  const ok = await ask({ title: 'Clear all history?', okText: 'Clear history', danger: true,
    text: 'Every visited page is forgotten. Your apps and logins stay signed in.' });
  if (!ok) return;
  await api.historyClear();
  historyIndex = 0;
  renderHistory($('#history-search').value);
  toast('History cleared.');
});

// ---------- new tab page (+ / Ctrl+T) ----------
// Explore shortcuts + search + paste-a-link, in this same window.
// Picking an app opens/focuses it and closes this page, like a browser.
let newTabQuery = '';
function closeThisNewTab() {
  const tab = activeTab();
  if (tab && tab.kind === 'newtab') api.send('tab-close', tab.id);
}
function newTabCard(iconNode, name, sub, actionLabel, onClick) {
  const card = el('button', 'newtab-card');
  card.appendChild(iconNode);
  const text = el('span', 'newtab-card-text');
  text.append(el('span', 'newtab-card-name', name), el('span', 'newtab-card-sub', sub));
  card.append(text, el('span', 'newtab-card-action', actionLabel));
  card.addEventListener('click', onClick);
  return card;
}
function renderNewTab() {
  if (!S || !S.catalog) return;
  const pasted = core.parsePastedLink(newTabQuery);
  const q = pasted.ok ? '' : newTabQuery.trim().toLowerCase(); // a link is not a search filter
  const pasteBox = $('#newtab-paste');
  if (pasted.ok) {
    pasteBox.hidden = false;
    pasteBox.innerHTML = '';
    const match = core.matchInstalledForUrl(S.installed, pasted.url);
    pasteBox.append(iconSvg('external', 16),
      el('span', '', match ? 'Open this link in ' + match.name : 'Open this link'));
    const go = el('button', 'primary-btn', match ? 'Open in ' + match.name : 'Open link');
    go.addEventListener('click', async () => { await handlePastedLink(pasted.url); closeThisNewTab(); });
    pasteBox.appendChild(go);
  } else pasteBox.hidden = true;
  const appsBox = $('#newtab-apps');
  appsBox.innerHTML = '';
  const mine = S.installed.filter((a) => !q || a.name.toLowerCase().includes(q) || a.url.toLowerCase().includes(q));
  $('#newtab-empty').hidden = mine.length > 0;
  for (const inst of mine.slice(0, 12)) {
    const entry = S.catalog.APPS.find((a) => a.id === inst.catalogId);
    appsBox.appendChild(newTabCard(
      iconImg(inst.catalogId ? core.bundledCatalogIcon(inst.catalogId)
        : core.faviconForUrl(inst.url, inst.icon && !/^https?:/.test(inst.icon) ? inst.icon : ''),
        null, { category: entry ? entry.category : undefined, eager: true,
          url: (!inst.catalogId && !core.bundledIconIdForUrl(inst.url)
            && (!inst.icon || inst.icon.includes('google.com/s2'))) ? inst.url : undefined }),
      inst.name, entry ? entry.category : core.domainOf(inst.url),
      S.running.includes(inst.instanceId) ? 'Show' : 'Open',
      async () => { await api.openApp(inst.instanceId, 'tab'); closeThisNewTab(); }));
  }
  const popBox = $('#newtab-popular');
  popBox.innerHTML = '';
  const installedIds = new Set(S.installed.map((a) => a.catalogId).filter(Boolean));
  const popular = S.catalog.POPULAR
    .map((id) => S.catalog.APPS.find((a) => a.id === id)).filter(Boolean)
    .filter((a) => !installedIds.has(a.id)
      && (!q || a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)))
    .slice(0, 8);
  for (const entry of popular) {
    popBox.appendChild(newTabCard(catalogIcon(entry, true), entry.name, entry.category,
      'Download', async () => {
        const res = await downloadWithSpaceCheck(entry.name,
          (force) => api.installCatalog(entry.id, force));
        if (res && res.ok && res.instance) {
          toast(entry.name + ' installed — opening it.');
          await api.openApp(res.instance.instanceId, 'tab');
          closeThisNewTab();
        } else if (res && res.error) toast(res.error);
      }));
  }
}
$('#newtab-search').addEventListener('input', (e) => { newTabQuery = e.target.value; renderNewTab(); });
$('#newtab-search').addEventListener('keydown', async (e) => {
  if (e.key !== 'Enter') return;
  const pasted = core.parsePastedLink(newTabQuery);
  if (pasted.ok) { await handlePastedLink(pasted.url); closeThisNewTab(); return; }
  const first = document.querySelector('#newtab-apps .newtab-card, #newtab-popular .newtab-card');
  if (first) first.click();
});
$('#newtab-explore').addEventListener('click', () => {
  // Explore lives in the main window; never spawn an extra one from here.
  if (IS_MAIN) { closeThisNewTab(); api.send('tab-activate', 'home'); }
  else { api.send('nav', 'library'); }
});

// ---------- chrome wiring ----------
$('#gear').addEventListener('click', () => { renderSettings(); showOverlay('settings-overlay'); });
function newTabOfSite() {
  const tab = activeTab();
  api.send('tab-action', { action: 'new-tab-of-site', tabId: tab ? tab.id : null });
}
function newTabPage() {
  const tab = activeTab();
  api.send('tab-action', { action: 'new-tab-page', tabId: tab ? tab.id : null });
  setTimeout(() => { const i = $('#newtab-search'); if (i) i.focus(); }, 120);
}
function showPlusMenu(x, y) {
  const tab = activeTab();
  const inst = tab && S.installed.find((a) => a.instanceId === tab.instanceId);
  showMenu(x, y, [
    { label: 'New tab page', icon: 'plus', kbd: 'Ctrl+T', click: newTabPage },
    { label: inst ? 'Another tab of ' + inst.name : 'Another tab of this site',
      icon: 'tab', disabled: !inst, title: 'Open a site first', click: newTabOfSite },
    { label: 'Duplicate tab', icon: 'duplicate', disabled: !tab || tab.kind === 'newtab',
      title: 'Open a site first',
      click: () => api.send('tab-action', { action: 'duplicate', tabId: tab.id }) },
    '-',
    { label: 'Search tabs, apps and history', icon: 'search', kbd: 'Ctrl+K', click: openPalette },
  ], 'New tab');
}
$('#new-tab').addEventListener('click', newTabPage);
$('#side-new-tab').addEventListener('click', newTabPage);
for (const id of ['#new-tab', '#side-new-tab']) {
  $(id).addEventListener('contextmenu', (e) => { e.preventDefault(); showPlusMenu(e.clientX, e.clientY); });
}
$('#brand').addEventListener('click', () => api.send('nav', 'library'));
$('#brand').title = 'Appcrate — Explore / My Apps';
$('#palette-btn').addEventListener('click', openPalette);
$('#history-btn').addEventListener('click', openHistory);
$('#address').addEventListener('click', openPalette);
$('#address').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const tab = activeTab();
  if (!tab) return;
  showMenu(e.clientX, e.clientY, [
    { label: 'Search tabs, apps and history', icon: 'search', kbd: 'Ctrl+K', click: openPalette },
    { label: 'Paste a link and open it', icon: 'external', click: openPalette },
    { label: 'Another tab of this site', icon: 'plus', click: newTabOfSite },
    { label: 'Copy page address', icon: 'copy', click: async () => { await api.copyText(tab.url); toast('Address copied.'); } },
    { label: 'Open page in your browser', icon: 'external', click: () => api.send('open-external', tab.url) },
    { label: 'History', icon: 'history', kbd: 'Ctrl+H', click: openHistory },
  ], tab.title);
});
$('#home').addEventListener('contextmenu', (e) => {
  if (e.target.closest('.card,.rank-row,button,input,a')) return;
  e.preventDefault();
  showMenu(e.clientX, e.clientY, [
    { label: 'Search tabs, apps and history', icon: 'search', kbd: 'Ctrl+K', click: openPalette },
    { label: 'History', icon: 'history', kbd: 'Ctrl+H', click: openHistory },
    { label: 'Add website as app', icon: 'plus', click: () => $('#add-custom').click() },
    '-',
    { label: 'Settings', icon: 'gear', click: () => { renderSettings(); showOverlay('settings-overlay'); } },
  ], 'Explore apps');
});
$('#wc-min').addEventListener('click', () => api.send('window-control', 'minimize'));
$('#wc-max').addEventListener('click', () => api.send('window-control', 'maximize'));
$('#wc-close').addEventListener('click', () => api.send('window-control', 'close'));
$('#nav-back').addEventListener('click', () => api.send('nav', 'back'));
$('#nav-forward').addEventListener('click', () => api.send('nav', 'forward'));
$('#nav-reload').addEventListener('click', () => api.send('nav', 'reload'));
$('#nav-home').addEventListener('click', () => api.send('nav', 'home'));
$('#nav-external').addEventListener('click', () => api.send('nav', 'external'));
$('#nav-zoom-in').addEventListener('click', () => api.send('nav', 'zoom-in'));
$('#nav-zoom-out').addEventListener('click', () => api.send('nav', 'zoom-out'));
function openFind() {
  $('#findbar').hidden = false;
  reportBounds();
  setTimeout(() => $('#find-input').focus(), 40);
}
$('#nav-find').addEventListener('click', openFind);
$('#find-input').addEventListener('input', (e) => api.send('find', { text: e.target.value }));
$('#find-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') api.send('find', { text: e.target.value, forward: !e.shiftKey, findNext: true });
});
$('#find-next').addEventListener('click', () => api.send('find', { text: $('#find-input').value, findNext: true }));
$('#find-prev').addEventListener('click', () => api.send('find', { text: $('#find-input').value, forward: false, findNext: true }));
$('#find-close').addEventListener('click', () => {
  $('#findbar').hidden = true; api.send('find', { text: '' }); reportBounds();
});
$('#search').addEventListener('input', (e) => {
  searchText = e.target.value;
  renderHome();
  const q = searchText.trim().toLowerCase();
  if (q.length >= 3) {
    const hit = S.catalog.APPS.find((a) => a.name.toLowerCase() === q);
    if (hit) api.send('usage-search', hit.id);
  }
});
$('#search').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && e.target.value) {
    e.target.value = ''; searchText = ''; renderHome(); e.stopPropagation();
  }
});
$('#popular-see-all').addEventListener('click', () => { popularExpanded = !popularExpanded; renderExplore(); });

// split divider drag
(() => {
  const divider = $('#split-divider');
  let dragging = false;
  divider.addEventListener('mousedown', (e) => { dragging = true; e.preventDefault(); });
  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const r = $('#content').getBoundingClientRect();
    api.send('split-ratio', (e.clientX - r.left) / r.width);
    divider.style.left = (e.clientX - r.left) + 'px';
  });
  document.addEventListener('mouseup', () => { dragging = false; });
})();

api.on('shortcut', (action) => {
  if (action === 'new-tab-focus') { const i = $('#newtab-search'); if (i) i.focus(); }
  else if (action === 'palette') openPalette();
  else if (action === 'history') openHistory();
  else if (action === 'find') openFind();
  else if (action === 'close-active-tab') {
    const tab = activeTab();
    if (tab) closeTabAnimated(document.querySelector(`.tab[data-tab-id="${tab.id}"]`), tab.id);
  }
});
api.on('download', (d) => { if (d.state === 'Download finished') toast('Downloaded ' + d.name); });
const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');
systemDarkQuery.addEventListener('change', () => {
  if (S && S.settings.mode === 'device') {
    S.scheme = core.resolveScheme(S.settings, systemDarkQuery.matches);
    applyTheme();
    if (!$('#settings-overlay').hidden) renderSettings();
  }
});
api.on('app-state', (payload) => {
  S = { ...S, ...payload, installed: (payload.installed || []).filter((a) => !a.temporary) };
  applyTheme(); renderHome(); syncGearBadge();
  if (!$('#settings-overlay').hidden) renderSettings();
});
api.on('window-state', (payload) => { W = payload; renderTabs(); });

(async () => {
  hydrateIcons();
  S = await api.getState();
  S.installed = (S.installed || []).filter((a) => !a.temporary);
  W = S.window;
  if (!IS_MAIN) {
    $('#brand span').textContent = 'Appcrate';
    $('#home').style.display = 'none';
  }
  applyTheme();
  renderHome();
  renderTabs();
  refreshSpaceBanner();
})();
