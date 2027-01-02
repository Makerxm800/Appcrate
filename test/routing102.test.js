// v1.0.2 regression tests for Haidar's 2027-01-01 PC-test report:
// opens 2 apps / Explore, more tabs of a site, separated sections,
// blank shortcut icons, Google sign-in, paste a link, About wall.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/core');
const tabs = require('../src/tabs');
const catalog = require('../src/catalog');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('open routing: Open/Show/Tab/Window/shortcut focus the one open app', () => {
  const open = [
    { id: 't-yt', instanceId: 'yt', winId: 1, url: 'https://www.youtube.com/watch?v=x', lastActiveAt: 5 },
    { id: 't-muse', instanceId: 'muse', winId: 2, url: 'https://muse.ai/', lastActiveAt: 9 },
  ];
  // The exact bug: Muse already open in its window, Tab/Window/shortcut
  // must focus it — not spawn a copy, not show Explore/YouTube.
  for (const mode of [null, 'tab', 'window']) {
    assert.deepEqual(
      core.planOpenApp({ tabs: open, instanceId: 'muse', mode, fromWinId: 1, mainWinId: 1 }),
      { action: 'focus', tabId: 't-muse', winId: 2 }, 'mode ' + mode);
  }
  // Most recently used tab of that app wins.
  const two = [...open, { id: 't-muse2', instanceId: 'muse', winId: 2, url: 'https://muse.ai/chat', lastActiveAt: 20 }];
  assert.equal(core.planOpenApp({ tabs: two, instanceId: 'muse', mode: 'tab' }).tabId, 't-muse2');
  // Not open yet: tab mode goes to the asking window, window mode new window.
  assert.deepEqual(core.planOpenApp({ tabs: open, instanceId: 'suno', mode: 'tab', fromWinId: 1, mainWinId: 1 }),
    { action: 'new-tab', winId: 1 });
  assert.deepEqual(core.planOpenApp({ tabs: open, instanceId: 'suno', mode: 'window' }),
    { action: 'new-window' });
  // Only explicit new-tab actions force a second tab.
  assert.deepEqual(core.planOpenApp({ tabs: open, instanceId: 'muse', mode: 'tab', fromWinId: 1, forceNew: true }),
    { action: 'new-tab', winId: 2, insertAfterId: 't-muse' },
    'pasted link: new tab in that app window, never a new window');
});

test('boot routing: shortcut opens only that app, plain launch restores', () => {
  assert.deepEqual(
    core.planBoot({ appArgInstanceId: 'muse', restoreSession: true, autoOpenIds: ['yt'] }),
    { createMain: false, restore: false, autoOpen: [], openInstanceId: 'muse' },
    'no Explore, no restored YouTube, no auto-open pile');
  assert.deepEqual(
    core.planBoot({ appArgInstanceId: null, restoreSession: true, autoOpenIds: ['yt'] }),
    { createMain: true, restore: true, autoOpen: ['yt'], openInstanceId: null });
  assert.equal(core.planBoot({ appArgInstanceId: null, restoreSession: false }).restore, false);
});

test('session restore never resurrects duplicates or two Explore windows', () => {
  const restored = tabs.restoreSession({ version: 1, windows: [
    { isMain: true, tabs: [
      { instanceId: 'yt', url: 'https://www.youtube.com/' },
      { instanceId: 'yt', url: 'https://www.youtube.com/' }] },
    { isMain: true, tabs: [{ instanceId: 'yt', url: 'https://www.youtube.com/' }] },
    { isMain: false, tabs: [{ instanceId: 'muse', url: 'https://muse.ai/' }] },
  ] }, ['yt', 'muse']);
  assert.equal(restored.length, 2);
  assert.equal(restored.filter((w) => w.isMain).length, 1);
  assert.equal(restored.flatMap((w) => w.tabs).length, 2);
});

test('more tabs of a site: link opens become tabs, auth stays a popup', () => {
  const yt = 'https://www.youtube.com/watch?v=abc';
  assert.equal(core.windowOpenDecision({ url: yt, disposition: 'background-tab' }), 'background-tab',
    'Ctrl/middle-click a video: background tab, same app');
  assert.equal(core.windowOpenDecision({ url: yt, disposition: 'foreground-tab' }), 'tab',
    'target=_blank: new tab inside Appcrate');
  assert.equal(core.windowOpenDecision({ url: yt, disposition: 'new-window' }), 'tab',
    'window.open: tab, never external browser');
  assert.equal(core.windowOpenDecision({
    url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x', disposition: 'new-window',
  }), 'popup', 'Google sign-in keeps its opener or login never completes');
  assert.equal(core.windowOpenDecision({ url: 'mailto:a@b.com', disposition: 'default' }), 'external');
  const main = read('src/main.js');
  assert.match(main, /insertAfterId: tab\.id/, 'new tab lands after the tab it came from');
  assert.match(main, /Open link in new tab in background/);
  assert.match(main, /Open link in new window/);
  assert.match(main, /Copy link address/);
  assert.match(main, /function newTabOfSite/, '+ / Ctrl+T = new tab of current site');
  assert.match(main, /key === 't'\) \{ eat\(\); createNewTabPage/, 'Ctrl+T opens the new tab page');
  assert.match(read('src/renderer/app.js'), /Another tab of this site/);
});

test('shortcut icons: real multi-size .ico/.icns, never a .png IconLocation', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const ico = core.buildIco([16, 32, 48, 256].map((size) => ({ size, png })));
  assert.deepEqual(core.icoSizes(ico), [16, 32, 48, 256]);
  assert.equal(ico.readUInt16LE(2), 1, 'ICO type');
  const icns = core.buildIcns([{ size: 128, png }, { size: 256, png }]);
  assert.equal(icns.toString('ascii', 0, 4), 'icns');
  assert.equal(icns.readUInt32BE(4), icns.length);
  const main = read('src/main.js');
  assert.match(main, /writeShortcutLink/, 'Electron shortcut writer with icon + AppUserModelID');
  assert.match(main, /icon: made \? made\.ico/, 'shortcut icon is the .ico');
  assert.ok(!/\$lnk\.IconLocation/.test(main), 'old PowerShell PNG IconLocation gone');
  assert.match(main, /icon\.icns/, 'macOS bundle gets a real .icns');
  assert.match(main, /setAppUserModelId/, 'taskbar groups per app');
  assert.match(main, /async function refreshIcons/, 'refresh regenerates icons + shortcuts');
  const app = read('src/renderer/app.js');
  assert.match(app, /Refresh app icons/, 'Settings refresh button');
  assert.match(app, /Refresh icon & shortcut/, 'per-app refresh in menu/settings');
  assert.match(read('src/preload.js'), /refreshIcons/);
});

test('site names: page titles become app names', () => {
  assert.equal(core.cleanSiteName('Muse — Your Personal AI Agent for everyone', 'https://muse.ai/'), 'Muse');
  assert.equal(core.cleanSiteName('Suno | AI Music Generator', 'https://suno.com/'), 'Suno');
  assert.equal(core.cleanSiteName('Telegram Web', 'https://web.telegram.org/'), 'Telegram Web');
  assert.equal(core.cleanSiteName('', 'https://example.com/'), 'Example');
});

test('paste a link: opens in its app, aliases and exact page preserved', () => {
  const installed = [
    { instanceId: 'yt', catalogId: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/' },
    { instanceId: 'muse', catalogId: null, name: 'Muse', url: 'https://muse.ai/' },
  ];
  const pasted = core.parsePastedLink('https://www.youtube.com/watch?v=abc123&t=42s');
  assert.equal(pasted.ok, true);
  assert.equal(pasted.url, 'https://www.youtube.com/watch?v=abc123&t=42s', 'video + timestamp kept');
  assert.equal(core.matchInstalledForUrl(installed, pasted.url).instanceId, 'yt');
  assert.equal(core.matchInstalledForUrl(installed, 'https://youtu.be/abc123').instanceId, 'yt');
  assert.equal(core.matchInstalledForUrl(installed, 'https://m.youtube.com/watch?v=x').instanceId, 'yt');
  assert.equal(core.matchInstalledForUrl(installed, 'https://muse.ai/chat/1').instanceId, 'muse');
  assert.equal(core.matchInstalledForUrl(installed, 'https://example.com/'), null);
  assert.equal(core.parsePastedLink('watch this https://youtu.be/abc').url, 'https://youtu.be/abc');
  assert.equal(core.parsePastedLink('youtube.com/watch?v=x').ok, true, 'no scheme still a link');
  assert.equal(core.parsePastedLink('just some words').ok, false);
  assert.equal(core.matchCatalogForUrl(catalog, 'https://www.youtube.com/watch?v=x').id, 'youtube');
  const main = read('src/main.js');
  assert.match(main, /function openPastedLink/);
  assert.match(main, /needsChoice/, 'unknown site offers add-as-app / open-once');
  assert.match(main, /temporary = true/, 'open-once never lands in My Apps');
  const app = read('src/renderer/app.js');
  assert.match(app, /addEventListener\('paste'/, 'paste anywhere in chrome');
  assert.match(app, /Add as app & open/);
  assert.match(app, /Open once/);
});

test('sites as themselves: Chrome UA, permissions that make sense', () => {
  const ua = core.chromeUserAgent('win32', '131');
  assert.match(ua, /Windows NT 10\.0; Win64; x64/);
  assert.match(ua, /Chrome\/131\.0\.0\.0 Safari\/537\.36$/);
  assert.ok(!/Electron|Appcrate/.test(ua));
  assert.match(core.chromeUserAgent('darwin', 140), /Macintosh.*Chrome\/140/);
  const settings = { notifications: true };
  assert.equal(core.permissionDecision('fullscreen', settings, {}), 'allow');
  assert.equal(core.permissionDecision('media', settings, {}), 'prompt', 'camera/mic asks once per app');
  assert.equal(core.permissionDecision('media', settings, { permissions: { media: 'allow' } }), 'allow');
  assert.equal(core.permissionDecision('geolocation', settings, { permissions: { geolocation: 'deny' } }), 'deny');
  assert.equal(core.permissionDecision('notifications', settings, { notifications: false }), 'deny');
  assert.equal(core.permissionDecision('notifications', { notifications: false }, {}), 'deny');
  const main = read('src/main.js');
  assert.match(main, /setPermissionCheckHandler/);
  assert.match(main, /browserIdentity\(\)/); // v1.0.3: UA+hints+userAgentData, see identity103
});

test('Explore sections make sense: no repeats, consistent installed state', () => {
  const app = read('src/renderer/app.js');
  const html = read('src/renderer/index.html');
  assert.match(html, /My Apps/);
  assert.match(html, /Most popular/);
  assert.match(html, /Popular for you/);
  assert.match(html, /All apps/);
  assert.match(html, /not repeated here/, 'section explains itself');
  assert.match(app, /popularNotInstalled/, 'Most popular excludes My Apps');
  assert.match(app, /!popularIds\.includes\(id\)/, 'Popular for you never repeats Most popular');
  assert.match(app, /category === 'All' \|\| \(entry && entry\.category === category\)/,
    'category chips filter My Apps too');
  assert.match(app, /S\.running\.includes\(inst\.instanceId\) \? 'Show' : 'Open'/,
    'same Open/Show state in every section');
  // Personalization off / nothing learned: section hidden, not a copy.
  assert.match(app, /if \(!S\.settings\.personalize\) return/);
  assert.match(app, /if \(!forYou\.personalized\) return/);
});

test('About: short and clear, no wall of text', () => {
  const app = read('src/renderer/app.js');
  assert.ok(!app.includes('Services marked DRM may refuse playback because they require Widevine. Appcrate Sans'),
    'old paragraph gone');
  assert.match(app, /Turn any website into its own app/);
  assert.match(app, /'Licenses'/, 'credits still reachable');
  assert.match(app, /sectionHead\('crate', 'About'\)/);
});

test('new tab page: + / Ctrl+T in same window, right-click + = same site', () => {
  const main = read('src/main.js');
  const app = read('src/renderer/app.js');
  const html = read('src/renderer/index.html');
  assert.match(main, /function createNewTabPage/);
  assert.match(main, /kind: 'newtab'/);
  assert.match(main, /t\.kind !== 'newtab'/, 'new tab pages never restore/resurrect');
  assert.match(app, /addEventListener\('click', newTabPage\)/, '+ opens the page, not a blank/Explore window');
  assert.match(app, /showPlusMenu/, 'right-click + menu');
  assert.match(app, /Another tab of/);
  assert.match(app, /Duplicate tab/);
  assert.match(html, /id="newtab-search"/, 'search + paste link on the page');
  assert.match(html, /Most popular to download/);
  assert.match(app, /function renderNewTab/);
});
test('install audit: one engine, per-app shortcut/profile/uninstall', () => {
  const main = read('src/main.js');
  assert.match(main, /windowsShortcutDirs/, 'Desktop + Start Menu');
  assert.match(main, /getPath\('desktop'\)/);
  assert.match(main, /Start Menu', 'Programs'/);
  assert.match(main, /partitionFor/, 'own profile/login per app');
  assert.match(main, /async function refreshIcons/, 'repair icons');
  assert.match(main, /removeShortcut\(inst\)/, 'uninstall removes shortcut');
  assert.match(main, /clearStorageData/, 'uninstall/clear removes data');
  assert.match(main, /storage-info/, 'storage shown per app');
  assert.match(main, /install-progress/, 'download progress');
});
