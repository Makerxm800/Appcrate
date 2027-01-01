# Appcrate

Turn any website into its own desktop app.

Install YouTube, ChatGPT, Discord, Gmail — or literally any website — and run
it in its own window or as a tab, with its own separate login. Two accounts of
the same service? Install it twice; each copy stays signed in separately.

![Appcrate](docs/images/hero.png)

## Features

- **Explore 71 popular apps** — Most popular ranked list, plus Popular for you learned locally from what you install and open — video, AI, chat, mail, music, news, shopping — plus
  **Add website** for anything else, with the site's real icon fetched for you
- **Download this app** — real install with progress, its own shortcut on your PC, and a warning before downloading if your disk is low on space
- **Own window or tabs** — your choice per app. Tabs are better than a
  browser's: named color **groups** that save and restore, **split view**,
  **sleeping tabs** that free RAM (never while audio/video plays), pin, mute,
  duplicate, reopen closed, drag to reorder, hover previews, and a
  **Ctrl+K palette** searching open tabs, apps and history
- **Separate login per app** — every installed app has its own isolated
  session, in tab mode and window mode alike
- **YouTube plays for real** — video, fullscreen, mini player always-on-top
- **Themes** — Dark / Light / Device, plus optional styles that repaint the
  whole window including its frame and borders; window controls follow the
  theme too (native themed overlay on Windows, traffic lights on macOS)
- **Original icons** — one icon set drawn for Appcrate, no emoji; layout
  adapts at every window size and Settings/search/history open on top of
  any web page
- **Tray, notifications, badges, downloads**, find-in-page, zoom, keyboard
  shortcuts (Ctrl+T/W/Tab/1–9, Ctrl+Shift+T, Alt+arrows…)
- **Silent updates** — check in Settings; the new version downloads, verifies
  and installs itself, then relaunches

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
