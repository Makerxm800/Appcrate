'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/core');
const catalog = require('../src/catalog');

test('every catalog app ships a bundled real icon (no blank Explore tiles)', () => {
  const dir = path.join(__dirname, '..', 'assets', 'catalog-icons');
  let total = 0;
  for (const app of catalog.APPS) {
    const file = path.join(dir, app.id + '.png');
    assert.ok(fs.existsSync(file), `missing bundled icon for ${app.id}`);
    const buf = fs.readFileSync(file);
    total += buf.length;
    assert.ok(buf.length > 300, `${app.id} icon suspiciously small (${buf.length}B)`);
    assert.strictEqual(buf[0], 0x89, `${app.id} icon is not a PNG`);
    assert.strictEqual(buf[1], 0x50, `${app.id} icon is not a PNG`);
  }
  // Whole catalog stays small on disk.
  assert.ok(total < 600 * 1024, `bundled icons too big: ${total}B`);
});

test('icon lookups use the domain that carries the real icon', () => {
  assert.strictEqual(core.iconDomain('https://web.whatsapp.com'), 'whatsapp.com');
  assert.strictEqual(core.iconDomain('https://mail.google.com'), 'gmail.com');
  assert.ok(core.faviconUrl('https://web.whatsapp.com').includes('domain=whatsapp.com'));
  assert.ok(core.faviconUrl('https://www.youtube.com').includes('domain=www.youtube.com'));
});

test('icon candidates are ordered, deduped and real-icon sources only', () => {
  const c = core.iconCandidates('https://web.whatsapp.com');
  assert.strictEqual(c[0], 'https://web.whatsapp.com/apple-touch-icon.png');
  assert.ok(c.some((u) => u.includes('google.com/s2/favicons?domain=whatsapp.com')));
  assert.ok(c.some((u) => u.includes('icons.duckduckgo.com/ip3/whatsapp.com')));
  assert.strictEqual(new Set(c).size, c.length);
});

test('every category has a non-letter glyph fallback', () => {
  for (const cat of catalog.CATEGORIES) {
    const d = core.categoryGlyph(cat);
    assert.ok(d && d.length > 10, `no glyph for ${cat}`);
  }
  assert.ok(core.categoryGlyph('Something else').length > 10);
  assert.strictEqual(core.bundledCatalogIcon('youtube'),
    '../../assets/catalog-icons/youtube.png');
});
