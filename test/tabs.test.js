'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/tabs');

const tab = (id, extra = {}) => ({ id, instanceId: 'i-' + id, url: 'https://' + id + '.com', title: id, pinned: false, groupId: null, ...extra });

test('pinned tabs sort first, stable order', () => {
  const tabs = [tab('a'), tab('b', { pinned: true }), tab('c'), tab('d', { pinned: true })];
  assert.deepStrictEqual(T.sortTabs(tabs).map((t) => t.id), ['b', 'd', 'a', 'c']);
});

test('reorder by drag, pinned band respected', () => {
  const tabs = [tab('a'), tab('b'), tab('c'), tab('d')];
  assert.deepStrictEqual(T.reorder(tabs, 'a', 2).map((t) => t.id), ['b', 'c', 'a', 'd']);
  assert.deepStrictEqual(T.reorder(tabs, 'd', 0).map((t) => t.id), ['d', 'a', 'b', 'c']);
  const mixed = [tab('p', { pinned: true }), tab('a'), tab('b')];
  // unpinned cannot jump into the pinned band
  assert.deepStrictEqual(T.reorder(mixed, 'b', 0).map((t) => t.id), ['p', 'b', 'a']);
  // pinned cannot leave the pinned band
  const mixed2 = [tab('p1', { pinned: true }), tab('p2', { pinned: true }), tab('a')];
  assert.deepStrictEqual(T.reorder(mixed2, 'p1', 2).map((t) => t.id), ['p2', 'p1', 'a']);
});

test('pin/unpin re-sorts', () => {
  const tabs = [tab('a'), tab('b'), tab('c')];
  assert.deepStrictEqual(T.setPinned(tabs, 'c', true).map((t) => t.id), ['c', 'a', 'b']);
  assert.deepStrictEqual(T.setPinned(T.setPinned(tabs, 'c', true), 'c', false).map((t) => t.id), ['c', 'a', 'b']);
});

test('close others / close right keep pinned tabs', () => {
  const tabs = [tab('p', { pinned: true }), tab('a'), tab('b'), tab('c')];
  assert.deepStrictEqual(T.closeOthers(tabs, 'b').map((t) => t.id), ['p', 'b']);
  assert.deepStrictEqual(T.closeToRight(tabs, 'a').map((t) => t.id), ['p', 'a']);
});

test('next active after close picks neighbour', () => {
  const tabs = [tab('a'), tab('b'), tab('c')];
  assert.strictEqual(T.nextActiveAfterClose(tabs, 'b'), 'c');
  assert.strictEqual(T.nextActiveAfterClose(tabs, 'c'), 'b');
  assert.strictEqual(T.nextActiveAfterClose([tab('a')], 'a'), null);
});

test('reopen-closed stack is LIFO and capped', () => {
  let stack = [];
  for (let i = 0; i < 40; i++) stack = T.pushClosed(stack, { url: 'u' + i });
  assert.strictEqual(stack.length, 25);
  const { stack: s2, entry } = T.popClosed(stack);
  assert.strictEqual(entry.url, 'u39');
  assert.strictEqual(s2.length, 24);
  assert.strictEqual(T.popClosed([]).entry, null);
});

test('groups: assign, delete ungroups but keeps tabs', () => {
  const groups = [{ id: 'g1', name: 'AI', color: '#8b5cf6' }];
  let tabs = T.assignGroup([tab('a'), tab('b')], ['a'], 'g1');
  assert.strictEqual(tabs[0].groupId, 'g1');
  const res = T.removeGroup(tabs, groups, 'g1');
  assert.strictEqual(res.groups.length, 0);
  assert.strictEqual(res.tabs.length, 2);
  assert.strictEqual(res.tabs[0].groupId, null);
});

test('sleep eligibility: never audible, active, or split; idle only', () => {
  const ctx = { activeId: 'a', splitId: 's', now: 100000, idleMs: 30000 };
  assert.strictEqual(T.sleepEligible(tab('x', { lastActiveAt: 0 }), ctx), true);
  assert.strictEqual(T.sleepEligible(tab('x', { lastActiveAt: 0, audible: true }), ctx), false);
  assert.strictEqual(T.sleepEligible(tab('a', { lastActiveAt: 0 }), ctx), false);
  assert.strictEqual(T.sleepEligible(tab('s', { lastActiveAt: 0 }), ctx), false);
  assert.strictEqual(T.sleepEligible(tab('x', { lastActiveAt: 90000 }), ctx), false);
  assert.strictEqual(T.sleepEligible(tab('x', { lastActiveAt: 0, sleeping: true }), ctx), false);
});

test('session serialize/restore round-trip with groups and pins', () => {
  const windows = [{
    isMain: true, bounds: { x: 1, y: 2, width: 1100, height: 720 }, activeId: 'b',
    groups: [{ id: 'g1', name: 'AI', color: '#8b5cf6', collapsed: false }],
    tabs: [tab('a', { pinned: true }), tab('b', { groupId: 'g1', muted: true })],
  }];
  const saved = T.serializeSession(windows);
  const restored = T.restoreSession(saved, ['i-a', 'i-b']);
  assert.strictEqual(restored.length, 1);
  assert.strictEqual(restored[0].tabs.length, 2);
  assert.strictEqual(restored[0].tabs[0].pinned, true);
  assert.strictEqual(restored[0].tabs[1].groupId, 'g1');
  assert.strictEqual(restored[0].tabs[1].muted, true);
  assert.strictEqual(restored[0].activeIndex, 1);
  // tabs whose app was uninstalled are dropped, not resurrected
  assert.strictEqual(T.restoreSession(saved, ['i-a'])[0].tabs.length, 1);
  assert.deepStrictEqual(T.restoreSession(null), []);
  assert.deepStrictEqual(T.restoreSession({ version: 99, windows: [] }), []);
});

test('keyboard: Ctrl+1..9 and Ctrl+Tab cycling', () => {
  const tabs = [tab('a'), tab('b'), tab('c')];
  assert.strictEqual(T.tabIndexForShortcut(tabs, 1), 0);
  assert.strictEqual(T.tabIndexForShortcut(tabs, 9), 2);
  assert.strictEqual(T.tabIndexForShortcut(tabs, 5), -1);
  assert.strictEqual(T.cycleTab(tabs, 'c', 1), 'a');
  assert.strictEqual(T.cycleTab(tabs, 'a', -1), 'c');
});
