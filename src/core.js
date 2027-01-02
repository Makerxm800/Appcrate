// Pure, testable logic shared by main process, renderer and tests.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AppcrateCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MODES = ['dark', 'light', 'device'];
  // One unseparated "Style · Optional" list. "Default" is first and is the
  // default: real neutral Dark / real neutral Light with NO style tint.
  // Graphite (and every other tint) applies only when the user picks it.
  // Every style works in Dark and Light; `isNew` styles carry "NEW".
  const STYLES = [
    { id: 'default', name: 'Default', isNew: false },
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
    version: 2,
    mode: 'dark',
    style: 'default',
    styleChosen: false, // true only after the user explicitly picks a style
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
    autoUpdateCheck: true,     // check GitHub for a new Appcrate on launch
    updateCheckHours: 24,      // 6 | 24 | 168 between automatic checks
    updateLastCheck: 0,        // epoch ms of the last update check
    dismissedUpdateVersion: '',// version already toasted (badge stays)
  });

  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  // Migrate/validate persisted settings; unknown or invalid values fall back
  // to safe defaults so a corrupt file can never break startup.
  function migrateSettings(raw) {
    const s = { ...DEFAULT_SETTINGS };
    if (!isPlainObject(raw)) return s;
    if (MODES.includes(raw.mode)) s.mode = raw.mode;
    if (typeof raw.styleChosen === 'boolean') s.styleChosen = raw.styleChosen;
    if (STYLES.some((st) => st.id === raw.style)) {
      s.style = raw.style;
      // Graphite used to be the forced default, so a saved 'graphite'
      // with no evidence the user picked it (pre-v2 settings, or no
      // styleChosen flag) was never a choice: migrate it to Default.
      // An explicit pick records styleChosen and is kept as-is.
      if (raw.style === 'graphite' && raw.styleChosen !== true) {
        s.style = 'default';
        s.styleChosen = false;
      }
    }
    for (const k of ['minimizeToTray', 'launchOnStartup', 'notifications', 'confirmUninstall', 'reduceMotion', 'restoreSession', 'sleepTabs', 'createShortcuts', 'personalize', 'autoUpdateCheck']) {
      if (typeof raw[k] === 'boolean') s[k] = raw[k];
    }
    if (typeof raw.downloadDir === 'string') s.downloadDir = raw.downloadDir;
    if (raw.openMode === 'window' || raw.openMode === 'tab') s.openMode = raw.openMode;
    if (raw.tabStrip === 'top' || raw.tabStrip === 'side') s.tabStrip = raw.tabStrip;
    if (Number.isFinite(raw.cacheLimitMB)) s.cacheLimitMB = Math.min(2048, Math.max(50, Math.round(raw.cacheLimitMB)));
    if (Number.isFinite(raw.sleepMinutes)) s.sleepMinutes = Math.min(240, Math.max(1, Math.round(raw.sleepMinutes)));
    if ([6, 24, 168].includes(raw.updateCheckHours)) s.updateCheckHours = raw.updateCheckHours;
    if (Number.isFinite(raw.updateLastCheck) && raw.updateLastCheck >= 0) s.updateLastCheck = raw.updateLastCheck;
    if (typeof raw.dismissedUpdateVersion === 'string') s.dismissedUpdateVersion = raw.dismissedUpdateVersion.slice(0, 32);
    s.version = 2;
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
    return { ...settings, style: styleId, styleChosen: true };
  }
  function resolveScheme(settings, systemDark) {
    if (settings.mode === 'device') return systemDark ? 'dark' : 'light';
    return settings.mode;
  }
  // Window frame + page background per scheme/style. These MUST equal the
  // --frame / --bg tokens in styles.css (a test enforces it): the native
  // frame, Windows caption overlay and web-view background paint from here,
  // the chrome DOM paints from CSS, and any drift shows as a mismatched
  // band around a Light or Dark window.
  const THEME_FRAME = {
    dark: { default: '#161616', graphite: '#1e2026', crimson: '#27191d', ocean: '#13222b', violet: '#1f1e2d', sunset: '#281e1b', forest: '#152520', ice: '#16242b', rose: '#271c26', amber: '#282317', meadow: '#1f2619' },
    light: { default: '#e9e9e9', graphite: '#dbdee2', crimson: '#e8dadc', ocean: '#d5e1e9', violet: '#dfdbef', sunset: '#e9dedb', forest: '#d6e1df', ice: '#d4e2eb', rose: '#e8d9e4', amber: '#e4ddda', meadow: '#dbe1db' },
  };
  const THEME_BG = {
    dark: { default: '#111111', graphite: '#1c1f24', crimson: '#23191e', ocean: '#152027', violet: '#1d1d29', sunset: '#231d1c', forest: '#162220', ice: '#172227', rose: '#231c24', amber: '#23211a', meadow: '#1d231b' },
    light: { default: '#f5f5f5', graphite: '#eceef1', crimson: '#f4eced', ocean: '#e9f0f4', violet: '#efedf7', sunset: '#f4eeec', forest: '#eaf0ef', ice: '#e9f0f6', rose: '#f4ecf2', amber: '#f2eeec', meadow: '#edf0ec' },
  };
  // Black or white text, whichever actually contrasts on a solid color
  // (group chips, bright accents): white on gold/green was unreadable.
  function readableTextOn(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return '#ffffff';
    const n = parseInt(m[1], 16);
    const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(n >> 16 & 255) + 0.7152 * lin(n >> 8 & 255) + 0.0722 * lin(n & 255);
    const onWhite = 1.05 / (L + 0.05);
    const onDark = (L + 0.05) / 0.058; // #14161a luminance ~= 0.008
    return onDark >= onWhite ? '#14161a' : '#ffffff';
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
  // Icon truth (v1.0.2 icon audit): favicon SERVICES lie for some sites.
  // Google's s2 service and DuckDuckGo both return the generic Google
  // "G" for Gmail (mail.google.com / gmail.com), Google Docs and Google
  // Calendar — that generic G is the "missing Gmail icon" Haidar saw.
  // The real Gmail M lives at mail.google.com/favicon.ico and in our
  // bundled catalog icon. So: known catalog sites ALWAYS use their
  // bundled real icon, on every surface, and generic-service sources
  // are never offered for hosts known to return a generic mark.
  const ICON_DOMAIN_OVERRIDES = {
    'gmail.com': 'mail.google.com',
    'googlemail.com': 'mail.google.com',
    'web.whatsapp.com': 'whatsapp.com',
    'web.telegram.org': 'telegram.org',
    'web.snapchat.com': 'snapchat.com',
    'app.slack.com': 'slack.com',
    'app.zoom.us': 'zoom.us',
    'chat.deepseek.com': 'deepseek.com',
    'chat.mistral.ai': 'mistral.ai',
    'app.todoist.com': 'todoist.com',
  };
  // Exact host -> bundled catalog icon id. Any URL on these hosts shows
  // that site's real bundled icon (Gmail M, Drive triangle, Docs page,
  // Calendar 31, Maps pin, Translate, Meet, Gemini sparkle, YouTube…),
  // never a fetched generic substitute.
  const BUNDLED_ICON_HOSTS = {
    'mail.google.com': 'gmail', 'gmail.com': 'gmail', 'googlemail.com': 'gmail',
    'drive.google.com': 'google-drive', 'docs.google.com': 'google-docs',
    'calendar.google.com': 'google-calendar', 'maps.google.com': 'google-maps',
    'translate.google.com': 'google-translate', 'meet.google.com': 'google-meet',
    'gemini.google.com': 'gemini', 'www.youtube.com': 'youtube',
    'youtube.com': 'youtube', 'm.youtube.com': 'youtube', 'youtu.be': 'youtube',
    'music.youtube.com': 'youtube-music',
    'web.whatsapp.com': 'whatsapp', 'whatsapp.com': 'whatsapp',
    'web.telegram.org': 'telegram', 'telegram.org': 'telegram',
  };
  function bundledIconIdForUrl(url) {
    try { return BUNDLED_ICON_HOSTS[new URL(url).hostname] || null; } catch { return null; }
  }
  // Hosts where a favicon service returns a generic mark (Google "G",
  // globe) instead of the site's own icon. Verified by fetching each
  // source and looking at it (2027-01-01): s2+DDG generic for Gmail,
  // Docs, Calendar; DDG generic for Drive/Photos; origin generic for
  // Maps. Those sources are excluded; the site's own icon or the
  // bundled catalog icon is used instead.
  const GENERIC_S2_HOSTS = new Set(['mail.google.com', 'gmail.com', 'googlemail.com',
    'docs.google.com', 'calendar.google.com', 'web.whatsapp.com', 'whatsapp.com']);
  const GENERIC_DDG_HOSTS = new Set(['mail.google.com', 'gmail.com', 'googlemail.com',
    'docs.google.com', 'calendar.google.com', 'drive.google.com',
    'photos.google.com', 'web.whatsapp.com', 'whatsapp.com']);
  const GENERIC_ORIGIN_HOSTS = new Set(['maps.google.com']);
  function iconDomain(url) {
    let host = '';
    try { host = new URL(url).hostname; } catch { return ''; }
    return ICON_DOMAIN_OVERRIDES[host] || host;
  }
  function faviconUrl(url, size) {
    const bundled = bundledIconIdForUrl(url);
    if (bundled) return bundledCatalogIcon(bundled);
    let host = '';
    try { host = new URL(url).hostname; } catch { return ''; }
    if (!host) return '';
    if (GENERIC_S2_HOSTS.has(host)) return originFaviconUrl(url);
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(iconDomain(url))}&sz=${size || 128}`;
  }
  function duckduckgoIconUrl(url) {
    let host = '';
    try { host = new URL(url).hostname; } catch { return ''; }
    if (!host || GENERIC_DDG_HOSTS.has(host) || host.endsWith('.google.com')) return '';
    return `https://icons.duckduckgo.com/ip3/${encodeURIComponent(iconDomain(url))}.ico`;
  }
  function originFaviconUrl(url) {
    try {
      if (GENERIC_ORIGIN_HOSTS.has(new URL(url).hostname)) return '';
      return new URL('/favicon.ico', url).toString();
    } catch { return ''; }
  }
  // Ordered real-icon sources for a custom site: the site's OWN icons
  // first (origin favicon, apple-touch), favicon services last — and
  // never a source known to return a generic mark for that host.
  // Each entry carries a priority so a big generic service icon can
  // never beat a smaller real site icon just by being larger.
  function iconCandidates(url) {
    if (bundledIconIdForUrl(url)) return []; // bundled real icon wins, no fetch
    const list = [];
    const origin = originFaviconUrl(url);
    if (origin) list.push({ url: origin, priority: 3 });
    try { list.push({ url: new URL('/apple-touch-icon.png', url).toString(), priority: 3 }); } catch { /* ignore */ }
    let host = '';
    try { host = new URL(url).hostname; } catch { /* ignore */ }
    if (host && !GENERIC_S2_HOSTS.has(host)) {
      list.push({ url: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(iconDomain(url))}&sz=128`, priority: 1 });
    }
    const ddg = duckduckgoIconUrl(url);
    if (ddg) list.push({ url: ddg, priority: 0 });
    const seen = new Set();
    return list.filter((c) => c.url && !seen.has(c.url) && seen.add(c.url));
  }
  // Pick the winning fetched icon: highest priority tier that produced
  // a usable icon (>=32px, or any size if nothing bigger), largest in
  // that tier. A 128px generic service icon never beats the site's own
  // 64px real icon.
  function pickIconCandidate(found) {
    const usable = (found || []).filter((f) => f && f.size > 0);
    if (!usable.length) return null;
    const tiers = [...new Set(usable.map((f) => f.priority || 0))].sort((a, b) => b - a);
    for (const tier of tiers) {
      const inTier = usable.filter((f) => (f.priority || 0) === tier)
        .sort((a, b) => b.size - a.size);
      if (inTier[0].size >= 32 || tier === tiers[tiers.length - 1]) return inTier[0];
    }
    return usable.sort((a, b) => b.size - a.size)[0];
  }
  // The icon to show for any URL on any surface (tab, palette, history,
  // new tab, My Apps): bundled real icon for known sites, else a stored
  // icon unless it is a known-generic service URL, else the best
  // remote source. Never empty for a real URL.
  function faviconForUrl(url, stored) {
    const bundled = bundledIconIdForUrl(url);
    if (bundled) return bundledCatalogIcon(bundled);
    if (stored && !/google\.com\/s2\/favicons/.test(stored)
      && !/icons\.duckduckgo\.com/.test(stored)) return stored;
    return faviconUrl(url) || stored || '';
  }
  // A page-declared favicon may replace a tab's icon only when it really
  // belongs to that page's host and the site has no bundled icon.
  // Sign-in pages (accounts.google.com generic G) must never overwrite
  // the Gmail M / app icon.
  function acceptPageFavicon(tabUrl, favicon) {
    if (!favicon || bundledIconIdForUrl(tabUrl)) return false;
    try {
      const pageHost = new URL(tabUrl).hostname;
      const favHost = new URL(favicon, tabUrl).hostname;
      return favHost === pageHost || favHost.endsWith('.' + pageHost)
        || pageHost.endsWith('.' + favHost);
    } catch { return false; }
  }
  // Every catalog app ships a bundled 64px copy of its real site icon
  // (assets/catalog-icons/<id>.png, ~260KB for the whole catalog) so
  // Explore renders instantly and offline — never blank squares waiting
  // on remote favicon requests.
  function bundledCatalogIcon(catalogId) {
    return catalogId ? `../../assets/catalog-icons/${catalogId}.png` : '';
  }
  // Category glyph (SVG path, 24x24 stroke) shown while an icon loads and
  // as the last-resort fallback. Never a letter, never blank, never a
  // generic globe/white page: unknown categories get the Appcrate crate.
  const APPCRATE_GLYPH = 'M4 9.5h16V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v4H3z M9.5 13h5';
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
    return CATEGORY_GLYPHS[category] || APPCRATE_GLYPH;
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
        temporary: !!item.temporary,
        permissions: isPlainObject(item.permissions) ? item.permissions : {},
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
  function selectUpdateAsset(assets, platform, arch, installType) {
    if (!Array.isArray(assets)) return null;
    const names = assets.filter((a) => a && typeof a.name === 'string' && a.browser_download_url);
    const find = (re) => names.find((a) => re.test(a.name)) || null;
    if (platform === 'win32') {
      // Windows is x64 only, and a portable copy is never silently
      // converted into an installed one.
      if (arch === 'x64' && installType !== 'portable' && installType !== 'dev') return find(/-x64-Setup\.exe$/i);
      return null;
    }
    if (platform === 'darwin') {
      if (arch === 'arm64') return find(/-arm64\.dmg$/i);
      if (arch === 'x64') return find(/-(x64|intel)\.dmg$/i);
      return null;
    }
    if (platform === 'linux') {
      if (arch !== 'x64') return null;
      // Match how this copy was installed: .deb gets the .deb,
      // AppImage gets the AppImage, portable/dev gets neither.
      if (installType === 'deb') return find(/-(amd64|x86_64)\.deb$/i);
      if (installType === 'appimage' || !installType) return find(/-x86_64\.AppImage$/i);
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
<key>CFBundleVersion</key><string>1.0.3</string>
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


  // ---- v1.0.2: open routing (exactly one app, exactly once) -----------
  // Clicking Open/Show/Tab/Window or a desktop shortcut must focus the
  // app if it is already open — in whatever window/tab it lives — and
  // never spawn a second copy, Explore, or another app. Only explicit
  // "new tab" actions (Ctrl/middle-click a link, duplicate, +, paste a
  // link) pass forceNew.
  function planOpenApp({ tabs, instanceId, mode, fromWinId, mainWinId, forceNew }) {
    const mine = (tabs || []).filter((t) => t && t.instanceId === instanceId);
    if (mine.length) {
      const best = mine.slice().sort((a, b) =>
        ((b.lastActiveAt || 0) - (a.lastActiveAt || 0)))[0];
      if (!forceNew) return { action: 'focus', tabId: best.id, winId: best.winId };
      // Explicit new tab (pasted link) in an already-open app: a tab in
      // THAT app's window, after its current tab — never a new window.
      if (mode === 'tab') return { action: 'new-tab', winId: best.winId, insertAfterId: best.id };
    }
    if (mode === 'tab') return { action: 'new-tab', winId: fromWinId || mainWinId || null };
    return { action: 'new-window' };
  }
  // Boot routing: launched from an app shortcut (--app=<id>) means ONLY
  // that app opens — no Explore window in front, no restored session
  // resurrecting YouTube/whatever was open last time, no auto-open pile.
  // A plain launch restores the session as before.
  function planBoot({ appArgInstanceId, restoreSession, autoOpenIds }) {
    if (appArgInstanceId) {
      return { createMain: false, restore: false, autoOpen: [], openInstanceId: appArgInstanceId };
    }
    return {
      createMain: true, restore: !!restoreSession,
      autoOpen: Array.isArray(autoOpenIds) ? autoOpenIds.slice() : [], openInstanceId: null,
    };
  }

  // ---- v1.0.2: site names that make sense ------------------------------
  // "Muse — Your Personal AI Agent for ..." / "Suno | AI Music Generator"
  // are page titles, not app names. Keep the name part before the tagline.
  function cleanSiteName(title, url) {
    let name = String(title || '').replace(/\s+/g, ' ').trim();
    if (name.length > 20) {
      const parts = name.split(/\s+[—–|·:]\s+|\s+-\s+/).map((x) => x.trim()).filter(Boolean);
      if (parts.length > 1 && parts[0].length >= 2 && parts[0].length <= 32) name = parts[0];
    }
    if (!name || name.length > 40) {
      const pretty = prettyNameFromUrl(url || '');
      if (!name) name = pretty;
      else if (name.length > 40) name = name.slice(0, 40).trim();
    }
    return name;
  }

  // ---- v1.0.2: paste a link, open the link ----------------------------
  function parsePastedLink(text) {
    if (typeof text !== 'string') return { ok: false };
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 4096) return { ok: false };
    // A link inside a sentence ("watch this https://…") still counts.
    const inText = trimmed.match(/https?:\/\/[^\s<>"']+/i);
    const candidate = inText ? inText[0].replace(/[).,!?]+$/, '')
      : (/^[^\s]+\.[a-z]{2,}([/?#][^\s]*)?$/i.test(trimmed) ? trimmed : null);
    if (!candidate) return { ok: false };
    const check = normalizeCustomUrl(candidate);
    if (!check.ok) return { ok: false };
    // normalizeCustomUrl drops the hash; a pasted link keeps its path,
    // query AND hash (video timestamps etc.) exactly as pasted.
    let url = check.url;
    try { const u = new URL(candidate.includes('://') ? candidate : 'https://' + candidate); url = u.toString(); } catch { /* keep normalized */ }
    return { ok: true, url, hostname: domainOf(url) };
  }
  // Host aliases: a youtu.be / m.youtube.com link belongs to the YouTube
  // app; music.youtube.com belongs to YouTube Music when that is
  // installed, otherwise YouTube. Exact host always beats a parent.
  const HOST_ALIASES = {
    'youtu.be': 'youtube.com', 'm.youtube.com': 'youtube.com',
    'music.youtube.com': 'youtube.com', 'www.youtube-nocookie.com': 'youtube.com',
    'm.facebook.com': 'facebook.com', 'mobile.twitter.com': 'x.com', 'twitter.com': 'x.com',
    'old.reddit.com': 'reddit.com', 'm.twitch.tv': 'twitch.tv',
    'open.spotify.com': 'spotify.com', 'play.spotify.com': 'spotify.com',
    'gmail.com': 'mail.google.com', 'googlemail.com': 'mail.google.com',
  };
  function hostScore(linkHost, appHost) {
    if (!linkHost || !appHost) return 0;
    const l = linkHost.replace(/^www\./, ''); const a = appHost.replace(/^www\./, '');
    if (l === a) return 100;
    if (HOST_ALIASES[l] && HOST_ALIASES[l] === a) return 80;
    if (l.endsWith('.' + a)) return 60;          // sub.domain -> domain app
    if (a.endsWith('.' + l)) return 40;          // domain link -> sub app
    const la = HOST_ALIASES[l]; const aa = HOST_ALIASES[a];
    if (la && aa && la === aa) return 70;
    if (la && la.endsWith('.' + a)) return 50;
    return 0;
  }
  function matchInstalledForUrl(installed, url) {
    const host = domainOf(url);
    let best = null; let bestScore = 0;
    for (const inst of installed || []) {
      if (inst.temporary) continue;
      const score = hostScore(host, domainOf(inst.url));
      if (score > bestScore) { bestScore = score; best = inst; }
    }
    return bestScore > 0 ? best : null;
  }
  function matchCatalogForUrl(catalog, url) {
    const host = domainOf(url);
    let best = null; let bestScore = 0;
    for (const entry of (catalog && catalog.APPS) || []) {
      const score = hostScore(host, domainOf(entry.url));
      if (score > bestScore) { bestScore = score; best = entry; }
    }
    return bestScore > 0 ? best : null;
  }

  // ---- v1.0.2: real shortcut icons (.ico / .icns containers) ----------
  // Windows .lnk IconLocation must point at a .ico (or exe/dll). Pointing
  // it at a .png is silently ignored and Explorer shows the blank white
  // document icon — Haidar's screenshot. An .ico is a tiny container of
  // PNGs (Vista+), one per size; build it from real resized PNGs.
  function buildIco(entries) {
    const list = (entries || []).filter((e) => e && e.png && e.png.length && e.size > 0)
      .sort((a, b) => a.size - b.size);
    if (!list.length) return null;
    const header = 6 + list.length * 16;
    let offset = header;
    const parts = [];
    const head = Buffer.alloc(header);
    head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4);
    list.forEach((e, i) => {
      const at = 6 + i * 16;
      head[at] = e.size >= 256 ? 0 : e.size;       // 0 means 256
      head[at + 1] = e.size >= 256 ? 0 : e.size;
      head[at + 2] = 0; head[at + 3] = 0;
      head.writeUInt16LE(1, at + 4);               // planes
      head.writeUInt16LE(32, at + 6);              // bits per pixel
      head.writeUInt32LE(e.png.length, at + 8);
      head.writeUInt32LE(offset, at + 12);
      offset += e.png.length;
      parts.push(Buffer.from(e.png));
    });
    return Buffer.concat([head, ...parts]);
  }
  function icoSizes(buf) {
    if (!buf || buf.length < 6 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return [];
    const count = buf.readUInt16LE(4); const sizes = [];
    for (let i = 0; i < count; i++) {
      const at = 6 + i * 16;
      if (at + 16 > buf.length) break;
      sizes.push(buf[at] === 0 ? 256 : buf[at]);
    }
    return sizes;
  }
  // macOS bundle icon: .icns container of PNGs (icon.png alone is ignored
  // by Finder, same blank-icon bug as Windows).
  const ICNS_TYPES = { 16: 'icp4', 32: 'icp5', 64: 'icp6', 128: 'ic07', 256: 'ic08', 512: 'ic09', 1024: 'ic10' };
  function buildIcns(entries) {
    const list = (entries || []).filter((e) => e && e.png && e.png.length && ICNS_TYPES[e.size]);
    if (!list.length) return null;
    const total = 8 + list.reduce((n, e) => n + 8 + e.png.length, 0);
    const head = Buffer.alloc(8);
    head.write('icns', 0, 'ascii'); head.writeUInt32BE(total, 4);
    const parts = [head];
    for (const e of list) {
      const h = Buffer.alloc(8);
      h.write(ICNS_TYPES[e.size], 0, 'ascii'); h.writeUInt32BE(8 + e.png.length, 4);
      parts.push(h, Buffer.from(e.png));
    }
    return Buffer.concat(parts);
  }

  // ---- v1.0.2: sites work as themselves -------------------------------
  // A real Chrome user-agent for this platform/Chromium major. Stripping
  // "Electron" tokens left a UA Google still treats as an embedded
  // browser ("this browser may not be secure" on sign-in).
  function chromeUserAgent(platform, chromeMajor) {
    const major = String(chromeMajor || '131').replace(/\D/g, '') || '131';
    const os = platform === 'win32' ? 'Windows NT 10.0; Win64; x64'
      : platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7'
        : 'X11; Linux x86_64';
    return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
  }
  // Sign-in / OAuth popups must stay real popups (same session, opener
  // intact) or Google/Apple/Microsoft login never completes. Everything
  // else a site tries to open becomes an Appcrate tab — never the
  // external browser, never lost.
  const AUTH_HOSTS = [
    'accounts.google.com', 'accounts.youtube.com', 'login.microsoftonline.com',
    'login.live.com', 'appleid.apple.com', 'www.facebook.com', 'discord.com',
    'github.com', 'auth.openai.com', 'claude.ai', 'login.yahoo.com',
  ];
  function isAuthPopupUrl(url) {
    try {
      const u = new URL(url);
      if (AUTH_HOSTS.includes(u.hostname)
        && /(oauth|login|signin|sign-in|auth|dialog|checkpoint)/i.test(u.pathname + u.search)) return true;
      return /(^|\.)accounts\./.test(u.hostname)
        || /\/(oauth2?|openid|auth)(\/|$)/i.test(u.pathname);
    } catch { return false; }
  }
  function windowOpenDecision({ url, disposition }) {
    if (!/^https?:\/\//.test(url || '')) return 'external';
    if (isAuthPopupUrl(url)) return 'popup';
    if (disposition === 'background-tab') return 'background-tab';
    // foreground-tab (Ctrl/middle-click, target=_blank), new-window
    // (window.open) and default all become a tab in the same app window.
    return 'tab';
  }
  // Permissions that make sense per app: quiet allows for things sites
  // need to be themselves, a remembered prompt for camera/mic/location,
  // notifications follow the user's switches.
  function permissionDecision(permission, settings, inst) {
    const saved = inst && inst.permissions && inst.permissions[permission];
    if (saved === 'allow' || saved === 'deny') return saved;
    switch (permission) {
      case 'notifications':
        return settings && settings.notifications && (!inst || inst.notifications) ? 'allow' : 'deny';
      case 'fullscreen': case 'pointerLock': case 'clipboard-sanitized-write':
      case 'window-management': case 'idle-detection':
        return 'allow';
      case 'media': case 'geolocation': case 'midi': case 'midiSysex':
      case 'clipboard-read': case 'display-capture':
        return 'prompt';
      default:
        return 'deny';
    }
  }

  return {
    planOpenApp, planBoot, cleanSiteName, parsePastedLink, hostScore,
    matchInstalledForUrl, matchCatalogForUrl, buildIco, icoSizes, buildIcns,
    chromeUserAgent, isAuthPopupUrl, windowOpenDecision, permissionDecision,
    clampSurface, previewPosition, createSurfaceStack, recordHistoryEntry,
    updateHistoryTitle, searchHistory, paletteMatches, thumbnailIsFresh,
    MODES, STYLES, emptyUsage, sanitizeUsage, recordUsage, popularForYou, searchCatalog, INSTALL_STATES, installTransition, canDownload,
    linuxDesktopEntry, macInfoPlist, parseAppArg, DEFAULT_SETTINGS, migrateSettings, selectMode, selectStyle,
    THEME_FRAME, THEME_BG, readableTextOn,
    resolveScheme, normalizeCustomUrl, domainOf, faviconUrl, originFaviconUrl,
    iconDomain, duckduckgoIconUrl, iconCandidates, bundledCatalogIcon, categoryGlyph,
    bundledIconIdForUrl, pickIconCandidate, faviconForUrl, acceptPageFavicon, APPCRATE_GLYPH,
    prettyNameFromUrl, validateCatalog, sanitizeInstalled, clampZoom,
    partitionFor, parseBadgeCount, compareVersions, selectUpdateAsset,
  };
});
