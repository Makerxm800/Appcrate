'use strict';
// v1.0.2 regression tests: REAL Light + Dark ("where the real Light and
// dark mode"). Every scheme x style must be genuinely light or dark on
// every surface token, readable, with the native frame/overlay/view
// colors in exact sync with CSS, a pre-paint boot (no Dark flash in
// Light), instant switching, Device following the OS, and persistence
// that cannot be lost to a debounce.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/core');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const css = read('src/renderer/styles.css');
const main = read('src/main.js');
const app = read('src/renderer/app.js');
const index = read('src/renderer/index.html');

function tokens() {
  const out = {};
  const re = /html\[data-scheme="(dark|light)"\]\[data-style="(\w+)"\]\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    out[m[1] + '/' + m[2]] = Object.fromEntries(
      [...m[3].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
  }
  return out;
}
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin(n >> 16 & 255) + 0.7152 * lin(n >> 8 & 255) + 0.0722 * lin(n & 255);
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const T = tokens();

test('every style exists in both schemes with the full token set', () => {
  assert.equal(Object.keys(T).length, core.STYLES.length * 2);
  for (const style of core.STYLES) {
    for (const scheme of ['dark', 'light']) {
      const t = T[scheme + '/' + style.id];
      assert.ok(t, scheme + '/' + style.id + ' missing');
      for (const k of ['--bg', '--surface', '--surface2', '--border', '--text',
        '--muted', '--accent', '--accent-soft', '--accent-text', '--frame', '--tab-active']) {
        assert.ok(t[k], `${scheme}/${style.id} missing ${k}`);
      }
    }
  }
});

test('Light is genuinely light and Dark genuinely dark on every surface', () => {
  for (const [key, t] of Object.entries(T)) {
    const light = key.startsWith('light/');
    for (const k of ['--bg', '--surface', '--surface2', '--frame', '--tab-active']) {
      const L = luminance(t[k]);
      if (light) assert.ok(L > 0.55, `${key} ${k} ${t[k]} not light (L=${L.toFixed(3)})`);
      else assert.ok(L < 0.06, `${key} ${k} ${t[k]} not dark (L=${L.toFixed(3)})`);
    }
    // Text flips with the scheme, never pale-on-white or dark-on-dark.
    if (light) assert.ok(luminance(t['--text']) < 0.05, key + ' text not dark');
    else assert.ok(luminance(t['--text']) > 0.8, key + ' text not light');
  }
});

test('readable contrast in both modes, every style (incl. accent buttons)', () => {
  for (const [key, t] of Object.entries(T)) {
    assert.ok(contrast(t['--text'], t['--bg']) >= 7, key + ' text/bg');
    assert.ok(contrast(t['--text'], t['--surface']) >= 7, key + ' text/surface');
    assert.ok(contrast(t['--muted'], t['--bg']) >= 4.5, key + ' muted/bg');
    assert.ok(contrast(t['--muted'], t['--surface']) >= 4.5, key + ' muted/surface');
    assert.ok(contrast(t['--accent'], t['--surface']) >= 3.5, key + ' accent/surface');
    // White text on bright dark accents was 2.0-3.4:1 — the unreadable
    // primary button. Accent text must clear 4.5 everywhere now.
    assert.ok(contrast(t['--accent-text'], t['--accent']) >= 4.5,
      `${key} accent-text/accent ${contrast(t['--accent-text'], t['--accent']).toFixed(2)}`);
  }
});

test('borders repaint per style and scheme (no leftover grey)', () => {
  for (const scheme of ['dark', 'light']) {
    const borders = new Set(core.STYLES.map((s) => T[scheme + '/' + s.id]['--border']));
    assert.ok(borders.size >= 8, scheme + ' borders barely change: ' + [...borders].join(','));
    for (const style of core.STYLES) {
      const t = T[scheme + '/' + style.id];
      assert.ok(contrast(t['--border'], t['--bg']) >= 1.7,
        `${scheme}/${style.id} border invisible on bg`);
    }
  }
});

test('native frame/page colors exactly match CSS --frame/--bg tokens', () => {
  for (const style of core.STYLES) {
    for (const scheme of ['dark', 'light']) {
      assert.equal(core.THEME_FRAME[scheme][style.id], T[scheme + '/' + style.id]['--frame'],
        `${scheme}/${style.id} frame drift (caption band would mismatch tab bar)`);
      assert.equal(core.THEME_BG[scheme][style.id], T[scheme + '/' + style.id]['--bg'],
        `${scheme}/${style.id} bg drift (page-load flash would mismatch)`);
    }
  }
  assert.match(main, /core\.THEME_FRAME\[scheme\(\)\]/);
  assert.match(main, /setTitleBarOverlay\(\{ color: frameBg\(\), symbolColor: symbolColor\(\)/);
  assert.match(main, /view\.setBackgroundColor\(pageBg\(\)\)/, 'web views themed, no white flash in Dark');
  assert.match(main, /backgroundColor: pageBg\(\)/, 'sign-in popup themed');
  assert.match(main, /child\.setBackgroundColor\(pageBg\(\)\)/, 'nested popup themed');
});

test('no hardcoded dark chrome outside tokens and mode previews', () => {
  const stripped = css
    .replace(/html\[data-scheme="(?:dark|light)"\]\[data-style="\w+"\]\{[^}]*\}/g, '')
    .replace(/html\[data-scheme="(?:dark|light)"\]\{color-scheme:[^}]*\}/g, '')
    .split('\n').filter((l) => !l.includes('.mode-preview')).join('\n');
  const darkBg = [...stripped.matchAll(/background(?:-color)?:\s*(#[0-9a-f]{6})/gi)]
    .map((m) => m[1].toLowerCase())
    .filter((hex) => luminance(hex) < 0.08 && !['#e81123', '#c50f1f', '#d92d20'].includes(hex));
  assert.deepEqual(darkBg, [], 'hardcoded dark backgrounds left: ' + darkBg.join(','));
  assert.match(css, /\.overlay\{background:var\(--scrim\)\}/, 'scrim follows scheme');
  assert.doesNotMatch(css, /rgba\(8,9,12/, 'old dark-only scrim gone');
  assert.match(css, /html\[data-scheme="dark"\]\{color-scheme:dark/);
  assert.match(css, /html\[data-scheme="light"\]\{color-scheme:light/);
  assert.match(css, /input,select,textarea\{background:var\(--surface2\);color:var\(--text\)\}/);
  assert.match(css, /::-webkit-scrollbar-thumb\{background:var\(--border\)/);
});

test('first paint is the saved theme (boot.js before stylesheets)', () => {
  const bootAt = index.indexOf('boot.js');
  assert.ok(bootAt > 0 && bootAt < index.indexOf('styles.css'), 'boot runs pre-paint');
  const boot = read('src/renderer/boot.js');
  assert.match(boot, /dataset\.scheme = scheme/);
  assert.match(boot, /style\.colorScheme = scheme/);
  assert.match(main, /scheme: scheme\(\)/, 'main passes resolved scheme in chrome URL');
  assert.match(main, /style: state\.settings\.style/);
});

test('switching is instant, Device follows OS live, exactly one selected', () => {
  assert.match(app, /S\.scheme = core\.resolveScheme\(S\.settings, systemDarkQuery\.matches\);\s*\n\s*applyTheme\(\); renderSettings\(\);/,
    'appearance click paints in the same click, before IPC');
  assert.match(app, /matchMedia\('\(prefers-color-scheme: dark\)'\)/);
  assert.match(app, /systemDarkQuery\.addEventListener\('change'/, 'Device live in renderer');
  assert.match(main, /nativeTheme\.on\('updated', \(\) => \{\s*\n\s*applyFrameTheme\(\);\s*\n\s*pushAppState\(\);/,
    'Device live in main (frame + overlay repaint)');
  assert.match(main, /nativeTheme\.themeSource = state\.settings\.mode === 'device' \? 'system' : state\.settings\.mode/,
    'web apps get the matching prefers-color-scheme');
  // Picker order: Dark, Light, Device first; Style · Optional after, NEW tags.
  const picker = app.slice(app.indexOf('MODES_UI'), app.indexOf('body.appendChild(grid)'));
  assert.ok(picker.indexOf("'dark', 'Dark'") < picker.indexOf("'light', 'Light'"));
  assert.ok(picker.indexOf("'light', 'Light'") < picker.indexOf("'device', 'Device'"));
  assert.ok(picker.indexOf('Style · Optional') > picker.indexOf("'device', 'Device'"));
  assert.match(app, /if \(style\.isNew\) b\.appendChild\(el\('span', 'tag', 'NEW'\)\)/);
  assert.match(app, /mode-preview mp-' \+ mode/, 'real dark/light/device preview cards');
  assert.equal(core.resolveScheme({ mode: 'device' }, true), 'dark');
  assert.equal(core.resolveScheme({ mode: 'device' }, false), 'light');
  assert.equal(core.resolveScheme({ mode: 'light' }, true), 'light');
  assert.equal(core.resolveScheme({ mode: 'dark' }, false), 'dark');
});

test('mode/style persist immediately (debounce cannot eat the choice)', () => {
  assert.match(main, /saveStateNow\(\); pushAppState\(\);\s*\n\s*return state\.settings;/,
    'set-settings writes now, not in 250ms');
  assert.match(main, /before-quit', \(\) => \{ quitting = true; saveStateNow\(\); \}/);
  assert.equal(core.migrateSettings({ mode: 'light', style: 'ice' }).mode, 'light');
  assert.equal(core.migrateSettings({ mode: 'device', style: 'ice' }).style, 'ice');
});

test('readableTextOn picks contrasting chip text', () => {
  assert.equal(core.readableTextOn('#d9a50d'), '#14161a', 'gold chip gets dark text');
  assert.equal(core.readableTextOn('#2fbf71'), '#14161a');
  assert.equal(core.readableTextOn('#1d4ed8'), '#ffffff');
  assert.ok(contrast(core.readableTextOn('#8b5cf6'), '#8b5cf6') >= 3.5);
  assert.equal(core.readableTextOn('#1c1f24'), '#ffffff');
  assert.match(app, /chip\.style\.color = core\.readableTextOn\(group\.color\)/);
});

test('Default style: real neutral Dark/Light, Graphite never the default', () => {
  // Fresh install + every no-evidence saved state lands on Default.
  assert.equal(core.DEFAULT_SETTINGS.style, 'default');
  assert.equal(core.STYLES[0].id, 'default');
  assert.equal(core.STYLES[0].name, 'Default');
  assert.equal(core.migrateSettings(null).style, 'default');
  assert.equal(core.migrateSettings({}).style, 'default');
  assert.equal(core.migrateSettings({ style: 'bogus' }).style, 'default');
  // Saved Graphite from when it was the forced default (no styleChosen
  // evidence, incl. old version-1 files) migrates to Default.
  assert.equal(core.migrateSettings({ version: 1, style: 'graphite' }).style, 'default');
  assert.equal(core.migrateSettings({ style: 'graphite' }).style, 'default');
  assert.equal(core.migrateSettings({ style: 'graphite', styleChosen: false }).style, 'default');
  // Only an explicitly picked Graphite is kept.
  assert.equal(core.migrateSettings({ style: 'graphite', styleChosen: true }).style, 'graphite');
  const picked = core.selectStyle(core.migrateSettings(null), 'graphite');
  assert.equal(picked.style, 'graphite');
  assert.equal(core.migrateSettings(picked).style, 'graphite', 'explicit pick survives reload');
  assert.equal(core.migrateSettings(core.selectStyle(picked, 'default')).style, 'default');
  // Other explicitly saved tints are untouched by the migration.
  assert.equal(core.migrateSettings({ version: 1, style: 'crimson' }).style, 'crimson');
  // First paint + native fallbacks are Default, never Graphite.
  assert.match(index, /data-style="default"/);
  assert.doesNotMatch(main, /THEME_(FRAME|BG)\.dark\.graphite/);
  assert.match(main, /patch = \{ \.\.\.patch, styleChosen: true \}/,
    'tapping a style records the explicit choice');
});

test('Default surfaces are neutral (no grey/graphite tint) and truly dark/light', () => {
  const spread = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [n >> 16 & 255, n >> 8 & 255, n & 255];
    return Math.max(...ch) - Math.min(...ch);
  };
  for (const scheme of ['dark', 'light']) {
    const t = T[scheme + '/default'];
    assert.ok(t, scheme + '/default tokens missing');
    // Every surface/text/border token is a pure neutral: R=G=B exactly.
    // (Accent is the one allowed color: Appcrate violet, buttons/selection.)
    for (const k of ['--bg', '--surface', '--surface2', '--border', '--text',
      '--muted', '--frame', '--tab-active', '--accent-text']) {
      assert.equal(spread(t[k]), 0, `${scheme}/default ${k} ${t[k]} has a tint`);
    }
  }
  const d = T['dark/default']; const l = T['light/default'];
  // Real dark: near-black surfaces, white text.
  assert.ok(luminance(d['--bg']) < 0.01, 'dark bg near-black');
  assert.ok(luminance(d['--frame']) < 0.015, 'dark frame near-black');
  assert.equal(d['--text'], '#ffffff');
  // Real light: white/near-white surfaces, near-black text.
  assert.ok(luminance(l['--bg']) > 0.85, 'light bg near-white');
  assert.equal(l['--surface'], '#ffffff');
  assert.ok(luminance(l['--text']) < 0.01, 'light text near-black');
  // Default must not just be Graphite renamed.
  for (const scheme of ['dark', 'light']) {
    assert.notEqual(T[scheme + '/default']['--bg'], T[scheme + '/graphite']['--bg']);
    assert.notEqual(T[scheme + '/default']['--frame'], T[scheme + '/graphite']['--frame']);
    assert.notEqual(T[scheme + '/default']['--border'], T[scheme + '/graphite']['--border']);
  }
  // Picker: Default first with a clear check on the one selected style.
  assert.match(app, /Default is real Dark and real Light with no tint/);
  assert.match(app, /el\('span', 'style-check'\)/);
  assert.match(css, /\.style-btn\.selected \.style-check\{opacity:1/);
});
