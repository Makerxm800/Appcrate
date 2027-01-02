'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Appcrate Sans: all five weights bundled as woff2', () => {
  for (const w of [400, 500, 600, 700, 800]) {
    const file = path.join(root, `src/renderer/fonts/appcrate-sans-${w}.woff2`);
    assert.ok(fs.existsSync(file), `missing weight ${w}`);
    const buf = fs.readFileSync(file);
    assert.strictEqual(buf.subarray(0, 4).toString('ascii'), 'wOF2', `weight ${w} is not woff2`);
    assert.ok(buf.length > 5000 && buf.length < 60000, `weight ${w} size ${buf.length}`);
  }
});

test('Appcrate Sans: fonts.css declares the family for every weight', () => {
  const css = read('src/renderer/fonts.css');
  for (const w of [400, 500, 600, 700, 800]) {
    assert.match(css, new RegExp(`font-family:'Appcrate Sans';src:url\\('fonts/appcrate-sans-${w}\\.woff2'\\)[^}]*font-weight:${w}`));
  }
});

test('Appcrate Sans: whole app uses it, old font fully gone', () => {
  const styles = read('src/renderer/styles.css');
  assert.match(styles, /body\{font-family:'Appcrate Sans'/);
  assert.match(styles, /button,input,select,textarea\{font:inherit\}/);
  assert.ok(!fs.existsSync(path.join(root, 'src/renderer/fonts/plus-jakarta-sans.woff2')));
  for (const p of ['src/renderer/fonts.css', 'src/renderer/styles.css',
                   'src/renderer/index.html', 'src/renderer/app.js']) {
    assert.ok(!/jakarta/i.test(read(p)), `${p} still references the old font`);
  }
});

test('Appcrate Sans: honest Oxanium/OFL credit and license shipped', () => {
  const ofl = read('src/renderer/fonts/OFL.txt');
  assert.match(ofl, /Oxanium/);
  assert.match(ofl, /SIL OPEN FONT LICENSE/);
  assert.match(read('README.md'), /modified derivative of\s+\[Oxanium\]/);
  // v1.0.2: credit lives behind Settings > About > Licenses (and the
  // README/OFL above), not as a wall of text in Settings.
  assert.match(read('src/renderer/app.js'), /Appcrate Sans \(Oxanium, SIL OFL 1\.1\)/);
});
