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

let S = null;          // app state
let W = null;          // window state
let category = 'All';
let searchText = '';
let paletteItems = [];
let paletteIndex = 0;
let toastTimer = null;
const installStates = new Map(); // key -> {phase, percent, error}
const loadedIconSrcs = new Set(); // icons already painted once: no glyph flicker on re-render
api.on('install-progress', (p) => { installStates.set(p.key, p); renderHome(); });

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3400);
}
function applyTheme() {
  document.documentElement.dataset.scheme = S.scheme;
  document.documentElement.dataset.style = S.settings.style;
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
function tabElement(tab) {
  const node = el('div', 'tab' + (tab.id === W.activeId ? ' active' : '')
    + (tab.pinned ? ' pinned' : '') + (tab.sleeping ? ' sleeping' : ''));
  node.dataset.tabId = tab.id;
  node.draggable = true;
  node.title = tab.title + (tab.sleeping ? ' (sleeping — click to wake)' : '');
  const img = el('img', 'fav'); img.src = tab.favicon || ''; img.alt = '';
  img.onerror = () => { img.style.visibility = 'hidden'; };
  node.appendChild(img);
  if (tab.audible) node.appendChild(el('span', 'audio', tab.muted ? '🔇' : '🔊'));
  node.appendChild(el('span', 'tab-title', tab.sleeping ? '💤 ' + tab.title : tab.title));
  if (tab.badge) node.appendChild(el('span', 'badge', String(tab.badge)));
  const x = el('button', 'tab-x', '×');
  x.title = 'Close tab (Ctrl+W)';
  x.setAttribute('aria-label', 'Close tab');
  x.addEventListener('click', (e) => { e.stopPropagation(); api.send('tab-close', tab.id); });
  node.appendChild(x);
  node.addEventListener('click', () => api.send('tab-activate', tab.id));
  node.addEventListener('mousedown', (e) => { if (e.button === 1) { e.preventDefault(); api.send('tab-close', tab.id); } });
  node.addEventListener('contextmenu', (e) => { e.preventDefault(); showTabMenu(e.clientX, e.clientY, tab); });
  node.addEventListener('dragstart', (e) => {
    node.classList.add('dragging');
    e.dataTransfer.setData('text/appcrate-tab', tab.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  node.addEventListener('dragend', () => node.classList.remove('dragging'));
  node.addEventListener('dragover', (e) => { e.preventDefault(); node.classList.add('drop-before'); });
  node.addEventListener('dragleave', () => node.classList.remove('drop-before'));
  node.addEventListener('drop', (e) => {
    e.preventDefault(); node.classList.remove('drop-before');
    const dragId = e.dataTransfer.getData('text/appcrate-tab');
    const index = W.tabs.findIndex((t) => t.id === tab.id);
    if (dragId && index >= 0) api.send('tab-reorder', { tabId: dragId, toIndex: index });
  });
  let hoverTimer = null;
  node.addEventListener('mouseenter', () => {
    hoverTimer = setTimeout(async () => {
      const thumb = await api.tabThumbnail(tab.id);
      if (!thumb) return;
      const prev = $('#tab-preview');
      prev.querySelector('img').src = thumb;
      $('#tab-preview-title').textContent = tab.title;
      const r = node.getBoundingClientRect();
      prev.style.left = Math.min(r.left, innerWidth - 312) + 'px';
      prev.style.top = (S.settings.tabStrip === 'side' ? r.top : r.bottom + 8) + 'px';
      prev.hidden = false;
    }, 550);
  });
  node.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); $('#tab-preview').hidden = true; });
  return node;
}

function renderTabs() {
  if (!W) return;
  const strip = S.settings.tabStrip === 'side' ? $('#sidetabstrip') : $('#tabstrip');
  strip.innerHTML = '';
  if (IS_MAIN) {
    const home = el('div', 'tab pinned' + (W.activeId === 'home' ? ' active' : ''));
    home.title = 'Library & catalog';
    const img = el('img', 'fav'); img.src = '../../assets/icon.png'; img.alt = '';
    home.appendChild(img);
    home.appendChild(el('span', 'tab-title', 'Library'));
    home.addEventListener('click', () => api.send('tab-activate', 'home'));
    strip.appendChild(home);
  }
  const seenGroups = new Set();
  for (const tab of W.tabs) {
    if (tab.groupId && !seenGroups.has(tab.groupId)) {
      seenGroups.add(tab.groupId);
      const group = W.groups.find((g) => g.id === tab.groupId);
      if (group) {
        const chip = el('button', 'group-chip', (group.collapsed ? '▸ ' : '') + group.name);
        chip.style.background = group.color;
        chip.title = group.name + ' — click to ' + (group.collapsed ? 'expand' : 'collapse') + ', right-click for options';
        chip.addEventListener('click', () => api.send('tab-action', { action: 'collapse-group', value: { groupId: group.id } }));
        chip.addEventListener('contextmenu', (e) => { e.preventDefault(); showGroupMenu(e.clientX, e.clientY, group); });
        strip.appendChild(chip);
      }
    }
    const group = tab.groupId && W.groups.find((g) => g.id === tab.groupId);
    if (group && group.collapsed && tab.id !== W.activeId) continue;
    const node = tabElement(tab);
    if (group) node.style.boxShadow = `inset 0 -3px 0 ${group.color}` + (tab.id === W.activeId ? ', inset 0 2px 0 var(--accent)' : '');
    strip.appendChild(node);
  }
  // toolbar + content visibility
  const tab = activeTab();
  const onHome = W.activeId === 'home' || !tab;
  $('#home').style.display = onHome && IS_MAIN ? '' : 'none';
  $('#content').hidden = onHome;
  $('#toolbar').hidden = onHome;
  if (tab) {
    $('#address-icon').src = tab.favicon || '';
    $('#address-text').textContent = tab.title + '  ·  ' + core.domainOf(tab.url);
    const badge = $('#address-badge');
    badge.hidden = !tab.badge;
    badge.textContent = tab.badge || '';
    $('#nav-back').disabled = !tab.canGoBack;
    $('#nav-forward').disabled = !tab.canGoForward;
    document.title = tab.title + ' — Appcrate';
  } else document.title = 'Appcrate';
  requestAnimationFrame(reportBounds);
}

// ---------- tab context menus ----------
function showMenu(x, y, items) {
  const menu = $('#tab-menu');
  menu.innerHTML = '';
  for (const item of items) {
    if (item === '-') { menu.appendChild(el('hr')); continue; }
    const b = el('button', '', item.label);
    if (item.kbd) b.appendChild(el('span', 'kbd', item.kbd));
    b.addEventListener('click', () => { menu.hidden = true; item.click(); });
    menu.appendChild(b);
  }
  menu.hidden = false;
  menu.style.left = Math.min(x, innerWidth - 240) + 'px';
  menu.style.top = Math.min(y, innerHeight - menu.offsetHeight - 10) + 'px';
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#tab-menu')) $('#tab-menu').hidden = true;
});
const GROUP_COLORS = ['#e5484d', '#f0762b', '#d9a50d', '#2fbf71', '#1f9dcc', '#6c8cff', '#8b5cf6', '#ec4899'];
function showTabMenu(x, y, tab) {
  const act = (action, value) => () => api.send('tab-action', { action, tabId: tab.id, value });
  const items = [
    { label: tab.pinned ? 'Unpin tab' : 'Pin tab', click: act(tab.pinned ? 'unpin' : 'pin') },
    { label: tab.muted ? 'Unmute tab' : 'Mute tab', click: act(tab.muted ? 'unmute' : 'mute') },
    { label: 'Reload', kbd: 'Ctrl+R', click: act('reload') },
    { label: 'Duplicate tab', click: act('duplicate') },
    { label: 'Duplicate as 2nd account', click: act('duplicate-account') },
    '-',
    { label: W.splitId === tab.id ? 'Exit split view' : 'Split view with this tab', click: act('split') },
    { label: 'Open in its own window', click: act('pop-out') },
  ];
  if (!IS_MAIN) items.push({ label: 'Move tab to main window', click: act('move-to-main') });
  items.push('-');
  for (const g of W.groups) {
    if (tab.groupId !== g.id) items.push({ label: 'Add to group “' + g.name + '”', click: act('group', g.id) });
  }
  items.push({
    label: 'New group…',
    click: () => {
      const name = prompt('Group name (e.g. AI, Video, Chat):');
      if (name) act('new-group', { name: name.slice(0, 40), color: GROUP_COLORS[W.groups.length % GROUP_COLORS.length] })();
    },
  });
  if (tab.groupId) items.push({ label: 'Remove from group', click: act('group', null) });
  items.push('-',
    { label: 'Sleep tab to save RAM', click: act('sleep') },
    { label: 'Close other tabs', click: act('close-others') },
    { label: 'Close tabs to the right', click: act('close-right') },
    { label: 'Reopen closed tab', kbd: 'Ctrl+Shift+T', click: act('reopen-closed') },
    '-',
    { label: 'Close tab', kbd: 'Ctrl+W', click: () => api.send('tab-close', tab.id) });
  showMenu(x, y, items);
}
function showGroupMenu(x, y, group) {
  showMenu(x, y, [
    {
      label: 'Rename group…',
      click: () => {
        const name = prompt('Group name:', group.name);
        if (name) api.send('tab-action', { action: 'rename-group', value: { groupId: group.id, name: name.slice(0, 40), color: group.color } });
      },
    },
    ...GROUP_COLORS.map((c) => ({
      label: 'Color ' + c,
      click: () => api.send('tab-action', { action: 'rename-group', value: { groupId: group.id, name: group.name, color: c } }),
    })),
    '-',
    { label: 'Delete group (tabs stay open)', click: () => api.send('tab-action', { action: 'delete-group', value: { groupId: group.id } }) },
  ]);
}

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
      banner.textContent = st.level === 'insufficient'
        ? `⚠ This PC is almost out of space — only ${st.freeText} free on ${st.drive}. New apps cannot be downloaded until you free space.`
        : `⚠ Space is getting low on this PC — ${st.freeText} free on ${st.drive}.`;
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
    fallbacks: [core.faviconUrl(appEntry.url)],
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
    const open = el('button', 'primary-btn', 'Open');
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
  return row;
}
let popularExpanded = false;
function renderExplore() {
  const searching = searchText.trim().length > 0;
  $('#popular-section').style.display = searching ? 'none' : '';
  $('#foryou-section').style.display = searching ? 'none' : '';
  if (searching) return;
  const byId = (id) => S.catalog.APPS.find((a) => a.id === id);
  const popularIds = popularExpanded ? S.catalog.POPULAR : S.catalog.POPULAR.slice(0, 8);
  const list = $('#popular-list');
  list.innerHTML = '';
  popularIds.forEach((id, i) => { const e = byId(id); if (e) list.appendChild(rankedRow(e, i + 1)); });
  $('#popular-see-all').textContent = popularExpanded ? 'Show less' : 'See all';
  const forYou = core.popularForYou(S.catalog, S.usage || core.emptyUsage(),
    S.installed.map((a) => a.catalogId).filter(Boolean), 6);
  $('#foryou-note').textContent = !S.settings.personalize
    ? '· personalization is off'
    : forYou.personalized ? '· based on what you use, only on this PC' : '· install and open apps and this learns what you like';
  const fy = $('#foryou-list');
  fy.innerHTML = '';
  const fyIds = S.settings.personalize ? forYou.ids : S.catalog.POPULAR.slice(0, 6);
  fyIds.forEach((id, i) => { const e = byId(id); if (e) fy.appendChild(rankedRow(e, i + 1)); });
}

function renderHome() {
  if (!IS_MAIN) return;
  const row = $('#category-row');
  row.innerHTML = '';
  for (const cat of ['All', ...S.catalog.CATEGORIES]) {
    const chip = el('button', 'chip' + (category === cat ? ' active' : ''), cat);
    chip.addEventListener('click', () => { category = cat; renderHome(); });
    row.appendChild(chip);
  }
  // installed
  const lib = $('#library-grid');
  lib.innerHTML = '';
  const installed = S.installed.filter((a) => matches(a.name, a.url))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name));
  $('#installed-count').textContent = S.installed.length ? `· ${S.installed.length}` : '';
  $('#library-empty').hidden = installed.length > 0;
  for (const inst of installed) {
    const entry = S.catalog.APPS.find((a) => a.id === inst.catalogId);
    const card = el('div', 'card');
    const top = el('div', 'card-top');
    top.appendChild(iconImg(
      inst.icon && !/^https?:/.test(inst.icon) ? inst.icon
        : (inst.catalogId ? core.bundledCatalogIcon(inst.catalogId) : inst.icon),
      null, {
        category: entry ? entry.category : undefined, eager: true,
        url: (!inst.catalogId && (!inst.icon || inst.icon.includes('google.com/s2'))) ? inst.url : undefined,
        fallbacks: [core.faviconUrl(inst.url)],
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
    const pin = el('button', 'icon-btn' + (inst.pinned ? ' on' : ''), '📌');
    pin.title = inst.pinned ? 'Unpin from top & tray' : 'Pin to top & tray';
    pin.addEventListener('click', () => api.updateInstance(inst.instanceId, { pinned: !inst.pinned }));
    const gear = el('button', 'icon-btn', '⚙');
    gear.title = 'App settings';
    gear.addEventListener('click', () => openAppSettings(inst));
    actions.append(open, openTab, openWin, pin, gear);
    card.appendChild(actions);
    lib.appendChild(card);
  }
  // catalog
  const grid = $('#catalog-grid');
  grid.innerHTML = '';
  const apps = S.catalog.APPS.filter((a) =>
    (category === 'All' || a.category === category) && matches(a.name, a.category + ' ' + a.description));
  $('#catalog-count').textContent = `· ${S.catalog.APPS.length} apps you can download`;
  renderExplore();
  const emptyEl = $('#catalog-empty');
  emptyEl.hidden = apps.length > 0;
  if (!apps.length && searchText.trim()) {
    emptyEl.innerHTML = '';
    emptyEl.appendChild(document.createTextNode('No app called “' + searchText.trim() + '” in the catalog yet. '));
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

    grid.appendChild(card);
  }
}

// ---------- settings popup ----------
function toggleRow(label, desc, value, onChange) {
  const row = el('div', 'setting-row');
  const left = el('div');
  left.appendChild(el('div', 'label', label));
  if (desc) left.appendChild(el('div', 'desc', desc));
  const t = el('button', 'toggle' + (value ? ' on' : ''));
  t.setAttribute('role', 'switch'); t.setAttribute('aria-checked', String(!!value));
  t.addEventListener('click', () => onChange(!value));
  row.append(left, t);
  return row;
}
function segRow(label, desc, options, value, onChange) {
  const row = el('div', 'setting-row');
  const left = el('div');
  left.appendChild(el('div', 'label', label));
  if (desc) left.appendChild(el('div', 'desc', desc));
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
  graphite: '#8b93a7', crimson: '#e5484d', ocean: '#1f9dcc', violet: '#8b5cf6',
  sunset: '#f0762b', forest: '#2f9e63', ice: '#38b6d3', rose: '#ec4899',
  amber: '#d97706', meadow: '#65a30d',
};
function renderSettings() {
  const body = $('#settings-body');
  body.innerHTML = '';
  const set = async (patch) => { S.settings = await api.setSettings(patch); renderSettings(); };
  body.appendChild(el('h3', '', 'Appearance'));
  const modeRow = el('div', 'mode-row');
  for (const [mode, text] of [['dark', 'Dark'], ['light', 'Light'], ['device', 'Device']]) {
    const b = el('button', 'mode-btn' + (S.settings.mode === mode ? ' selected' : ''), text);
    b.addEventListener('click', () => set({ mode }));
    modeRow.appendChild(b);
  }
  body.appendChild(modeRow);
  body.appendChild(el('h3', '', 'Style · Optional'));
  const grid = el('div', 'style-grid');
  for (const style of core.STYLES) {
    const b = el('button', 'style-btn' + (S.settings.style === style.id ? ' selected' : ''));
    const sw = el('span', 'style-swatch'); sw.style.background = STYLE_SWATCH[style.id];
    b.append(sw, el('span', '', style.name));
    if (style.isNew) b.appendChild(el('span', 'tag', 'NEW'));
    b.addEventListener('click', () => set({ style: style.id }));
    grid.appendChild(b);
  }
  body.appendChild(grid);

  body.appendChild(el('h3', '', 'Tabs'));
  body.appendChild(segRow('Open apps as', 'Each app can override this in its own settings.',
    [['window', 'Own window'], ['tab', 'Tab']], S.settings.openMode, (v) => set({ openMode: v })));
  body.appendChild(segRow('Tab strip', 'Horizontal on top, or vertical on the side.',
    [['top', 'Top'], ['side', 'Side']], S.settings.tabStrip, (v) => set({ tabStrip: v })));
  body.appendChild(toggleRow('Restore tabs on launch', 'Reopen your tabs, pins and groups where you left them. Restored tabs sleep until clicked.',
    S.settings.restoreSession, (v) => set({ restoreSession: v })));
  body.appendChild(toggleRow('Sleep idle tabs', 'Frees RAM after 30 minutes idle. Tabs playing audio or video never sleep.',
    S.settings.sleepTabs, (v) => set({ sleepTabs: v })));

  body.appendChild(el('h3', '', 'General'));
  body.appendChild(toggleRow('Notifications', 'Let web apps show desktop notifications (per-app switch in app settings).',
    S.settings.notifications, (v) => set({ notifications: v })));
  body.appendChild(toggleRow('Minimize to tray on close', 'Closing the main window keeps Appcrate in the tray instead of quitting.',
    S.settings.minimizeToTray, (v) => set({ minimizeToTray: v })));
  body.appendChild(toggleRow('Create shortcut when installing', 'Add a launcher for each downloaded app (Start Menu/Desktop, Applications, or app menu) that opens it directly.',
    S.settings.createShortcuts, (v) => set({ createShortcuts: v })));
  body.appendChild(toggleRow('Launch Appcrate on startup', '', S.settings.launchOnStartup,
    (v) => set({ launchOnStartup: v })));
  body.appendChild(toggleRow('Popular for you', 'Rank suggestions from what you install, open and search. Stored only on this PC, never sent anywhere.',
    S.settings.personalize, (v) => set({ personalize: v })));
  const resetRow = el('div', 'setting-row');
  const resetLeft = el('div');
  resetLeft.appendChild(el('div', 'label', 'Reset suggestions'));
  resetLeft.appendChild(el('div', 'desc', 'Forget what Appcrate learned about what you use.'));
  const resetBtn = el('button', 'ghost-btn', 'Reset');
  resetBtn.addEventListener('click', async () => { await api.resetUsage(); toast('Suggestions reset.'); });
  resetRow.append(resetLeft, resetBtn);
  body.appendChild(resetRow);
  body.appendChild(toggleRow('Reduce motion', 'Turn off interface animations.', S.settings.reduceMotion,
    (v) => set({ reduceMotion: v })));
  const dlRow = el('div', 'setting-row');
  const dlLeft = el('div');
  dlLeft.appendChild(el('div', 'label', 'Downloads folder'));
  dlLeft.appendChild(el('div', 'desc', S.settings.downloadDir || 'Your system Downloads folder'));
  const dlBtn = el('button', 'ghost-btn', 'Choose…');
  dlBtn.addEventListener('click', async () => {
    const dir = await api.chooseDownloadDir();
    if (dir) set({ downloadDir: dir });
  });
  dlRow.append(dlLeft, dlBtn);
  body.appendChild(dlRow);

  body.appendChild(el('h3', '', 'Storage'));
  const storageBox = el('div');
  storageBox.appendChild(el('p', 'hint', 'Measuring…'));
  body.appendChild(storageBox);
  api.storageInfo().then((info) => {
    storageBox.innerHTML = '';
    const head = el('div', 'setting-row');
    const hl = el('div');
    hl.appendChild(el('div', 'label', 'Appcrate uses ' + info.totalText));
    hl.appendChild(el('div', 'desc', info.space.freeText + ' free on ' + info.space.drive));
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
      const img = el('img'); img.src = appInfo.icon || ''; img.alt = '';
      img.onerror = () => { img.src = '../../assets/icon.png'; };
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
    S.settings.cacheLimitMB, (v) => set({ cacheLimitMB: v })));
  body.appendChild(el('h3', '', 'Updates'));
  const box = el('div', 'update-box');
  const row = el('div', 'row');
  const info = el('div');
  info.appendChild(el('div', 'label', 'Appcrate ' + S.version));
  const status = el('div', 'desc', 'Updates install silently and relaunch Appcrate.');
  info.appendChild(status);
  const checkBtn = el('button', 'primary-btn', 'Check for updates');
  row.append(info, checkBtn);
  box.appendChild(row);
  const progress = el('div', 'progress'); progress.hidden = true;
  const bar = el('div'); bar.style.width = '0%'; progress.appendChild(bar);
  box.appendChild(progress);
  checkBtn.addEventListener('click', async () => {
    checkBtn.disabled = true; status.textContent = 'Checking GitHub…';
    const res = await api.updateCheck();
    if (!res.ok) { status.textContent = res.error; checkBtn.disabled = false; return; }
    if (res.upToDate) { status.textContent = 'You are on the latest version (' + res.version + ').'; checkBtn.disabled = false; return; }
    status.textContent = 'Version ' + res.version + ' is available' + (res.hasAsset ? '.' : ' (no installer for this platform — use the download page).');
    checkBtn.textContent = res.hasAsset ? 'Download & install silently' : 'Open download page';
    checkBtn.disabled = false;
    checkBtn.onclick = async () => {
      if (!res.hasAsset) { api.send('open-external', 'https://github.com/Makerxm800/Appcrate/releases/latest'); return; }
      checkBtn.disabled = true; progress.hidden = false;
      const done = await api.updateInstall();
      if (!done.ok) { status.textContent = done.error; checkBtn.disabled = false; progress.hidden = true; }
      else if (done.fallbackOpened) status.textContent = done.error;
      else status.textContent = 'Installing… Appcrate will relaunch.';
    };
  });
  body.appendChild(box);
  const aboutLogo = el('img'); aboutLogo.src = '../../assets/icon.png';
  aboutLogo.style.cssText = 'width:54px;height:54px;border-radius:14px;margin-top:16px';
  body.appendChild(aboutLogo);
  const about = el('p', 'hint', 'Appcrate is free and open source (MIT). Every installed app has its own isolated login session. Services marked DRM may refuse playback because they require Widevine. Appcrate Sans is Appcrate\'s own font, a modified derivative of Oxanium (SIL Open Font License 1.1).');
  body.appendChild(about);
}
api.on('update-progress', (p) => {
  const bar = document.querySelector('.update-box .progress > div');
  if (bar) bar.style.width = p.percent + '%';
});

// ---------- per-app settings ----------
function openAppSettings(inst) {
  $('#app-dialog-title').textContent = inst.name;
  const body = $('#app-dialog-body');
  body.innerHTML = '';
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
    inst.openMode || S.settings.openMode, (v) => update({ openMode: v })));
  const zoomRow = el('div', 'setting-row');
  const zoomLeft = el('div');
  zoomLeft.appendChild(el('div', 'label', 'Zoom'));
  zoomLeft.appendChild(el('div', 'desc', Math.round((inst.zoom || 1) * 100) + '%'));
  const zoom = el('input'); zoom.type = 'range'; zoom.min = '0.5'; zoom.max = '2'; zoom.step = '0.05';
  zoom.value = inst.zoom || 1;
  zoom.addEventListener('change', () => update({ zoom: Number(zoom.value) }));
  zoomRow.append(zoomLeft, zoom);
  body.appendChild(zoomRow);
  body.appendChild(toggleRow('Always on top', 'Keep this app window above others.', inst.alwaysOnTop,
    (v) => update({ alwaysOnTop: v })));
  body.appendChild(toggleRow('Mini player', 'Small always-on-top window — handy for video and music.', inst.mini,
    (v) => update({ mini: v })));
  body.appendChild(toggleRow('Notifications', 'Allow this app to show desktop notifications.', inst.notifications,
    (v) => update({ notifications: v })));
  body.appendChild(toggleRow('Open when Appcrate starts', '', inst.autoOpen, (v) => update({ autoOpen: v })));
  body.appendChild(toggleRow('Pin to library top & tray', '', inst.pinned, (v) => update({ pinned: v })));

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
    if (!confirm('Clear ' + inst.name + ' login and site data? You will be signed out of this app only.')) return;
    const res = await api.clearSession(inst.instanceId);
    toast(res.ok ? inst.name + ' data cleared.' : res.error);
  });
  left.append(dup, clear);
  const uninstall = el('button', 'danger-btn', 'Uninstall');
  uninstall.addEventListener('click', async () => {
    if (S.settings.confirmUninstall && !confirm('Uninstall ' + inst.name + '? This removes it from My Apps, deletes its shortcut, and deletes its login and site data.')) return;
    await api.uninstall(inst.instanceId);
    closeOverlay('app-overlay');
    toast(inst.name + ' uninstalled.');
  });
  actions.append(left, uninstall);
  body.appendChild(actions);
  showOverlay('app-overlay');
}

// ---------- overlays ----------
function showOverlay(id) { $('#' + id).hidden = false; }
function closeOverlay(id) { $('#' + id).hidden = true; }
document.querySelectorAll('[data-close]').forEach((b) =>
  b.addEventListener('click', () => closeOverlay(b.dataset.close)));
document.querySelectorAll('.overlay').forEach((o) =>
  o.addEventListener('mousedown', (e) => { if (e.target === o) o.hidden = true; }));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.overlay').forEach((o) => { o.hidden = true; });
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
  $('#custom-icon').src = res.icon;
  $('#custom-name').value = res.name;
  $('#custom-preview').hidden = false;
  $('#custom-add').disabled = false;
}
$('#custom-fetch').addEventListener('click', fetchCustom);
$('#custom-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchCustom(); });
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

// ---------- palette ----------
async function openPalette() {
  showOverlay('palette-overlay');
  const input = $('#palette-input');
  input.value = '';
  await renderPalette('');
  setTimeout(() => input.focus(), 40);
}
async function renderPalette(q) {
  const res = await api.paletteSearch(q);
  paletteItems = [];
  const box = $('#palette-results');
  box.innerHTML = '';
  const groups = [['Open tabs', res.openTabs], ['Apps', res.apps], ['History', res.history]];
  for (const [label, items] of groups) {
    if (!items.length) continue;
    box.appendChild(el('div', 'palette-group', label));
    for (const item of items) {
      const idx = paletteItems.length;
      paletteItems.push(item);
      const node = el('div', 'palette-item' + (idx === paletteIndex ? ' selected' : ''));
      const img = el('img'); img.src = item.favicon || ''; img.alt = '';
      img.onerror = () => { img.src = '../../assets/icon.png'; };
      const text = el('div');
      text.appendChild(el('div', 't', item.title));
      text.appendChild(el('div', 'u', item.url));
      node.append(img, text);
      node.addEventListener('click', () => { closeOverlay('palette-overlay'); api.send('palette-open', item); });
      box.appendChild(node);
    }
  }
  if (!paletteItems.length) box.appendChild(el('div', 'palette-group', 'No matches — try a website name'));
}
$('#palette-input').addEventListener('input', (e) => { paletteIndex = 0; renderPalette(e.target.value); });
$('#palette-input').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    paletteIndex = Math.max(0, Math.min(paletteItems.length - 1,
      paletteIndex + (e.key === 'ArrowDown' ? 1 : -1)));
    document.querySelectorAll('.palette-item').forEach((n, i) =>
      n.classList.toggle('selected', i === paletteIndex));
  } else if (e.key === 'Enter' && paletteItems[paletteIndex]) {
    closeOverlay('palette-overlay');
    api.send('palette-open', paletteItems[paletteIndex]);
  }
});

// ---------- chrome wiring ----------
$('#gear').addEventListener('click', () => { renderSettings(); showOverlay('settings-overlay'); });
$('#new-tab').addEventListener('click', openPalette);
$('#side-new-tab').addEventListener('click', openPalette);
$('#palette-btn').addEventListener('click', openPalette);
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
  if (action === 'palette') openPalette();
  else if (action === 'find') openFind();
});
api.on('download', (d) => { if (d.state === 'Download finished') toast('Downloaded ' + d.name); });
api.on('app-state', (payload) => {
  S = { ...S, ...payload };
  applyTheme(); renderHome();
  if (!$('#settings-overlay').hidden) renderSettings();
});
api.on('window-state', (payload) => { W = payload; renderTabs(); });

(async () => {
  S = await api.getState();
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
