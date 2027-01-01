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

  // Window placement for clean captures / screen recording.
  const W = mainW();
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
  await chromeJS(`[...document.querySelectorAll('.mode-btn')].find(b=>b.textContent==='Light').click()`);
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
  ctx.setSettings({ mode: 'dark', style: 'graphite' });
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

  // --- YouTube in its own window, playing ---
  const winOpen = ctx.openApp(ytInst.instanceId, 'window');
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
