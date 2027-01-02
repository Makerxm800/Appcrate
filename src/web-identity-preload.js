'use strict';
// Runs in every web view before page scripts (session preload, main
// world: web views use contextIsolation:false + sandbox:true +
// nodeIntegration:false, so pages still get no Node/Electron globals).
// Main already set a Chrome UA + Sec-CH-UA headers; this makes
// navigator.userAgentData tell the same story — Google cross-checks
// all three on sign-in and refuses Chromium-only brands. Inline-script
// injection and CDP were tried first: Google's CSP blocks the former,
// CDP commands hang in this Electron (both proof-caught).
(function () {
  try {
    var ua = navigator.userAgent || '';
    var m = /Chrome\/(\d+)/.exec(ua);
    if (!m) return;
    var major = m[1];
    var platform = /Windows/.test(ua) ? 'Windows'
      : /Macintosh/.test(ua) ? 'macOS' : 'Linux';
    var brands = [
      { brand: 'Chromium', version: major },
      { brand: 'Not=A?Brand', version: '24' },
      { brand: 'Google Chrome', version: major },
    ];
    var fullVersionList = brands.map(function (b) {
      return { brand: b.brand, version: b.brand === 'Not=A?Brand' ? '24.0.0.0' : major + '.0.0.0' };
    });
    var highEntropy = {
      brands: brands, mobile: false, platform: platform,
      architecture: /arm64|aarch64/i.test(ua) ? 'arm' : 'x86',
      bitness: '64', model: '', platformVersion: '15.0.0',
      uaFullVersion: major + '.0.0.0', fullVersionList: fullVersionList,
    };
    var uaData = {
      brands: brands, mobile: false, platform: platform,
      getHighEntropyValues: function (hints) {
        return Promise.resolve(Object.fromEntries(
          (hints || []).filter(function (k) { return k in highEntropy; })
            .map(function (k) { return [k, highEntropy[k]]; })));
      },
      toJSON: function () { return { brands: brands, mobile: false, platform: platform }; },
    };
    Object.defineProperty(navigator, 'userAgentData',
      { get: function () { return uaData; }, configurable: true });
    Object.defineProperty(navigator, 'webdriver',
      { get: function () { return false; }, configurable: true });
    ['process', 'require', 'module', '__electron'].forEach(function (k) {
      try { if (k in window) delete window[k]; } catch (e) { /* not present */ }
    });
  } catch (e) { /* UA + headers still consistent */ }
})();
