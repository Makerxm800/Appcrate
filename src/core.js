// Pure, testable logic shared by main process, renderer and tests.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AppcrateCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MODES = ['dark', 'light', 'device'];
  // One unseparated "Style · Optional" list. Every style works in Dark and
  // Light; `isNew` styles carry the exact "NEW" tag.
  const STYLES = [
    { id: 'graphite', name: 'Graphite', isNew: false },
    { id: 'crimson', name: 'Crimson', isNew: true },
    { id: 'ocean', name: 'Ocean', isNew: false },
    { id: 'violet', name: 'Violet', isNew: true },
    { id: 'sunset', name: 'Sunset', isNew: false },
    { id: 'forest', name: 'Forest', isNew: true },
    { id: 'ice', name: 'Ice', isNew: true },
    { id: 'rose', name: 'Rose', isNew: true },
    { id: 'amber', name: 'Amber', isNew: true },
    { id: 'meadow', name: 'Meadow', isNew: false },
  ];

  const DEFAULT_SETTINGS = Object.freeze({
    version: 1,
    mode: 'dark',
    style: 'graphite',
    minimizeToTray: false,     // consequential toggles default off
    launchOnStartup: false,
    notifications: true,
    confirmUninstall: true,
    reduceMotion: false,
    downloadDir: '',
    openMode: 'window',        // 'window' (own app window) | 'tab'
    tabStrip: 'top',           // 'top' | 'side' (vertical tabs)
    restoreSession: true,      // reopen tabs/groups on launch
    sleepTabs: true,           // sleep idle tabs to save RAM (never audible)
    sleepMinutes: 30,
    createShortcuts: true,     // OS launcher shortcut per installed app
    personalize: true,         // local-only "Popular for you" ranking
    cacheLimitMB: 250,         // per-app cache cap, auto-trimmed
  });

  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  // Migrate/validate persisted settings; unknown or invalid values fall back
  // to safe defaults so a corrupt file can never break startup.
  function migrateSettings(raw) {
    const s = { ...DEFAULT_SETTINGS };
    if (!isPlainObject(raw)) return s;
    if (MODES.includes(raw.mode)) s.mode = raw.mode;
    if (STYLES.some((st) => st.id === raw.style)) s.style = raw.style;
    for (const k of ['minimizeToTray', 'launchOnStartup', 'notifications', 'confirmUninstall', 'reduceMotion', 'restoreSession', 'sleepTabs', 'createShortcuts', 'personalize']) {
      if (typeof raw[k] === 'boolean') s[k] = raw[k];
    }
    if (typeof raw.downloadDir === 'string') s.downloadDir = raw.downloadDir;
    if (raw.openMode === 'window' || raw.openMode === 'tab') s.openMode = raw.openMode;
    if (raw.tabStrip === 'top' || raw.tabStrip === 'side') s.tabStrip = raw.tabStrip;
    if (Number.isFinite(raw.cacheLimitMB)) s.cacheLimitMB = Math.min(2048, Math.max(50, Math.round(raw.cacheLimitMB)));
    if (Number.isFinite(raw.sleepMinutes)) s.sleepMinutes = Math.min(240, Math.max(1, Math.round(raw.sleepMinutes)));
    s.version = 1;
    return s;
  }

  // Exactly one mode + one style are ever selected: state holds single values,
  // selecting replaces (never adds a second selection).
  function selectMode(settings, mode) {
    if (!MODES.includes(mode)) return settings;
    return { ...settings, mode };
  }
  function selectStyle(settings, styleId) {
    if (!STYLES.some((st) => st.id === styleId)) return settings;
    return { ...settings, style: styleId };
  }
  function resolveScheme(settings, systemDark) {
    if (settings.mode === 'device') return systemDark ? 'dark' : 'light';
    return settings.mode;
  }

  // ---- custom app URLs -------------------------------------------------
  function normalizeCustomUrl(input) {
    if (typeof input !== 'string') return { ok: false, error: 'Enter a website address.' };
    let text = input.trim();
    if (!text) return { ok: false, error: 'Enter a website address.' };
    if (/\s/.test(text)) return { ok: false, error: 'That address has spaces in it.' };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
    let url;
    try { url = new URL(text); } catch { return { ok: false, error: 'That is not a valid website address.' }; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { ok: false, error: 'Only http and https websites can become apps.' };
    }
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') {
      return { ok: false, error: 'That does not look like a website (missing domain).' };
    }
    url.hash = '';
    return { ok: true, url: url.toString(), origin: url.origin, hostname: url.hostname };
  }

  function domainOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
  }
  // Some app subdomains have no favicon of their own (web.whatsapp.com
  // returns a generic globe, mail.google.com a generic "G"), so icon
  // lookups use the domain that actually carries the real icon.
  const ICON_DOMAIN_OVERRIDES = {
    'web.whatsapp.com': 'whatsapp.com',
    'mail.google.com': 'gmail.com',
    'web.telegram.org': 'telegram.org',
    'web.snapchat.com': 'snapchat.com',
    'app.slack.com': 'slack.com',
    'teams.microsoft.com': 'teams.microsoft.com',
    'app.zoom.us': 'zoom.us',
    'chat.deepseek.com': 'deepseek.com',
    'chat.mistral.ai': 'mistral.ai',
    'app.todoist.com': 'todoist.com',
  };
  function iconDomain(url) {
    let host = '';
    try { host = new URL(url).hostname; } catch { return ''; }
    return ICON_DOMAIN_OVERRIDES[host] || host;
  }
  function faviconUrl(url, size) {
    const host = iconDomain(url);
    if (!host) return '';
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size || 128}`;
  }
  function duckduckgoIconUrl(url) {
    const host = iconDomain(url);
    return host ? `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico` : '';
  }
  function originFaviconUrl(url) {
    try { return new URL('/favicon.ico', url).toString(); } catch { return ''; }
  }
  // Ordered real-icon sources for a site. Callers try each in turn and
  // only fall back to a category glyph when every source truly fails.
  function iconCandidates(url) {
    const list = [];
    try { list.push(new URL('/apple-touch-icon.png', url).toString()); } catch { /* ignore */ }
    list.push(faviconUrl(url), duckduckgoIconUrl(url), originFaviconUrl(url));
    return [...new Set(list.filter(Boolean))];
  }
  // Every catalog app ships a bundled 64px copy of its real site icon
  // (assets/catalog-icons/<id>.png, ~260KB for the whole catalog) so
  // Explore renders instantly and offline — never blank squares waiting
  // on ~85 remote favicon requests.
  function bundledCatalogIcon(catalogId) {
    return catalogId ? `../../assets/catalog-icons/${catalogId}.png` : '';
  }
  // Category glyph (SVG path, 24x24 stroke) shown while an icon loads and
  // as the last-resort fallback. Never a letter, never blank.
  const CATEGORY_GLYPHS = {
    'Video': 'M8 5.5v13l11-6.5z',
    'AI': 'M12 3l1.8 5.7L19.5 10l-5.7 1.8L12 17.5l-1.8-5.7L4.5 10l5.7-1.3z',
    'Chat & Social': 'M4 5h16v11H9l-5 4z',
    'Mail & Productivity': 'M3 6h18v12H3z M3 7l9 6 9-6',
    'Music': 'M9 18V6l10-2v11 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M19 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    'News & Reading': 'M5 4h13v16H5z M18 8h2v10a2 2 0 0 1-2 2 M8 8h7 M8 12h7',
    'Shopping & More': 'M4 5h2l2.4 11h9.8L20 8H7 M10 20a1 1 0 1 0 0 .01 M17 20a1 1 0 1 0 0 .01',
  };
  function categoryGlyph(category) {
    return CATEGORY_GLYPHS[category] || 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z';
  }
  function prettyNameFromUrl(url) {
    const host = domainOf(url);
    if (!host) return 'Web App';
    const base = host.split('.')[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  // ---- catalog integrity ------------------------------------------------
  function validateCatalog(catalog) {
    const problems = [];
    const ids = new Set();
    for (const app of catalog.APPS) {
      if (ids.has(app.id)) problems.push(`duplicate id ${app.id}`);
      ids.add(app.id);
      if (!app.name || !app.description) problems.push(`${app.id}: missing name/description`);
      if (!catalog.CATEGORIES.includes(app.category)) problems.push(`${app.id}: unknown category ${app.category}`);
      let u = null;
      try { u = new URL(app.url); } catch { problems.push(`${app.id}: invalid url`); }
      if (u && u.protocol !== 'https:') problems.push(`${app.id}: url must be https`);
    }
    for (const cat of catalog.CATEGORIES) {
      if (!catalog.APPS.some((a) => a.category === cat)) problems.push(`empty category ${cat}`);
    }
    return problems;
  }

  // ---- installed apps ---------------------------------------------------
  function sanitizeInstalled(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      if (!isPlainObject(item)) continue;
      const check = normalizeCustomUrl(item.url || '');
      if (!check.ok || typeof item.instanceId !== 'string' || !item.instanceId) continue;
      out.push({
        instanceId: item.instanceId,
        catalogId: typeof item.catalogId === 'string' ? item.catalogId : null,
        name: (typeof item.name === 'string' && item.name.trim()) ? item.name.trim().slice(0, 60) : prettyNameFromUrl(check.url),
        url: check.url,
        icon: typeof item.icon === 'string' ? item.icon : '',
        pinned: !!item.pinned,
        zoom: clampZoom(typeof item.zoom === 'number' ? item.zoom : 1),
        alwaysOnTop: !!item.alwaysOnTop,
        mini: !!item.mini,
        notifications: item.notifications !== false,
        autoOpen: !!item.autoOpen,
        openMode: item.openMode === 'tab' || item.openMode === 'window' ? item.openMode : null,
        bounds: isPlainObject(item.bounds) ? item.bounds : null,
        shortcutPath: typeof item.shortcutPath === 'string' ? item.shortcutPath : '',
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      });
    }
    return out;
  }
  function clampZoom(z) {
    if (!Number.isFinite(z)) return 1;
    return Math.min(2.5, Math.max(0.4, Math.round(z * 100) / 100));
  }
  // Each installed instance gets its own persistent, isolated session.
  function partitionFor(instanceId) {
    return 'persist:appcrate-' + String(instanceId).replace(/[^a-zA-Z0-9-]/g, '');
  }

  // Badge counts many chat/mail sites put in the page title, e.g. "(3) Inbox".
  function parseBadgeCount(title) {
    if (typeof title !== 'string') return 0;
    const m = title.match(/^\((\d{1,4})\)/) || title.match(/\((\d{1,4})\)\s*[-|·]/);
    return m ? parseInt(m[1], 10) : 0;
  }

  // ---- updates ----------------------------------------------------------
  function compareVersions(a, b) {
    const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }
  // Pick the installer asset for this platform/arch from a GitHub release.
  // Returns null when nothing matches (honest fallback, never a wrong file).
  function selectUpdateAsset(assets, platform, arch) {
    if (!Array.isArray(assets)) return null;
    const names = assets.filter((a) => a && typeof a.name === 'string' && a.browser_download_url);
    const find = (re) => names.find((a) => re.test(a.name)) || null;
    if (platform === 'win32') {
      // Windows is x64 only: Electron 44+ ships no win32-ia32 build, so a
      // 32-bit (ia32) or arm64 install honestly gets no update asset.
      if (arch === 'x64') return find(/x64.*Setup\.exe$/i);
      return null;
    }
    if (platform === 'darwin') {
      if (arch === 'arm64') return find(/arm64.*\.dmg$/i);
      if (arch === 'x64') return find(/(x64|intel).*\.dmg$/i);
      return null;
    }
    if (platform === 'linux') {
      if (arch === 'x64') return find(/x86_64.*\.AppImage$/i);
      if (arch === 'arm64') return find(/arm64.*\.AppImage$/i);
      return null;
    }
    return null;
  }

  // ---- install state machine ("Download this app") ----------------------
  // not-installed -> downloading -> installing -> installed
  //                     \-> failed --retry--> downloading
  // installed -> uninstalling -> not-installed
  const INSTALL_STATES = ['not-installed', 'downloading', 'installing', 'installed', 'failed', 'uninstalling'];
  function installTransition(state, event) {
    const table = {
      'not-installed': { download: 'downloading' },
      downloading: { downloaded: 'installing', fail: 'failed' },
      installing: { done: 'installed', fail: 'failed' },
      installed: { uninstall: 'uninstalling' },
      failed: { retry: 'downloading', reset: 'not-installed' },
      uninstalling: { done: 'not-installed', fail: 'installed' },
    };
    return (table[state] && table[state][event]) || state;
  }
  function canDownload(state) { return state === 'not-installed' || state === 'failed'; }

  // ---- OS shortcut file contents (pure, testable) -----------------------
  function linuxDesktopEntry({ name, exec, instanceId, iconPath }) {
    const esc = (v) => String(v).replace(/"/g, '\\"');
    return [
      '[Desktop Entry]', 'Type=Application', `Name=${name}`,
      `Comment=${name} — web app in Appcrate`,
      `Exec="${esc(exec)}" --app=${instanceId}`,
      iconPath ? `Icon=${iconPath}` : 'Icon=appcrate',
      'Terminal=false', 'Categories=Network;', 'StartupWMClass=Appcrate', '',
    ].join('\n');
  }
  function macInfoPlist({ name, bundleId }) {
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>${esc(name)}</string>
<key>CFBundleDisplayName</key><string>${esc(name)}</string>
<key>CFBundleIdentifier</key><string>${esc(bundleId)}</string>
<key>CFBundleVersion</key><string>1.0.1</string>
<key>CFBundleExecutable</key><string>launch</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
`;
  }
  function parseAppArg(argv) {
    if (!Array.isArray(argv)) return null;
    const hit = argv.find((a) => typeof a === 'string' && a.startsWith('--app='));
    return hit ? hit.slice('--app='.length) || null : null;
  }

  // ---- local personalization ("Popular for you") ------------------------
  // Stored only on this PC. Scores what THIS user installs, opens, searches.
  function emptyUsage() { return { apps: {}, categories: {}, totalEvents: 0 }; }
  function sanitizeUsage(raw) {
    const usage = emptyUsage();
    if (!isPlainObject(raw)) return usage;
    if (isPlainObject(raw.apps)) {
      for (const [id, v] of Object.entries(raw.apps)) {
        if (isPlainObject(v)) {
          usage.apps[id] = {
            installs: Number(v.installs) || 0, opens: Number(v.opens) || 0,
            searches: Number(v.searches) || 0, lastUsed: Number(v.lastUsed) || 0,
          };
        }
      }
    }
    if (isPlainObject(raw.categories)) {
      for (const [cat, v] of Object.entries(raw.categories)) {
        if (Number.isFinite(v)) usage.categories[cat] = v;
      }
    }
    usage.totalEvents = Number(raw.totalEvents) || 0;
    return usage;
  }
  const USAGE_WEIGHTS = { install: 5, open: 3, search: 1 };
  function recordUsage(usage, event) {
    const next = sanitizeUsage(usage);
    const weight = USAGE_WEIGHTS[event.type] || 0;
    if (!weight) return next;
    if (event.catalogId) {
      const rec = next.apps[event.catalogId] || { installs: 0, opens: 0, searches: 0, lastUsed: 0 };
      if (event.type === 'install') rec.installs++;
      if (event.type === 'open') rec.opens++;
      if (event.type === 'search') rec.searches++;
      rec.lastUsed = event.at || Date.now();
      next.apps[event.catalogId] = rec;
    }
    if (event.category) next.categories[event.category] = (next.categories[event.category] || 0) + weight;
    next.totalEvents++;
    return next;
  }
  // Rank catalog apps for this user: category affinity + their own app
  // activity + general popularity as tiebreak. Installed apps are excluded
  // (they live in My Apps). No history -> honest fallback to Most popular.
  function popularForYou(catalog, usage, installedCatalogIds, limit = 8) {
    const installed = new Set(installedCatalogIds || []);
    const clean = sanitizeUsage(usage);
    const hasHistory = clean.totalEvents > 0;
    const scored = catalog.APPS
      .filter((a) => !installed.has(a.id))
      .map((a) => {
        const rec = clean.apps[a.id] || { installs: 0, opens: 0, searches: 0 };
        const ownScore = rec.installs * 5 + rec.opens * 3 + rec.searches * 2;
        const categoryScore = (clean.categories[a.category] || 0) * 1.5;
        const rankIdx = catalog.POPULAR.indexOf(a.id);
        const popularityScore = Math.max(0, 100 - (rankIdx >= 0 ? rankIdx + 1 : catalog.POPULAR.length + 1));
        return { id: a.id, score: ownScore * 10 + categoryScore * 10 + popularityScore };
      })
      .sort((a, b) => b.score - a.score);
    return { personalized: hasHistory, ids: scored.slice(0, limit).map((x) => x.id) };
  }
  // Search the whole catalog; caller offers custom-add when nothing matches.
  function searchCatalog(catalog, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return catalog.APPS.slice();
    return catalog.APPS.filter((a) =>
      a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
      || a.description.toLowerCase().includes(q) || a.url.toLowerCase().includes(q));
  }


  // ---- transient surfaces: keep menus/previews/dialogs inside window --
  // Pure geometry so renderer, main and tests agree. A surface is clamped
  // to the viewport with a margin; if it would overflow the bottom it
  // flips above the anchor when that fits better.
  function clampSurface(x, y, width, height, viewportW, viewportH, margin = 8) {
    const w = Math.min(width, Math.max(0, viewportW - margin * 2));
    const h = Math.min(height, Math.max(0, viewportH - margin * 2));
    let left = Math.round(Math.min(Math.max(x, margin), Math.max(margin, viewportW - w - margin)));
    let top = Math.round(Math.min(Math.max(y, margin), Math.max(margin, viewportH - h - margin)));
    return { left, top, width: w, height: h };
  }
  function previewPosition(anchor, width, height, viewportW, viewportH, side = false) {
    // Below a top tab, right of a side tab; always fully on screen.
    const x = side ? anchor.right + 10 : anchor.left + anchor.width / 2 - width / 2;
    const y = side ? anchor.top : anchor.bottom + 10;
    return clampSurface(x, y, width, height, viewportW, viewportH, 8);
  }
  // Freeze-frame refcount: several transient surfaces (settings over a
  // menu, palette over preview...) share one freeze of the native views;
  // views only come back when the last surface closes.
  function createSurfaceStack() {
    const owners = new Set();
    return {
      acquire(owner) { const was = owners.size; owners.add(owner); return was === 0; },
      release(owner) { owners.delete(owner); return owners.size === 0; },
      clear() { const had = owners.size > 0; owners.clear(); return had; },
      get size() { return owners.size; },
      has(owner) { return owners.has(owner); },
    };
  }

  // ---- history ---------------------------------------------------------
  // Entries carry the app instance they belong to so reopening restores
  // the right isolated login. Title updates patch the matching entry
  // (navigation fires before the real page title arrives).
  function recordHistoryEntry(history, entry, cap = 500) {
    if (!entry || !/^https?:\/\//.test(entry.url || '')) return Array.isArray(history) ? history : [];
    const clean = {
      url: entry.url,
      title: (entry.title || entry.url).slice(0, 300),
      at: entry.at || Date.now(),
      instanceId: entry.instanceId || null,
      appName: entry.appName || '',
      favicon: entry.favicon || '',
    };
    const rest = (Array.isArray(history) ? history : []).filter((h) => h && h.url !== clean.url);
    return [clean, ...rest].slice(0, cap);
  }
  function updateHistoryTitle(history, url, title, favicon) {
    if (!Array.isArray(history) || !title) return history;
    return history.map((h) => (h.url === url
      ? { ...h, title: String(title).slice(0, 300), favicon: favicon || h.favicon || '' }
      : h));
  }
  function searchHistory(history, query, limit = 30) {
    const q = String(query || '').trim().toLowerCase();
    return (Array.isArray(history) ? history : [])
      .filter((h) => h && /^https?:\/\//.test(h.url)
        && (!q || (h.title || '').toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
          || (h.appName || '').toLowerCase().includes(q)))
      .slice(0, limit);
  }
  // Palette matching: every word must hit title/url/app/category, so
  // "you tube" and "gmail mail" both make sense.
  function paletteMatches(query, fields) {
    const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = fields.filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  }
  // A thumbnail is only honest for the exact URL it was captured on.
  function thumbnailIsFresh(tab) {
    return !!(tab && tab.thumbnail && tab.thumbnailUrl && tab.thumbnailUrl === tab.url);
  }

  return {
    clampSurface, previewPosition, createSurfaceStack, recordHistoryEntry,
    updateHistoryTitle, searchHistory, paletteMatches, thumbnailIsFresh,
    MODES, STYLES, emptyUsage, sanitizeUsage, recordUsage, popularForYou, searchCatalog, INSTALL_STATES, installTransition, canDownload,
    linuxDesktopEntry, macInfoPlist, parseAppArg, DEFAULT_SETTINGS, migrateSettings, selectMode, selectStyle,
    resolveScheme, normalizeCustomUrl, domainOf, faviconUrl, originFaviconUrl,
    iconDomain, duckduckgoIconUrl, iconCandidates, bundledCatalogIcon, categoryGlyph,
    prettyNameFromUrl, validateCatalog, sanitizeInstalled, clampZoom,
    partitionFor, parseBadgeCount, compareVersions, selectUpdateAsset,
  };
});
