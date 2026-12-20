const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...c) => c.forEach(x => set.add(x)),
    remove: (...c) => c.forEach(x => set.delete(x)),
    contains: x => set.has(x),
    toggle: (x, force) => {
      const on = force === undefined ? !set.has(x) : Boolean(force);
      if (on) set.add(x); else set.delete(x);
      return on;
    },
  };
}

function makeEl(tag = 'div', classes = []) {
  const listeners = new Map();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    classList: makeClassList(classes),
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 600,
    clientWidth: 600,
    children,
    parentElement: null,
    isConnected: true,
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    attributes: new Map(),
    setAttribute(k, v) { this.attributes.set(k, String(v)); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth + 12, height: this.clientHeight }; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, event = {}) {
      const e = { type, target: event.target || this, defaultPrevented: false, ...event };
      for (const fn of [...(listeners.get(type) || [])]) fn(e);
      return e;
    },
    append(...nodes) {
      for (const n of nodes) {
        n.parentElement = this;
        children.push(n);
      }
    },
    querySelector(sel) {
      if (sel === ':scope > .thread-scrollbar') return children.find(c => c.classList.contains('thread-scrollbar')) || null;
      if (sel === ':scope > .is-streaming') return children.find(c => c.classList.contains('is-streaming')) || null;
      return null;
    },
    querySelectorAll() { return []; },
    closest(sel) {
      if (sel.includes('textarea') && this.tagName === 'TEXTAREA') return this;
      return null;
    },
  };
  return el;
}

function loadSandbox() {
  let nowMs = 1000;
  let rafId = 0;
  const winListeners = new Map();
  const windowObj = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { winListeners.get(type)?.delete(fn); },
    dispatch(type, event = {}) {
      for (const fn of [...(winListeners.get(type) || [])]) fn({ type, ...event });
    },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => ++rafId,
    cancelAnimationFrame: () => {},
  };
  const ctx = {
    window: windowObj,
    document: {
      documentElement: makeEl('html'),
      createElement: tag => makeEl(tag),
      addEventListener() {},
      removeEventListener() {},
    },
    performance: { now: () => nowMs },
    requestAnimationFrame: windowObj.requestAnimationFrame,
    cancelAnimationFrame: windowObj.cancelAnimationFrame,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    Event: class { constructor(type) { this.type = type; } },
    CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } },
    I18n: { t: k => k, lang: 'en' },
    AgentTools: { available: false, schemas: [] },
    Routines: { available: false },
    Memory: { on: false, ready: Promise.resolve() },
    UserContext: { ready: Promise.resolve(), prompt: () => '', pictures: () => [] },
    MessageFold: { settle() {} },
    RowGlide: class { clear() {} observe() {} },
    console,
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
  ctx.globalThis = ctx;
  ctx.window.performance = ctx.performance;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'chat.js'), 'utf8'), ctx, { filename: 'chat.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'multi-chat.js'), 'utf8'), ctx, { filename: 'multi-chat.js' });
  return { ctx, win: windowObj, advance: ms => { nowMs += ms; }, setNow: ms => { nowMs = ms; } };
}

function makeChatHarness() {
  const sb = loadSandbox();
  const main = makeEl('main', ['main']);
  const threadView = makeEl('div', ['thread-view']);
  const thread = makeEl('div', ['thread']);
  const bar = makeEl('div', ['scrollbar', 'thread-scrollbar']);
  const bottom = makeEl('scroll-button', ['thread-bottom']);
  threadView.append(thread, bar, bottom);
  main.append(threadView);

  const Chat = sb.ctx.window.Chat;
  const chat = new Chat({
    main,
    thread,
    bottom,
    settings: {
      model: 'm1', effort: 'high', mode: 'ask',
      resolve: () => 'm1',
      find: () => ({ id: 'm1', ready: true, effort: 'high' }),
      effortFor: () => 'high',
      speedFor: () => 'standard',
      economyFor: () => 0,
      ghostFor: () => 0,
    },
    library: { saveMessages() {} },
    onChange() {},
    onList() {},
  });
  let isBusy = true;
  Object.defineProperty(chat, 'busy', { configurable: true, get: () => isBusy, set: v => { isBusy = v; } });
  return { sb, main, thread, bar, bottom, chat, setBusy: v => { isBusy = v; } };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. Diagram shrink clamp + .md-widget-wait (+78px) race during streaming keeps follow=true', () => {
  const { thread, bottom, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2386;
  thread.scrollTop = 1785;
  chat.lastTop = 1785;
  chat.follow = true;

  // Browser clamps scrollTop 1785 -> 1778 as diagram #3 shrinks 2386 -> 2379,
  // then StreamView.paint inserts .md-widget-wait (+78px -> 2457) BEFORE the queued scroll event fires.
  thread.scrollTop = 1778;
  thread.scrollHeight = 2457;
  thread.dispatch('scroll');

  assert.strictEqual(chat.follow, true, 'follow must remain true on layout shrink clamp + widget placeholder growth');
  assert.strictEqual(chat.lastTop, 1778, 'lastTop should sync to clamped scrollTop');
  assert.strictEqual(bottom.classList.contains('is-shown'), false, 'scroll-to-bottom button must stay hidden');
  assert.ok(chat.followFrame > 0, 'followBottom must be scheduled to glide over the new +78px block');
});

test('2. Real mouse wheel UP during streaming disengages follow immediately and stays false', () => {
  const { thread, bottom, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1856;
  chat.lastTop = 1856;
  chat.follow = true;
  chat.followFrame = 99;

  thread.dispatch('wheel', { deltaY: -160 });
  assert.strictEqual(chat.follow, false, 'upward wheel must immediately disengage follow');
  assert.strictEqual(chat.followFrame, 0, 'upward wheel must cancel active follow spring');

  thread.scrollTop = 1680;
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, false, 'follow stays false after scroll lands > 48px above bottom');
  assert.strictEqual(bottom.classList.contains('is-shown'), true, 'scroll-to-bottom button shows once distance > 120px');
});

test('3. Tiny wheel UP nudge staying within FOLLOW_DISTANCE (48px) re-engages follow', () => {
  const { thread, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1856;
  chat.lastTop = 1856;
  chat.follow = true;

  thread.dispatch('wheel', { deltaY: -12 });
  thread.scrollTop = 1844; // distance = 12 <= 48
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, true, 'small nudge within FOLLOW_DISTANCE re-engages follow');
});

test('4. defaultPrevented wheel event inside a child widget does not disengage follow', () => {
  const { thread, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1856;
  chat.lastTop = 1856;
  chat.follow = true;

  thread.dispatch('wheel', { deltaY: -120, defaultPrevented: true });
  assert.strictEqual(chat.follow, true, 'consumed wheel event must not stop follow');
});

test('5. Custom .thread-scrollbar pointerdown + upward scroll disengages follow during streaming', () => {
  const { sb, thread, bar, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1856;
  chat.lastTop = 1856;
  chat.follow = true;
  chat.followFrame = 7;

  bar.dispatch('pointerdown', { button: 0 });
  assert.strictEqual(chat.followFrame, 0, 'scrollbar interaction pauses follow spring');
  thread.scrollTop = 1500;
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, false, 'dragging custom scrollbar up disengages follow');
  sb.win.dispatch('pointerup');
});

test('6. Touch swipe UP during streaming disengages follow (including post-touchend flick)', () => {
  const { sb, thread, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1856;
  chat.lastTop = 1856;
  chat.follow = true;

  thread.dispatch('touchstart', { touches: [{ clientY: 300 }] });
  thread.dispatch('touchmove', { touches: [{ clientY: 420 }] });
  thread.dispatch('touchend');
  sb.advance(80); // momentum scroll arrives right after touchend
  thread.scrollTop = 1600;
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, false, 'touch flick up disengages follow');
});

test('7. Keyboard PageUp outside inputs disengages follow; ArrowUp in textarea does not', () => {
  const { main, thread, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1785;
  chat.lastTop = 1785;
  chat.follow = true;

  // ArrowUp inside composer textarea must NOT arm userScroll
  const textarea = makeEl('textarea');
  main.dispatch('keydown', { key: 'ArrowUp', target: textarea });
  thread.scrollTop = 1778;
  thread.scrollHeight = 2457;
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, true, 'ArrowUp inside textarea must not arm user scroll');

  // Real PageUp on thread disengages follow
  main.dispatch('keydown', { key: 'PageUp', target: thread });
  thread.scrollTop = 1200;
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, false, 'PageUp outside input must disengage follow');
});

test('8. scrollToBottom clears stale user-scroll timer so shrink right after clicking down-arrow keeps follow=true', () => {
  const { thread, chat } = makeChatHarness();
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1500;
  chat.lastTop = 1500;
  chat.follow = false;

  thread.dispatch('wheel', { deltaY: -100 });
  chat.scrollToBottom();
  assert.strictEqual(chat.follow, true);

  // Simulate immediate shrink clamp + growth while jumpFrame is active
  chat.lastTop = 1785;
  thread.scrollTop = 1778;
  thread.scrollHeight = 2457;
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, true, 'shrink clamp right after scrollToBottom must not disengage follow');
});

test('9. Idle chat programmatic scrollTop = 0 (website demo scrollThreadTop) still disengages follow', () => {
  const { thread, chat, setBusy } = makeChatHarness();
  setBusy(false);
  thread.clientHeight = 601;
  thread.scrollHeight = 2457;
  thread.scrollTop = 1856;
  chat.lastTop = 1856;
  chat.follow = true;
  chat.followMoving = false;
  chat.followFrame = 0;
  chat.jumpFrame = 0;

  thread.scrollTop = 0;
  thread.dispatch('scroll');
  assert.strictEqual(chat.follow, false, 'programmatic scrollTop=0 on idle chat must disengage follow');
});

test('10. Multi-model card follow survives shrink clamp + widget growth during streaming and breaks on user scroll', () => {
  const sb = loadSandbox();
  const MultiTurnView = sb.ctx.window.MultiChat.MultiTurnView;
  const mc = Object.create(MultiTurnView.prototype);
  mc.syncCardScroll = () => {};
  mc.followCardBottom = view => { view.followFrame = 42; };

  const cardEl = makeEl('div', ['multi-card', 'is-streaming']);
  const sc = makeEl('div', ['multi-card-scroll']);
  sc.clientHeight = 400;
  sc.scrollHeight = 1200;
  sc.scrollTop = 800;

  const view = {
    el: cardEl,
    scroll: sc,
    follow: true,
    lastTop: 800,
    userScrollUntil: 0,
    userScrollHold: false,
    followFrame: 0,
    followMoving: false,
    jumpFrame: 0,
  };

  // Layout shrink clamps sc.scrollTop 800 -> 792, then widget placeholder grows scrollHeight -> 1270
  sc.scrollTop = 792;
  sc.scrollHeight = 1270;
  mc.onCardScroll(view);
  assert.strictEqual(view.follow, true, 'card follow must survive shrink clamp + block growth');
  assert.strictEqual(view.followFrame, 42, 'card follow must reschedule spring');

  // Now real user scroll up
  view.userScrollUntil = sb.ctx.performance.now() + 700;
  sc.scrollTop = 600;
  mc.onCardScroll(view);
  assert.strictEqual(view.follow, false, 'card follow must disengage on user scroll up');
});

console.log(`\nAll ${passed} autofollow-shrink tests passed!`);
