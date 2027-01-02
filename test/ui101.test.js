'use strict';
// v1.0.1 regression tests for Haidar's PC-test bugs: layout truncation,
// glitched tab preview, Settings/search/history hidden behind web views,
// missing hover, plain clipped right-click menu, tab/X redesign.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/core');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('menus/previews clamp fully inside every window size', () => {
  for (const [vw, vh] of [[480, 380], [720, 480], [1024, 700], [1440, 900], [1920, 1080]]) {
    const pos = core.clampSurface(vw - 40, vh - 30, 320, 520, vw, vh, 8);
    assert.ok(pos.left >= 8 && pos.left + pos.width <= vw - 8, `x clamp ${vw}`);
    assert.ok(pos.top >= 8 && pos.top + pos.height <= vh - 8, `y clamp ${vh}`);
    const prev = core.previewPosition(
      { left: vw - 90, right: vw - 10, top: 8, bottom: 44, width: 80 }, 308, 220, vw, vh, false);
    assert.ok(prev.left >= 8 && prev.left + prev.width <= vw - 8, `preview x ${vw}`);
    assert.ok(prev.top + prev.height <= vh - 8, `preview y ${vh}`);
    const side = core.previewPosition(
      { left: 8, right: 56, top: vh - 60, bottom: vh - 20, width: 48 }, 308, 220, vw, vh, true);
    assert.ok(side.top + side.height <= vh - 8, `side preview y ${vh}`);
  }
});

test('surface stack: nested overlays freeze once, release only at zero', () => {
  const stack = core.createSurfaceStack();
  assert.equal(stack.acquire('overlay:settings-overlay'), true, 'first surface freezes');
  assert.equal(stack.acquire('menu'), false, 'nested surface shares the freeze');
  assert.equal(stack.acquire('preview'), false);
  assert.equal(stack.release('menu'), false, 'page stays frozen under settings');
  assert.equal(stack.release('preview'), false);
  assert.equal(stack.release('overlay:settings-overlay'), true, 'last close restores views');
  assert.equal(stack.size, 0);
});

test('history records instance, title patch, search and cap', () => {
  let h = core.recordHistoryEntry([], {
    url: 'https://www.youtube.com/watch?v=x', title: 'YouTube',
    instanceId: 'inst1', appName: 'YouTube', at: 1000,
  });
  h = core.updateHistoryTitle(h, 'https://www.youtube.com/watch?v=x', '(35) Releasing My AI Model - YouTube');
  assert.match(h[0].title, /Releasing My AI Model/);
  assert.equal(h[0].instanceId, 'inst1', 'reopen restores the right login session');
  h = core.recordHistoryEntry(h, { url: 'https://mail.google.com/', title: 'Inbox', instanceId: 'g1', appName: 'Gmail' });
  assert.equal(core.searchHistory(h, 'releasing').length, 1);
  assert.equal(core.searchHistory(h, 'gmail').length, 1, 'search by app name');
  assert.equal(core.searchHistory(h, 'youtube.com').length, 1, 'search by domain');
  assert.equal(core.searchHistory(h, '').length, 2);
  // revisiting moves to front, never duplicates
  h = core.recordHistoryEntry(h, { url: 'https://www.youtube.com/watch?v=x', title: 'Again', instanceId: 'inst1' });
  assert.equal(h.filter((e) => e.url.includes('watch?v=x')).length, 1);
  assert.equal(h[0].title, 'Again');
  // junk never enters history
  assert.equal(core.recordHistoryEntry(h, { url: 'about:blank' }).length, h.length);
});

test('palette matching: multi-word across title/url/app/category', () => {
  assert.ok(core.paletteMatches('you tube', ['YouTube', 'https://youtube.com', 'Video']));
  assert.ok(core.paletteMatches('gmail mail', ['Gmail', 'Mail & Productivity']));
  assert.ok(core.paletteMatches('', ['anything']));
  assert.ok(!core.paletteMatches('youtube gmail', ['YouTube', 'Video']));
});

test('thumbnail honesty: only a capture of the exact current URL shows', () => {
  assert.ok(core.thumbnailIsFresh({ thumbnail: 'data:x', thumbnailUrl: 'https://a.com/', url: 'https://a.com/' }));
  assert.ok(!core.thumbnailIsFresh({ thumbnail: 'data:x', thumbnailUrl: 'https://a.com/old', url: 'https://a.com/new' }),
    'stale skeleton from a previous page must not show');
  assert.ok(!core.thumbnailIsFresh({ thumbnail: null, url: 'https://a.com/' }));
  assert.ok(!core.thumbnailIsFresh(null));
});

test('update asset selection still exact for 1.0.2 asset names', () => {
  const assets = [
    { name: 'Appcrate-1.0.2-x64-Setup.exe', browser_download_url: 'u1' },
    { name: 'Appcrate-1.0.2-arm64.dmg', browser_download_url: 'u2' },
    { name: 'Appcrate-1.0.2-x64.dmg', browser_download_url: 'u3' },
    { name: 'Appcrate-1.0.2-x86_64.AppImage', browser_download_url: 'u4' },
    { name: 'Appcrate-1.0.2-amd64.deb', browser_download_url: 'u5' },
  ];
  assert.equal(core.selectUpdateAsset(assets, 'win32', 'x64').name, 'Appcrate-1.0.2-x64-Setup.exe');
  assert.equal(core.selectUpdateAsset(assets, 'win32', 'ia32'), null);
  assert.equal(core.selectUpdateAsset(assets, 'darwin', 'arm64').name, 'Appcrate-1.0.2-arm64.dmg');
  assert.equal(core.selectUpdateAsset(assets, 'linux', 'x64').name, 'Appcrate-1.0.2-x86_64.AppImage');
  assert.ok(core.compareVersions('1.0.2', '1.0.1') > 0);
});

test('version is 1.0.3 everywhere it ships', () => {
  assert.match(read('package.json'), /"version": "1\.0\.3"/);
  assert.match(read('src/main.js'), /const VERSION = '1\.0\.3'/);
  assert.match(read('src/core.js'), /CFBundleVersion<\/key><string>1\.0\.3<\/string>/);
});

test('renderer: no prompt()/confirm() (Electron cannot show them)', () => {
  const app = read('src/renderer/app.js');
  assert.ok(!/(^|[^.\w])prompt\s*\(/.test(app.replace(/\/\/.*$/gm, '')));
  assert.ok(!/(^|[^.\w])confirm\s*\(/.test(app.replace(/\/\/.*$/gm, '')));
  assert.match(app, /function ask\(/);
});

test('renderer: surfaces freeze native views; history + palette wired', () => {
  const app = read('src/renderer/app.js');
  const main = read('src/main.js');
  const preload = read('src/preload.js');
  assert.match(app, /acquireSurface/);
  assert.match(app, /chrome-overlay/);
  assert.match(main, /overlayOpen/);
  assert.match(main, /freeze-frame/);
  assert.match(preload, /freezeFrame/);
  assert.match(preload, /historyList/);
  assert.match(app, /openHistory/);
  assert.match(main, /openHistoryEntry/);
  assert.match(main, /key === 'h'/, 'Ctrl+H');
  assert.match(main, /close-active-tab/, 'Ctrl+W animates in chrome');
});

test('CSS: equal window controls, red X hover, no X spin/morph', () => {
  const css = read('src/renderer/styles.css');
  assert.match(css, /\.wc\{width:46px;height:36px;min-width:46px/);
  assert.match(css, /\.wc\.close:hover\{background:#e5484d/);
  assert.match(css, /\.tab-x:hover\{background:#e5484d/);
  const xRules = css.split('\n').filter((l) => /\.tab-x|\.x-btn|\.wc\.close/.test(l)).join('\n');
  assert.ok(!/rotate|spin|morph/.test(xRules), 'X itself never spins/morphs');
});

test('CSS: ranked rows give names room; category never wraps under buttons', () => {
  const css = read('src/renderer/styles.css');
  assert.match(css, /\.ranked\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,430px\),1fr\)\)/);
  assert.match(css, /\.rank-row\{flex-wrap:wrap/);
  assert.match(css, /\.card-cat\{white-space:nowrap/);
  assert.match(css, /\.rank-info\{flex:1 1 150px;min-width:132px\}/);
});

test('CSS: hover/active/focus on every control family, tab animation', () => {
  const css = read('src/renderer/styles.css');
  for (const sel of ['.icon-btn:hover', '.gear-btn:hover', '.chip:hover', '.primary-btn:hover',
    '.ghost-btn:hover', '.mode-btn:hover', '.style-btn:hover', '.seg button:hover',
    '.toggle:hover', '.tab:hover', '.menu button:hover', '.palette-item:hover',
    '.history-item:hover', '.search-pill:hover', ':focus-visible']) {
    assert.ok(css.includes(sel), sel);
  }
  assert.match(css, /@keyframes tab-in/);
  assert.match(css, /@keyframes tab-out/);
  assert.match(css, /\.tab\.tab-new\{animation:tab-in/);
  assert.match(css, /\.tab:hover \.tab-x,\.tab\.active \.tab-x/);
  assert.match(css, /#tab-preview\.show\{opacity:1/);
  assert.match(css, /@keyframes menu-in/);
});

test('original icon set: one system, no emoji/glyph icons in chrome', () => {
  const app = read('src/renderer/app.js');
  const html = read('src/renderer/index.html');
  assert.match(app, /const APP_ICONS = \{/);
  for (const name of ['mic', 'mute', 'sound', 'search', 'gear', 'pin', 'tab', 'window',
    'download', 'history', 'split', 'sleep', 'close', 'back', 'forward', 'crate']) {
    assert.ok(app.includes(name + ':'), 'icon ' + name);
  }
  assert.match(app, /window\.AppcrateIcons/);
  assert.ok(!/🔊|🔇|💤|📌|⚙|⚠/.test(app), 'no emoji icons in renderer');
  assert.ok(!/⌕|⌂|←|→|↻|↗/.test(html), 'no glyph icons in chrome HTML');
  assert.match(html, /data-icon="gear"/);
  assert.match(html, /data-icon="history"/);
});

test('window controls like Pinloom: native overlay win, traffic lights mac, one set', () => {
  const main = read('src/main.js');
  const css = read('src/renderer/styles.css');
  assert.match(main, /titleBarStyle: 'hidden'/);
  assert.match(main, /titleBarOverlay/);
  assert.match(main, /setTitleBarOverlay/);
  assert.match(main, /hiddenInset/);
  assert.match(main, /trafficLightPosition/);
  assert.match(css, /html\[data-platform="win32"\] #win-controls\{display:none\}/);
  assert.match(css, /html\[data-platform="darwin"\] #win-controls\{display:none\}/);
  assert.match(css, /html\[data-platform="win32"\] #tabbar\{padding-right:146px\}/);
  const app = read('src/renderer/app.js');
  assert.match(app, /isMaximized/, 'maximize/restore icon swap');
  assert.match(app, /tabNodes/, 'tab DOM nodes reused so hover/preview survive state pushes');
});
