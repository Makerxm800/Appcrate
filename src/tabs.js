// Pure tab-state logic (ordering, pinning, groups, close sets, reopen
// stack, session serialize/restore, sleep eligibility). No Electron here so
// it is fully unit-testable; main.js owns the actual views.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AppcrateTabs = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Pinned tabs always sort before unpinned, stable within each band.
  function sortTabs(tabs) {
    return tabs
      .map((t, i) => ({ t, i }))
      .sort((a, b) => (Number(b.t.pinned) - Number(a.t.pinned)) || (a.i - b.i))
      .map(({ t }) => t);
  }

  // Move tab `id` to index `toIndex` in the visible order. A pinned tab can
  // only land inside the pinned band and vice versa, like real browsers.
  function reorder(tabs, id, toIndex) {
    const ordered = sortTabs(tabs.slice());
    const from = ordered.findIndex((t) => t.id === id);
    if (from < 0) return ordered;
    const [tab] = ordered.splice(from, 1);
    const pinnedCount = ordered.filter((t) => t.pinned).length;
    let target = Math.max(0, Math.min(toIndex, ordered.length));
    if (tab.pinned) target = Math.min(target, pinnedCount);
    else target = Math.max(target, pinnedCount);
    ordered.splice(target, 0, tab);
    return ordered;
  }

  function setPinned(tabs, id, pinned) {
    return sortTabs(tabs.map((t) => (t.id === id ? { ...t, pinned: !!pinned } : t)));
  }

  function closeOthers(tabs, keepId) {
    return tabs.filter((t) => t.id === keepId || t.pinned);
  }
  function closeToRight(tabs, id) {
    const ordered = sortTabs(tabs.slice());
    const idx = ordered.findIndex((t) => t.id === id);
    if (idx < 0) return ordered;
    return ordered.filter((t, i) => i <= idx || t.pinned);
  }

  // Which tab becomes active after closing `closedId` (nearest neighbour,
  // preferring the one to the right, then left). null = none left.
  function nextActiveAfterClose(tabs, closedId) {
    const ordered = sortTabs(tabs.slice());
    const idx = ordered.findIndex((t) => t.id === closedId);
    if (idx < 0) return ordered.length ? ordered[0].id : null;
    const rest = ordered.filter((t) => t.id !== closedId);
    if (!rest.length) return null;
    return (rest[idx] || rest[rest.length - 1]).id;
  }

  const MAX_CLOSED = 25;
  function pushClosed(stack, entry) {
    const next = [...stack, entry];
    return next.slice(-MAX_CLOSED);
  }
  function popClosed(stack) {
    if (!stack.length) return { stack, entry: null };
    return { stack: stack.slice(0, -1), entry: stack[stack.length - 1] };
  }

  // Groups: named + coloured, tabs keep groupId; deleting a group ungroups
  // its tabs instead of closing them.
  function assignGroup(tabs, tabIds, groupId) {
    const set = new Set(tabIds);
    return tabs.map((t) => (set.has(t.id) ? { ...t, groupId: groupId || null } : t));
  }
  function removeGroup(tabs, groups, groupId) {
    return {
      tabs: tabs.map((t) => (t.groupId === groupId ? { ...t, groupId: null } : t)),
      groups: groups.filter((g) => g.id !== groupId),
    };
  }

  // A tab may sleep only when it is not active, not audible (never sleep
  // playing audio/video), not split-visible, and idle past the threshold.
  function sleepEligible(tab, ctx) {
    if (!tab || tab.sleeping) return false;
    if (ctx.activeId === tab.id || ctx.splitId === tab.id) return false;
    if (tab.audible) return false;
    return (ctx.now - (tab.lastActiveAt || 0)) >= ctx.idleMs;
  }

  // Session persistence: only durable fields, never view objects.
  function serializeSession(windows) {
    return {
      version: 1,
      windows: windows.map((w) => ({
        isMain: !!w.isMain,
        bounds: w.bounds || null,
        activeIndex: Math.max(0, w.tabs.findIndex((t) => t.id === w.activeId)),
        groups: (w.groups || []).map((g) => ({ id: g.id, name: g.name, color: g.color, collapsed: !!g.collapsed })),
        tabs: sortTabs(w.tabs.slice()).map((t) => ({
          instanceId: t.instanceId,
          url: t.url,
          title: t.title || '',
          pinned: !!t.pinned,
          groupId: t.groupId || null,
          muted: !!t.muted,
        })),
      })).filter((w) => w.tabs.length > 0),
    };
  }
  function restoreSession(raw, validInstanceIds) {
    if (!raw || raw.version !== 1 || !Array.isArray(raw.windows)) return [];
    const valid = validInstanceIds ? new Set(validInstanceIds) : null;
    const out = [];
    // v1.0.2: a saved session can never resurrect the same app page
    // twice (the "it opened 2 apps" bug) or two main/Explore windows.
    const seenPages = new Set();
    let seenMain = false;
    for (const w of raw.windows) {
      if (!w || !Array.isArray(w.tabs)) continue;
      const groups = Array.isArray(w.groups)
        ? w.groups.filter((g) => g && g.id && g.name).map((g) => ({
            id: String(g.id), name: String(g.name).slice(0, 40),
            color: typeof g.color === 'string' ? g.color : '#6c8cff', collapsed: !!g.collapsed,
          }))
        : [];
      const groupIds = new Set(groups.map((g) => g.id));
      const tabs = w.tabs
        .filter((t) => t && typeof t.url === 'string' && /^https?:\/\//.test(t.url)
          && (!valid || valid.has(t.instanceId))
          && !seenPages.has(t.instanceId + '|' + t.url)
          && seenPages.add(t.instanceId + '|' + t.url))
        .map((t) => ({
          instanceId: t.instanceId, url: t.url, title: String(t.title || ''),
          pinned: !!t.pinned, muted: !!t.muted,
          groupId: groupIds.has(t.groupId) ? t.groupId : null,
        }));
      if (!tabs.length) continue;
      const isMain = !!w.isMain && !seenMain;
      if (isMain) seenMain = true;
      out.push({
        isMain, bounds: w.bounds || null, groups, tabs,
        activeIndex: Math.min(Math.max(0, w.activeIndex | 0), tabs.length - 1),
      });
    }
    return out;
  }

  // Ctrl+1..8 pick that tab, Ctrl+9 picks the last (browser convention).
  function tabIndexForShortcut(tabs, digit) {
    if (!tabs.length || digit < 1 || digit > 9) return -1;
    if (digit === 9) return tabs.length - 1;
    return digit - 1 < tabs.length ? digit - 1 : -1;
  }
  function cycleTab(tabs, activeId, dir) {
    if (!tabs.length) return null;
    const ordered = sortTabs(tabs.slice());
    const idx = ordered.findIndex((t) => t.id === activeId);
    const next = (idx + dir + ordered.length) % ordered.length;
    return ordered[next].id;
  }

  return {
    sortTabs, reorder, setPinned, closeOthers, closeToRight,
    nextActiveAfterClose, pushClosed, popClosed, assignGroup, removeGroup,
    sleepEligible, serializeSession, restoreSession, tabIndexForShortcut, cycleTab,
  };
});
