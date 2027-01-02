'use strict';
// v1.0.3 Google sign-in identity tests. Haidar 2027-01-01 screenshot:
// "Couldn't sign you in — This browser or app may not be secure" in an
// accounts.google.com tab despite the Chrome UA string. Root cause:
// Sec-CH-UA headers + navigator.userAgentData still said Chromium-only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const identity = require('../src/identity');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const win = identity.chromeIdentity({
  platform: 'win32', arch: 'x64', chromeVersion: '140.0.7339.80', locale: 'en-CA',
});

test('UA, brands and hints tell one Chrome story, no Electron tokens', () => {
  assert.match(win.userAgent, /Windows NT 10\.0; Win64; x64.*Chrome\/140\.0\.0\.0 Safari\/537\.36$/);
  assert.doesNotMatch(win.userAgent, /Electron|Appcrate/i);
  assert.deepEqual(win.brands.map((b) => b.brand), ['Chromium', 'Not=A?Brand', 'Google Chrome']);
  assert.ok(win.brands.every((b) => b.brand === 'Not=A?Brand' || b.version === '140'));
  assert.match(win.headers['Sec-CH-UA'], /"Google Chrome";v="140"/);
  assert.match(win.headers['Sec-CH-UA-Full-Version-List'], /"Google Chrome";v="140\.0\.7339\.80"/);
  assert.equal(win.headers['Sec-CH-UA-Platform'], '"Windows"');
  assert.equal(win.headers['Sec-CH-UA-Arch'], '"x86"');
  assert.equal(win.headers['Sec-CH-UA-Mobile'], '?0');
  const mac = identity.chromeIdentity({ platform: 'darwin', arch: 'arm64', chromeVersion: '140.0.1.2', locale: 'fr-CA' });
  assert.match(mac.userAgent, /Macintosh.*Chrome\/140/);
  assert.equal(mac.headers['Sec-CH-UA-Platform'], '"macOS"');
  assert.equal(mac.headers['Sec-CH-UA-Arch'], '"arm"');
  assert.equal(mac.languages[0], 'fr-CA');
});

test('header rewrite replaces Chromium-only hints on Google + https', () => {
  const before = {
    'User-Agent': 'Mozilla/5.0 Electron/39.0 Appcrate/1.0.2 Chrome/140.0.0.0',
    'sec-ch-ua': '"Chromium";v="140", "Not_A Brand";v="99"',
    'Sec-CH-UA-Platform': '"Windows"',
    'Accept': 'text/html',
  };
  const out = identity.rewriteHeaders(before, 'https://accounts.google.com/signin', win);
  assert.equal(out['User-Agent'], win.userAgent);
  assert.doesNotMatch(JSON.stringify(out), /Electron|Appcrate/);
  assert.match(out['Sec-CH-UA'], /"Google Chrome";v="140"/);
  assert.equal(out['sec-ch-ua'], undefined); // no duplicate stale hint
  assert.match(out['Accept-Language'], /^en-CA/);
  assert.equal(out.Accept, 'text/html'); // unrelated headers untouched
  const yt = identity.rewriteHeaders({}, 'https://www.youtube.com/', win);
  assert.match(yt['Sec-CH-UA'], /Google Chrome/);
  const http = identity.rewriteHeaders({}, 'http://example.com/', win);
  assert.equal(http['Sec-CH-UA'], undefined); // hints are https-only, like Chrome
  assert.equal(http['User-Agent'], win.userAgent);
});

test('userAgentData script: brands, languages, no automation fingerprints', () => {
  const script = identity.uaDataScript(win);
  assert.match(script, /Google Chrome/);
  assert.match(script, /userAgentData/);
  assert.match(script, /getHighEntropyValues/);
  assert.match(script, /webdriver/);
  assert.match(script, /'process', 'require'/);
  // Runs cleanly against a fake navigator/window.
  const fakeNav = {};
  const fn = new Function('navigator', 'window', script);
  fn(fakeNav, {});
  assert.equal(fakeNav.userAgentData.platform, 'Windows');
  assert.ok(fakeNav.userAgentData.brands.some((b) => b.brand === 'Google Chrome'));
  assert.equal(fakeNav.webdriver, false);
  assert.equal(fakeNav.languages[0], 'en-CA');
});

test('blocked sign-in detection is specific, fallback is honest', () => {
  assert.equal(identity.isBlockedSignIn({
    url: 'https://accounts.google.com/signin/v2/identifier',
    title: "Couldn't sign you in",
    text: 'This browser or app may not be secure. Try using a different browser.',
  }), true);
  assert.equal(identity.isBlockedSignIn({
    url: 'https://accounts.google.com/signin', title: 'Sign in', text: 'Email or phone',
  }), false);
  assert.equal(identity.isBlockedSignIn({
    url: 'https://example.com/', title: "Couldn't sign you in", text: 'may not be secure',
  }), false);
  const main = read('src/main.js');
  assert.match(main, /Google blocked sign-in here/);
  assert.match(main, /does not transfer into Appcrate/);
  assert.match(main, /armIdentity\(child\.webContents\)/); // popup same UA
  assert.match(main, /onBeforeSendHeaders/);
  assert.match(main, /app\.userAgentFallback/);
  assert.doesNotMatch(main, /proxy-server/); // no proxy in the auth path
  assert.match(main, /session: sessionFor\(tab\.instanceId\)/); // same session popup
});
