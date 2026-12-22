'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

function test(name, fn) {
  try {
    fn();
    console.log('ok ', name);
  } catch (err) {
    console.error('FAIL', name);
    throw err;
  }
}

const ARCHIVE_KEYS = [
  'chats.all',
  'chats.archive.tabAll',
  'chats.archive.tabOlder',
  'chats.archive.tabPinned',
  'chats.archive.search',
  'chats.archive.inSidebar',
  'chats.archive.pinnedStat',
  'chats.archive.today',
  'chats.archive.yesterday',
  'chats.archive.week',
  'chats.archive.month',
  'chats.archive.earlier',
  'chats.archive.emptyOlder',
  'chats.archive.emptyPinned',
];

function loadChatListEnv() {
  const ctx = {
    window: {
      matchMedia: () => ({ matches: false }),
    },
    document: {
      createElement: tag => ({
        tagName: tag.toUpperCase(),
        className: '',
        dataset: {},
        style: {},
        children: [],
        attributes: {},
        classList: {
          _set: new Set(),
          add(...c) { c.forEach(x => this._set.add(x)); },
          remove(...c) { c.forEach(x => this._set.delete(x)); },
          toggle(c, v) { if (v === undefined) { this._set.has(c) ? this._set.delete(c) : this._set.add(c); } else if (v) this._set.add(c); else this._set.delete(c); },
          contains(c) { return this._set.has(c); },
        },
        setAttribute(k, v) { this.attributes[k] = String(v); },
        getAttribute(k) { return this.attributes[k] ?? null; },
        removeAttribute(k) { delete this.attributes[k]; },
        append(...nodes) { this.children.push(...nodes); },
        replaceChildren(...nodes) { this.children = [...nodes]; },
        insertBefore(node, before) {
          const i = this.children.indexOf(node);
          if (i >= 0) this.children.splice(i, 1);
          const at = before ? this.children.indexOf(before) : -1;
          if (at < 0) this.children.push(node);
          else this.children.splice(at, 0, node);
        },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        addEventListener() {},
        animate() { return { finished: Promise.resolve() }; },
        getAnimations() { return []; },
        getBoundingClientRect() { return { top: 0, left: 0, width: 200, height: 32, bottom: 32 }; },
      }),
    },
    I18n: { lang: 'en', t: (k, p) => p ? `${k}:${JSON.stringify(p)}` : k },
    Library: { pathKey: p => String(p || '').toLowerCase() },
    Glyphs: new Proxy({}, { get: (_t, k) => `<svg data-g="${String(k)}"></svg>` }),
    RowMenu: class { constructor() {} },
    setInterval: () => 0,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 0,
    performance: { now: () => Date.now() },
    Intl,
    Date,
    Math,
    Map,
    Set,
    Symbol,
  };
  ctx.window.I18n = ctx.I18n;
  vm.createContext(ctx);
  vm.runInContext(read('chat-list.js'), ctx);
  return ctx.window.ChatList;
}

test('All 7 locales define every Chat archive i18n key', () => {
  const en = read('i18n.js');
  for (const key of ARCHIVE_KEYS) assert.ok(en.includes(`'${key}':`), `i18n.js missing ${key}`);
  for (const code of ['ru', 'uk', 'fr', 'it', 'pt', 'zh']) {
    const src = read(`i18n-${code}.js`);
    for (const key of ARCHIVE_KEYS) assert.ok(src.includes(`'${key}':`), `i18n-${code}.js missing ${key}`);
  }
});

test('Pinned limit in Chat mode strictly caps at 5 including forks', () => {
  const ChatList = loadChatListEnv();
  const chats = [];
  const now = Date.now();
  for (let i = 1; i <= 8; i++) {
    chats.push({
      id: `c${i}`,
      kind: 'chat',
      title: `Chat ${i}`,
      fork: i === 2 || i === 5 ? 'c1' : undefined,
      pinned: false,
      updated: now - i * 1000,
    });
  }
  const inst = Object.create(ChatList.prototype);
  inst.library = {
    chats,
    chat: id => chats.find(c => c.id === id) || null,
    update: (id, patch) => { Object.assign(chats.find(c => c.id === id), patch); },
  };
  inst.rows = new Map();
  assert.equal(inst.togglePin('c1'), true);
  assert.equal(inst.togglePin('c2'), true); // fork counts as 2/5
  assert.equal(inst.togglePin('c3'), true);
  assert.equal(inst.togglePin('c4'), true);
  assert.equal(inst.togglePin('c5'), true); // fork counts as 5/5
  assert.equal(inst.pinnedCount(true), 5);
  assert.equal(inst.togglePin('c6'), false); // 6th refused!
  assert.equal(inst.pinnedCount(true), 5);
  assert.equal(inst.togglePin('c2'), true); // unpinning fork drops to 4/5
  assert.equal(inst.pinnedCount(true), 4);
  assert.equal(inst.togglePin('c6'), true); // now 5th pin succeeds!
  assert.equal(inst.pinnedCount(true), 5);
});

test('takeChats respects 15-chat sidebar cap including pinned chats and forks', () => {
  const ChatList = loadChatListEnv();
  const inst = Object.create(ChatList.prototype);
  inst.pairItems = new Map();
  const entries = Array.from({ length: 20 }, (_, i) => ({ id: `c${i + 1}` }));
  assert.equal(inst.takeChats(entries, 15).length, 15);
  assert.equal(inst.takeChats(entries, 12).length, 12);
  assert.equal(inst.takeChats(entries, 10).length, 10);
  assert.equal(inst.takeChats(entries, 0).length, 0);
  // Pair of 2 rows counts as 2 chats toward the cap
  inst.pairItems.set('c1', { rows: [{ id: 'c1' }, { id: 'c2' }] });
  const taken = inst.takeChats(entries, 3);
  assert.equal(inst.countEntries(taken), 3);
});

test('Chat archive modal matches Settings dialog size and uses connectors count pill style', () => {
  const css = read('styles.css');
  assert.match(css, /\.chats-archive-dialog\s*\{[\s\S]*width:\s*min\(780px,\s*100%\s*-\s*48px\);[\s\S]*height:\s*min\(640px,\s*100%\s*-\s*48px\);/);
  assert.match(css, /\.chats-all-count\s*\{[\s\S]*border-radius:\s*7px;[\s\S]*font-variant-numeric:\s*tabular-nums lining-nums;/);
});

console.log('\nAll 4 Chat archive checks passed!');
