'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const space = require('../src/space');
const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

test('space assessment: enough / low-warn / insufficient-block', () => {
  assert.strictEqual(space.assessSpace(50 * GB, 150 * MB).level, 'ok');
  assert.strictEqual(space.assessSpace(1.5 * GB, 150 * MB).level, 'low'); // under 2GB free
  assert.strictEqual(space.assessSpace(290 * MB, 150 * MB).level, 'low'); // under 2x needed
  assert.strictEqual(space.assessSpace(200 * MB, 150 * MB).level, 'insufficient'); // needed + margin
  assert.strictEqual(space.assessSpace(10 * MB, 150 * MB).level, 'insufficient');
  assert.strictEqual(space.assessSpace(NaN, 150 * MB).level, 'unknown');
  // update-sized need
  assert.strictEqual(space.assessSpace(3 * GB, 400 * MB).level, 'ok');
  assert.strictEqual(space.assessSpace(500 * MB, 400 * MB).level, 'insufficient');
});

test('formatBytes is plain and readable', () => {
  assert.strictEqual(space.formatBytes(512), '512 B');
  assert.strictEqual(space.formatBytes(150 * MB), '150 MB');
  assert.strictEqual(space.formatBytes(1.5 * GB), '1.5 GB');
  assert.strictEqual(space.formatBytes(NaN), 'unknown');
});

test('getFreeSpace uses real statfs (mocked) and seeded proof value', () => {
  const mock = () => ({ bavail: 1000, blocks: 4000, bsize: 4096 });
  const res = space.getFreeSpace('/tmp', mock);
  assert.strictEqual(res.freeBytes, 1000 * 4096);
  assert.strictEqual(res.totalBytes, 4000 * 4096);
  process.env.APPCRATE_FAKE_FREE_BYTES = String(80 * MB);
  try {
    const seeded = space.getFreeSpace('/tmp', mock);
    assert.strictEqual(seeded.freeBytes, 80 * MB);
    assert.strictEqual(seeded.seeded, true);
  } finally { delete process.env.APPCRATE_FAKE_FREE_BYTES; }
});

test('partial download cleanup removes the file, safe when missing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appcrate-space-'));
  const file = path.join(dir, 'partial.exe');
  fs.writeFileSync(file, 'half an installer');
  assert.strictEqual(space.cleanupPartial(file), true);
  assert.strictEqual(fs.existsSync(file), false);
  assert.strictEqual(space.cleanupPartial(file), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('dirSize sums nested files for per-app storage', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appcrate-size-'));
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'a.bin'), Buffer.alloc(1000));
  fs.writeFileSync(path.join(dir, 'sub', 'b.bin'), Buffer.alloc(500));
  assert.strictEqual(space.dirSize(dir), 1500);
  assert.strictEqual(space.dirSize(path.join(dir, 'missing')), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
