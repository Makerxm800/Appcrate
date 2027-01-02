'use strict';
// Browser identity for web views (pure, unit-tested).
//
// Haidar 2027-01-01: Google "Couldn't sign you in — This browser or
// app may not be secure" despite the Chrome user-agent string. The UA
// string alone is not the identity Google checks: Chromium also sends
// Sec-CH-UA client-hint headers and exposes navigator.userAgentData,
// and in Electron both say "Chromium" with no "Google Chrome" brand —
// a mismatch with a UA claiming Chrome, which reads as an embedded
// browser. So every surface must tell one consistent story:
//   UA string = Sec-CH-UA brands = navigator.userAgentData
//   platform/arch/version identical everywhere, no Electron/Appcrate
//   tokens anywhere, auth popups in the same session with the same UA.

function chromeIdentity({ platform, arch, chromeVersion, locale }) {
  const full = String(chromeVersion || '131.0.0.0');
  const major = (full.split('.')[0] || '131').replace(/\D/g, '') || '131';
  const os = platform === 'win32' ? 'Windows NT 10.0; Win64; x64'
    : platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7'
      : 'X11; Linux x86_64';
  const userAgent = `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
  const brands = [
    { brand: 'Chromium', version: major },
    { brand: 'Not=A?Brand', version: '24' },
    { brand: 'Google Chrome', version: major },
  ];
  const fullVersionList = brands.map((b) => ({
    brand: b.brand,
    version: b.brand === 'Not=A?Brand' ? '24.0.0.0' : full,
  }));
  const platformHint = platform === 'win32' ? 'Windows'
    : platform === 'darwin' ? 'macOS' : 'Linux';
  const archHint = arch === 'arm64' ? 'arm' : 'x86';
  const lang = String(locale || 'en-US').replace('_', '-');
  const languages = [...new Set([lang, lang.split('-')[0], 'en-US', 'en'])];
  const quote = (list) => list.map((b) => `"${b.brand}";v="${b.version}"`).join(', ');
  return {
    userAgent, major, fullVersion: full, brands, fullVersionList,
    platformHint, archHint, bitness: '64', mobile: false, model: '',
    platformVersion: platform === 'win32' ? '15.0.0'
      : platform === 'darwin' ? '15.0.0' : '6.0.0',
    languages,
    acceptLanguage: languages.map((l, i) => (i === 0 ? l : `${l};q=${(1 - i * 0.1).toFixed(1)}`)).join(','),
    headers: {
      'Sec-CH-UA': quote(brands),
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Platform': `"${platformHint}"`,
      'Sec-CH-UA-Arch': `"${archHint}"`,
      'Sec-CH-UA-Bitness': '"64"',
      'Sec-CH-UA-Model': '""',
      'Sec-CH-UA-Platform-Version': `"${platform === 'win32' ? '15.0.0' : platform === 'darwin' ? '15.0.0' : '6.0.0'}"`,
      'Sec-CH-UA-Full-Version-List': quote(fullVersionList),
      'Sec-CH-UA-Full-Version': `"${full}"`,
    },
  };
}

const GOOGLE_HOSTS = /(^|\.)(google\.com|google\.[a-z.]+|youtube\.com|youtu\.be|googleapis\.com|gstatic\.com|googleusercontent\.com)$/i;
function isGoogleHost(url) {
  try { return GOOGLE_HOSTS.test(new URL(url).hostname); } catch { return false; }
}
function isGoogleAuthUrl(url) {
  try { return new URL(url).hostname === 'accounts.google.com'; } catch { return false; }
}

// Rewrite outgoing headers so the network story matches the UA story.
// Client hints are replaced on every https request (Chrome sends them
// everywhere); on Google hosts they are added even if Chromium omitted
// them. Electron/Appcrate tokens never survive in User-Agent.
function rewriteHeaders(headers, url, identity) {
  const out = { ...(headers || {}) };
  const set = (name, value) => {
    for (const k of Object.keys(out)) if (k.toLowerCase() === name.toLowerCase()) delete out[k];
    out[name] = value;
  };
  set('User-Agent', identity.userAgent);
  let https = false;
  try { https = new URL(url).protocol === 'https:'; } catch { /* ignore */ }
  if (https) {
    for (const [name, value] of Object.entries(identity.headers)) set(name, value);
    if (isGoogleHost(url)) set('Accept-Language', identity.acceptLanguage);
  }
  return out;
}

// Main-world script (injected before page scripts via CDP
// Page.addScriptToEvaluateOnNewDocument) making navigator tell the
// same story, and removing Electron/automation fingerprints.
function uaDataScript(identity) {
  const data = JSON.stringify({
    brands: identity.brands,
    fullVersionList: identity.fullVersionList,
    mobile: false,
    platform: identity.platformHint,
    architecture: identity.archHint,
    bitness: identity.bitness,
    model: '',
    platformVersion: identity.platformVersion,
    uaFullVersion: identity.fullVersion,
    languages: identity.languages,
    language: identity.languages[0],
  });
  return `(() => { try {
    const d = ${data};
    const uaData = {
      brands: d.brands, mobile: d.mobile, platform: d.platform,
      getHighEntropyValues: (hints) => Promise.resolve(Object.fromEntries(
        (hints || []).filter((h) => h in d || h === 'fullVersionList')
          .map((h) => [h, d[h]]))),
      toJSON: () => ({ brands: d.brands, mobile: d.mobile, platform: d.platform }),
    };
    Object.defineProperty(navigator, 'userAgentData', { get: () => uaData, configurable: true });
    Object.defineProperty(navigator, 'languages', { get: () => d.languages.slice(), configurable: true });
    Object.defineProperty(navigator, 'language', { get: () => d.language, configurable: true });
    Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
    for (const k of ['process', 'require', 'module', '__electron']) {
      try { if (k in window) delete window[k]; } catch (e) {}
    }
  } catch (e) {} })();`;
}

// Google's embedded-browser refusal, detected honestly so the app can
// offer a retry / system-browser fallback instead of a dead end.
function isBlockedSignIn({ url, title, text }) {
  if (!isGoogleAuthUrl(url)) return false;
  const hay = `${title || ''}\n${text || ''}`;
  return /couldn'?t sign you in/i.test(hay)
    && /browser or app may not be secure|not secure|embedded/i.test(hay);
}

module.exports = { chromeIdentity, isGoogleHost, isGoogleAuthUrl, rewriteHeaders, uaDataScript, isBlockedSignIn };
