'use strict';
// Pre-paint theme boot: runs in <head> before the stylesheets paint, so a
// window saved in Light (or any style) opens Light on the first frame —
// never a Dark flash that flips a beat later. Main passes the resolved
// scheme/style/platform in the URL; app.js re-applies the same values
// from real state once it loads, and owns every later switch.
(function () {
  var q = new URLSearchParams(location.search);
  var scheme = q.get('scheme');
  var style = q.get('style');
  var platform = q.get('platform');
  var root = document.documentElement;
  if (scheme === 'dark' || scheme === 'light') {
    root.dataset.scheme = scheme;
    root.style.colorScheme = scheme;
  }
  if (/^[a-z]+$/.test(style || '')) root.dataset.style = style;
  if (/^[a-z0-9]+$/.test(platform || '')) root.dataset.platform = platform;
})();
