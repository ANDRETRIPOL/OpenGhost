'use strict';
// Pinned models shortlist + optional per-pinned reasoning effort (settings.js, model-stage.js, i18n*.js).
// Real source files in a lightweight vm + DOM stand-in; no network or model is touched.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let count = 0;
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };

// Minimal DOM stand-in sufficient for ModelStage.build(), pick(), expandAll(), togglePin(), type().
function makeEl(tag = 'div') {
 const attrs = new Map();
 const classes = new Set();
 const el = {
  tagName: tag.toUpperCase(),
  dataset: {},
  style: { removeProperty() {}, setProperty() {} },
  children: [],
  parentNode: null,
  scrollTop: 0,
  clientHeight: 400,
  scrollHeight: 400,
  offsetTop: 0,
  offsetHeight: 40,
  offsetWidth: 200,
  hidden: false,
  isConnected: true,
  _text: '',
  _html: '',
  listeners: new Map(),
  classList: {
   add(...xs) { xs.forEach(x => classes.add(x)); },
   remove(...xs) { xs.forEach(x => classes.delete(x)); },
   toggle(x, on) { const next = on === undefined ? !classes.has(x) : !!on; if (next) classes.add(x); else classes.delete(x); return next; },
   contains(x) { return classes.has(x); },
  },
  get className() { return [...classes].join(' '); },
  set className(v) { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach(x => classes.add(x)); },
  get textContent() { return el._text; },
  set textContent(v) { el._text = String(v ?? ''); },
  get innerHTML() { return el._html; },
  set innerHTML(v) { el._html = String(v ?? ''); },
  get firstElementChild() { return el._html ? (el._first ||= { pauseAnimations() {}, setCurrentTime() {}, unpauseAnimations() {}, animate: () => ({ finished: Promise.resolve() }) }) : null; },
  setAttribute(k, v) { attrs.set(k, String(v)); },
  getAttribute(k) { return attrs.get(k) ?? null; },
  removeAttribute(k) { attrs.delete(k); },
  toggleAttribute(k, on) { if (on) attrs.set(k, ''); else attrs.delete(k); },
  append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentNode = el; el.children.push(n); } } },
  replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
  addEventListener(type, fn) { if (!el.listeners.has(type)) el.listeners.set(type, []); el.listeners.get(type).push(fn); },
  focus() {
   for (let cur = el; cur; cur = cur.parentNode) {
    for (const fn of cur.listeners.get('focusin') || []) fn({ target: el });
   }
  },
  scrollIntoView() {},
  showPopover() {},
  hidePopover() {},
  getBoundingClientRect() { return { left: 0, top: 0, right: 200, bottom: 40, width: 200, height: 40 }; },
  getAnimations() { return []; },
  animate() { return { finished: Promise.resolve(), cancel() {}, finish() {} }; },
  closest(sel) {
   const cls = sel.startsWith('.') ? sel.slice(1) : null;
   for (let cur = el; cur; cur = cur.parentNode) if (cls && cur.classList.contains(cls)) return cur;
   return null;
  },
  querySelector(sel) {
   if (sel === '.model-mark') return el._mark || (el._mark = makeEl('span'));
   if (sel === '.model-veil') return el._veil || (el._veil = makeEl('div'));
   if (sel === '.model-list') return el._list || (el._list = makeEl('div'));
   if (sel === '.provider-list') return el._providerList || (el._providerList = makeEl('div'));
   if (sel === '.model-stage-dock') return el._dock || (el._dock = makeEl('div'));
   return null;
  },
  querySelectorAll() { return []; },
 };
 return el;
}

const store = new Map();
const localStorage = {
 getItem: k => store.has(k) ? store.get(k) : null,
 setItem: (k, v) => store.set(k, String(v)),
 removeItem: k => store.delete(k),
};

const c = {
 window: {
  openghost: { calendar: {} },
  matchMedia: () => ({ matches: true }),
  addEventListener() {},
 },
 document: {
  createElement: tag => makeEl(tag),
  documentElement: makeEl('html'),
  activeElement: null,
  body: makeEl('body'),
 },
 ModelGlyph: { glyph: () => '<svg></svg>', turnOf: () => 0 },
 performance: { now: () => 1000 },
 requestAnimationFrame: fn => fn(),
 getComputedStyle: () => ({ getPropertyValue: () => '', paddingLeft: '0', paddingRight: '0' }),
 innerWidth: 1200,
 innerHeight: 800,
 console,
 navigator: { platform: 'Win32', userAgent: '' },
 I18n: { t: (key, vars) => vars?.count != null ? `${key}:${vars.count}` : key, has: key => key.startsWith('effort.') },
 setTimeout,
 clearTimeout,
 localStorage,
};
c.window.window = c.window;
c.window.matchMedia = c.window.matchMedia;
vm.createContext(c);
for (const file of ['providers.js', 'settings.js', 'model-stage.js']) vm.runInContext(read(file), c);
const { Providers, Settings, ModelStage } = c.window;
c.Providers = Providers;

// --- 1. Settings persistence & effort validation --------------------------------------------------------------------
const models = [
 { id: 'openai:gpt-5.4', api: 'gpt-5.4', name: 'GPT-5.4', provider: 'openai', context: 400000, efforts: ['none', 'low', 'medium', 'high'] },
 { id: 'deepseek:deepseek-chat', api: 'deepseek-chat', name: 'DeepSeek', provider: 'deepseek', context: 128000, efforts: ['none', 'low', 'high', 'max'] },
 { id: 'anthropic:claude-sonnet', api: 'claude-sonnet', name: 'Claude Sonnet', provider: 'anthropic', context: 200000, efforts: ['none', 'low', 'high'] },
];

const s = Object.create(Settings.prototype);
Object.assign(s, {
 models,
 pinnedModels: [],
 customProviders: [],
 providerOrder: [],
 keys: { openai: 'fixture', deepseek: 'fixture', anthropic: 'fixture' },
 hand: {},
 account: { connected: false },
 copilot: { connected: false },
 accepted: new Set(),
 catalog: {},
 find: id => models.find(m => m.id === id) || null,
 configFor: id => {
  const m = models.find(x => x.id === id);
  return m ? { id: m.id, efforts: m.efforts } : { id, efforts: [] };
 },
 freshen() {},
});

// Reads legacy plain strings + new { id, effort } objects and deduplicates.
localStorage.setItem('openghost.models.pinned', JSON.stringify([
 'deepseek:deepseek-chat',
 { id: 'openai:gpt-5.4', effort: 'medium' },
 'deepseek:deepseek-chat',
 { id: 'disconnected:ghost', effort: 'high' },
 '',
]));
s.pinnedModels = s.readPinned();
check('readPinned supports legacy string IDs and { id, effort } objects while deduplicating',
 s.pinnedModels.length === 3 && s.isPinned('deepseek:deepseek-chat') && s.isPinned('openai:gpt-5.4'));

const resolved = s.pinnedOf(models);
check('pinnedOf ignores unknown/disconnected IDs and preserves order',
 resolved.length === 2 && resolved[0].model.id === 'deepseek:deepseek-chat' && resolved[1].model.id === 'openai:gpt-5.4' && resolved[1].effort === 'medium');

// Unsupported effort falls back to empty (default).
s.pinnedModels.push({ id: 'anthropic:claude-sonnet', effort: 'ultra' });
check('pinnedEffort rejects unsupported effort levels for a model', s.pinnedEffort('anthropic:claude-sonnet') === '');

// Cycle effort walks through default -> supported efforts -> default.
s.togglePinned('anthropic:claude-sonnet'); // remove first
s.togglePinned('anthropic:claude-sonnet'); // re-add cleanly
const steps = [s.cyclePinnedEffort('anthropic:claude-sonnet'), s.cyclePinnedEffort('anthropic:claude-sonnet'), s.cyclePinnedEffort('anthropic:claude-sonnet'), s.cyclePinnedEffort('anthropic:claude-sonnet')];
check('cyclePinnedEffort cycles through supported efforts and wraps back to default',
 JSON.stringify(steps) === JSON.stringify(['none', 'low', 'high', '']), JSON.stringify(steps));

// Corrupt JSON handled gracefully.
localStorage.setItem('openghost.models.pinned', '{bad json');
check('readPinned handles corrupt JSON gracefully', s.readPinned().length === 0);

// --- 2. ModelStage shortlist, expand, effort-on-pick, and type-to-find ----------------------------------------------
store.clear();
s.pinnedModels = [];

const button = makeEl('button');
button.setName = () => {};
button.away = () => {};
button.fadeName = () => {};
button.labelRect = () => ({ width: 0 });
const composer = makeEl('div');
composer.classList.add('composer');
button.parentNode = composer;

const calls = [];
const chat = {
 model: 'deepseek:deepseek-chat',
 busy: false,
 isPlainChat: () => false,
 hasHistory: () => false,
 setModel: id => { chat.model = id; calls.push(['model', id]); },
 setEffort: val => { calls.push(['effort', val]); },
};

const stage = new ModelStage({ button, root: makeEl('div'), chat, settings: s, input: makeEl('textarea') });

// With nothing pinned: full list, no Pinned group, no All models row.
stage.open();
check('With no pinned models, picker shows all models and no Pinned/All rows',
 stage.rows.length === 3 && !stage.groups.some(g => g.dataset.group === 'pinned') && !stage.rows.some(r => r.dataset.more === 'all'));
stage.close();

// Pin one model with explicit effort -> opens shortlisted with Pinned + All models row.
s.togglePinned('openai:gpt-5.4', 'medium');
stage.open();
check('With >=1 pinned model, picker opens on Pinned shortlist plus All models row',
 stage.groups.length === 1 && stage.groups[0].dataset.group === 'pinned' &&
 stage.rows.length === 2 && stage.rows[0].dataset.model === 'openai:gpt-5.4' && stage.rows[0].dataset.effort === 'medium' &&
 stage.rows[1].dataset.more === 'all');

// Clicking All models expands the full list while keeping Pinned at the top.
stage.pick(stage.rows[1]);
check('Clicking All models expands full provider list while keeping Pinned group at top',
 stage.showAll === true && stage.rows.length === 4 && stage.rows[0].dataset.group === 'pinned');
stage.close();

// Picking a pinned model with explicit effort sets BOTH model and effort in one click.
calls.length = 0;
stage.open();
stage.pick(stage.rows[0]);
check('Picking a pinned model with explicit effort applies both model and effort',
 JSON.stringify(calls) === JSON.stringify([['model', 'openai:gpt-5.4'], ['effort', 'medium']]), JSON.stringify(calls));

// Confirming a switch to another pinned model forwards its stored effort through switchModel.
const confirmCalls = [];
const confirming = Object.create(ModelStage.prototype);
Object.assign(confirming, {
 state: 'confirm',
 choice: { dataset: { model: 'openai:gpt-5.4', effort: 'high' } },
 chat: { switchModel: (id, effort) => confirmCalls.push([id, effort]) },
 close() { this.closed = true; },
});
confirming.accept();
check('Confirming a switch to a pinned model forwards its effort to switchModel',
 JSON.stringify(confirmCalls) === JSON.stringify([['openai:gpt-5.4', 'high']]) && confirming.accepting === true && confirming.closed === true);

// Picking the already-active pinned model with an explicit effort still updates effort.
calls.length = 0;
stage.open();
stage.pick(stage.rows[0]);
check('Picking already-active pinned model still applies its locked effort',
 JSON.stringify(calls) === JSON.stringify([['effort', 'medium']]), JSON.stringify(calls));

// Type-to-find while shortlisted auto-expands to reach an unpinned model ("claude").
stage.open();
check('Reopening resets to shortlist mode', stage.showAll === false && stage.rows.length === 2);
stage.type({ key: 'c', ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
check('Type-to-find auto-expands shortlist to focus matching unpinned model',
 stage.showAll === true && stage.focused?.dataset.model === 'anthropic:claude-sonnet');
stage.close();

// --- 3. All 7 locales define the new keys ---------------------------------------------------------------------------
const needed = ['model.pinned', 'model.all', 'model.pin', 'model.unpin', 'model.effort.default', 'model.effort.cycle'];
const en = read('i18n.js');
check('English i18n.js defines all 6 pinned-model keys', needed.every(k => en.includes(`'${k}'`)));
for (const lang of ['ru', 'uk', 'fr', 'it', 'pt', 'zh']) {
 const src = read(`i18n-${lang}.js`);
 check(`Locale ${lang} defines all 6 pinned-model keys`, needed.every(k => src.includes(`'${k}'`)));
}

console.log(`\nAll ${count} pinned-model checks passed.`);
