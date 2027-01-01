'use strict';
// Disk-space guarding: real OS free-space query + honest thresholds.
const fs = require('fs');
const path = require('path');

const MB = 1024 * 1024;
const GB = 1024 * MB;
// Honest allowance for one downloaded web app: icon + isolated profile +
// cache growth. Web apps are small; the profile cache is the bulk.
const APP_INSTALL_ESTIMATE = 150 * MB;
const SAFETY_MARGIN = 100 * MB;
const LOW_FREE_THRESHOLD = 2 * GB;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return 'unknown';
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024; let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (v >= 100 ? Math.round(v) : v.toFixed(1)) + ' ' + units[i];
}

// ok: plenty. low: enough for this, but the drive is getting full — warn and
// let the user choose. insufficient: would fail halfway — block before start.
function assessSpace(freeBytes, neededBytes) {
  const needed = Math.max(0, neededBytes || 0);
  if (!Number.isFinite(freeBytes)) {
    return { level: 'unknown', freeBytes, neededBytes: needed };
  }
  if (freeBytes <= needed + SAFETY_MARGIN) {
    return { level: 'insufficient', freeBytes, neededBytes: needed };
  }
  if (freeBytes < LOW_FREE_THRESHOLD || freeBytes < needed * 2) {
    return { level: 'low', freeBytes, neededBytes: needed };
  }
  return { level: 'ok', freeBytes, neededBytes: needed };
}

// Real free space on the volume holding `dir` (fs.statfs, all platforms).
// APPCRATE_FAKE_FREE_BYTES exists only so proof screenshots can seed a
// low-space state; it is never set in normal use.
function getFreeSpace(dir, statfsSync = fs.statfsSync) {
  if (process.env.APPCRATE_FAKE_FREE_BYTES) {
    const fake = Number(process.env.APPCRATE_FAKE_FREE_BYTES);
    if (Number.isFinite(fake)) return { freeBytes: fake, totalBytes: fake + 50 * GB, seeded: true };
  }
  try {
    const st = statfsSync(dir);
    return { freeBytes: st.bavail * st.bsize, totalBytes: st.blocks * st.bsize, seeded: false };
  } catch {
    return { freeBytes: NaN, totalBytes: NaN, seeded: false };
  }
}

function dirSize(dir) {
  let total = 0;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  for (const entry of entries) {
    const p = path.join(dir, entry.name);
    try {
      if (entry.isDirectory()) total += dirSize(p);
      else if (entry.isFile()) total += fs.statSync(p).size;
    } catch { /* vanished mid-walk */ }
  }
  return total;
}

// Remove a partial download so a failed update/install leaves nothing behind.
function cleanupPartial(file) {
  try {
    if (file && fs.existsSync(file)) { fs.unlinkSync(file); return true; }
  } catch { /* already gone */ }
  return false;
}

module.exports = {
  APP_INSTALL_ESTIMATE, SAFETY_MARGIN, LOW_FREE_THRESHOLD,
  formatBytes, assessSpace, getFreeSpace, dirSize, cleanupPartial,
};
