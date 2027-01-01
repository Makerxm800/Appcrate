'use strict';
const test = require('node:test');
const assert = require('node:assert');
const core = require('../src/core');
const catalog = require('../src/catalog');

test('catalog integrity: unique ids, https urls, known categories, all required apps present', () => {
  assert.deepStrictEqual(core.validateCatalog(catalog), []);
  const names = catalog.APPS.map((a) => a.name);
  for (const required of ['YouTube', 'YouTube Music', 'Twitch', 'Netflix', 'Disney+', 'Prime Video',
    'ChatGPT', 'Claude', 'Gemini', 'Grok', 'Copilot', 'Perplexity', 'DeepSeek', 'Meta AI', 'Lumo',
    'Hugging Face', 'Poe', 'Le Chat', 'Discord', 'WhatsApp Web', 'Telegram Web', 'Messenger',
    'Instagram', 'X', 'Reddit', 'Facebook', 'TikTok', 'Snapchat Web', 'Slack', 'Microsoft Teams',
    'Zoom Web', 'Google Meet', 'Gmail', 'Outlook', 'Google Drive', 'Google Docs', 'Google Calendar',
    'Notion', 'Trello', 'GitHub', 'GitLab', 'Figma', 'Canva', 'Microsoft 365', 'Spotify',
    'Apple Music', 'SoundCloud', 'Deezer', 'Amazon Music', 'Wikipedia', 'Medium', 'Hacker News',
    'Amazon', 'eBay', 'AliExpress', 'Temu', 'Google Maps', 'Google Translate', 'Weather']) {
    assert.ok(names.includes(required), 'missing ' + required);
  }
  assert.ok(catalog.APPS.length >= 65, 'catalog should be big, got ' + catalog.APPS.length);
});

test('DRM services are honestly marked', () => {
  for (const id of ['netflix', 'disney-plus', 'prime-video', 'spotify']) {
    assert.strictEqual(catalog.APPS.find((a) => a.id === id).drm, true, id);
  }
  assert.strictEqual(catalog.APPS.find((a) => a.id === 'youtube').drm, false);
});

test('custom URL validation', () => {
  assert.strictEqual(core.normalizeCustomUrl('youtube.com').url, 'https://youtube.com/');
  assert.strictEqual(core.normalizeCustomUrl('https://example.com/path?q=1').ok, true);
  assert.strictEqual(core.normalizeCustomUrl('http://localhost:3000').ok, true);
  assert.strictEqual(core.normalizeCustomUrl('').ok, false);
  assert.strictEqual(core.normalizeCustomUrl('not a url').ok, false);
  assert.strictEqual(core.normalizeCustomUrl('javascript:alert(1)').ok, false);
  assert.strictEqual(core.normalizeCustomUrl('file:///etc/passwd').ok, false);
  assert.strictEqual(core.normalizeCustomUrl('nodot').ok, false);
});

test('settings migration: defaults safe, invalid values rejected, choices kept', () => {
  const fresh = core.migrateSettings(null);
  assert.strictEqual(fresh.mode, 'dark');
  assert.strictEqual(fresh.minimizeToTray, false);
  assert.strictEqual(fresh.launchOnStartup, false);
  assert.strictEqual(fresh.openMode, 'window');
  const migrated = core.migrateSettings({ mode: 'neon', style: 'crimson', openMode: 'tab', tabStrip: 'side', sleepMinutes: 9999, junk: 1 });
  assert.strictEqual(migrated.mode, 'dark'); // invalid -> safe default
  assert.strictEqual(migrated.style, 'crimson');
  assert.strictEqual(migrated.openMode, 'tab');
  assert.strictEqual(migrated.tabStrip, 'side');
  assert.strictEqual(migrated.sleepMinutes, 240);
  assert.strictEqual('junk' in migrated, false);
});

test('exactly one mode and one style ever selected', () => {
  let s = core.migrateSettings(null);
  s = core.selectMode(s, 'light');
  s = core.selectMode(s, 'device');
  assert.strictEqual(s.mode, 'device');
  s = core.selectStyle(s, 'crimson');
  s = core.selectStyle(s, 'ocean');
  assert.strictEqual(s.style, 'ocean');
  s = core.selectStyle(s, 'bogus');
  assert.strictEqual(s.style, 'ocean');
  assert.strictEqual(core.resolveScheme({ mode: 'device' }, true), 'dark');
  assert.strictEqual(core.resolveScheme({ mode: 'device' }, false), 'light');
  assert.strictEqual(core.resolveScheme({ mode: 'light' }, true), 'light');
});

test('style list: NEW tags present, ids unique', () => {
  const ids = core.STYLES.map((s) => s.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(core.STYLES.some((s) => s.isNew));
  assert.ok(core.STYLES.length >= 8);
});

test('installed sanitization drops junk, keeps isolation ids', () => {
  const list = core.sanitizeInstalled([
    { instanceId: 'a1', name: 'YouTube', url: 'https://youtube.com', zoom: 9 },
    { instanceId: '', url: 'https://x.com' },
    { instanceId: 'b2', url: 'javascript:bad' },
    'garbage',
  ]);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].zoom, 2.5);
  assert.notStrictEqual(core.partitionFor('a1'), core.partitionFor('a2'));
  assert.ok(core.partitionFor('a1').startsWith('persist:'));
});

test('badge count parsing', () => {
  assert.strictEqual(core.parseBadgeCount('(3) Inbox - Gmail'), 3);
  assert.strictEqual(core.parseBadgeCount('Discord | (12)'), 0);
  assert.strictEqual(core.parseBadgeCount('(12) - WhatsApp'), 12);
  assert.strictEqual(core.parseBadgeCount('YouTube'), 0);
});

test('update asset selection per platform/arch, never a wrong file', () => {
  const assets = [
    { name: 'Appcrate-1.1.0-x64-Setup.exe', browser_download_url: 'u1' },
    { name: 'Appcrate-1.1.0-ia32-Setup.exe', browser_download_url: 'u2' },
    { name: 'Appcrate-1.1.0-arm64.dmg', browser_download_url: 'u3' },
    { name: 'Appcrate-1.1.0-x64.dmg', browser_download_url: 'u4' },
    { name: 'Appcrate-1.1.0-x86_64.AppImage', browser_download_url: 'u5' },
  ];
  assert.strictEqual(core.selectUpdateAsset(assets, 'win32', 'x64').name, 'Appcrate-1.1.0-x64-Setup.exe');
  // Windows ships x64 only (Electron 44+ has no ia32 build): a 32-bit or
  // arm64 Windows install gets no asset, never the wrong installer.
  assert.strictEqual(core.selectUpdateAsset(assets, 'win32', 'ia32'), null);
  assert.strictEqual(core.selectUpdateAsset(assets, 'win32', 'arm64'), null);
  assert.strictEqual(core.selectUpdateAsset(assets, 'darwin', 'arm64').name, 'Appcrate-1.1.0-arm64.dmg');
  assert.strictEqual(core.selectUpdateAsset(assets, 'darwin', 'x64').name, 'Appcrate-1.1.0-x64.dmg');
  assert.strictEqual(core.selectUpdateAsset(assets, 'linux', 'x64').name, 'Appcrate-1.1.0-x86_64.AppImage');
  assert.strictEqual(core.selectUpdateAsset(assets, 'linux', 'arm64'), null);
  assert.strictEqual(core.selectUpdateAsset([], 'win32', 'x64'), null);
  assert.ok(core.compareVersions('1.1.0', '1.0.0') > 0);
  assert.ok(core.compareVersions('v1.0.0', '1.0.0') === 0);
  assert.ok(core.compareVersions('1.0.0', '2.0.0') < 0);
});

test('install state machine: download -> install -> installed -> uninstall, failure retry', () => {
  let s = 'not-installed';
  assert.strictEqual(core.canDownload(s), true);
  s = core.installTransition(s, 'download'); assert.strictEqual(s, 'downloading');
  assert.strictEqual(core.canDownload(s), false); // no duplicate download while busy
  s = core.installTransition(s, 'downloaded'); assert.strictEqual(s, 'installing');
  s = core.installTransition(s, 'done'); assert.strictEqual(s, 'installed');
  assert.strictEqual(core.canDownload(s), false); // installed never re-downloads
  s = core.installTransition(s, 'uninstall'); assert.strictEqual(s, 'uninstalling');
  s = core.installTransition(s, 'done'); assert.strictEqual(s, 'not-installed');
  // failure path offers retry, never fake success
  let f = core.installTransition('downloading', 'fail');
  assert.strictEqual(f, 'failed');
  assert.strictEqual(core.canDownload(f), true);
  assert.strictEqual(core.installTransition(f, 'retry'), 'downloading');
  // invalid transitions are no-ops
  assert.strictEqual(core.installTransition('installed', 'download'), 'installed');
});

test('shortcut generators + deep-link arg parsing', () => {
  const entry = core.linuxDesktopEntry({ name: 'YouTube', exec: '/opt/Appcrate/appcrate', instanceId: 'abc123', iconPath: '/home/u/.config/appcrate/icons/abc123.png' });
  assert.ok(entry.includes('Name=YouTube'));
  assert.ok(entry.includes('Exec="/opt/Appcrate/appcrate" --app=abc123'));
  assert.ok(entry.includes('Icon=/home/u/.config/appcrate/icons/abc123.png'));
  const plist = core.macInfoPlist({ name: 'YouTube', bundleId: 'com.makerxm800.appcrate.abc123' });
  assert.ok(plist.includes('<string>YouTube</string>'));
  assert.ok(plist.includes('com.makerxm800.appcrate.abc123'));
  assert.strictEqual(core.parseAppArg(['appcrate', '--app=xyz']), 'xyz');
  assert.strictEqual(core.parseAppArg(['appcrate']), null);
  assert.strictEqual(core.parseAppArg(null), null);
});

test('most popular ranking starts YouTube, ChatGPT, Gmail, Gemini, Instagram, TikTok, WhatsApp, Facebook', () => {
  assert.deepStrictEqual(catalog.POPULAR.slice(0, 8),
    ['youtube', 'chatgpt', 'gmail', 'gemini', 'instagram', 'tiktok', 'whatsapp', 'facebook']);
  assert.strictEqual(new Set(catalog.POPULAR).size, catalog.POPULAR.length);
  for (const id of catalog.POPULAR) assert.ok(catalog.APPS.some((a) => a.id === id), id);
});

test('personalization: usage boosts categories, installed excluded, fallback honest', () => {
  const fresh = core.popularForYou(catalog, core.emptyUsage(), []);
  assert.strictEqual(fresh.personalized, false);
  assert.strictEqual(fresh.ids[0], 'youtube');
  let usage = core.emptyUsage();
  usage = core.recordUsage(usage, { type: 'install', catalogId: 'chatgpt', category: 'AI' });
  usage = core.recordUsage(usage, { type: 'open', catalogId: 'chatgpt', category: 'AI' });
  usage = core.recordUsage(usage, { type: 'search', catalogId: 'claude', category: 'AI' });
  const forYou = core.popularForYou(catalog, usage, ['chatgpt']);
  assert.strictEqual(forYou.personalized, true);
  assert.ok(!forYou.ids.includes('chatgpt'), 'installed apps excluded');
  const aiApps = catalog.APPS.filter((a) => a.category === 'AI').map((a) => a.id);
  assert.ok(aiApps.includes(forYou.ids[0]), 'AI fan gets AI first, got ' + forYou.ids[0]);
  // reset = empty usage again
  assert.strictEqual(core.popularForYou(catalog, core.emptyUsage(), []).personalized, false);
});

test('search covers whole catalog, empty result enables custom-add fallback', () => {
  assert.ok(core.searchCatalog(catalog, 'youtube').some((a) => a.id === 'youtube'));
  assert.ok(core.searchCatalog(catalog, 'AI').length >= 10);
  assert.deepStrictEqual(core.searchCatalog(catalog, 'zzz-no-such-app'), []);
});
