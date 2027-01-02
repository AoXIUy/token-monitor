'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  computePopoverPosition,
  create
} = require('../../src/electron/renderer/limits/inlineHistoryPopover');

class FakeNode {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.className = '';
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.popoverOpen = false;
    this.scrollHeight = 260;
    this.style = {
      props: {},
      setProperty(name, value) { this.props[name] = value; },
      removeProperty(name) { delete this.props[name]; }
    };
  }
  get isConnected() { return Boolean(this.parentElement); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this;
      this.children.push(node);
    }
  }
  remove() {
    if (!this.parentElement) return;
    const idx = this.parentElement.children.indexOf(this);
    if (idx !== -1) this.parentElement.children.splice(idx, 1);
    this.parentElement = null;
  }
  contains(target) { return this === target || this.children.some((child) => child.contains(target)); }
  showPopover() { this.popoverOpen = true; }
  hidePopover() { this.popoverOpen = false; }
  matches(selector) { return selector === ':popover-open' && this.popoverOpen; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 310, height: this.scrollHeight }; }
  addEventListener(type, fn) { (this.listeners.get(type) || this.listeners.set(type, []).get(type)).push(fn); }
  dispatch(type) { for (const fn of this.listeners.get(type) || []) fn(); }
}

function createFixture({ mode = 'hover', read } = {}) {
  const body = new FakeNode('body');
  const winListeners = new Map();
  const timers = new Map();
  let nextTimer = 0;
  let openMode = mode;
  const states = [];
  const updates = [];
  let draws = 0;
  const remembered = [];

  const doc = {
    body,
    createElement: (tag) => new FakeNode(tag),
    querySelectorAll: () => []
  };
  const win = {
    innerWidth: 360,
    innerHeight: 620,
    addEventListener: (type, fn) => { winListeners.set(type, fn); },
    removeEventListener: (type) => { winListeners.delete(type); },
    requestAnimationFrame: (cb) => { cb(0); return 0; },
    cancelAnimationFrame: () => {}
  };
  doc.defaultView = win;

  const controller = create({
    document: doc,
    window: win,
    read: read || (async (key) => ({ source: 'local', title: key, color: '#3b82f6' })),
    rememberWindow: (provider, key) => remembered.push([provider, key]),
    getOpenMode: () => openMode,
    onStateChange: (open, key) => states.push([open, key]),
    createView: (opts) => {
      const element = new FakeNode('section');
      element.scrollHeight = 220;
      return {
        element,
        update(payload, updateOpts) { updates.push({ payload, updateOpts, opts }); },
        drawTrend() { draws += 1; }
      };
    },
    setTimer: (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
    clearTimer: (id) => { timers.delete(id); }
  });

  return {
    body,
    winListeners,
    timers,
    states,
    updates,
    remembered,
    getDraws: () => draws,
    setMode: (next) => { openMode = next; },
    fireTimers: () => {
      for (const [id, entry] of [...timers.entries()]) {
        timers.delete(id);
        entry.fn();
      }
    },
    controller
  };
}

test('computePopoverPosition opens below by default, flips above near bottom, and clamps to viewport', () => {
  const below = computePopoverPosition({ left: 10, top: 80, width: 320, height: 48 }, { width: 360, height: 620 }, { height: 260 });
  assert.equal(below.side, 'bottom');
  assert.equal(below.top, 134);
  assert.equal(below.width, 310);
  assert.ok(below.left >= 8 && below.left + below.width <= 352);

  const above = computePopoverPosition({ left: 10, top: 520, width: 320, height: 48 }, { width: 360, height: 620 }, { height: 260 });
  assert.equal(above.side, 'top');
  assert.ok(above.top < 520);
  assert.ok(above.top >= 8);

  const narrow = computePopoverPosition({ left: -40, top: 10, width: 40, height: 20 }, { width: 220, height: 300 }, { height: 200 });
  assert.equal(narrow.left, 8);
  assert.equal(narrow.width, 204);
});

test('inline history popover opens on hover, cancels delayed close on enter, and toggles on click', async () => {
  const f = createFixture();
  const rect = { x: 16, y: 120, width: 320, height: 44 };

  assert.equal(await f.controller.open('codex:acct', rect, false), true);
  assert.equal(f.controller.isOpen(), true);
  assert.equal(f.controller.activeKey(), 'codex:acct');
  assert.deepEqual(f.states, [[true, 'codex:acct']]);
  assert.equal(f.updates.length, 1);
  assert.equal(f.updates[0].updateOpts.opening, true);
  assert.ok(f.getDraws() >= 1);

  const host = f.body.children[0];
  assert.equal(host.className, 'quota-history-popover');
  assert.equal(host.getAttribute('popover'), 'manual');
  assert.equal(host.popoverOpen, true);
  assert.equal(host.style.props['--quota-history-accent'], '#3b82f6');
  assert.equal(f.controller.containsTarget(host.children[0]), true);

  // Hover leave starts a delayed close; re-entering cancels it.
  f.controller.leave('codex:acct');
  assert.equal(f.timers.size, 1);
  f.controller.enter('codex:acct');
  assert.equal(f.timers.size, 0);

  // Pointer entering the popover also cancels delayed close; leaving closes after delay.
  f.controller.leave('codex:acct');
  host.dispatch('pointerenter');
  assert.equal(f.timers.size, 0);
  host.dispatch('pointerleave');
  assert.equal(f.timers.size, 1);
  f.fireTimers();
  assert.equal(f.controller.isOpen(), false);
  assert.equal(host.popoverOpen, false);
  assert.deepEqual(f.states.at(-1), [false, '']);

  // Click mode blocks hover opens and toggles pin on interactive clicks.
  f.setMode('click');
  assert.equal(await f.controller.open('codex:acct', rect, false), false);
  assert.equal(await f.controller.open('codex:acct', rect, true), true);
  f.controller.leave('codex:acct');
  assert.equal(f.timers.size, 0, 'pinned popover does not close on hover leave');
  assert.equal(await f.controller.open('codex:acct', rect, true), true);
  assert.equal(f.controller.isOpen(), false, 'clicking the active pinned row toggles closed');

  // Off mode refuses opens.
  f.setMode('off');
  assert.equal(await f.controller.open('codex:acct', rect, true), false);
  f.controller.destroy();
  assert.equal(f.winListeners.size, 0);
  assert.equal(f.body.children.length, 0);
});

test('inline history popover refreshes in place and closes when the backing source changes', async () => {
  let payload = { source: 'local', title: 'Initial', color: '#10b981' };
  const f = createFixture({ read: async () => payload });
  const rect = { x: 12, y: 90, width: 300, height: 40 };

  assert.equal(await f.controller.open('claude:acct', rect, true), true);
  payload = { source: 'local', title: 'Updated', color: '#22c55e' };
  await f.controller.refresh();
  assert.equal(f.controller.isOpen(), true);
  assert.equal(f.updates.at(-1).payload.title, 'Updated');
  assert.equal(f.updates.at(-1).updateOpts.opening, false);

  payload = { source: 'hub', title: 'Changed source' };
  await f.controller.refresh();
  assert.equal(f.controller.isOpen(), false);
  f.controller.destroy();
});
