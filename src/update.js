'use strict';
// Appcrate self-update logic (pure, unit-tested with mocked GitHub
// releases). main.js owns the network/disk/process work; everything that
// decides WHAT to download, WHETHER it is newer, and HOW it installs
// lives here so a wrong-arch or data-wiping path fails a test, not a PC.
//
// Data rule (Haidar, 2027-01-01): an update replaces the program only.
// Installed apps, per-app logins/sessions, tabs/groups/pins, settings,
// history, shortcuts and storage live in userData, which the updater
// never deletes, moves or rewrites — it only saves the open session
// before restarting so the new version reopens it.

function compareVersions(a, b) {
  const parse = (v) => String(v || '').trim().replace(/^v/i, '')
    .split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pa = parse(a); const pb = parse(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// How this copy was installed decides which asset it may take. A .deb
// install must never be handed an AppImage (and vice versa), and a
// portable copy is never silently converted into an installed one.
function detectInstallType({ platform, isPackaged, env = {}, execPath = '' }) {
  if (!isPackaged) return 'dev';
  if (platform === 'win32') return env.PORTABLE_EXECUTABLE_DIR ? 'portable' : 'nsis';
  if (platform === 'darwin') return 'dmg';
  if (platform === 'linux') {
    if (env.APPIMAGE) return 'appimage';
    if (/^\/(usr|opt)\//.test(execPath)) return 'deb';
    return 'portable';
  }
  return 'portable';
}

// Exact asset for platform/arch/install type. No generic fallback: an
// unsupported arch or a missing file returns null (honest message +
// release-page link) instead of a wrong-arch download.
function selectUpdateAsset(assets, platform, arch, installType) {
  if (!Array.isArray(assets)) return null;
  const usable = assets.filter((a) => a && typeof a.name === 'string' && a.browser_download_url);
  const find = (re) => usable.find((a) => re.test(a.name)) || null;
  if (platform === 'win32') {
    if (arch !== 'x64' || installType === 'portable' || installType === 'dev') return null;
    return find(/-x64-Setup\.exe$/i);
  }
  if (platform === 'darwin') {
    if (arch === 'arm64') return find(/-arm64\.dmg$/i);
    if (arch === 'x64') return find(/-(x64|intel)\.dmg$/i);
    return null;
  }
  if (platform === 'linux') {
    if (arch !== 'x64') return null;
    if (installType === 'deb') return find(/-(amd64|x86_64)\.deb$/i);
    if (installType === 'appimage') return find(/-x86_64\.AppImage$/i);
    return null; // portable/dev: release page, never a guessed format
  }
  return null;
}

// Can this copy replace itself with no wizard? Windows NSIS (/S) and
// AppImage (swap the file, relaunch) can. macOS dmg and Linux deb need
// the user/OS installer — say so plainly instead of faking "silent".
function installPlan({ platform, installType, asset, dest, appImagePath }) {
  if (!asset) return { action: 'open-release', silent: false, reason: 'no-asset' };
  if (platform === 'win32' && installType === 'nsis') {
    // electron-builder NSIS: /S = silent, --force-run = relaunch after.
    return { action: 'spawn', silent: true, command: dest, args: ['/S', '--force-run'], quitAfterMs: 600 };
  }
  if (platform === 'linux' && installType === 'appimage' && appImagePath) {
    return { action: 'replace-appimage', silent: true, target: appImagePath, quitAfterMs: 600 };
  }
  if (platform === 'darwin') {
    return { action: 'open-installer', silent: false, reason: 'macOS updates install from the disk image — drag Appcrate to Applications. Your apps and logins stay put.' };
  }
  if (platform === 'linux' && installType === 'deb') {
    return { action: 'open-installer', silent: false, reason: 'The .deb opens in your software installer (it may ask for your password). Your apps and logins stay put.' };
  }
  return { action: 'open-release', silent: false, reason: 'portable' };
}

// Release notes for in-app display: plain text, markdown markers
// stripped, capped so a huge changelog cannot blow up Settings.
function cleanReleaseNotes(body, cap = 4000) {
  const text = String(body || '')
    .replace(/\r\n/g, '\n')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > cap ? text.slice(0, cap).trimEnd() + '\n…' : text;
}

// Interpret one GitHub "latest release" payload (mocked in tests).
// status: 'up-to-date' | 'available' | 'no-asset' | 'error'
function interpretRelease(rel, { currentVersion, platform, arch, installType }) {
  if (!rel || typeof rel !== 'object' || !rel.tag_name) {
    return { ok: false, status: 'error', error: 'GitHub sent an unreadable update reply. Try again.' };
  }
  if (rel.draft || rel.prerelease) {
    return { ok: true, status: 'up-to-date', upToDate: true, currentVersion, latestVersion: currentVersion };
  }
  const latestVersion = String(rel.tag_name).replace(/^v/i, '');
  const base = {
    ok: true, currentVersion, latestVersion, version: latestVersion,
    htmlUrl: rel.html_url || 'https://github.com/Makerxm800/Appcrate/releases/latest',
    notes: cleanReleaseNotes(rel.body),
    publishedAt: rel.published_at || null,
    installType,
  };
  if (compareVersions(latestVersion, currentVersion) <= 0) {
    return { ...base, status: 'up-to-date', upToDate: true, hasAsset: false, canSilent: false };
  }
  const asset = selectUpdateAsset(rel.assets, platform, arch, installType);
  const plan = installPlan({ platform, installType, asset, dest: '', appImagePath: 'x' });
  return {
    ...base,
    status: asset ? 'available' : 'no-asset',
    upToDate: false,
    hasAsset: !!asset,
    asset: asset || null,
    assetName: asset ? asset.name : null,
    assetSize: asset && Number.isFinite(asset.size) ? asset.size : null,
    canSilent: !!asset && plan.silent,
    installReason: plan.reason || null,
  };
}

// Downloaded bytes must match the release exactly before anything runs.
function verifyDownload({ received, expectedSize, digestHex, expectedDigest }) {
  if (expectedSize && received !== expectedSize) {
    return { ok: false, error: 'Downloaded file size does not match the release. Nothing was installed — your apps and logins are untouched.' };
  }
  if (expectedDigest && String(expectedDigest).startsWith('sha256:')) {
    if ('sha256:' + String(digestHex || '').toLowerCase() !== String(expectedDigest).toLowerCase()) {
      return { ok: false, error: 'Downloaded file failed its checksum. Nothing was installed — your apps and logins are untouched.' };
    }
  }
  return { ok: true };
}

// Auto-check cadence: on launch + interval, only when due, never a
// network hammer. Manual check always works regardless.
function shouldAutoCheck(settings, now = Date.now()) {
  if (!settings || settings.autoUpdateCheck === false) return false;
  const hours = [6, 24, 168].includes(settings.updateCheckHours) ? settings.updateCheckHours : 24;
  const last = Number(settings.updateLastCheck) || 0;
  return now - last >= hours * 3600 * 1000;
}

// One toast per new version, not one per launch: a version the user
// already saw (dismissedUpdateVersion) stays a quiet gear badge only.
function shouldToastUpdate(settings, latestVersion) {
  return !!latestVersion && (!settings || settings.dismissedUpdateVersion !== latestVersion);
}

// Session saved right before the silent install restarts Appcrate.
// The new version restores it even if "Restore tabs on launch" is off —
// an update restart must hand back exactly what was open — then clears
// the flag so a later normal launch follows the user's own setting.
function makePendingUpdate({ toVersion, session, at = Date.now() }) {
  return { toVersion: String(toVersion || ''), at, session: session || null };
}
function consumePendingUpdate(state) {
  const pending = state && state.pendingUpdate;
  if (!pending || typeof pending !== 'object') return { session: null, state };
  const next = { ...state };
  delete next.pendingUpdate;
  return { session: pending.session || null, toVersion: pending.toVersion || '', state: next };
}

module.exports = {
  compareVersions, detectInstallType, selectUpdateAsset, installPlan,
  cleanReleaseNotes, interpretRelease, verifyDownload,
  shouldAutoCheck, shouldToastUpdate, makePendingUpdate, consumePendingUpdate,
};
