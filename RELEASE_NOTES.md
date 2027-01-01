Appcrate 1.0.1 — layout, preview, search/history/Settings, hover, right-click and tab fixes.

- Layout that resizes every way: Explore/My Apps cards adapt at small, medium, large and maximized sizes — app names like YouTube and WhatsApp Web no longer truncate, category text never wraps under the Download button, and buttons wrap cleanly instead of overlapping
- Tab hover preview fixed: shows a real captured thumbnail of that exact page (or an honest icon/title card while a tab is sleeping or loading), clamped inside the window, smooth fade/scale, hides on leave
- Settings, Ctrl+K search and history now work over web pages: they open fully visible on top of YouTube or any site instead of being clipped behind the page
- Search remade: Ctrl+K finds open tabs, My Apps, downloadable apps and history, with keyboard navigation; new History (Ctrl+H and the clock button) records real page titles and reopens pages in the app/login they came from, searchable and clearable
- Mouse hover everywhere: clear smooth hover, active and keyboard-focus states on buttons, cards, tabs, menus, toggles and rows in Dark and Light, with tooltips on icon buttons
- Right-click remade: full animated menus with icons for tabs (pin/mute/duplicate/2nd account/split/sleep/copy address/close others/reopen…), groups, catalog and My Apps cards, the address bar and history — clamped to the window, keyboard Esc/arrows, click-outside closes
- Tabs redesigned: animated open/close/switch, clear tab X that fades in on hover/active with red hover (no spin), audio mute button on the tab, sleeping indicator, many-tabs overflow with a search chip, middle-click close, Ctrl+W animated close
- Window controls like Pinloom: on Windows the native themed − □ × overlay (equal hit areas, red X hover, maximize/restore swap, frame follows your theme), macOS traffic lights, equal custom controls on Linux — exactly one set
- Original Appcrate icons: one icon set drawn for Appcrate (voice/mic, mute, search, gear, pin, history, split, sleep and 45 in total), same stroke and squarish corners, repainting with every theme — no emoji
- Group naming and confirm dialogs fixed (they used browser prompts Electron cannot show)

Downloads:
- Windows x64: `Appcrate-1.0.1-x64-Setup.exe`
- macOS Apple silicon: `Appcrate-1.0.1-arm64.dmg` · macOS Intel: `Appcrate-1.0.1-x64.dmg`
- Linux x64: `Appcrate-1.0.1-x86_64.AppImage` or `Appcrate-1.0.1-amd64.deb`

There is no 32-bit Windows build — Electron no longer ships one.

Note: services marked DRM in the catalog (Netflix, Disney+, Spotify…) may refuse playback because they require Widevine. Builds are unsigned, so your OS may show a first-run warning.
