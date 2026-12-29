'use strict';
// Verifies the mode-switch recommendation card (mode-switch-card.js), Markdown rendering,
// Chat <-> Ghost intent prompts (agent-prompt.js), onModeSwitchCard click handling (chat.js),
// and all 7 locale files.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
let passed = 0;

function check(label, fn) {
 fn();
 passed++;
 console.log(`ok  ${label}`);
}

async function checkAsync(label, fn) {
 await fn();
 passed++;
 console.log(`ok  ${label}`);
}

function loadFrontend() {
 class HTMLElement {
  constructor() { this.dataset = {}; this._attrs = {}; }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return this._attrs[k] ?? null; }
  hasAttribute(k) { return k in this._attrs; }
 }
 const windowObj = {
  openghost: { platform: 'win32', quick: false },
  I18n: { t: k => k, has: () => true, lang: 'ru' },
  matchMedia: () => ({ matches: false }),
  addEventListener() {},
  removeEventListener() {},
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
 };
 const sandbox = {
  window: windowObj,
  HTMLElement,
  customElements: { get: () => null, define() {} },
  document: {
   documentElement: { dataset: { workspace: 'chat' }, classList: { contains: () => false } },
   createElement: () => ({ classList: { add() {}, remove() {}, toggle() {} }, append() {}, style: {} }),
   addEventListener() {},
   removeEventListener() {},
  },
  performance: { now: () => Date.now() },
  requestAnimationFrame: windowObj.requestAnimationFrame,
  cancelAnimationFrame: windowObj.cancelAnimationFrame,
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  MutationObserver: class { observe() {} disconnect() {} },
  IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
  Event: class { constructor(type) { this.type = type; } },
  CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } },
  I18n: windowObj.I18n,
  AgentTools: { available: false, schemas: [] },
  Routines: { available: false },
  Memory: { on: false, ready: Promise.resolve() },
  UserContext: { ready: Promise.resolve(), prompt: () => '', pictures: () => [] },
  MessageFold: { settle() {} },
  RowGlide: class { clear() {} observe() {} },
  Highlight: { code: s => s },
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  queueMicrotask,
  Intl, Date, Math, JSON, Map, WeakMap, Set, Number, String, Object, Array, Promise, RegExp,
 };
 sandbox.globalThis = sandbox;
 vm.createContext(sandbox);
 for (const file of ['blocks.js', 'mode-switch-card.js', 'markdown.js', 'agent-prompt.js', 'chat.js']) {
  vm.runInContext(read(file), sandbox, { filename: file });
  if (windowObj.Blocks) sandbox.Blocks = windowObj.Blocks;
  if (windowObj.ModeSwitchCard) sandbox.ModeSwitchCard = windowObj.ModeSwitchCard;
  if (windowObj.Markdown) sandbox.Markdown = windowObj.Markdown;
  if (windowObj.AgentPrompt) sandbox.AgentPrompt = windowObj.AgentPrompt;
 }
 return { window: windowObj, sandbox };
}

async function main() {
 const { window: W } = loadFrontend();

 check('ModeSwitchCard.parse handles valid JSON, repaired JSON, loose lines, and rejects bad targets', () => {
  const g = W.ModeSwitchCard.parse('{"to":"ghost","reason":"Нужно править файлы","continue":"Открой проект и исправь баг"}');
  assert.deepEqual({ ...g }, { to: 'ghost', reason: 'Нужно править файлы', continueText: 'Открой проект и исправь баг' });

  const repaired = W.ModeSwitchCard.parse('{"to":"chat","reason":"Сравним 4 модели",}');
  assert.deepEqual({ ...repaired }, { to: 'chat', reason: 'Сравним 4 модели', continueText: '' });

  const loose = W.ModeSwitchCard.parse('to: ghost\nreason: Нужен браузер\ncontinue: Открой сайт и проверь');
  assert.deepEqual({ ...loose }, { to: 'ghost', reason: 'Нужен браузер', continueText: 'Открой сайт и проверь' });

  assert.equal(W.ModeSwitchCard.parse('{"to":"invalid"}'), null);
  assert.equal(W.ModeSwitchCard.parse('not a switch card'), null);
 });

 check('Markdown renders ```switch and ```widget kind=switch as <og-mode-card>, with streaming shimmer', () => {
  const mdGhost = 'Лучше перейти в Ghost:\n\n```switch\n{"to":"ghost","reason":"Создам файлы и запущу тесты","continue":"Создай проект"}\n```';
  const htmlGhost = W.Markdown.render(mdGhost);
  assert.ok(htmlGhost.includes('<og-mode-card data-to="ghost"'), 'should emit og-mode-card for ghost');
  assert.ok(htmlGhost.includes('Создам файлы и запущу тесты'));

  const mdChat = 'Для изучения удобнее Chat:\n\n```switch\n{"to":"chat","reason":"Можно спросить 4 модели сразу"}\n```';
  const htmlChat = W.Markdown.render(mdChat);
  assert.ok(htmlChat.includes('<og-mode-card data-to="chat"'), 'should emit og-mode-card for chat');

  const mdWidgetFallback = '```widget\n{"kind":"switch","to":"ghost","reason":"Fallback"}\n```';
  const htmlFallback = W.Markdown.render(mdWidgetFallback);
  assert.ok(htmlFallback.includes('<og-mode-card data-to="ghost"'), 'widget kind=switch fallback should emit og-mode-card');

  const htmlStreaming = W.Markdown.blocks('Совет:\n\n```switch\n{"to":"ghost"', { live: true }).join('');
  assert.ok(htmlStreaming.includes('class="md-mode-wait"'), 'unclosed switch block should render shimmer placeholder');
 });

 check('AgentPrompt.chat teaches multi-model, single-reply hover compare, right-click move, and ```switch to ghost', () => {
  const p = W.AgentPrompt.chat();
  assert.ok(p.includes('up to 4 models in parallel'));
  assert.ok(p.includes('hover over the reply') && p.includes('Compare with'));
  assert.ok(p.includes('right-click this chat in the sidebar') && p.includes('move it to Ghost'));
  assert.ok(p.includes('```switch') && p.includes('"to":"ghost"'));
 });

 check('AgentPrompt.build (Ghost) includes # Chat mode with parallel models, fuse, hover compare, and ```switch to chat', () => {
  const p = W.AgentPrompt.build({ env: { shell: 'PowerShell' } });
  assert.ok(p.includes('# Chat mode'));
  assert.ok(p.includes('up to 4 models in parallel'));
  assert.ok(p.includes('combine the strongest parts'));
  assert.ok(p.includes('hover over a single model'));
  assert.ok(p.includes('move it to Chat') && p.includes('"to":"chat"'));
 });

 const chatWith = kind => {
  const moved = [], sent = [], put = [];
  const rec = { id: 'c1', kind }, conv = { id: 'c1', record: rec, list: null, turn: null, locked: false };
  const chat = Object.create(W.Chat.prototype);
  Object.assign(chat, {
   active: conv, conversations: new Map([['c1', conv]]), library: { chat: id => id === 'c1' ? rec : null }, thread: null, main: null,
   canMoveWorkspace: () => ({ ok: true, target: rec.kind === 'chat' ? 'ghost' : 'chat', reason: '' }),
   moveWorkspace: (id, to) => { moved.push(`${id} ${to}`); rec.kind = to === 'chat' ? 'chat' : ''; return true; },
   send: text => { sent.push(text); return true; },
   onRecall: data => put.push(data),
  });
  return { chat, conv, moved, sent, put };
 };

 await checkAsync('The card moves Chat -> Ghost and puts the message in the field without sending it', async () => {
  const { chat, conv, moved, sent, put } = chatWith('chat');
  assert.equal(chat.modeCardState(conv, 'ghost'), 'ready');
  assert.equal(chat.onModeSwitchCard({ target: null, detail: { to: 'ghost', text: 'Удали папку Documents' } }), true);
  await new Promise(r => setTimeout(r, 200));
  assert.deepEqual(moved, ['c1 ghost']);
  assert.deepEqual(sent, [], 'a message the model wrote is never sent on its own');
  assert.equal(put.length, 1);
  assert.equal(put[0].rest, 'Удали папку Documents');
  assert.equal(chat.modeCardState(conv, 'ghost'), 'done');
  assert.equal(chat.onModeSwitchCard({ target: null, detail: { to: 'ghost', text: 'x' } }), false, 'a moved chat does not move again');
 });

 await checkAsync('The card moves Ghost -> Chat with nothing for the field, and tells what stands in the way', async () => {
  const { chat, conv, moved, sent, put } = chatWith('');
  chat.canMoveWorkspace = () => ({ ok: false, target: 'chat', reason: 'busy' });
  assert.equal(chat.modeCardState(conv, 'chat'), 'busy');
  assert.equal(chat.onModeSwitchCard({ target: null, detail: { to: 'chat' } }), false);
  chat.canMoveWorkspace = () => ({ ok: false, target: 'chat', reason: 'routine' });
  assert.equal(chat.modeCardState(conv, 'chat'), 'routine');
  chat.canMoveWorkspace = () => ({ ok: true, target: 'chat', reason: '' });
  assert.equal(chat.onModeSwitchCard({ target: null, detail: { to: 'chat' } }), true);
  await new Promise(r => setTimeout(r, 100));
  assert.deepEqual([moved, sent, put], [['c1 chat'], [], []]);
 });

 check('The suggested message keeps its lines and is not cut to a sentence', () => {
  const long = Array.from({ length: 30 }, (_, k) => `Шаг ${k}: сделай это`).join('\n');
  assert.equal(W.ModeSwitchCard.parse({ to: 'ghost', continue: long }).continueText, long);
 });

 check('All 7 locale files define every modeCard.* key', () => {
  const keys = [
   'modeCard.toGhost.reason', 'modeCard.toGhost.go', 'modeCard.toGhost.done',
   'modeCard.draft', 'modeCard.hint', 'modeCard.toChat.reason', 'modeCard.toChat.go', 'modeCard.toChat.done',
   'modeCard.busy', 'modeCard.unavailable', 'modeCard.routine',
  ];
  for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-zh.js']) {
   const src = read(file);
   for (const key of keys) assert.ok(src.includes(`'${key}'`), `${file} missing ${key}`);
  }
 });

 console.log(`\nmode-switch-card: all ${passed} checks passed`);
}

main().catch(err => {
 console.error(err);
 process.exit(1);
});
