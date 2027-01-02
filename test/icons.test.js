'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const core = require('../src/core');
const catalog = require('../src/catalog');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function pngSize(buf) {
  assert.strictEqual(buf[0], 0x89, 'not a PNG');
  assert.strictEqual(buf.toString('ascii', 1, 4), 'PNG', 'not a PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('every catalog app ships a bundled real icon (no blank Explore tiles)', () => {
  const dir = path.join(ROOT, 'assets', 'catalog-icons');
  let total = 0;
  const hashes = new Map();
  for (const app of catalog.APPS) {
    const file = path.join(dir, app.id + '.png');
    assert.ok(fs.existsSync(file), `missing bundled icon for ${app.id}`);
    const buf = fs.readFileSync(file);
    total += buf.length;
    assert.ok(buf.length > 300, `${app.id} icon suspiciously small (${buf.length}B)`);
    const { width, height } = pngSize(buf);
    assert.strictEqual(width, 64, `${app.id} icon width`);
    assert.strictEqual(height, 64, `${app.id} icon height`);
    // Non-blank: a real mark compresses to far more than a flat tile.
    assert.ok(new Set(buf).size > 60, `${app.id} icon looks blank/flat`);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    if (!hashes.has(hash)) hashes.set(hash, []);
    hashes.get(hash).push(app.id);
  }
  assert.strictEqual(catalog.APPS.length, 71);
  // Unique-ish: the only shared mark is Copilot / Microsoft 365, whose
  // services genuinely ship the same multicolour loop icon.
  for (const ids of hashes.values()) {
    if (ids.length > 1) assert.deepStrictEqual(ids.sort(), ['copilot', 'microsoft-365']);
  }
  assert.ok(total < 600 * 1024, `bundled icons too big: ${total}B`);
});

test('Gmail and every Google app use the bundled real icon everywhere', () => {
  const cases = {
    'https://mail.google.com/mail/u/0/#inbox': 'gmail',
    'https://gmail.com': 'gmail',
    'https://drive.google.com': 'google-drive',
    'https://docs.google.com/document/d/x': 'google-docs',
    'https://calendar.google.com': 'google-calendar',
    'https://maps.google.com': 'google-maps',
    'https://translate.google.com': 'google-translate',
    'https://meet.google.com/abc': 'google-meet',
    'https://gemini.google.com': 'gemini',
    'https://www.youtube.com/watch?v=x': 'youtube',
    'https://music.youtube.com': 'youtube-music',
    'https://web.whatsapp.com': 'whatsapp',
    'https://web.telegram.org': 'telegram',
  };
  for (const [url, id] of Object.entries(cases)) {
    assert.strictEqual(core.bundledIconIdForUrl(url), id, url);
    assert.strictEqual(core.faviconUrl(url), `../../assets/catalog-icons/${id}.png`, url);
    assert.strictEqual(core.faviconForUrl(url, 'https://www.google.com/s2/favicons?domain=gmail.com&sz=128'),
      `../../assets/catalog-icons/${id}.png`, `${url} stale generic must lose`);
    assert.deepStrictEqual(core.iconCandidates(url), [], `${url} must not fetch a substitute`);
  }
  // Gmail catalog match by alias host too (paste gmail.com).
  assert.strictEqual(core.matchCatalogForUrl(catalog, 'https://gmail.com').id, 'gmail');
  assert.strictEqual(core.matchCatalogForUrl(catalog, 'https://mail.google.com').id, 'gmail');
});

test('generic favicon-service marks are never offered', () => {
  // Verified live 2027-01-01: s2 + DuckDuckGo return the generic
  // Google "G" for Gmail/Docs/Calendar; DDG also for Drive/Photos.
  for (const url of ['https://photos.google.com', 'https://accounts.google.com']) {
    const urls = core.iconCandidates(url).map((c) => c.url);
    assert.ok(!urls.some((u) => u.includes('duckduckgo')), `${url} DDG generic`);
  }
  const photos = core.iconCandidates('https://photos.google.com');
  assert.strictEqual(photos[0].url, 'https://photos.google.com/favicon.ico');
  assert.strictEqual(photos[0].priority, 3);
  // Custom sites (Muse, Suno): own icons first, services last.
  for (const url of ['https://muse.ai', 'https://suno.com']) {
    const c = core.iconCandidates(url);
    assert.strictEqual(c[0].priority, 3, url);
    assert.ok(c[c.length - 1].priority < 3, url);
    assert.strictEqual(new Set(c.map((x) => x.url)).size, c.length, url);
  }
  // A big generic service icon never beats a smaller real site icon.
  const picked = core.pickIconCandidate([
    { size: 128, priority: 1, tag: 'generic' },
    { size: 64, priority: 3, tag: 'real' },
  ]);
  assert.strictEqual(picked.tag, 'real');
  assert.strictEqual(core.pickIconCandidate([{ size: 0, priority: 3 }]), null);
});

test('page favicons cannot overwrite the app icon with a generic mark', () => {
  assert.strictEqual(core.acceptPageFavicon(
    'https://mail.google.com', 'https://accounts.google.com/favicon.ico'), false);
  assert.strictEqual(core.acceptPageFavicon(
    'https://www.youtube.com', 'https://www.youtube.com/favicon.ico'), false); // bundled wins
  assert.strictEqual(core.acceptPageFavicon(
    'https://suno.com/create', 'https://suno.com/favicon.ico'), true);
  assert.strictEqual(core.acceptPageFavicon(
    'https://suno.com/create', 'https://accounts.google.com/favicon.ico'), false);
});

test('every category has a non-letter glyph fallback, unknown = Appcrate crate', () => {
  for (const cat of catalog.CATEGORIES) {
    const d = core.categoryGlyph(cat);
    assert.ok(d && d.length > 10, `no glyph for ${cat}`);
  }
  assert.strictEqual(core.categoryGlyph('Something else'), core.APPCRATE_GLYPH);
  assert.strictEqual(core.bundledCatalogIcon('youtube'),
    '../../assets/catalog-icons/youtube.png');
});

test('every UI icon key used in chrome/menus/settings is defined', () => {
  const app = read('src/renderer/app.js');
  const html = read('src/renderer/index.html');
  const defined = new Set([...app.matchAll(/^  (\w+): 'M/gm)].map((m) => m[1]));
  const used = new Set([
    ...[...app.matchAll(/iconSvg\('(\w+)'/g)].map((m) => m[1]),
    ...[...app.matchAll(/icon: '(\w+)'/g)].map((m) => m[1]),
    ...[...app.matchAll(/sectionHead\('(\w+)'/g)].map((m) => m[1]),
    ...[...app.matchAll(/rowLeft\('(\w+)'/g)].map((m) => m[1]),
    ...[...html.matchAll(/data-icon="(\w+)"/g)].map((m) => m[1]),
  ]);
  // Category chip + mode icons are data-driven.
  for (const k of ['crate', 'video', 'sparkle', 'chat', 'mail', 'music', 'news', 'cart',
    'sleep', 'sun', 'monitor']) used.add(k);
  for (const key of used) assert.ok(defined.has(key), `icon key "${key}" has no drawing`);
  assert.ok(defined.size >= 55, `icon set shrank: ${defined.size}`);
});

test('no icon surface can render blank (empty src / hidden img)', () => {
  const app = read('src/renderer/app.js');
  const html = read('src/renderer/index.html');
  const main = read('src/main.js');
  assert.ok(!/\.src\s*=\s*[^;\n]*\|\|\s*''/.test(app), 'renderer img src falls back to empty');
  assert.ok(!app.includes("img.style.visibility = 'hidden'"), 'tab favicon hides on error');
  assert.ok(!/<img(?![^>]*\bsrc=)/.test(html), 'an <img> in index.html has no src');
  assert.ok(app.includes("core.faviconForUrl(tab.url, tab.favicon)"), 'tab/address use faviconForUrl');
  assert.ok(main.includes('core.acceptPageFavicon(tab.url, favicons[0])'), 'page favicon guard');
  // Bundled-first in My Apps / new tab / shortcut source / refresh.
  assert.ok(app.includes('inst.catalogId ? core.bundledCatalogIcon(inst.catalogId)'));
  assert.ok(main.indexOf('bundledIconFile(inst.catalogId)') <
    main.indexOf("inst.icon.startsWith('data:')", main.indexOf('function iconSourceBuffer')),
    'shortcut icon source must prefer bundled over stored generic');
});

test('app / tray / installer icon sets are real and complete', () => {
  const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
  for (const size of sizes) {
    const buf = fs.readFileSync(path.join(ROOT, 'assets', 'icons', `icon-${size}.png`));
    assert.deepStrictEqual(pngSize(buf), { width: size, height: size });
  }
  for (const rel of ['assets/icon.png', 'assets/tray.png', 'assets/tray-template.png',
    'assets/favicon.png', 'build/icon.png']) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.ok(buf.length > 500, `${rel} suspiciously small`);
    pngSize(buf);
  }
  const ico = fs.readFileSync(path.join(ROOT, 'build', 'icon.ico'));
  assert.deepStrictEqual(core.icoSizes(ico), [16, 24, 32, 48, 64, 128, 256]);
  const icns = fs.readFileSync(path.join(ROOT, 'build', 'icon.icns'));
  assert.strictEqual(icns.toString('ascii', 0, 4), 'icns');
  assert.ok(icns.length > 10000, 'icns too small');
  // Per-app shortcut containers built from a catalog icon carry all sizes.
  const gmail = fs.readFileSync(path.join(ROOT, 'assets', 'catalog-icons', 'gmail.png'));
  const built = core.buildIco([16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, png: gmail })));
  assert.deepStrictEqual(core.icoSizes(built), [16, 24, 32, 48, 64, 128, 256]);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('assets/tray-template.png'), 'tray template packaged');
  assert.ok(pkg.build.files.includes('assets/catalog-icons/**'), 'catalog icons packaged');
});
