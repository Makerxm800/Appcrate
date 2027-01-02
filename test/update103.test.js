'use strict';
// v1.0.3 updater tests — mocked GitHub releases, no network.
// Haidar 2027-01-01: "bruh forgot about app updater" + "silent install
// restart app and it etc keep local data".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const updater = require('../src/update');
const core = require('../src/core');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const asset = (name, size = 120_000_000) => ({
  name, size, browser_download_url: 'https://example.invalid/' + name,
  digest: 'sha256:' + 'a'.repeat(64),
});
const release = (tag, assets) => ({
  tag_name: tag, html_url: 'https://github.com/Makerxm800/Appcrate/releases/tag/' + tag,
  body: '## What\u2019s new\n- **Silent updates** that keep your data\n- [Notes](https://example.invalid)',
  published_at: '2027-01-02T00:00:00Z', draft: false, prerelease: false,
  assets: assets || [
    asset('Appcrate-1.0.4-x64-Setup.exe'),
    asset('Appcrate-1.0.4-arm64.dmg'),
    asset('Appcrate-1.0.4-x64.dmg'),
    asset('Appcrate-1.0.4-x86_64.AppImage'),
    asset('Appcrate-1.0.4-amd64.deb'),
  ],
});
const at = (over) => ({ currentVersion: '1.0.3', platform: 'win32', arch: 'x64', installType: 'nsis', ...over });

test('version compare: newer, same, older, v-prefix, prerelease suffix', () => {
  assert.ok(updater.compareVersions('1.0.4', '1.0.3') > 0);
  assert.equal(updater.compareVersions('v1.0.3', '1.0.3'), 0);
  assert.ok(updater.compareVersions('1.0.2', '1.0.3') < 0);
  assert.ok(updater.compareVersions('1.1.0', '1.0.9') > 0);
  assert.equal(updater.compareVersions('1.0.3-beta', '1.0.3'), 0);
  assert.equal(core.compareVersions('1.0.4', '1.0.3'), 1);
});

test('mock newer release: exact Windows asset, silent, notes cleaned', () => {
  const info = updater.interpretRelease(release('v1.0.4'), at());
  assert.equal(info.status, 'available');
  assert.equal(info.assetName, 'Appcrate-1.0.4-x64-Setup.exe');
  assert.equal(info.canSilent, true);
  assert.equal(info.currentVersion, '1.0.3');
  assert.equal(info.latestVersion, '1.0.4');
  assert.match(info.notes, /Silent updates that keep your data/);
  assert.doesNotMatch(info.notes, /\*\*|##|\]\(/);
});

test('mock same + older release: up to date, never offers a downgrade', () => {
  for (const tag of ['v1.0.3', 'v1.0.2', 'v0.9.0']) {
    const info = updater.interpretRelease(release(tag), at());
    assert.equal(info.upToDate, true, tag);
    assert.equal(info.hasAsset, false, tag);
  }
  const draft = updater.interpretRelease({ ...release('v9.0.0'), draft: true }, at());
  assert.equal(draft.upToDate, true);
  assert.equal(updater.interpretRelease(null, at()).ok, false);
  assert.equal(updater.interpretRelease({}, at()).ok, false);
});

test('mock no asset / wrong arch: honest no-asset, never a wrong file', () => {
  const onlyMac = updater.interpretRelease(
    release('v1.0.4', [asset('Appcrate-1.0.4-arm64.dmg')]), at());
  assert.equal(onlyMac.status, 'no-asset');
  assert.equal(onlyMac.hasAsset, false);
  assert.match(onlyMac.htmlUrl, /releases\/tag\/v1\.0\.4/);
  for (const [platform, arch, type] of [
    ['win32', 'ia32', 'nsis'], ['win32', 'arm64', 'nsis'],
    ['darwin', 'ia32', 'dmg'], ['linux', 'arm64', 'appimage'],
    ['linux', 'x64', 'portable'], ['win32', 'x64', 'portable'],
  ]) {
    assert.equal(updater.selectUpdateAsset(release('v1.0.4').assets, platform, arch, type),
      null, `${platform}/${arch}/${type}`);
  }
});

test('asset selection matches install type: deb gets deb, AppImage gets AppImage', () => {
  const assets = release('v1.0.4').assets;
  assert.equal(updater.selectUpdateAsset(assets, 'linux', 'x64', 'deb').name,
    'Appcrate-1.0.4-amd64.deb');
  assert.equal(updater.selectUpdateAsset(assets, 'linux', 'x64', 'appimage').name,
    'Appcrate-1.0.4-x86_64.AppImage');
  assert.equal(updater.selectUpdateAsset(assets, 'darwin', 'arm64', 'dmg').name,
    'Appcrate-1.0.4-arm64.dmg');
  assert.equal(updater.selectUpdateAsset(assets, 'darwin', 'x64', 'dmg').name,
    'Appcrate-1.0.4-x64.dmg');
  // core mirror agrees (renderer-side copy must not drift)
  assert.equal(core.selectUpdateAsset(assets, 'linux', 'x64', 'deb').name,
    'Appcrate-1.0.4-amd64.deb');
  assert.equal(core.selectUpdateAsset(assets, 'linux', 'x64', 'portable'), null);
});

test('install type detection: portable never converted, deb vs AppImage', () => {
  assert.equal(updater.detectInstallType({ platform: 'win32', isPackaged: true, env: {} }), 'nsis');
  assert.equal(updater.detectInstallType({
    platform: 'win32', isPackaged: true, env: { PORTABLE_EXECUTABLE_DIR: 'C:\\x' },
  }), 'portable');
  assert.equal(updater.detectInstallType({
    platform: 'linux', isPackaged: true, env: { APPIMAGE: '/home/u/Appcrate.AppImage' },
  }), 'appimage');
  assert.equal(updater.detectInstallType({
    platform: 'linux', isPackaged: true, env: {}, execPath: '/usr/lib/appcrate/appcrate',
  }), 'deb');
  assert.equal(updater.detectInstallType({
    platform: 'linux', isPackaged: true, env: {}, execPath: '/home/u/appcrate/appcrate',
  }), 'portable');
  assert.equal(updater.detectInstallType({ platform: 'linux', isPackaged: false, env: {} }), 'dev');
});

test('install plan: NSIS silent + relaunch, AppImage swap, honest mac/deb', () => {
  const win = updater.installPlan({
    platform: 'win32', installType: 'nsis', asset: asset('x.exe'), dest: 'C:\\Temp\\x.exe',
  });
  assert.deepEqual(win.args, ['/S', '--force-run']); // no wizard, restarts itself
  assert.equal(win.silent, true);
  const img = updater.installPlan({
    platform: 'linux', installType: 'appimage', asset: asset('x.AppImage'),
    dest: '/tmp/x', appImagePath: '/home/u/Appcrate.AppImage',
  });
  assert.equal(img.action, 'replace-appimage');
  assert.equal(img.silent, true);
  for (const [platform, type] of [['darwin', 'dmg'], ['linux', 'deb']]) {
    const plan = updater.installPlan({ platform, installType: type, asset: asset('x'), dest: '/tmp/x' });
    assert.equal(plan.action, 'open-installer', platform);
    assert.equal(plan.silent, false, platform);
    assert.match(plan.reason, /stay put/);
  }
  assert.equal(updater.installPlan({ platform: 'win32', installType: 'nsis', asset: null }).action,
    'open-release');
});

test('download verify: bad digest and wrong size install nothing', () => {
  const good = { received: 100, expectedSize: 100, digestHex: 'a'.repeat(64), expectedDigest: 'sha256:' + 'a'.repeat(64) };
  assert.equal(updater.verifyDownload(good).ok, true);
  const badDigest = updater.verifyDownload({ ...good, digestHex: 'b'.repeat(64) });
  assert.equal(badDigest.ok, false);
  assert.match(badDigest.error, /checksum.*untouched/);
  const badSize = updater.verifyDownload({ ...good, received: 99 });
  assert.equal(badSize.ok, false);
  assert.match(badSize.error, /size does not match.*untouched/);
  // No digest published: size alone still gates the install.
  assert.equal(updater.verifyDownload({ received: 100, expectedSize: 100 }).ok, true);
});

test('auto-check: toggle, interval, one toast per version', () => {
  const now = 1_800_000_000_000;
  assert.equal(updater.shouldAutoCheck({ autoUpdateCheck: true, updateCheckHours: 24, updateLastCheck: 0 }, now), true);
  assert.equal(updater.shouldAutoCheck({ autoUpdateCheck: true, updateCheckHours: 24, updateLastCheck: now - 3600e3 }, now), false);
  assert.equal(updater.shouldAutoCheck({ autoUpdateCheck: true, updateCheckHours: 6, updateLastCheck: now - 7 * 3600e3 }, now), true);
  assert.equal(updater.shouldAutoCheck({ autoUpdateCheck: false, updateCheckHours: 6, updateLastCheck: 0 }, now), false);
  assert.equal(updater.shouldToastUpdate({}, '1.0.4'), true);
  assert.equal(updater.shouldToastUpdate({ dismissedUpdateVersion: '1.0.4' }, '1.0.4'), false);
  assert.equal(updater.shouldToastUpdate({ dismissedUpdateVersion: '1.0.4' }, '1.0.5'), true);
  const s = core.migrateSettings({ autoUpdateCheck: false, updateCheckHours: 999, updateLastCheck: -5 });
  assert.equal(s.autoUpdateCheck, false);
  assert.equal(s.updateCheckHours, 24); // invalid interval falls back
  assert.equal(core.migrateSettings(null).autoUpdateCheck, true);
});

test('data preservation: pending session round-trips, flag clears once', () => {
  const session = [{ isMain: true, tabs: [{ instanceId: 'yt', url: 'https://youtube.com' }] }];
  const state = {
    settings: { mode: 'light' }, installed: [{ instanceId: 'yt', name: 'YouTube' }],
    history: [{ url: 'https://youtube.com' }],
    pendingUpdate: updater.makePendingUpdate({ toVersion: '1.0.4', session, at: 123 }),
  };
  const { session: restored, toVersion, state: next } = updater.consumePendingUpdate(state);
  assert.deepEqual(restored, session);
  assert.equal(toVersion, '1.0.4');
  assert.equal(next.pendingUpdate, undefined);
  // Everything else in state is byte-identical: apps, settings, history.
  assert.deepEqual(next.installed, state.installed);
  assert.deepEqual(next.settings, state.settings);
  assert.deepEqual(next.history, state.history);
  // Second launch: no flag, normal restore setting rules again.
  assert.equal(updater.consumePendingUpdate(next).session, null);
});

test('updater code never wipes userData; session saved before restart', () => {
  const main = read('src/main.js');
  const section = main.slice(main.indexOf('// ---------- updates'),
    main.indexOf("ipcMain.on('usage-search'"));
  assert.doesNotMatch(section, /rmSync|rmdir|clearStorageData|clearCache|unlinkSync\(stateFile/);
  assert.match(section, /pendingUpdate = updater\.makePendingUpdate/);
  assert.match(section, /serializeAllWindows\(\)/);
  assert.match(section, /saveStateNow\(\)/);
  assert.match(section, /windowsHide: true/);          // no console flash
  assert.match(section, /checkSpace\(needed\)/);        // disk guard
  assert.match(section, /verifyDownload/);              // size + digest
  assert.match(section, /scheduleAutoUpdateChecks/);
  assert.match(main, /consumePendingUpdate\(state\)/);  // restored after update
  assert.match(main, /updateSession \|\| \(boot\.restore/); // even if restore off
});

test('UI: findable Updates, badge, notes, progress, websites-always-latest', () => {
  const app = read('src/renderer/app.js');
  const html = read('src/renderer/index.html');
  assert.match(html, /gear-update-dot/);
  assert.match(app, /settings-nav-chip/);
  assert.match(app, /Check for updates automatically/);
  assert.match(app, /Automatic check every/);
  assert.match(app, /Download & install silently/);
  assert.match(app, /What\\u2019s new in|update-notes/);
  assert.match(app, /open tab\(s\) will be saved and reopened/);
  assert.match(app, /always on their latest version/);
  assert.match(app, /no per-app update needed/);
  assert.match(app, /api\.on\('update-available'/);
  assert.match(read('src/preload.js'), /'update-available'/);
});
