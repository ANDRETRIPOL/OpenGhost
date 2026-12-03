'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let passed = 0;
const check = (name, ok) => {
 assert.ok(ok, name);
 passed++;
 console.log('ok  ' + name);
};

class FakeClassList {
 constructor(el) {
  this.el = el;
  this.set = new Set();
 }
 add(...names) { for (const n of names) if (n) this.set.add(n); }
 remove(...names) { for (const n of names) this.set.delete(n); }
 toggle(name, force) {
  if (force === undefined) {
   if (this.set.has(name)) { this.set.delete(name); return false; }
   this.set.add(name); return true;
  }
  if (force) this.set.add(name); else this.set.delete(name);
  return !!force;
 }
 contains(name) { return this.set.has(name); }
 matches(selector) {
  return selector.split(',').map(s => s.trim()).some(part => {
   const classes = [...part.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map(m => m[1]);
   return classes.length > 0 && classes.every(c => this.set.has(c));
  });
 }
}

class FakeElement {
 constructor(tag = 'div') {
  this.tagName = tag.toUpperCase();
  this.nodeType = 1;
  this.children = [];
  this.parentElement = null;
  this.dataset = {};
  this.style = { setProperty() {} };
  this.attributes = new Map();
  this.classList = new FakeClassList(this);
  this._className = '';
  this._innerHTML = '';
  this._textContent = '';
  this.scrollTop = 0;
  this.scrollHeight = 1200;
  this.clientHeight = 600;
  this.offsetHeight = 600;
  this.hidden = false;
  this._listeners = new Map();
  this._root = false;
 }
 get className() { return [...this.classList.set].join(' '); }
 set className(value) {
  this.classList.set = new Set(String(value || '').split(/\s+/).filter(Boolean));
 }
 get isConnected() {
  let cur = this;
  while (cur) {
   if (cur._root) return true;
   cur = cur.parentElement;
  }
  return false;
 }
 get childElementCount() { return this.children.length; }
 get firstElementChild() { return this.children[0] || null; }
 get lastElementChild() { return this.children[this.children.length - 1] || null; }
 get innerHTML() { return this._innerHTML; }
 set innerHTML(v) { this._innerHTML = String(v ?? ''); }
 get textContent() { return this._textContent; }
 set textContent(v) { this._textContent = String(v ?? ''); }
 append(...nodes) {
  for (const node of nodes) {
   if (!node || typeof node === 'string') continue;
   if (node.parentElement) node.remove();
   node.parentElement = this;
   this.children.push(node);
  }
 }
 prepend(...nodes) {
  for (const node of nodes.reverse()) {
   if (!node || typeof node === 'string') continue;
   if (node.parentElement) node.remove();
   node.parentElement = this;
   this.children.unshift(node);
  }
 }
 remove() {
  if (!this.parentElement) return;
  const siblings = this.parentElement.children;
  const idx = siblings.indexOf(this);
  if (idx >= 0) siblings.splice(idx, 1);
  this.parentElement = null;
 }
 replaceChildren(...nodes) {
  for (const child of this.children) child.parentElement = null;
  this.children = [];
  this.append(...nodes);
 }
 matches(selector) { return this.classList.matches(selector); }
 querySelectorAll(selector) {
  const out = [];
  const visit = el => {
   for (const child of el.children) {
    if (child.matches(selector)) out.push(child);
    visit(child);
   }
  };
  visit(this);
  return out;
 }
 querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
 setAttribute(k, v) { this.attributes.set(k, String(v)); }
 getAttribute(k) { return this.attributes.get(k) || null; }
 addEventListener(type, fn) { (this._listeners.get(type) || this._listeners.set(type, []).get(type)).push(fn); }
 removeEventListener() {}
 getBoundingClientRect() { return { top: 0, bottom: 100, height: 100, width: 400 }; }
 animate() { return { finished: Promise.resolve() }; }
 getAnimations() { return []; }
 after() {}
}

async function main() {
 const unloadedScrollbar = [];
 const unwatchedDates = [];
 const droppedThreadWindow = [];
 const resizeUnobserved = [];
 let diagramDisposes = 0;
 let rowGlideHides = 0;
 let activeMinis = [];

 class FakeResizeObserver {
  constructor() { this.observed = new Set(); }
  observe(el) { this.observed.add(el); }
  unobserve(el) { this.observed.delete(el); resizeUnobserved.push(el); }
  disconnect() { this.observed.clear(); }
 }

 class FakeMutationObserver {
  constructor(cb) { this.cb = cb; this.connected = false; }
  observe() { this.connected = true; }
  disconnect() { this.connected = false; }
 }

 class FakeIntersectionObserver {
  constructor() { this.observed = new Set(); }
  observe(el) { this.observed.add(el); }
  unobserve(el) { this.observed.delete(el); }
  disconnect() { this.observed.clear(); }
 }

 const ctx = {
  window: {},
  console,
  setTimeout,
  clearTimeout,
  AbortController,
  queueMicrotask,
  performance: { now: () => Date.now() },
  requestAnimationFrame: fn => setTimeout(() => fn(Date.now()), 0),
  cancelAnimationFrame: id => clearTimeout(id),
  ResizeObserver: FakeResizeObserver,
  MutationObserver: FakeMutationObserver,
  IntersectionObserver: FakeIntersectionObserver,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  btoa,
  atob,
  crypto: require('node:crypto').webcrypto,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  I18n: { t: k => k, lang: 'en' },
  Skills: { blocks: () => '', lines: () => '', loaded: () => new Set(), refresh: async () => {} },
  Usage: { parts: () => null },
  Providers: {},
  UserContext: { pictures: () => [] },
  Memory: { on: false },
  Routines: { available: false, ready: Promise.resolve(), of: () => [], lines: () => '' },
  Predictions: { due: () => false, left() {}, used() {} },
  Notify: { look() {}, replied() {} },
  ChatPreview: { of: () => ({ text: '', mine: false, photo: '' }), thumb: async () => '' },
  Glyphs: { ghost: '<svg></svg>', copy: '', check: '', retry: '', fork: '', edit: '' },
  RowGlide: class {
   constructor() {}
   hide() { rowGlideHides++; }
  },
  Markdown: {
   render(text) { return `<p>${text}</p>`; },
  },
  AgentTools: {
   available: false,
   schemas: [],
   needsApproval: () => false,
   ports: async () => [],
   place: (_c, w) => w,
  },
  document: {
   createElement: tag => new FakeElement(tag),
   body: new FakeElement('body'),
  },
 };
 ctx.window = ctx;
 ctx.matchMedia = () => ({ matches: true });
 ctx.MessageDates = {
  watch() {},
  unwatch(list) { unwatchedDates.push(list); },
  sync() {},
  mark() {},
  now: () => Date.now(),
 };
 ctx.ThreadWindow = {
  watch() {},
  rest() {},
  follow() {},
  atEnd: () => true,
  drop(list) { droppedThreadWindow.push(list); },
 };
 ctx.MiniChat = {
  all: () => activeMinis,
 };

 vm.createContext(ctx);
 for (const file of ['chat-lock.js', 'agent-plan.js', 'plan-proof.js', 'chat.js', 'helpers.js']) {
  vm.runInContext(read(file), ctx);
 }

 // Expose Desk from chat.js? Check via Chat internals and also test real ThreadWindow + Scrollbar separately.
 const records = new Map();
 const payloads = new Map();
 const loadCounts = new Map();
 const protectedIds = new Set();
 const relockedIds = [];

 for (let i = 1; i <= 15; i++) {
  const id = `c${i}`;
  records.set(id, { id, title: `Chat ${i}`, folder: 'C:/work', created: i, updated: i, model: 'test-model' });
  payloads.set(id, {
   messages: [
    { role: 'user', text: `Hello ${i}`, content: `Hello ${i}`, at: 1000 + i },
    { role: 'assistant', content: `Reply ${i}`, at: 1001 + i },
   ],
   tokens: 500 * i,
  });
 }

 const library = {
  folders: [],
  get chats() { return [...records.values()]; },
  chat: id => records.get(id) || null,
  update: (id, changes) => { const r = records.get(id); if (r) Object.assign(r, changes); return r; },
  conversation: async id => {
   loadCounts.set(id, (loadCounts.get(id) || 0) + 1);
   return JSON.parse(JSON.stringify(payloads.get(id) || { messages: [], tokens: 0 }));
  },
  notes: async () => ({ items: [{ id: 'n1', text: 'note', done: false }], next: 2 }),
  record: async id => `brief-${id}`,
  helpers: async () => [],
  saveMessages() {},
  saveNotes() {},
  saveHelpers: async () => {},
  isProtected: id => protectedIds.has(id),
  isLocked: id => protectedIds.has(id),
  relock: id => relockedIds.push(id),
  unlock: async () => true,
  isHome: () => true,
  cwdOf: () => 'C:/work',
 };

 const settings = {
  mode: 'ask',
  legacyEffort: '',
  resolve: id => id || 'test-model',
  configFor: id => ({ id: id || 'test-model', provider: 'test', ready: true, tools: false, window: 128000, efforts: [] }),
  windowOf: () => 128000,
  find: () => null,
  setModel() {},
 };

 const mainEl = new FakeElement('main');
 mainEl._root = true;
 const threadEl = new FakeElement('div');
 threadEl.className = 'thread';
 mainEl.append(threadEl);
 const bottomEl = new FakeElement('button');
 mainEl.append(bottomEl);

 const chat = new ctx.Chat({
  main: mainEl,
  thread: threadEl,
  bottom: bottomEl,
  settings,
  library,
  onChange() {},
  onList() {},
  onUnload: list => unloadedScrollbar.push(list),
 });

 // Override restore to build lightweight message nodes + a fake diagram node with dispose().
 chat.restore = function (conv) {
  conv.list.replaceChildren();
  for (const entry of conv.messages) {
   const msg = ctx.document.createElement('div');
   msg.className = 'message';
   msg.__entry = entry;
   msg.__fill = () => {};
   const diag = ctx.document.createElement('div');
   diag.className = 'md-diagram';
   diag.__view = { dispose() { diagramDisposes++; } };
   msg.append(diag);
   conv.list.append(msg);
  }
 };

 // --- 1. Basic LRU eviction across 10 opened chats (WARM_CHATS = 2) ---
 const refs = new Map();
 for (let i = 1; i <= 10; i++) {
  await chat.open(`c${i}`);
  refs.set(`c${i}`, chat.conversations.get(`c${i}`));
 }
 chat.trim();

 check('Default warm limit keeps active + 2 dormant chats in RAM', chat.conversations.size === 3);
 check('Most recent 3 chats (c10 active, c9 & c8 warm) remain loaded',
  chat.activeId === 'c10' && chat.conversations.has('c10') && chat.conversations.has('c9') && chat.conversations.has('c8'));
 check('Older 7 chats (c1..c7) were evicted from conversations map',
  ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'].every(id => !chat.conversations.has(id)));
 check('Evicted conversations cleared messages, list, pad, brief and marked evicted',
  ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'].every(id => {
   const conv = refs.get(id);
   return conv.evicted === true && conv.messages.length === 0 && conv.list === null && conv.pad === null && conv.brief === null;
  }));
 check('Thread DOM holds only active + 2 warm lists (+ parked empty draft)',
  threadEl.children.filter(el => el.childElementCount > 0).length === 3);
 check('onUnload, MessageDates.unwatch, ThreadWindow.drop fired for all 7 evicted lists',
  unloadedScrollbar.length === 7 && unwatchedDates.length === 7 && droppedThreadWindow.length === 7);
 check('DiagramView.dispose() was called for every diagram inside evicted chats (2 per chat x 7)',
  diagramDisposes === 14);
 check('RowGlide.hide() clears hovered table refs on chat switch', rowGlideHides >= 10);

 // --- 2. LRU promotion (warm hit = 0 disk reads) & cold reload + scroll restoration ---
 // Scroll c10 to a specific position before leaving it.
 chat.follow = false;
 threadEl.scrollTop = 432;
 const loadsBeforeWarm = loadCounts.get('c8') || 0;
 await chat.open('c8'); // c8 is warm -> should NOT hit library.conversation again
 check('Opening a warm dormant chat is instant with zero disk reload', (loadCounts.get('c8') || 0) === loadsBeforeWarm);
 check('Warm hit promotes c8 so c10 and c9 remain the two warm chats',
  chat.activeId === 'c8' && chat.conversations.has('c10') && chat.conversations.has('c9'));

 // Now open 3 cold chats so c10 gets pushed past WARM_CHATS and evicted.
 await chat.open('c1');
 await chat.open('c2');
 await chat.open('c3');
 chat.trim();
 check('After opening 3 more chats, c10 is evicted while c1, c2, c3 remain',
  !chat.conversations.has('c10') && chat.conversations.has('c3') && chat.conversations.has('c2') && chat.conversations.has('c1'));

 const loadsBeforeCold = loadCounts.get('c10') || 0;
 await chat.open('c10');
 check('Reopening an evicted chat reloads transparently from disk',
  (loadCounts.get('c10') || 0) === loadsBeforeCold + 1 && chat.active.messages.length === 2);
 check('Reopening an evicted chat restores its remembered scrollTop and follow=false',
  threadEl.scrollTop === 432 && chat.follow === false);

 // --- 3. Burst eviction (scheduleTrim trims immediately when backlog > warmLimit + 3) ---
 chat.warmLimit = 2;
 for (let i = 4; i <= 12; i++) {
  await chat.open(`c${i}`);
 }
 check('Burst switching across many chats auto-trims without waiting for timer',
  chat.conversations.size <= 6);
 chat.trim();
 check('Final trim converges cleanly to active + 2 warm = 3', chat.conversations.size === 3);

 // --- 4. Safety invariants: NEVER evict chats with active/pending work ---
 async function verifyPin(label, setup, teardown) {
  await chat.open('c1');
  const pinned = chat.conversations.get('c1');
  setup(pinned);
  // Open 4 other chats so c1 would definitely be evicted if not pinned.
  await chat.open('c2');
  await chat.open('c3');
  await chat.open('c4');
  await chat.open('c5');
  chat.trim();
  const stayed = chat.conversations.has('c1') && !pinned.evicted;
  teardown(pinned);
  chat.trim();
  const evictedAfter = !chat.conversations.has('c1') && pinned.evicted === true;
  check(`Never evicts dormant chat with ${label}, then evicts once cleared`, stayed && evictedAfter);
 }

 await verifyPin('active turn', c => { c.turn = { controller: new AbortController() }; }, c => { c.turn = null; });
 await verifyPin('pending ask card', c => { c.ask = { card: {} }; }, c => { c.ask = null; });
 await verifyPin('running background job', c => { c.jobs = [{ id: 'j1', done: false }]; }, c => { c.jobs = []; });
 await verifyPin('unconsumed finished job', c => { c.jobs = [{ id: 'j2', done: true }]; }, c => { c.jobs = []; });
 await verifyPin('working helper', c => { c.helpers = new Map([['h1', { id: 'h1', state: 'working', reported: false }]]); }, c => { c.helpers = null; });
 await verifyPin('unread helper report', c => { c.helpers = new Map([['h2', { id: 'h2', state: 'done', reported: false }]]); }, c => { c.helpers = null; });
 await verifyPin('pending helperSave timer', c => { c.helperSave = 12345; }, c => { c.helperSave = 0; });
 await verifyPin('pending helperOwed usage', c => { c.helperOwed = [{ input: 100 }]; }, c => { c.helperOwed = []; });
 await verifyPin('attached MiniChat', c => { activeMinis = [{ origin: c, destroyed: false }]; }, () => { activeMinis = []; });
 await verifyPin('unsent attached files', c => { c.unsent = { text: '', files: [{ name: 'photo.png' }] }; }, c => { c.unsent = null; });
 await verifyPin('in-flight loading', c => { c.loading = true; }, c => { c.loading = false; });
 await verifyPin('routine lock (pinnedByRoutine)', c => { c.pinnedByRoutine = 1; }, c => { c.pinnedByRoutine = 0; });

 // Split View active pane pin
 await chat.open('c1');
 const splitConv = chat.conversations.get('c1');
 const secondaryPane = { active: splitConv, resize: { unobserve() {} }, onUnload() {} };
 chat.workspace = {
  chat,
  opened: true,
  views: new Set([chat, secondaryPane]),
  select: id => chat.open(id, { pane: true }),
  viewOf: c => (chat.active === c ? chat : secondaryPane.active === c ? secondaryPane : null),
  viewOfId: id => (chat.activeId === id ? chat : secondaryPane.active?.id === id ? secondaryPane : null),
  focus() {},
 };
 await chat.open('c2', { pane: true });
 await chat.open('c3', { pane: true });
 await chat.open('c4', { pane: true });
 await chat.open('c5', { pane: true });
 chat.trim();
 check('Split View keeps both active panes + 2 warm chats (= 4) and never evicts second pane',
  chat.conversations.has('c1') && !splitConv.evicted && chat.conversations.size === 4);
 secondaryPane.active = null;
 chat.workspace.opened = false;
 chat.trim();
 check('Closing Split View trims newly dormant second-pane chat back down to 3',
  !chat.conversations.has('c1') && splitConv.evicted === true && chat.conversations.size === 3);
 chat.workspace = null;

 // --- 5. Unsent text-only (no files) IS evictable because saveDraft persists text to disk ---
 await chat.open('c6');
 const textOnly = chat.conversations.get('c6');
 textOnly.unsent = { text: 'already persisted via library.saveDraft', files: [] };
 await chat.open('c7');
 await chat.open('c8');
 await chat.open('c9');
 chat.trim();
 check('Dormant chat with text-only unsent draft (no files) is evictable',
  !chat.conversations.has('c6') && textOnly.evicted === true);

 // --- 6. Protected/locked chat seals and evicts cleanly ---
 protectedIds.add('c11');
 await chat.open('c11');
 const lockedConv = chat.conversations.get('c11');
 await chat.open('c12');
 await chat.open('c13');
 await chat.open('c14');
 chat.trim();
 check('Protected/locked chat is safely evicted once dormant past warm limit',
  !chat.conversations.has('c11') && lockedConv.evicted === true);

 // --- 7. SideChat (MiniChat) never LRU-evicts itself ---
 const side = new ctx.SideChat({
  main: mainEl,
  thread: new FakeElement('div'),
  bottom: bottomEl,
  settings,
  library: { ...library, side: async () => ({ messages: [], tokens: 0, seen: 0 }), saveSide() {}, clearSide() {}, permissions: async () => [], allowPermission() {} },
  origin: chat.active,
  model: 'test-model',
  onChange() {},
  onList() {},
 });
 check('SideChat sets warmLimit = Infinity and never self-evicts',
  side.warmLimit === Infinity && side.trim() === 0);

 // --- 8. Real ThreadWindow.drop + Scrollbar.unobserve + DiagramView.dispose integration ---
 const twCtx = {
  window: {},
  ResizeObserver: FakeResizeObserver,
  MutationObserver: FakeMutationObserver,
  IntersectionObserver: FakeIntersectionObserver,
  performance: { now: () => 0 },
  requestAnimationFrame: fn => fn(0),
  cancelAnimationFrame() {},
 };
 twCtx.window = twCtx;
 vm.createContext(twCtx);
 vm.runInContext(read('scrollbar.js'), twCtx);
 vm.runInContext(read('thread-window.js'), twCtx);

 const realThread = new FakeElement('div');
 const listA = new FakeElement('div');
 listA.className = 'thread-list';
 const child1 = new FakeElement('div');
 const child2 = new FakeElement('div');
 listA.append(child1, child2);
 realThread.append(listA);
 twCtx.ThreadWindow.watch(realThread);
 twCtx.ThreadWindow.drop(listA);
 check('ThreadWindow.drop(list) is exported and cleans up synchronously without throwing',
  typeof twCtx.ThreadWindow.drop === 'function');

 const thumb = new FakeElement('div');
 thumb.className = 'scrollbar-thumb';
 const track = new FakeElement('div');
 track.append(thumb);
 const bar = new twCtx.Scrollbar(realThread, track);
 bar.observe(listA);
 const beforeUnobs = bar.resize.observed.has(listA);
 bar.unobserve(listA);
 check('Scrollbar.unobserve(list) removes list from ResizeObserver',
  beforeUnobs && !bar.resize.observed.has(listA));

 // Background load of a previously scrolled chat never clobbers scrollMemory if it was never viewed on screen
 chat.scrollMemory.set('c15', { scrollTop: 777, follow: false });
 const bgConv = new chat.active.constructor(records.get('c15'));
 chat.conversations.set('c15', bgConv);
 chat.unload(bgConv);
 check('Unloading a background-loaded never-viewed chat preserves prior scrollMemory',
  chat.scrollMemory.get('c15')?.scrollTop === 777 && chat.scrollMemory.get('c15')?.follow === false);

 // --- 9. Source wiring checks across app entry points ---
 check('script.js wires onUnload to threadScrollbar.unobserve',
  read('script.js').includes('onUnload: list => threadScrollbar.unobserve(list)'));
 check('split-view.js shares scrollMemory, passes onUnload, and trims on close',
  read('split-view.js').includes('view.scrollMemory = this.chat.scrollMemory') &&
  read('split-view.js').includes('onUnload: list => bar.unobserve(list)') &&
  read('split-view.js').includes('this.chat.scheduleTrim?.()'));
 check('mini-chat.js passes onUnload, disposes its list after settling, and trims source chat',
  read('mini-chat.js').includes('onUnload: list => scrollbar.unobserve(list)') &&
  read('mini-chat.js').includes('this.chat.disposeList(this.chat.active)') &&
  read('mini-chat.js').includes('this.source?.scheduleTrim?.()'));
 check('quick-chat.js wires onUnload to scrollbar.unobserve',
  read('quick-chat.js').includes('onUnload: list => scrollbar.unobserve(list)'));
 check('helpers.js clears conv.helperSave and schedules trim after save',
  read('helpers.js').includes('conv.helperSave = 0;') &&
  read('helpers.js').includes('this.scheduleTrim?.()'));
 check('diagram.js stores observer and exposes dispose()',
  read('diagram.js').includes('this.observer = new ResizeObserver') &&
  read('diagram.js').includes('dispose() {'));
 check('chat.js Desk.forget detaches evicted conv refs from Desk.recent and Desk.servers',
  read('chat.js').includes('forget(conv)') &&
  read('chat.js').includes('Desk.forget(conv)'));

 console.log(`\n${passed} checks passed`);
}

main().catch(err => {
 console.error(err);
 process.exitCode = 1;
});
