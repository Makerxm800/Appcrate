Appcrate 1.0.3 — the app updater done properly (silent install, automatic restart, everything kept), plus Google sign-in fixed.

- **Find it in one tap**: Settings now has jump buttons (Appearance · Tabs · General · Storage · **Updates** · About) — Updates is no longer buried at the bottom. When a new version exists, a dot appears on the gear button and you get one quiet toast per version, not a nag every launch
- **Automatic checks**: Appcrate checks GitHub when it starts, then every 6 hours / daily / weekly (your pick in Settings → Updates; turn it off any time). Nothing downloads or installs without you tapping install. The check shows your version → the new version, its size, and the release notes right in Settings
- **Silent install + restart**: on Windows the update downloads, verifies its size and checksum, installs silently with no wizard and no console window, then relaunches Appcrate itself. Linux AppImage does the same by swapping the program file and relaunching. macOS (.dmg) and Linux (.deb) honestly open their installer instead — they cannot self-replace silently, and Appcrate says so instead of faking it
- **Everything is kept**: an update replaces the program only. Your installed apps, per-app logins/sessions, open tabs, groups, pins, settings/theme, history, shortcuts/icons and storage are untouched. Open tabs are saved before the restart and reopened by the new version, even if "Restore tabs on launch" is off. If anything fails — no connection, wrong checksum, not enough disk space — nothing is installed, your current version and data stay exactly as they were, and you get the honest error with a retry and a release-page button
- **Right file, never a guess**: the exact installer for your platform, architecture and install type (Windows x64 Setup, macOS Apple silicon/Intel dmg, Linux AppImage *or* .deb matching how you installed). A portable copy is never silently turned into an installed one, and an unsupported architecture gets an honest message instead of a wrong download. Download progress shows percent and size
- **Google sign-in fixed**: "Couldn't sign you in — this browser or app may not be secure" happened because only the user-agent string said Chrome, while the client-hint headers and `navigator.userAgentData` Google cross-checks still said Chromium-only. Now all three tell one consistent Chrome story (same version/platform everywhere, no Electron tokens, sign-in popups in the same session with the same identity, cookies allowed, no proxy in the auth path). If Google still blocks a specific account — it does that for some accounts in any embedded browser — Appcrate now says so honestly with Try again / open-in-browser instead of a dead end
- **Your apps need no updates**: downloaded apps (YouTube, Gmail…) are websites, so they are always on their latest version — this updater is for Appcrate itself, and app settings now say so

Downloads:
- Windows x64: `Appcrate-1.0.3-x64-Setup.exe`
- macOS Apple silicon: `Appcrate-1.0.3-arm64.dmg` · macOS Intel: `Appcrate-1.0.3-x64.dmg`
- Linux x64: `Appcrate-1.0.3-x86_64.AppImage` or `Appcrate-1.0.3-amd64.deb`

There is no 32-bit Windows build — Electron no longer ships one.

Note: services marked DRM in the catalog (Netflix, Disney+, Spotify…) may refuse playback because they require Widevine. Builds are unsigned, so your OS may show a first-run warning.
