# Bundled catalog icons

One 64x64 PNG per catalog app (`<catalog-id>.png`), each site's own real
favicon / apple-touch-icon / official product icon, shown only to identify
the service being installed. Names and icons belong to their owners.

Bundling them (259 KB for all 71) makes Explore render instantly and
offline instead of firing ~85 remote favicon requests on first launch.
Custom websites still fetch their icon at runtime and cache it locally
(see `fetchIconData` in `src/main.js`).

To refresh an icon: fetch the site's `/apple-touch-icon.png`, its favicon
via Google's favicon service or DuckDuckGo's icon service (mind subdomain
overrides in `src/core.js` — e.g. WhatsApp's icon lives on whatsapp.com,
not web.whatsapp.com), pick the real mark (reject generic globes), resize
to 64x64 on transparency, and save it here. `test/icons.test.js` fails if
any catalog app is missing its icon.
