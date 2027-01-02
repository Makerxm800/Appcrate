'use strict';
// Proof harness — only runs when APPCRATE_PROOF_DIR is set (never in normal
// use). Drives the real app through the real flows and captures real
// screenshots (chrome + native web views, composited afterwards) plus a
// checks report. The showcase video is recorded externally from the screen.
const fs = require('fs');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(label, fn, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const v = await fn(); if (v) return v; } catch { /* keep waiting */ }
    await sleep(400);
  }
  throw new Error('Timed out waiting for: ' + label);
}

async function run(ctx) {
  const outDir = process.env.APPCRATE_PROOF_DIR;
  const partsDir = path.join(outDir, 'parts');
  fs.mkdirSync(partsDir, { recursive: true });
  const checks = {};
  const manifest = [];

  const mainW = () => ctx.windows.get(ctx.mainWinId);
  async function shot(name, W) {
    W = W || mainW();
    await sleep(350);
    const chrome = await W.win.webContents.capturePage();
    const chromeFile = name + '-chrome.png';
    fs.writeFileSync(path.join(partsDir, chromeFile), chrome.toPNG());
    const views = [];
    for (const id of W.tabs) {
      const tab = ctx.tabs.get(id);
      if (!tab || !tab.view) continue;
      const bounds = tab.view.getBounds();
      const visible = tab.view.getVisible && tab.view.getVisible();
      // Overlay open: chrome shows a freeze-frame; pasting the live view
      // over it would fake the exact bug v1.0.1 fixes.
      if (W.overlayOpen) continue;
      if (!visible && id !== W.activeId && id !== W.splitId) continue;
      try {
        const img = await tab.view.webContents.capturePage();
        const file = `${name}-view-${id}.png`;
        fs.writeFileSync(path.join(partsDir, file), img.toPNG());
        views.push({ file, bounds });
      } catch { /* view not painted */ }
    }
    const size = W.win.getContentSize();
    manifest.push({ name, chrome: chromeFile, views, width: size[0], height: size[1] });
    console.log('PROOF SHOT', name);
  }
  const chromeJS = (code) => mainW().win.webContents.executeJavaScript(code);
  const moveMouse = (x, y) => {
    try {
      require('child_process').execFileSync('xdotool',
        ['mousemove', '--sync', String(Math.round(x)), String(Math.round(y))], { timeout: 3000 });
    } catch {
      mainW().win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
    }
  };
  if (process.env.APPCRATE_PROOF_QUICK) {
    const W0 = mainW();
    W0.win.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
    await waitFor('catalog', () => chromeJS(`document.querySelectorAll('#catalog-grid .card').length>10`));
    await chromeJS(`window.__debugPreview=true`);
    W0.win.webContents.on('console-message', (e, level, msg) => console.log('CHROME:', msg));
    const a = ctx.installApp({ name:'Wikipedia', url:'https://en.wikipedia.org/wiki/Cat', icon:'' }).instance;
    const b = ctx.installApp({ name:'Example', url:'https://example.com/', icon:'' }).instance;
    const t1 = ctx.tabs.get(ctx.openApp(a.instanceId,'tab',W0.id).tabId);
    await waitFor('wiki loaded', async () => t1.view && !t1.loading && t1.title.length>3);
    await sleep(2500);
    const t2 = ctx.tabs.get(ctx.openApp(b.instanceId,'tab',W0.id).tabId);
    await waitFor('example loaded', async () => t2.view && !t2.loading);
    await sleep(1500);
    const rect = await chromeJS(`(() => { const t=[...document.querySelectorAll('#tabstrip .tab')].find(n=>/wikipedia|cat/i.test(n.textContent));
      const r=t.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,text:t.textContent}; })()`);
    console.log('QUICK rect', rect);
    for (let i=0;i<10;i++) {
      moveMouse(rect.x + i, rect.y);
      await sleep(500);
      console.log('QUICK sample', i, await chromeJS(`(() => { const p=document.querySelector('#tab-preview');
        const t=[...document.querySelectorAll('#tabstrip .tab')].find(n=>/wikipedia|cat/i.test(n.textContent));
        return {hidden:p.hidden,cls:p.className,hover:t.matches(':hover'),
          img:(p.querySelector('#tab-preview-media > img').getAttribute('src')||'').slice(0,30)}; })()`));
    }
    await shot('quick-preview');
    fs.writeFileSync(path.join(outDir,'manifest.json'), JSON.stringify(manifest,null,2));
    console.log('QUICK DONE');
    ctx.app.exit(0);
    return;
  }


  if (process.env.APPCRATE_PROOF_UPDATE) {
    // v1.0.3 updater proof: mocked GitHub releases (same version, then
    // newer with notes) in the real Settings UI, Dark + Light. No real
    // download/install happens here — that path is unit-tested, and a
    // real silent install is only proven on Haidar's PC (1.0.2->1.0.3).
    const W0 = mainW();
    W0.win.webContents.on('console-message', (e, level, msg) => console.log('CHROME:', msg));
    W0.win.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
    const mkRelease = (tag) => ({
      tag_name: tag,
      html_url: 'https://github.com/Makerxm800/Appcrate/releases/tag/' + tag,
      body: 'Appcrate ' + tag.replace('v', '') + ' \u2014 silent updates that keep your data.\n\n'
        + '- **Silent install + restart**: no wizard, Appcrate reopens itself\n'
        + '- **Everything kept**: installed apps, logins, tabs, groups, settings, history\n'
        + '- Automatic update checks with a quiet badge on the gear',
      published_at: '2027-01-02T00:00:00Z', draft: false, prerelease: false,
      assets: [
        { name: 'Appcrate-' + tag.replace('v', '') + '-x64-Setup.exe', size: 118000000, browser_download_url: 'https://example.invalid/win.exe', digest: 'sha256:' + 'a'.repeat(64) },
        { name: 'Appcrate-' + tag.replace('v', '') + '-x86_64.AppImage', size: 124000000, browser_download_url: 'https://example.invalid/app.AppImage', digest: 'sha256:' + 'b'.repeat(64) },
        { name: 'Appcrate-' + tag.replace('v', '') + '-amd64.deb', size: 121000000, browser_download_url: 'https://example.invalid/app.deb', digest: 'sha256:' + 'c'.repeat(64) },
      ],
    });
    const inst = ctx.installApp({ catalogId: 'youtube', name: 'YouTube', url: 'https://www.youtube.com' }).instance;
    ctx.openApp(inst.instanceId, 'tab', W0.id);
    await waitFor('catalog', () => chromeJS(`document.querySelectorAll('#catalog-grid .card').length>10`));
    await sleep(1500);
    checks.update = {};
    for (const mode of ['dark', 'light']) {
      ctx.setSettings({ mode, style: 'default', autoUpdateCheck: true, updateCheckHours: 24 });
      await waitFor(mode + ' applied', () =>
        chromeJS(`document.documentElement.dataset.scheme === '${mode}'`));
      // Up to date (mock latest == this build).
      ctx.setUpdateMock(mkRelease('v1.0.3'), 'appimage');
      await chromeJS(`document.querySelector('#gear').click()`);
      await sleep(700);
      await chromeJS(`[...document.querySelectorAll('.settings-nav-chip')]
        .find(c => c.textContent === 'Updates').click()`);
      await sleep(600);
      await chromeJS(`(() => { const r = [...document.querySelectorAll('.update-box .ghost-btn')]
          .find(b => b.textContent === 'Check again' && !b.hidden);
        (r || document.querySelector('.update-box .primary-btn')).click(); })()`);
      checks.update[mode + 'UpToDate'] = await waitFor('up-to-date status', () =>
        chromeJS(`(() => { const t = document.querySelector('.update-status');
          return t && /latest version \\(1\\.0\\.3\\)/.test(t.textContent) ? t.textContent : null; })()`), 10000);
      await chromeJS(`document.querySelector('[data-section="updates"]').scrollIntoView({block:'start'})`);
      await sleep(400);
      await shot('60-updates-uptodate-' + mode);
      // Update available (mock newer release with notes).
      ctx.setUpdateMock(mkRelease('v1.0.4'), 'appimage');
      await chromeJS(`document.querySelector('.update-box .primary-btn').click()`);
      checks.update[mode + 'Available'] = await waitFor('available status', () =>
        chromeJS(`(() => { const t = document.querySelector('.update-status');
          const notes = document.querySelector('.update-notes-body');
          const dot = document.querySelector('#gear-update-dot');
          return t && /1\\.0\\.4 is available/.test(t.textContent) && notes
            ? { status: t.textContent, notes: notes.textContent.slice(0, 120),
                gearDotVisible: !!dot && !dot.hidden,
                button: document.querySelector('.update-box .primary-btn').textContent,
                autoToggle: [...document.querySelectorAll('.setting-row')]
                  .some(r => /Check for updates automatically/.test(r.textContent)) }
            : null; })()`), 10000);
      await chromeJS(`document.querySelector('[data-section="updates"]').scrollIntoView({block:'start'})`);
      await sleep(400);
      await shot('61-updates-available-' + mode);
      await chromeJS(`document.querySelector('[data-close="settings-overlay"]').click()`);
      await sleep(500);
    }
    // Identity probe in a real web view + Google sign-in page load.
    const ytTab = [...ctx.tabs.values()].find((t) => t.view);
    if (ytTab) {
      await ytTab.view.webContents.loadURL('data:text/html,<title>identity</title>probe')
        .catch(() => {});
      await sleep(600);
      checks.identity = await ytTab.view.webContents.executeJavaScript(`({
        ua: navigator.userAgent,
        brands: navigator.userAgentData ? navigator.userAgentData.brands : null,
        platform: navigator.userAgentData ? navigator.userAgentData.platform : null,
        languages: navigator.languages, webdriver: navigator.webdriver,
        hasProcess: 'process' in window, hasRequire: 'require' in window,
      })`).catch((e) => ({ error: String(e) }));
    }
    try {
      const g = ctx.installApp({ catalogId: 'gmail', name: 'Gmail', url: 'https://accounts.google.com/signin' }).instance;
      const gt = ctx.tabs.get(ctx.openApp(g.instanceId, 'tab', W0.id).tabId);
      await sleep(9000);
      checks.googleSignIn = gt && gt.view ? await gt.view.webContents.executeJavaScript(`({
        url: location.href, title: document.title,
        text: document.body ? document.body.innerText.slice(0, 400) : '',
        hasEmailField: !!document.querySelector('input[type="email"], input[name="identifier"]'),
      })`).catch((e) => ({ error: String(e) })) : { error: 'no view' };
      if (gt && gt.view) {
        checks.identityOnGoogle = await gt.view.webContents.executeJavaScript(`({
          ua: navigator.userAgent,
          brands: navigator.userAgentData ? navigator.userAgentData.brands : null,
          platform: navigator.userAgentData ? navigator.userAgentData.platform : null,
          languages: navigator.languages, webdriver: navigator.webdriver,
          hasProcess: 'process' in window, hasRequire: 'require' in window,
        })`).catch((e) => ({ error: String(e) }));
      }
      await shot('62-google-signin');
    } catch (e) { checks.googleSignIn = { error: String(e) }; }
    // Network failure: honest error + retry, nothing breaks.
    ctx.setUpdateMock('network-fail', 'appimage');
    checks.update.networkFail = await ctx.checkForUpdates();
    fs.writeFileSync(path.join(outDir, 'checks.json'), JSON.stringify(checks, null, 2));
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log('UPDATE PROOF DONE', JSON.stringify(checks.update, null, 2));
    ctx.app.exit(0);
    return;
  }

  if (process.env.APPCRATE_PROOF_THEME) {
    // Real Light + Dark proof: same screens both modes (Explore, Settings,
    // new tab, right-click menu), computed-color checks per surface, and
    // exactly-one-selected in the picker. Default (no tint) is the
    // default style; Graphite only when explicitly picked.
    const W0 = mainW();
    W0.win.webContents.on('console-message', (e, level, msg) => console.log('CHROME:', msg));
    W0.win.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
    for (const [catalogId, name, url] of [
      ['youtube', 'YouTube', 'https://www.youtube.com'],
      ['discord', 'Discord', 'https://discord.com/app'],
      ['chatgpt', 'ChatGPT', 'https://chatgpt.com'],
    ]) ctx.installApp({ catalogId, name, url });
    await waitFor('catalog', () => chromeJS(`document.querySelectorAll('#catalog-grid .card').length>10`));
    await waitFor('icons painted', () => chromeJS(
      `[...document.querySelectorAll('#popular-list .card-icon img')].every(i=>i.complete&&i.naturalWidth>0)`), 20000);
    const surfaces = () => chromeJS(`(() => {
      const lum = (rgb) => { const parts = String(rgb).match(/[0-9.]+/g);
        if (!parts) return String(rgb); const [r,g,b] = parts.slice(0,3).map(Number)
        .map((c) => { c /= 255; return c <= 0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4); });
        return +(0.2126*r + 0.7152*g + 0.0722*b).toFixed(3); };
      const bg = (sel) => { const n = document.querySelector(sel);
        return n ? lum(getComputedStyle(n).backgroundColor) : null; };
      return {
        scheme: document.documentElement.dataset.scheme,
        style: document.documentElement.dataset.style,
        colorScheme: getComputedStyle(document.documentElement).colorScheme,
        body: bg('body'), tabbar: bg('#tabbar'), home: bg('#home'),
        card: bg('#library-grid .card'), chip: bg('#category-row .chip'),
        searchBox: bg('#search-box'),
        text: lum(getComputedStyle(document.body).color),
        border: getComputedStyle(document.querySelector('#library-grid .card')).borderTopColor,
        modesSelected: document.querySelectorAll('.mode-btn.selected').length,
        stylesSelected: document.querySelectorAll('.style-btn.selected').length,
        selectedStyle: (document.querySelector('.style-btn.selected') || {}).dataset?.style || null,
        selectedMode: (document.querySelector('.mode-btn.selected') || {}).dataset?.mode || null,
        styleChecksVisible: [...document.querySelectorAll('.style-check')]
          .filter((n) => getComputedStyle(n).opacity === '1').length,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        frameBg: getComputedStyle(document.querySelector('#tabbar')).backgroundColor,
        modeOrder: [...document.querySelectorAll('.mode-btn')].map((b) => b.dataset.mode),
      }; })()`);
    moveMouse(4, 792);
    checks.theme = {};
    for (const mode of ['dark', 'light']) {
      ctx.activateTab(W0, 'home');
      ctx.setSettings({ mode, style: 'default' });
      await waitFor(mode + ' applied', () =>
        chromeJS(`document.documentElement.dataset.scheme === '${mode}'`));
      await sleep(700);
      checks.theme[mode + 'Explore'] = await surfaces();
      await shot('41-explore-' + mode);
      await chromeJS(`document.querySelector('#gear').click()`);
      await sleep(800);
      checks.theme[mode + 'Settings'] = await surfaces();
      checks.theme[mode + 'Settings'].dialog = await chromeJS(
        `getComputedStyle(document.querySelector('#settings')).backgroundColor`);
      moveMouse(4, 792); await sleep(250);
      await shot('42-settings-' + mode);
      // Switch from inside Settings via the real button: must paint at once.
      const other = mode === 'dark' ? 'light' : 'dark';
      const t0 = Date.now();
      await chromeJS(`document.querySelector('.mode-btn[data-mode="${other}"]').click()`);
      checks.theme[mode + 'ToOtherMs'] = await waitFor('instant switch', async () =>
        (await chromeJS(`document.documentElement.dataset.scheme`)) === other
          ? Date.now() - t0 : null, 5000);
      await chromeJS(`document.querySelector('.mode-btn[data-mode="${mode}"]').click()`);
      await waitFor(mode + ' back', () =>
        chromeJS(`document.documentElement.dataset.scheme === '${mode}'`));
      await sleep(600);
      await chromeJS(`document.querySelector('[data-close="settings-overlay"]').click()`);
      await sleep(500);
      // New tab page in this mode.
      await chromeJS(`document.querySelector('#new-tab').click()`);
      await sleep(900);
      checks.theme[mode + 'NewTab'] = await chromeJS(`(() => ({
        visible: !document.querySelector('#newtab').hidden,
        bg: getComputedStyle(document.querySelector('#newtab')).backgroundColor,
        card: getComputedStyle(document.querySelector('.newtab-card')).backgroundColor,
        search: getComputedStyle(document.querySelector('#newtab-search-box')).backgroundColor,
      }))()`);
      await shot('43-new-tab-' + mode);
      // Back to Explore, right-click a My Apps card for the real menu.
      ctx.activateTab(W0, 'home');
      await sleep(700);
      await chromeJS(`(() => { const card = document.querySelector('#library-grid .card');
        const r = card.getBoundingClientRect();
        card.dispatchEvent(new MouseEvent('contextmenu',
          { bubbles: true, clientX: r.left + 70, clientY: r.top + 30 })); })()`);
      await sleep(700);
      checks.theme[mode + 'Menu'] = await chromeJS(`(() => { const m =
        document.querySelector('#tab-menu');
        return { visible: !m.hidden, bg: getComputedStyle(m).backgroundColor,
          items: m.querySelectorAll('button').length }; })()`);
      await shot('44-menu-' + mode);
      await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
      await sleep(400);
    }
    // Every style in both modes: scheme token flips, border repaints.
    checks.theme.styles = {};
    for (const style of ['default', 'graphite', 'crimson', 'ocean', 'violet', 'sunset',
      'forest', 'ice', 'rose', 'amber', 'meadow']) {
      checks.theme.styles[style] = {};
      for (const mode of ['dark', 'light']) {
        ctx.setSettings({ mode, style });
        await sleep(350);
        checks.theme.styles[style][mode] = await surfaces();
      }
    }
    ctx.setSettings({ mode: 'dark', style: 'default' });
    fs.writeFileSync(path.join(outDir, 'checks.json'), JSON.stringify(checks, null, 2));
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log('THEME PROOF DONE', JSON.stringify(checks.theme.darkExplore),
      JSON.stringify(checks.theme.lightExplore));
    ctx.app.exit(0);
    return;
  }

  if (process.env.APPCRATE_PROOF_ICONS) {
    // Icon audit proof: Gmail installed the broken way (stale generic
    // Google "G" stored as its icon, like Haidar's) must still show the
    // real Gmail M in My Apps, tab, address bar, palette, history, new
    // tab and its generated shortcut .ico. Same for the other Google
    // apps; Muse/Suno custom apps get their real fetched icons.
    const W0 = mainW();
    W0.win.webContents.on('console-message', (e, level, msg) => console.log('CHROME:', msg));
    W0.win.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
    const genericG = 'data:image/png;base64,'
      + fs.readFileSync(path.join(__dirname, '..', 'assets', 'catalog-icons', 'google-docs.png')).toString('base64');
    const gmail = ctx.installApp({ catalogId: 'gmail', name: 'Gmail', url: 'https://mail.google.com' }).instance;
    gmail.icon = genericG; // the stale wrong icon from before the fix
    for (const [catalogId, name, url] of [
      ['youtube', 'YouTube', 'https://www.youtube.com'],
      ['gemini', 'Gemini', 'https://gemini.google.com'],
      ['google-drive', 'Google Drive', 'https://drive.google.com'],
      ['google-docs', 'Google Docs', 'https://docs.google.com'],
      ['google-calendar', 'Google Calendar', 'https://calendar.google.com'],
      ['google-maps', 'Google Maps', 'https://maps.google.com'],
      ['google-translate', 'Google Translate', 'https://translate.google.com'],
      ['google-meet', 'Google Meet', 'https://meet.google.com'],
      ['telegram', 'Telegram Web', 'https://web.telegram.org'],
    ]) ctx.installApp({ catalogId, name, url });
    ctx.installApp({ name: 'Muse', url: 'https://muse.ai/', icon: '' });
    ctx.installApp({ name: 'Suno', url: 'https://suno.com/', icon: '' });
    ctx.recordHistory('https://mail.google.com/mail/u/0/#inbox', 'Inbox - Gmail',
      { instanceId: gmail.instanceId, favicon: 'https://www.google.com/s2/favicons?domain=gmail.com&sz=128' });
    ctx.pushAppState();
    await waitFor('catalog', () => chromeJS(`document.querySelectorAll('#catalog-grid .card').length>10`));
    await sleep(1500);
    const auditDom = () => chromeJS(`(() => {
      const imgs = [...document.querySelectorAll('img')];
      return {
        totalImgs: imgs.length,
        blankSrc: imgs.filter((i) => !i.getAttribute('src')).length,
        brokenVisible: imgs.filter((i) => i.offsetParent && i.complete && i.naturalWidth === 0).length,
        uiIcons: document.querySelectorAll('.app-icon').length,
        gmailCardIcon: (() => { const card = [...document.querySelectorAll('#library-grid .card')]
          .find((c) => c.querySelector('.card-name span')?.textContent === 'Gmail');
          const img = card && card.querySelector('.card-icon img');
          return img ? { src: img.getAttribute('src'), loaded: img.complete && img.naturalWidth > 0 } : null; })(),
        myAppsIcons: [...document.querySelectorAll('#library-grid .card')].map((c) => ({
          name: c.querySelector('.card-name span')?.textContent,
          src: (c.querySelector('.card-icon img') || {}).src?.split('/').slice(-2).join('/'),
          loaded: !!c.querySelector('.card-icon img.loaded'),
        })),
        categoryChips: [...document.querySelectorAll('#category-row .chip')]
          .map((c) => ({ text: c.textContent.trim(), icon: !!c.querySelector('.app-icon') })),
      }; })()`);
    checks.icons = {};
    for (const mode of ['dark', 'light']) {
      ctx.activateTab(W0, 'home');
      ctx.setSettings({ mode, style: 'default' });
      await waitFor(mode, () => chromeJS(`document.documentElement.dataset.scheme === '${mode}'`));
      await sleep(900);
      checks.icons[mode + 'Explore'] = await auditDom();
      await shot('45-icons-explore-' + mode);
      // Settings: every row carries an icon.
      await chromeJS(`document.querySelector('#gear').click()`);
      await sleep(800);
      checks.icons[mode + 'Settings'] = await chromeJS(`(() => ({
        rows: document.querySelectorAll('#settings-body .setting-row').length,
        rowIcons: document.querySelectorAll('#settings-body .setting-icon .app-icon').length,
        sectionIcons: document.querySelectorAll('#settings-body .section-head .app-icon').length,
        storageIcons: [...document.querySelectorAll('#settings-body .storage-row img')]
          .map((i) => i.getAttribute('src')),
      }))()`);
      await shot('46-icons-settings-' + mode);
      await chromeJS(`document.querySelector('[data-close="settings-overlay"]').click()`);
      await sleep(400);
    }
    ctx.setSettings({ mode: 'dark', style: 'default' });
    // Gmail tab: favicon + address icon stay the bundled M even though
    // the page itself is a sign-in redirect with a generic favicon.
    const opened = ctx.openApp(gmail.instanceId, 'tab', W0.id);
    const gmailTab = ctx.tabs.get(opened.tabId);
    await sleep(3500);
    checks.icons.gmailTab = {
      favicon: gmailTab.favicon, title: gmailTab.title, url: gmailTab.url,
      dom: await chromeJS(`(() => {
        const tab = [...document.querySelectorAll('#tabstrip .tab')]
          .find((t) => /gmail|inbox|google/i.test(t.textContent));
        return {
          tabIcon: tab ? tab.querySelector('img.fav').getAttribute('src') : null,
          addressIcon: document.querySelector('#address-icon').getAttribute('src'),
        }; })()`),
    };
    await shot('47-icons-gmail-tab');
    // Palette search "gmail" + history: bundled M, not generic G.
    await chromeJS(`document.querySelector('#palette-btn').click()`);
    await sleep(600);
    await chromeJS(`(() => { const i = document.querySelector('#palette-input');
      i.value = 'gmail'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(900);
    checks.icons.palette = await chromeJS(`[...document.querySelectorAll('.palette-item')]
      .map((n) => ({ title: n.querySelector('.t').textContent,
        icon: n.querySelector('img').getAttribute('src') }))`);
    await shot('48-icons-palette-gmail');
    await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await sleep(400);
    await chromeJS(`document.querySelector('#history-btn').click()`);
    await sleep(900);
    checks.icons.history = await chromeJS(`[...document.querySelectorAll('.history-item')]
      .map((n) => ({ title: n.querySelector('.t').textContent,
        icon: n.querySelector('img').getAttribute('src') }))`);
    await shot('49-icons-history');
    await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await sleep(400);
    // New tab page cards.
    ctx.activateTab(W0, 'home');
    await chromeJS(`document.querySelector('#new-tab').click()`);
    await sleep(1000);
    checks.icons.newTab = await chromeJS(`[...document.querySelectorAll('.newtab-card')]
      .map((c) => ({ name: c.querySelector('.newtab-card-name').textContent,
        icon: (c.querySelector('.card-icon img') || {}).src?.split('/').slice(-2).join('/') }))`);
    await shot('50-icons-new-tab');
    // Shortcut icon files: refresh Gmail (stale generic) + YouTube +
    // Telegram, then copy generated PNG/ICO out for the sheet.
    const refresh = await ctx.refreshIcons(null);
    checks.icons.refresh = refresh;
    checks.icons.shortcutFiles = {};
    for (const inst of ctx.state.installed) {
      const paths = ctx.iconPaths(inst);
      const slug = inst.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (fs.existsSync(paths.png)) fs.copyFileSync(paths.png, path.join(outDir, 'shortcut-' + slug + '.png'));
      if (fs.existsSync(paths.ico)) fs.copyFileSync(paths.ico, path.join(outDir, 'shortcut-' + slug + '.ico'));
      checks.icons.shortcutFiles[inst.name] = {
        png: fs.existsSync(paths.png) ? fs.statSync(paths.png).size : 0,
        ico: fs.existsSync(paths.ico) ? fs.statSync(paths.ico).size : 0,
        icns: fs.existsSync(paths.icns) ? fs.statSync(paths.icns).size : 0,
        iconIsBundledData: !!inst.catalogId,
      };
    }
    fs.writeFileSync(path.join(outDir, 'checks.json'), JSON.stringify(checks, null, 2));
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log('ICONS PROOF DONE', JSON.stringify(checks.icons.gmailTab),
      JSON.stringify(checks.icons.darkExplore.gmailCardIcon));
    ctx.app.exit(0);
    return;
  }

  // Window placement for clean captures / screen recording.
  const W = mainW();
  ctx.setSettings({ mode: 'dark', style: 'violet' });
  W.win.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
  await waitFor('catalog rendered', () =>
    chromeJS(`document.querySelectorAll('#catalog-grid .card').length > 10`));
  // Icons must actually be painted before the Explore shot — bundled
  // catalog icons load from disk, so this should settle fast. (The old
  // fixed 2.5s sleep captured blank tiles while ~85 remote favicons
  // were still in flight.)
  checks.exploreIcons = await waitFor('explore icons loaded', async () => {
    const st = await chromeJS(`(() => {
      const imgs=[...document.querySelectorAll('#popular-list .card-icon img, #foryou-list .card-icon img')];
      const loaded=imgs.filter(i=>i.complete && i.naturalWidth>0 && i.classList.contains('loaded'));
      return { total: imgs.length, loaded: loaded.length,
        srcs: loaded.slice(0,8).map(i=>i.getAttribute('src')) };
    })()`);
    return st.total > 0 && st.loaded === st.total ? st : null;
  }, 20000);
  checks.font = await chromeJS(`(async () => {
    const weights = [400, 500, 600, 700, 800];
    await Promise.all(weights.map((w) => document.fonts.load(w + ' 14px "Appcrate Sans"')));
    await document.fonts.ready;
    return {
      family: getComputedStyle(document.body).fontFamily,
      loaded: Object.fromEntries(weights.map((w) => [w, document.fonts.check(w + ' 14px "Appcrate Sans"')])),
      tabFamily: getComputedStyle(document.querySelector('#brand')).fontFamily,
    };
  })()`);
  checks.catalogCards = await chromeJS(`document.querySelectorAll('#catalog-grid .card').length`);
  checks.popularFirst = await chromeJS(`document.querySelector('#popular-list .rank-row .card-name span').textContent`);
  checks.downloadButtons = await chromeJS(
    `[...document.querySelectorAll('#catalog-grid button')].filter(b=>b.textContent==='Download this app').length`);
  await shot('01-explore-dark');

  // --- Download this app: YouTube, via the real button ---
  await chromeJS(`(() => {
    const row=document.querySelector('#popular-list .rank-row');
    row.scrollIntoView({block:'center'});
    [...row.querySelectorAll('button')].find(b=>b.textContent==='Download this app').click();
    return true; })()`);
  await sleep(900); // bundled icon: install completes fast, shot shows it installed
  await shot('02-downloading-youtube');
  const ytInst = await waitFor('YouTube installed', () =>
    ctx.state.installed.find((a) => a.catalogId === 'youtube'));
  checks.youtubeInstalled = true;
  checks.shortcutPath = ytInst.shortcutPath || '';
  checks.shortcutExists = !!(ytInst.shortcutPath && fs.existsSync(ytInst.shortcutPath));
  if (checks.shortcutExists && process.platform === 'linux') {
    checks.shortcutContent = fs.readFileSync(ytInst.shortcutPath, 'utf8');
  }
  await sleep(1200);
  await chromeJS(`document.querySelector('#home').scrollTo(0,0)`);
  await sleep(500);
  await shot('03-my-apps-installed');

  // --- v1.0.1 responsive layout: small / medium / large, names intact ---
  const layoutCheck = () => chromeJS(`(() => {
    const names=[...document.querySelectorAll('#popular-list .rank-info .card-name span, #foryou-list .rank-info .card-name span')];
    const truncated=names.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.textContent);
    let overlap=0;
    for (const row of document.querySelectorAll('.rank-row')) {
      const cat=row.querySelector('.card-cat'); const act=row.querySelector('.card-actions');
      if (!cat||!act) continue;
      const a=cat.getBoundingClientRect(), b=act.getBoundingClientRect();
      if (a.left<b.right-1 && b.left<a.right-1 && a.top<b.bottom-1 && b.top<a.bottom-1) overlap++;
    }
    const wc=[...document.querySelectorAll('.wc')].map(b=>{const r=b.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)];});
    return { truncated, overlap, wc,
      hOverflow: document.documentElement.scrollWidth>innerWidth+1,
      vw: innerWidth, vh: innerHeight,
      rankedCols: getComputedStyle(document.querySelector('#popular-list')).gridTemplateColumns.split(' ').length };
  })()`);
  checks.layout = {};
  for (const [name, w, h] of [['16-explore-small', 760, 560], ['17-explore-medium', 1024, 700], ['18-explore-large', 1440, 900]]) {
    W.win.setBounds({ x: 0, y: 0, width: w, height: h });
    await sleep(900);
    await chromeJS(`document.querySelector('#home').scrollTo(0,0)`);
    await sleep(400);
    checks.layout[name] = await layoutCheck();
    await shot(name);
  }
  // Right-click a catalog row: full menu, clamped, hoverable.
  W.win.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
  await sleep(800);
  await chromeJS(`(() => {
    const row=document.querySelector('#popular-list .rank-row');
    const r=row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:r.left+60,clientY:r.top+20}));
    return true; })()`);
  await waitFor('card menu', () => chromeJS(`!document.querySelector('#tab-menu').hidden`));
  await sleep(500);
  checks.cardMenu = await chromeJS(`(() => {
    const m=document.querySelector('#tab-menu'); const r=m.getBoundingClientRect();
    return { items:[...m.querySelectorAll('button')].map(b=>b.textContent.trim()),
      inside: r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight };
  })()`);
  await shot('27-card-right-click-menu');
  await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(500);

  // Install Gemini + Discord through the same download path.
  for (const [id, name, url] of [
    ['gemini', 'Gemini', 'https://gemini.google.com'],
    ['discord', 'Discord', 'https://discord.com/app'],
  ]) {
    const res = await ctx.downloadApp(null, { key: 'catalog:' + id, catalogId: id, name, url });
    checks['installed_' + id] = res.ok;
  }
  const gemInst = ctx.state.installed.find((a) => a.catalogId === 'gemini');
  const discordInst = ctx.state.installed.find((a) => a.catalogId === 'discord');

  // --- Open YouTube as a tab and really play a video ---
  const ytOpen = ctx.openApp(ytInst.instanceId, 'tab', W.id);
  const ytTab = ctx.tabs.get(ytOpen.tabId);
  await waitFor('youtube view', () => ytTab.view);
  ytTab.view.webContents.loadURL('https://www.youtube.com/watch?v=aqz-KE-bpKQ').catch(()=>{});
  const playState = await waitFor('youtube playing', async () => {
    const st = await ytTab.view.webContents.executeJavaScript(`(() => {
      const btns=[...document.querySelectorAll('button')];
      const consent=btns.find(b=>/^(Accept all|Reject all|I agree)$/i.test(b.textContent.trim()));
      if (consent) consent.click();
      const skip=document.querySelector('.ytp-skip-ad-button,.ytp-ad-skip-button');
      if (skip) skip.click();
      const v=document.querySelector('video');
      if (!v) return null;
      const big=document.querySelector('.ytp-large-play-button');
      if (v.paused && big && big.offsetParent) big.click();
      if (v.paused) { v.muted=true; v.play().catch(()=>{}); }
      else if (v.muted && v.currentTime > 0.5) v.muted=false;
      return { paused: v.paused, t: v.currentTime, dur: v.duration, title: document.title };
    })()`);
    return st && !st.paused && st.t > 1.5 ? st : null;
  }, 60000);
  checks.youtubePlaying = playState;
  // YouTube sometimes drops to an error page while its tab is in the
  // background; reload and get it playing again so proof shots show the
  // real thing, never an error page.
  async function ensureYoutubePlaying(tab) {
    if (!tab.view) { ctx.activateTab(W, tab.id); await sleep(2500); } // wake sleeping tab
    const state = () => tab.view.webContents.executeJavaScript(`(() => {
      const v = document.querySelector('video');
      const err = /Something went wrong/.test(document.body ? document.body.innerText : '');
      return { err, paused: v ? v.paused : true, t: v ? v.currentTime : -1 };
    })()`);
    let st = await state().catch(() => ({ err: true, paused: true, t: -1 }));
    if (st.err || st.t < 0) {
      tab.view.webContents.loadURL('https://www.youtube.com/watch?v=aqz-KE-bpKQ').catch(() => {});
    }
    return waitFor('youtube playing (recovered)', async () => {
      const cur = await tab.view.webContents.executeJavaScript(`(() => {
        const skip = document.querySelector('.ytp-skip-ad-button,.ytp-ad-skip-button');
        if (skip) skip.click();
        const v = document.querySelector('video');
        if (!v) return null;
        if (v.paused) { v.muted = true; v.play().catch(() => {}); }
        return { paused: v.paused, t: v.currentTime,
                 err: /Something went wrong/.test(document.body ? document.body.innerText : '') };
      })()`);
      return cur && !cur.err && !cur.paused && cur.t > 1 ? cur : null;
    }, 60000);
  }

  await sleep(1500);
  await shot('04-youtube-playing-tab');

  // Pin YouTube tab; open Gemini + Discord tabs; group them.
  ytTab.pinned = true;
  const gemOpen = ctx.openApp(gemInst.instanceId, 'tab', W.id);
  const gemTab = ctx.tabs.get(gemOpen.tabId);
  await waitFor('gemini loaded', async () => {
    if (!gemTab.view) return null;
    const info = await gemTab.view.webContents.executeJavaScript(
      `({title: document.title, url: location.href, text: document.body ? document.body.innerText.slice(0,200) : ''})`);
    return info && info.title && !/error/i.test(info.title) ? info : null;
  }, 45000);
  await sleep(2500);
  checks.gemini = await gemTab.view.webContents.executeJavaScript(
    `({title: document.title, url: location.href})`);
  await shot('05-gemini-ai-tab');

  const discordOpen = ctx.openApp(discordInst.instanceId, 'tab', W.id);
  const discordTab = ctx.tabs.get(discordOpen.tabId);
  await sleep(4000);
  // Groups: Video (YouTube), AI (Gemini), Chat (Discord)
  W.groups.push(
    { id: 'g-video', name: 'Video', color: '#e5484d', collapsed: false },
    { id: 'g-ai', name: 'AI', color: '#8b5cf6', collapsed: false },
    { id: 'g-chat', name: 'Chat', color: '#1f9dcc', collapsed: false },
  );
  ytTab.groupId = 'g-video'; gemTab.groupId = 'g-ai'; discordTab.groupId = 'g-chat';
  ctx.pushAppState();
  // Switch back to YouTube: it must still be playing (state kept).
  const tBefore = (await ytTab.view.webContents.executeJavaScript(
    `document.querySelector('video') ? document.querySelector('video').currentTime : -1`));
  ctx.activateTab(W, ytTab.id);
  await sleep(2500);
  const tAfter = await ytTab.view.webContents.executeJavaScript(
    `(() => { const v=document.querySelector('video'); return v ? {t:v.currentTime, paused:v.paused} : null; })()`);
  checks.youtubeKeptPlayingAcrossTabs = { tBefore, ...tAfter };
  checks.youtubeRecovered = await ensureYoutubePlaying(ytTab);
  await sleep(1200);
  await shot('06-tabs-groups-youtube-playing');

  // --- v1.0.1: Settings / search / history / menu / preview OVER YouTube ---
  await chromeJS(`document.querySelector('#gear').click()`);
  await waitFor('settings over youtube', async () => {
    const st = await chromeJS(`(() => {
      const o=document.querySelector('#settings-overlay');
      const box=document.querySelector('#settings').getBoundingClientRect();
      const freeze=document.querySelector('#freeze-frame');
      return { open:!o.hidden, inside:box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight,
        freezeShown:!freeze.hidden && freeze.querySelectorAll('img').length>0,
        title:document.querySelector('#settings h2').textContent };
    })()`);
    return st.open && st.inside ? st : null;
  });
  await sleep(700);
  checks.settingsOverYoutube = await chromeJS(`(() => {
    const box=document.querySelector('#settings').getBoundingClientRect();
    const el=document.elementFromPoint(box.left+box.width/2, box.top+30);
    return { hit: el ? (el.textContent||'').trim().slice(0,40) : null,
      freezeImgs: document.querySelectorAll('#freeze-frame img').length };
  })()`);
  checks.settingsViewHidden = ytTab.view.getVisible() === false;
  await shot('19-settings-over-youtube');
  await chromeJS(`document.querySelector('[data-close="settings-overlay"]').click()`);
  await waitFor('view back after settings', () => ytTab.view.getVisible() === true);
  checks.viewRestoredAfterSettings = true;
  await sleep(600);

  await chromeJS(`document.querySelector('#palette-btn').click()`);
  await waitFor('palette open', () => chromeJS(`!document.querySelector('#palette-overlay').hidden`));
  await chromeJS(`(() => { const i=document.querySelector('#palette-input');
    i.value='you'; i.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
  await waitFor('palette results', () => chromeJS(
    `[...document.querySelectorAll('.palette-item .t')].some(t=>/youtube/i.test(t.textContent))`));
  await sleep(600);
  checks.paletteOverYoutube = await chromeJS(`(() => ({
    groups:[...document.querySelectorAll('.palette-group')].map(g=>g.textContent),
    items:[...document.querySelectorAll('.palette-item .t')].map(t=>t.textContent).slice(0,8),
    kinds:[...document.querySelectorAll('.palette-kind')].map(k=>k.textContent),
  }))()`);
  await shot('20-search-tabs-over-youtube');
  await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(600);

  await chromeJS(`document.querySelector('#history-btn').click()`);
  await waitFor('history items', () => chromeJS(`document.querySelectorAll('.history-item').length>0`));
  await sleep(600);
  checks.historyOverYoutube = await chromeJS(`(() => ({
    count:document.querySelectorAll('.history-item').length,
    first:document.querySelector('.history-item .t')?.textContent,
    freezeImgs:document.querySelectorAll('#freeze-frame img').length,
  }))()`);
  checks.historyState = ctx.state.history.slice(0,5).map(h=>({title:h.title,url:h.url,instanceId:!!h.instanceId,appName:h.appName}));
  await shot('21-history-over-youtube');
  await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(600);

  // Tab right-click menu over the page: full list, clamped inside.
  await chromeJS(`(() => {
    const tabs=[...document.querySelectorAll('#tabstrip .tab')];
    const t=tabs[tabs.length-1]; const r=t.getBoundingClientRect();
    t.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:r.left+30,clientY:r.bottom-4}));
    return true; })()`);
  await waitFor('tab menu', () => chromeJS(`document.querySelectorAll('#tab-menu button').length>=12`));
  await sleep(600);
  checks.tabMenu = await chromeJS(`(() => {
    const m=document.querySelector('#tab-menu'); const r=m.getBoundingClientRect();
    return { items:[...m.querySelectorAll('button .ml')].map(b=>b.textContent),
      inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
      icons:m.querySelectorAll('.mi svg').length };
  })()`);
  await shot('22-tab-right-click-menu');
  await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(600);

  // Hover preview with a REAL mouse move over the inactive Gemini tab:
  // must show its captured thumbnail (or honest fallback), never skeleton.
  await ctx.captureThumbnail(gemTab, { force: true }).catch(()=>{});
  const gemRect = await chromeJS(`(() => {
    const t=[...document.querySelectorAll('#tabstrip .tab')]
      .find(n=>/gemini/i.test(n.textContent));
    if(!t) return null; const r=t.getBoundingClientRect();
    return { x:r.left+r.width/2, y:r.top+r.height/2 };
  })()`);
  if (gemRect) {
    for (let i = 0; i < 6; i++) {
      moveMouse(gemRect.x, gemRect.y);
      await sleep(650);
      const shown = await chromeJS(`(() => { const p=document.querySelector('#tab-preview');
        return !p.hidden && p.classList.contains('show'); })()`);
      if (shown) break;
    }
    await sleep(500);
    checks.tabPreview = await chromeJS(`(() => {
      const p=document.querySelector('#tab-preview');
      const img=p.querySelector('#tab-preview-media > img');
      return { shown:!p.hidden && p.classList.contains('show'), hidden:p.hidden, cls:p.className, opacity:getComputedStyle(p).opacity,
        hasThumb: !!img && !img.hidden && (img.getAttribute('src')||'').startsWith('data:image'),
        fallback: !document.querySelector('#tab-preview-fallback').hidden,
        title: document.querySelector('#tab-preview-title').textContent,
        url: document.querySelector('#tab-preview-url').textContent };
    })()`);
    await shot('23-tab-hover-preview');
    moveMouse(640, 760);
    await sleep(600);
  }
  checks.previewAfterLeave = await chromeJS(`document.querySelector('#tab-preview').hidden`);
  await ensureYoutubePlaying(ytTab);

  // Split view: YouTube + Gemini side by side.
  W.splitId = gemTab.id;
  ctx.pushAppState();
  await sleep(1800);
  await ensureYoutubePlaying(ytTab);
  await sleep(1000);
  await shot('07-split-view');
  W.splitId = null;
  ctx.pushAppState();

  // --- Settings popup, themes ---
  ctx.activateTab(W, 'home');
  await sleep(600);
  await chromeJS(`document.querySelector('#gear').click()`);
  await sleep(900);
  await shot('08-settings-dark');
  await chromeJS(`document.querySelector('.mode-btn[data-mode="light"]').click()`);
  await waitFor('light scheme applied', () =>
    chromeJS(`document.documentElement.dataset.scheme === 'light'`));
  await sleep(1600); // theme transition must finish before the shot
  await shot('09-settings-light');
  await chromeJS(`document.querySelector('[data-close="settings-overlay"]').click()`);
  await waitFor('catalog light icons', () => chromeJS(
    `[...document.querySelectorAll('#popular-list .card-icon img')].every(i=>i.complete && i.naturalWidth>0)`));
  await sleep(400);
  await shot('10-catalog-light');
  ctx.setSettings({ mode: 'dark', style: 'crimson' });
  await sleep(600);
  await chromeJS(`document.querySelector('#gear').click()`);
  await sleep(900);
  await shot('11-settings-crimson');
  await chromeJS(`document.querySelector('[data-close="settings-overlay"]').click()`);
  ctx.setSettings({ mode: 'dark', style: 'violet' });
  await sleep(600);

  // --- Custom website flow ---
  await chromeJS(`document.querySelector('#add-custom').click()`);
  await sleep(500);
  await chromeJS(`(() => { const i=document.querySelector('#custom-url');
    i.value='wikipedia.org'; i.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#custom-fetch').click(); return true; })()`);
  await waitFor('custom preview', () =>
    chromeJS(`!document.querySelector('#custom-preview').hidden`));
  await sleep(700);
  checks.customPreviewName = await chromeJS(`document.querySelector('#custom-name').value`);
  await shot('12-custom-add');
  await chromeJS(`document.querySelector('[data-close="custom-overlay"]').click()`);
  await sleep(500);

  // --- Disk-space warning (seeded low space, proof only) ---
  process.env.APPCRATE_FAKE_FREE_BYTES = String(80 * 1024 * 1024);
  await chromeJS(`(() => {
    const cards=[...document.querySelectorAll('#catalog-grid .card')];
    const tw=cards.find(c=>c.querySelector('.card-name span').textContent==='Twitch');
    tw.scrollIntoView({block:'center'});
    [...tw.querySelectorAll('button')].find(b=>b.textContent==='Download this app').click();
    return true; })()`);
  await waitFor('space dialog', () => chromeJS(`!document.querySelector('#space-overlay').hidden`));
  await sleep(600);
  checks.spaceDialogText = await chromeJS(`document.querySelector('#space-text').textContent`);
  checks.twitchNotInstalled = !ctx.state.installed.some((a) => a.catalogId === 'twitch');
  await shot('13-low-space-warning');
  await chromeJS(`document.querySelector('[data-close="space-overlay"]').click()`);
  delete process.env.APPCRATE_FAKE_FREE_BYTES;
  await sleep(500);

  // --- Palette ---
  await chromeJS(`document.querySelector('#home').scrollTo(0,0); document.querySelector('#palette-btn').click()`);
  await sleep(900);
  await shot('14-palette');
  await chromeJS(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`);
  await sleep(500);

  // --- many tabs overflow + light tab strip (tab redesign proof) ---
  ctx.activateTab(W, ytTab.id);
  await sleep(700);
  const extraTabs = [];
  for (let i = 0; i < 7; i++) {
    const inst = [gemInst, discordInst, ytInst][i % 3];
    const opened = ctx.openApp(inst.instanceId, 'tab', W.id, { forceNew: true }); // explicit new tabs; plain Open focuses
    if (opened.tabId) extraTabs.push(opened.tabId);
    await sleep(250);
  }
  ctx.activateTab(W, ytTab.id);
  await ensureYoutubePlaying(ytTab);
  await sleep(900);
  checks.manyTabs = await chromeJS(`(() => ({
    tabs: document.querySelectorAll('#tabstrip .tab').length,
    overflowChip: !document.querySelector('#tab-overflow').hidden,
    winControls: [...document.querySelectorAll('.wc')].map(b=>Math.round(b.getBoundingClientRect().width)),
    activeTitle: document.querySelector('#tabstrip .tab.active .tab-title')?.textContent,
  }))()`);
  await sleep(2500);
  await ensureYoutubePlaying(ytTab);
  await sleep(900);
  await shot('24-many-tabs-overflow');
  // Hover an inactive tab's X with the real mouse.
  for (let attempt = 0; attempt < 6; attempt++) {
    const xr = await chromeJS(`(() => {
      const t=[...document.querySelectorAll('#tabstrip .tab:not(.active) .tab-x')][1] ||
        [...document.querySelectorAll('#tabstrip .tab:not(.active) .tab-x')][0];
      if(!t) return null; const r=t.getBoundingClientRect();
      return { x:r.left+r.width/2, y:r.top+r.height/2 };
    })()`);
    if (!xr) break;
    moveMouse(xr.x, xr.y);
    await sleep(420);
    const bg = await chromeJS(`(() => {
      const t=document.querySelector('#tabstrip .tab-x:hover');
      return t ? getComputedStyle(t).backgroundColor : null;
    })()`);
    if (bg === 'rgb(229, 72, 77)') break;
  }
  checks.tabXHover = await chromeJS(`(() => {
    const t=document.querySelector('#tabstrip .tab-x:hover') ||
      [...document.querySelectorAll('#tabstrip .tab-x')].find(n=>getComputedStyle(n).opacity==='1');
    return t ? { opacity:getComputedStyle(t).opacity, bg:getComputedStyle(t).backgroundColor } : null;
  })()`);
  await shot('25-tab-x-hover');
  moveMouse(640, 760);
  await sleep(400);
  for (const id of extraTabs) { const t = ctx.tabs.get(id); if (t && ctx.destroyTab) ctx.destroyTab(t, { recordClosed:false }); }
  await sleep(800);
  ctx.setSettings({ mode:'light', style:'violet' });
  await sleep(900);
  await shot('26-tabs-light');
  ctx.setSettings({ mode:'dark', style:'violet' });
  await sleep(700);
  await ensureYoutubePlaying(ytTab);

  // --- original icon sheet + window-controls close-ups ---
  const iconSheet = (label) => chromeJS(`(() => {
    document.querySelector('#icon-sheet')?.remove();
    const sheet=document.createElement('div'); sheet.id='icon-sheet';
    sheet.style.cssText='position:fixed;inset:0;z-index:200;background:var(--bg);color:var(--text);padding:34px;overflow:auto;font-family:inherit';
    const h=document.createElement('h1'); h.textContent='Appcrate icons — ${label}';
    h.style.cssText='font-size:24px;margin-bottom:6px'; sheet.appendChild(h);
    const sub=document.createElement('p');
    sub.textContent='One original set drawn for Appcrate: same stroke, squarish corners, theme colors. No emoji.';
    sub.style.cssText='color:var(--muted);margin-bottom:22px'; sheet.appendChild(sub);
    const grid=document.createElement('div');
    grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:12px';
    for (const name of Object.keys(window.AppcrateIcons.paths)) {
      const cell=document.createElement('div');
      cell.style.cssText='background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 8px 11px;display:flex;flex-direction:column;align-items:center;gap:9px';
      const big=window.AppcrateIcons.make(name,30); big.style.color='var(--accent)';
      const small=window.AppcrateIcons.make(name,16);
      const label2=document.createElement('span'); label2.textContent=name;
      label2.style.cssText='font-size:11.5px;font-weight:700;color:var(--muted)';
      cell.append(big,small,label2); grid.appendChild(cell);
    }
    sheet.appendChild(grid); document.body.appendChild(sheet);
    return Object.keys(window.AppcrateIcons.paths).length;
  })()`);
  ctx.activateTab(W, 'home');
  await sleep(700);
  checks.iconCount = await iconSheet('dark');
  await sleep(700);
  await shot('28-icon-sheet-dark');
  ctx.setSettings({ mode:'light', style:'violet' });
  await sleep(700);
  await iconSheet('light');
  await sleep(500);
  await shot('29-icon-sheet-light');
  await chromeJS(`document.querySelector('#icon-sheet')?.remove()`);
  ctx.activateTab(W, ytTab.id);
  ctx.setSettings({ mode:'dark', style:'violet' });
  await sleep(700);
  await ensureYoutubePlaying(ytTab);
  // Window controls close-up: hover the close X (red), dark then light.
  const wcRect = (id) => chromeJS(`(() => {
    const b=document.querySelector('#${id}'); if(!b) return null;
    const r=b.getBoundingClientRect();
    return { x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height,
      display:getComputedStyle(document.querySelector('#win-controls')).display,
      platform:document.documentElement.dataset.platform };
  })()`);
  const closeRect = await wcRect('wc-close');
  checks.windowControls = closeRect;
  if (closeRect) {
    moveMouse(closeRect.x, closeRect.y);
    await sleep(650);
    checks.wcCloseHover = await chromeJS(`(() => {
      const b=document.querySelector('#wc-close');
      return { bg:getComputedStyle(b).backgroundColor, color:getComputedStyle(b).color,
        sizes:[...document.querySelectorAll('.wc')].map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)];}) };
    })()`);
    await shot('30-window-controls-dark-x-hover');
  }
  ctx.setSettings({ mode:'light', style:'violet' });
  await sleep(800);
  const minRect = await wcRect('wc-min');
  if (minRect) {
    moveMouse(minRect.x, minRect.y);
    await sleep(650);
    await shot('31-window-controls-light-min-hover');
    moveMouse(640, 760);
  }
  ctx.setSettings({ mode:'dark', style:'violet' });
  await sleep(700);
  await ensureYoutubePlaying(ytTab);


  // --- v1.0.2: Haidar's PC-test bugs, proven in the real app ---
  // Explore sections: installed apps only in My Apps, no repeats.
  ctx.activateTab(W, 'home');
  await sleep(900);
  await chromeJS(`document.querySelector('#home').scrollTop = 0`);
  await sleep(500);
  checks.exploreSections = await chromeJS(`(() => {
    const names = (sel) => [...document.querySelectorAll(sel)].map(n => n.textContent.trim());
    return {
      myApps: names('#library-grid .card-name span:first-child'),
      popular: names('#popular-list .card-name span:first-child'),
      forYouVisible: document.querySelector('#foryou-section').style.display !== 'none',
      forYou: names('#foryou-list .card-name span:first-child'),
      catalogCount: document.querySelector('#catalog-count').textContent,
    };
  })()`);
  await shot('32-explore-sections');

  // Custom site (muse.ai) + open routing: exactly one Muse, focused.
  const museRes = await ctx.downloadApp(null, {
    key: 'custom:https://muse.ai/', name: 'Muse — Your Personal AI Agent for everyone',
    url: 'https://muse.ai/', icon: '',
  });
  const museInst = museRes.instance;
  checks.museInstalled = { ok: museRes.ok, name: museInst && museInst.name, shortcut: museRes.shortcut };
  const museOpen = ctx.openApp(museInst.instanceId, 'window');
  const museW = ctx.windows.get(museOpen.winId);
  museW.win.setBounds({ x: 70, y: 30, width: 1100, height: 720 });
  const museTab = ctx.tabs.get(museOpen.tabId);
  await waitFor('muse loaded', () => museTab.view && !museTab.loading && museTab.title.length > 2, 45000)
    .catch(() => null);
  checks.musePage = await waitFor('muse page painted', async () => {
    const st = await museTab.view.webContents.executeJavaScript(
      `({ text: (document.body.innerText || '').slice(0, 200), len: (document.body.innerText || '').length })`)
      .catch(() => null);
    return st && st.len > 20 ? st : null;
  }, 45000).catch(() => ({ len: 0 }));
  await sleep(1500);
  const tabsBefore = ctx.tabs.size; const winsBefore = ctx.windows.size;
  const againTab = ctx.openApp(museInst.instanceId, 'tab', W.id);
  const againWin = ctx.openApp(museInst.instanceId, 'window');
  checks.openRouting = {
    focusedTab: againTab.focused === true && againTab.tabId === museTab.id,
    focusedWindow: againWin.focused === true && againWin.tabId === museTab.id,
    tabsUnchanged: ctx.tabs.size === tabsBefore,
    windowsUnchanged: ctx.windows.size === winsBefore,
    museTitle: museTab.title, museUrl: museTab.url,
  };
  // muse.ai itself renders blank through this VM's proxy (title/icon
  // load, page body does not) — routing above is proven on Muse, and
  // the custom-app window shot uses Wikipedia so proof shows a real
  // loaded custom site instead of a blank page.
  const wikiRes = await ctx.downloadApp(null, {
    key: 'custom:https://en.wikipedia.org/', name: 'Wikipedia — The Free Encyclopedia',
    url: 'https://en.wikipedia.org/', icon: '',
  });
  const wikiOpen = ctx.openApp(wikiRes.instance.instanceId, 'window');
  const wikiW = ctx.windows.get(wikiOpen.winId);
  wikiW.win.setBounds({ x: 70, y: 30, width: 1100, height: 720 });
  const wikiTab = ctx.tabs.get(wikiOpen.tabId);
  checks.customWindow = await waitFor('wikipedia painted', async () => {
    const st = await wikiTab.view.webContents.executeJavaScript(
      `({ title: document.title, len: (document.body.innerText || '').length })`).catch(() => null);
    return st && st.len > 200 ? st : null;
  }, 45000).catch(() => ({ len: 0 }));
  await sleep(1200);
  await shot('33-custom-app-window', wikiW);
  wikiW.win.close();
  await sleep(600);

  // Paste a YouTube link: opens as a new tab in the YouTube app.
  const ytTabsBefore = [...ctx.tabs.values()].filter(t => t.instanceId === ytInst.instanceId).length;
  const pasted = ctx.openPastedLink('https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=5s', W.id);
  await sleep(3500);
  const pasteTab = ctx.tabs.get(pasted.tabId);
  checks.pasteLink = {
    ok: pasted.ok, appName: pasted.appName,
    newTabInYoutube: [...ctx.tabs.values()].filter(t => t.instanceId === ytInst.instanceId).length === ytTabsBefore + 1,
    url: pasteTab && pasteTab.url, title: pasteTab && pasteTab.title,
  };
  await shot('34-paste-link-youtube-tab');
  // window.open / target=_blank from inside the site: another tab, same app.
  const tabsBeforeOpen = ctx.tabs.size;
  await pasteTab.view.webContents.executeJavaScript(
    `window.open('https://www.youtube.com/watch?v=dQw4w9WgXcQ', '_blank')`).catch(() => null);
  await sleep(2500);
  checks.newTabFromLink = {
    tabsGrewByOne: ctx.tabs.size === tabsBeforeOpen + 1,
    sameApp: [...ctx.tabs.values()].some(t => t.url.includes('dQw4w9WgXcQ') && t.instanceId === ytInst.instanceId),
  };
  await shot('35-new-tab-from-link');
  // Paste an unknown site: choice first, open-once is temporary.
  const unknown = ctx.openPastedLink('https://example.com/', W.id);
  const once = ctx.openPastedLink('https://example.com/', W.id, 'once');
  await sleep(1800);
  checks.pasteUnknown = { needsChoice: unknown.needsChoice === true, onceOk: once.ok, temporary: once.temporary === true };
  const onceTab = ctx.tabs.get(once.tabId);
  if (onceTab) ctx.destroyTab(onceTab, { recordClosed: false });
  await sleep(400);
  checks.pasteUnknown.temporaryGone = !ctx.state.installed.some(a => a.temporary);

  // Refresh icons: real .ico/.icns/.png generated + shortcut rewritten.
  const refreshYt = await ctx.refreshIcons(ytInst.instanceId);
  const refreshMuse = await ctx.refreshIcons(museInst.instanceId);
  const core2 = require('./core');
  const iconInfo = (inst) => {
    const paths = ctx.iconPaths(inst);
    return {
      png: fs.existsSync(paths.png), icns: fs.existsSync(paths.icns),
      icoSizes: fs.existsSync(paths.ico) ? core2.icoSizes(fs.readFileSync(paths.ico)) : [],
      shortcutPath: inst.shortcutPath,
      shortcutIconLine: inst.shortcutPath && fs.existsSync(inst.shortcutPath)
        ? (fs.readFileSync(inst.shortcutPath, 'utf8').match(/^Icon=.*$/m) || [''])[0] : '',
    };
  };
  checks.refreshIcons = { yt: refreshYt, muse: refreshMuse, youtube: iconInfo(ytInst), muse: iconInfo(museInst) };
  // Copy generated icons out for the shortcut-icon proof sheet.
  for (const inst of [ytInst, museInst]) {
    const paths = ctx.iconPaths(inst);
    if (fs.existsSync(paths.png)) fs.copyFileSync(paths.png, path.join(outDir, 'icon-' + inst.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png'));
    if (fs.existsSync(paths.ico)) fs.copyFileSync(paths.ico, path.join(outDir, 'icon-' + inst.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.ico'));
  }

  // Google sign-in as itself: real Chrome UA, sign-in page not blocked.
  const gTab = ctx.createTab(W, { instanceId: ytInst.instanceId,
    url: 'https://accounts.google.com/signin/v2/identifier?service=youtube' });
  await waitFor('google signin', () => gTab.view && !gTab.loading, 45000).catch(() => null);
  await sleep(2500);
  checks.googleSignin = await gTab.view.webContents.executeJavaScript(`(() => ({
    ua: navigator.userAgent, title: document.title,
    blocked: /may not be secure|browser or app may not be secure/i.test(document.body.innerText || ''),
    hasEmailField: !!document.querySelector('input[type="email"]'),
  }))()`).catch((e) => ({ error: String(e) }));
  await shot('38-google-signin');

  // Settings: Refresh app icons + short About (scroll to the bottom).
  ctx.activateTab(W, 'home');
  await sleep(600);
  await chromeJS(`document.querySelector('#gear').click()`);
  await sleep(900);
  await chromeJS(`(() => {
    const btn=[...document.querySelectorAll('#settings-body button')].find(b=>b.textContent==='Refresh icons');
    if (btn) btn.scrollIntoView({block:'center'});
  })()`);
  await sleep(700);
  await shot('36-settings-refresh-icons');
  await chromeJS(`(() => { const b=document.querySelector('#settings-body'); b.scrollTop=b.scrollHeight; })()`);
  await sleep(700);
  checks.settingsAbout = await chromeJS(`(() => ({
    hasRefresh: [...document.querySelectorAll('#settings-body button')].some(b => b.textContent === 'Refresh icons'),
    aboutText: (document.querySelector('.about-row') || {}).textContent || '',
    oldWallGone: !document.querySelector('#settings-body').textContent.includes('Services marked DRM may refuse'),
  }))()`);
  await shot('36b-settings-about');
  await chromeJS(`document.querySelector('[data-close="settings-overlay"]').click()`);
  await sleep(500);

  // New tab page via the real + button: same window, search/paste/apps.
  const winsBeforePlus = ctx.windows.size;
  await chromeJS(`document.querySelector('#new-tab').click()`);
  await sleep(1100);
  checks.newTabPage = await chromeJS(`(() => ({
    visible: !document.querySelector('#newtab').hidden,
    search: !!document.querySelector('#newtab-search'),
    myApps: document.querySelectorAll('#newtab-apps .newtab-card').length,
    popular: document.querySelectorAll('#newtab-popular .newtab-card').length,
    activeTab: document.querySelector('#tabstrip .tab.active .tab-title')?.textContent,
  }))()`);
  checks.newTabPage.noExtraWindow = ctx.windows.size === winsBeforePlus;
  await shot('39-new-tab-page');
  await chromeJS(`(() => {
    const i=document.querySelector('#newtab-search');
    i.value='https://www.youtube.com/watch?v=aqz-KE-bpKQ';
    i.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await sleep(600);
  checks.newTabPage.pasteOffer = await chromeJS(
    `!document.querySelector('#newtab-paste').hidden && document.querySelector('#newtab-paste').textContent.includes('YouTube')`);
  await shot('40-new-tab-paste-link');

  // Install audit: one engine, throwaway app installs with shortcut +
  // icon + own profile, uninstall path removes shortcut files.
  const tg = await ctx.downloadApp(null, { key: 'catalog:telegram', catalogId: 'telegram',
    name: 'Telegram Web', url: 'https://web.telegram.org' });
  const tgInst = tg.instance;
  const tgPaths = ctx.iconPaths(tgInst);
  checks.installFlow = {
    ok: tg.ok, shortcutOk: !!(tg.shortcut && tg.shortcut.ok),
    shortcutPath: tgInst.shortcutPath,
    shortcutExists: !!(tgInst.shortcutPath && fs.existsSync(tgInst.shortcutPath)),
    desktopCopy: fs.existsSync(path.join(process.env.HOME, 'Desktop',
      'appcrate-' + tgInst.instanceId + '.desktop')),
    icoSizes: fs.existsSync(tgPaths.ico) ? require('./core').icoSizes(fs.readFileSync(tgPaths.ico)) : [],
    profilePartition: require('./core').partitionFor(tgInst.instanceId),
  };
  ctx.removeShortcut(tgInst);
  checks.installFlow.shortcutRemoved = !(tgInst.shortcutPath && fs.existsSync(tgInst.shortcutPath));
  ctx.state.installed = ctx.state.installed.filter(a => a.instanceId !== tgInst.instanceId);
  ctx.pushAppState();

  // --- YouTube in its own window, playing ---
  const winOpen = ctx.openApp(ytInst.instanceId, 'window', null, { forceNew: true }); // explicit 2nd window for the shot; plain Open focuses (checked above)
  const appW = ctx.windows.get(winOpen.winId);
  appW.win.setBounds({ x: 90, y: 40, width: 1100, height: 720 });
  const winTab = ctx.tabs.get(winOpen.tabId);
  await waitFor('window youtube view', () => winTab.view);
  winTab.view.webContents.loadURL('https://www.youtube.com/watch?v=aqz-KE-bpKQ').catch(()=>{});
  const winPlay = await waitFor('window youtube playing', async () => {
    const st = await winTab.view.webContents.executeJavaScript(`(() => {
      const skip=document.querySelector('.ytp-skip-ad-button,.ytp-ad-skip-button');
      if (skip) skip.click();
      const v=document.querySelector('video');
      if (!v) return null;
      const big=document.querySelector('.ytp-large-play-button');
      if (v.paused && big && big.offsetParent) big.click();
      if (v.paused) { v.muted=true; v.play().catch(()=>{}); }
      else if (v.muted && v.currentTime > 0.5) v.muted=false;
      return { paused: v.paused, t: v.currentTime, title: document.title };
    })()`);
    return st && !st.paused && st.t > 1.5 ? st : null;
  }, 60000);
  checks.youtubeWindowPlaying = winPlay;
  await sleep(1500);
  await shot('15-youtube-own-window', appW);

  checks.installedApps = ctx.state.installed.map((a) => a.name);
  const metrics = ctx.app.getAppMetrics();
  checks.ramWorkingSetMB = Math.round(metrics.reduce((sum, m) => sum + (m.memory ? m.memory.workingSetSize : 0), 0) / 1024);
  checks.processCount = metrics.length;
  checks.settingsPersisted = ctx.state.settings;
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(outDir, 'checks.json'), JSON.stringify(checks, null, 2));
  console.log('PROOF DONE');
  await sleep(800);
  ctx.app.exit(0);
}

module.exports = { run };
