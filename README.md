# Appcrate

Turn any website into its own desktop app.

Install YouTube, ChatGPT, Discord, Gmail — or literally any website — and run
it in its own window or as a tab, with its own separate login. Two accounts of
the same service? Install it twice; each copy stays signed in separately.

![Appcrate](docs/images/hero.png)

## Features

- **Explore 71 popular apps** — Most popular ranked list, plus Popular for you learned locally from what you install and open — video, AI, chat, mail, music, news, shopping — plus
  **Add website** for anything else, with the site's real icon fetched for you
- **Download this app** — real install with progress, its own shortcut on
  your PC with the site's real icon (Desktop + Start Menu on Windows),
  its own profile/login and taskbar identity, and a warning before
  downloading if your disk is low on space. One Appcrate engine runs
  every app — not a separate program per app. Icons look blank?
  Settings → **Refresh app icons** repairs them
- **Own window or tabs** — your choice per app. Opening an app that is
  already running just shows it, never a second copy. Tabs are better
  than a browser's: a **new tab page** (+ / Ctrl+T) with search and
  paste-a-link, Ctrl/middle-click any link for a new tab of the same
  site, named color **groups** that save and restore, **split view**,
  **sleeping tabs** that free RAM (never while audio/video plays), pin,
  mute, duplicate, reopen closed, drag to reorder, hover previews, and a
  **Ctrl+K palette** searching open tabs, apps and history
- **Paste a link** — Ctrl+V a YouTube (or any) link in Explore, search
  or the new tab page and it opens in that app as a new tab; unknown
  sites offer add-as-app or open-once
- **Separate login per app** — every installed app has its own isolated
  session, in tab mode and window mode alike
- **YouTube and Google sign-in work as themselves** — video, fullscreen,
  mini player always-on-top, real sign-in popups in the app's own login
- **Real Dark / Light / Device** — pick it in Settings (preview cards, one
  tap, instant, no reload): Explore, My Apps, tabs, toolbar, new tab page,
  Settings, menus, search, history, dialogs, toasts, scrollbars and the
  window frame all go genuinely dark or genuinely light, Device follows
  your system live, and your choice is there from the first frame next
  launch. The default style is **Default** — real neutral Dark/Light with
  no tint; Graphite and the other optional styles repaint borders and
  frame too, in both modes, only when you pick one;
  window controls follow (native themed overlay on Windows, traffic
  lights on macOS)
- **Original icons** — one icon set drawn for Appcrate, no emoji; layout
  adapts at every window size and Settings/search/history open on top of
  any web page
- **Tray, notifications, badges, downloads**, find-in-page, zoom, keyboard
  shortcuts (Ctrl+T/W/Tab/1–9, Ctrl+Shift+T, Alt+arrows…)
- **Silent updates** — Appcrate checks GitHub automatically (gear badge +
  one toast per version; schedule or turn off in Settings → Updates),
  shows the new version, size and release notes, then downloads the exact
  installer for your platform/architecture/install type, verifies size and
  checksum, installs silently with no wizard and restarts itself — keeping
  every installed app, login, tab, group, setting and history. macOS dmg
  and Linux deb open their installer honestly instead of faking silent.
  Your downloaded apps are websites, so they are always up to date

## Honest limits

- Services marked **DRM** in the catalog (Netflix, Disney+, Prime Video,
  Spotify…) need Widevine for playback, which Appcrate cannot ship. You can
  browse them, but they may refuse to play video/music.
- Builds are unsigned for now, so Windows/macOS may show a first-run warning.
- Downloads: Windows x64 Setup, macOS arm64 (Apple silicon) and x64 (Intel)
  dmg, Linux x64 AppImage and deb. There is no 32-bit Windows build —
  Electron no longer ships one.

## Run from source

```bash
npm install
npm start
npm test
```

The whole app is set in **Appcrate Sans**, Appcrate's own font — squarish
rounded-rectangle letterforms echoing app tiles, with tile-square dots, a
crossed 7, a dotted 0 and tabular figures. It is a modified derivative of
[Oxanium](https://github.com/sevmeyer/oxanium) by Severin Meyer / The Oxanium
Project Authors, used under the SIL Open Font License 1.1
(`src/renderer/fonts/OFL.txt`); rebuild it with `scripts/build-font.py`.

![Appcrate Sans vs the old font](docs/images/font-preview.png)

Catalog icons are each site's own favicon, shown only to identify the
service you are installing. All names and icons belong to their owners;
Appcrate is not affiliated with them.

Free and open source under the [MIT License](LICENSE).
