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
   // New two-column picker queries several structural elements; give the DOM stand-in one stable child per selector.
   if (el._qsel?.has(sel)) return el._qsel.get(sel);
   (el._qsel ||= new Map()).set(sel, makeEl(sel === '.model-mark' ? 'span' : 'div'));
   return el._qsel.get(sel);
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
  querySelector: () => null,
  querySelectorAll: () => [],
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
 { id: 'deepseek:deepseek-chat', api: 'deepseek-chat', name: 'DeepSeek', provider: 'openai', context: 128000, efforts: ['none', 'low', 'high', 'max'] },
 { id: 'anthropic:claude-sonnet', api: 'claude-sonnet', name: 'Claude Sonnet', provider: 'openai', context: 200000, efforts: ['none', 'low', 'high'] },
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

// Pin one model with explicit effort -> opens on Favorites with the pinned model and no All models row.
s.togglePinned('openai:gpt-5.4', 'medium');
stage.open();
check('With >=1 pinned model, picker opens on Favorites showing only pinned models and no heading',
 stage.activeProvider === 'favorites' && stage.groups.length === 0 &&
 stage.rows.length === 1 && stage.rows[0].dataset.model === 'openai:gpt-5.4' && stage.rows[0].dataset.effort === 'medium' &&
 !stage.rows.some(r => r.dataset.more === 'all'),
 JSON.stringify({ active: stage.activeProvider, groups: stage.groups.length, rows: stage.rows.map(r => r.dataset.model || r.dataset.more) }));

// Switching to a provider with a pinned model shows the Favorites heading, shortlist plus All models row.
stage.selectProvider('openai');
check('Provider view with pinned models shows the Favorites heading, shortlist and All models row',
 stage.groups.length === 1 && stage.groups[0].dataset.group === 'pinned' && stage.groups[0].textContent === 'model.favorites' &&
 stage.rows.length === 2 && stage.rows[0].dataset.model === 'openai:gpt-5.4' && stage.rows[0].dataset.effort === 'medium' && stage.rows[1].dataset.more === 'all');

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

// Replace and Compare pick paths forward the pinned effort to the final configuration.
const pickCalls = [];
const replacing = Object.create(ModelStage.prototype);
Object.assign(replacing, {
 pickMode: 'replace', targetSlot: 'slot-low',
 chat: { replaceModelSlot: (slot, id, effort) => pickCalls.push(['replace', slot, id, effort]) },
 close() {},
});
replacing.pick({ dataset: { model: 'openai:gpt-5.4', effort: 'high' } });
const comparing = Object.create(ModelStage.prototype);
Object.assign(comparing, {
 pickMode: 'second', secondFrom: 'deepseek:deepseek-chat',
 secondPick: (id, effort) => pickCalls.push(['compare', id, effort]),
 close() {},
});
comparing.pick({ dataset: { model: 'anthropic:claude-sonnet', effort: 'high' } });
check('Replace and Compare picks forward pinned effort',
 JSON.stringify(pickCalls) === JSON.stringify([['replace', 'slot-low', 'openai:gpt-5.4', 'high'], ['compare', 'anthropic:claude-sonnet', 'high']]),
 JSON.stringify(pickCalls));

// Real Chat configuration paths for two providers: a pinned High must survive Replace slot and Compare with.
const c2 = {
 window: {}, console, setTimeout, clearTimeout, AbortController, DOMException,
 I18n: { t: key => key, has: () => false }, Skills: { blocks: () => '' }, Usage: { parts: () => null }, Providers: {},
 localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};
c2.window.window = c2.window;
vm.createContext(c2);
vm.runInContext(read('chat.js'), c2);
const Chat2 = c2.window.Chat;
const effortSettings = {
 resolve: id => id,
 find: id => ({ name: id }),
 configFor: (id, effort) => ({ id, name: id, provider: String(id).split(':')[0], effort: effort || 'low', speed: 'standard', ready: true, fast: false }),
 open() {},
};
const pins = ['openai:gpt-5.4', 'deepseek:deepseek-chat'];
for (const id of pins) {
 const conv = { id: 'replace', record: { kind: 'chat', models: [] }, locked: false, turn: null, slots: [{ id: 'slot-low', model: 'x:other', effort: 'low', speed: 'standard' }] };
 const chat2 = Object.create(Chat2.prototype);
 Object.assign(chat2, {
  settings: effortSettings, active: conv,
  isPlainChat: () => true,
  slotsOf: () => conv.slots,
  saveSlots: (c, slots) => { c.saved = slots; return true; },
  onChange() {},
 });
 check(`Replace slot keeps pinned High effort for ${effortSettings.configFor(id).provider}`,
  chat2.replaceModelSlot('slot-low', id, 'high') && conv.saved[0].model === id && conv.saved[0].effort === 'high',
  JSON.stringify(conv.saved));
}
for (const id of pins) {
 const userEntry = { role: 'user', content: 'Question' };
 const part = { role: 'assistant', content: 'Answer', model: 'x:old', steps: [], turn: 't1', at: 1 };
 const el = makeEl('div');
 el.__entry = part;
 el.querySelector = sel => sel === '.message-content' ? { getBoundingClientRect: () => ({}) } : null;
 el.replaceWith = () => {};
 el.remove = () => {};
 const conv = { id: 'compare', record: { kind: 'chat' }, messages: [userEntry, part], list: { children: [el] }, locked: false, turn: null };
 let lane = null;
 const fakeView = { el: makeEl('div'), resetForRetry() {}, animateSecond() {} };
 const chat2 = Object.create(Chat2.prototype);
 Object.assign(chat2, {
  settings: effortSettings, active: conv, nodes: new Map(),
  isPlainChat: () => true, slotsOf: () => [], pendingMulti: () => false,
  config: () => ({ id: 'x:old', effort: 'low', speed: 'standard', ready: true }),
  begin: () => ({}), save() {}, onChange() {}, endMulti() {},
  runSlotLane: (c, turn, entry, view, slotB, respB) => { lane = { slotB, respB }; return Promise.resolve(); },
  onChange() {},
 });
 c2.window.MultiChat = c2.MultiChat = {
  MAX_MODELS: 4,
  makeSlotId: existing => `slot-${existing.length + 1}`,
  MultiTurnView: function (opts) { Object.assign(this, { el: fakeView.el, resetForRetry: fakeView.resetForRetry, animateSecond: fakeView.animateSecond }); },
 };
 check(`Compare with keeps pinned High effort for ${effortSettings.configFor(id).provider}`,
  chat2.secondOpinion(conv, id, 'high') && lane?.slotB.model === id && lane.slotB.effort === 'high' && lane.respB.effort === 'high',
  JSON.stringify(lane?.slotB));
}
delete c2.window.MultiChat;
delete c2.MultiChat;

// --- 2b. Pinned effort survives multi-add, replace-same-model and the next request --------------------------------
{
 const st = {
  resolve: id => id, find: id => ({ id, name: id }),
  pinnedEffort: id => id === 'openai:pinned' ? 'high' : '',
  configFor: (id, effort) => ({ id, name: id, provider: String(id).split(':')[0], effort: effort || 'low', speed: 'standard', ready: true, fast: false }),
  draftConfig: (id, preferred = '') => ({ id, name: id, provider: String(id).split(':')[0], effort: preferred || 'low', speed: 'standard', ready: true, fast: false }),
 };
 const conv = { id: 'multi-add', record: { kind: 'chat', models: [] }, locked: false, turn: null, slots: [], slotState: new Map() };
 const ch = Object.create(Chat2.prototype);
 Object.assign(ch, {
  settings: st, active: conv, isPlainChat: () => true, slotsOf: () => conv.slots,
  saveSlots: (c, slots) => { c.slots = slots; return true; }, onChange() {},
  config: () => ({ id: 'x:base', effort: 'low', speed: 'standard', ready: true }),
 });
 c2.window.MultiChat = c2.MultiChat = { MAX_MODELS: 4, makeSlotId: existing => `s${existing.length + 1}` };
 check('addModel uses pinned High over remembered Low', ch.addModel('openai:pinned') && conv.slots.length === 2 && conv.slots[1].model === 'openai:pinned' && conv.slots[1].effort === 'high', JSON.stringify(conv.slots));
 conv.slots = [{ id: 's1', model: 'x:base', effort: 'low', speed: 'standard' }];
 check('toggleModelInMulti add keeps pinned High without an explicit argument', ch.toggleModelInMulti('openai:pinned') && conv.slots[1].effort === 'high', JSON.stringify(conv.slots));
 conv.slots = [{ id: 's1', model: 'x:base', effort: 'low', speed: 'standard' }];
 check('toggleModelInMulti forwards an explicit effort when given', ch.toggleModelInMulti('openai:pinned', 'low') && conv.slots[1].effort === 'low', JSON.stringify(conv.slots));
 conv.slots = [{ id: 's2', model: 'openai:pinned', effort: 'low', speed: 'standard' }];
 conv.slotState.set('s2', { tokens: 12, sentinel: true });
 check('replaceModelSlot with the same model applies the new explicit effort and keeps slot state',
  ch.replaceModelSlot('s2', 'openai:pinned', 'high') && conv.slots[0].effort === 'high' && conv.slotState.has('s2'), JSON.stringify(conv.slots));
 conv.slots = [{ id: 's2', model: 'openai:pinned', effort: 'low', speed: 'standard' }];
 check('replaceModelSlot with the same model and no explicit effort falls back to pinned High',
  ch.replaceModelSlot('s2', 'openai:pinned') && conv.slots[0].effort === 'high', JSON.stringify(conv.slots));
 check('The next request slotConfig uses the applied pinned effort', ch.slotConfig(conv, conv.slots[0]).effort === 'high');
 const forwarded = [];
 const mt = Object.create(ModelStage.prototype);
 Object.assign(mt, {
  canMulti: () => true, pickMode: 'single', settings: {},
  chat: { isPlainChat: () => true, slotsOf: () => [], toggleModelInMulti: (id, effort) => { forwarded.push([id, effort]); return false; } },
 });
 mt.toggleMulti({ dataset: { model: 'openai:pinned', effort: 'high' } });
 check('model-stage multi-add forwards the row explicit pinned effort', forwarded.length === 1 && forwarded[0][0] === 'openai:pinned' && forwarded[0][1] === 'high', JSON.stringify(forwarded));
 delete c2.window.MultiChat;
 delete c2.MultiChat;
}

// --- 3b. Search from provider A reveals provider B's pinned and unpinned grouped models ---------------------------
{
 const models3 = [
  { id: 'deepseek:a', api: 'a', name: 'Deep A', provider: 'deepseek', group: '', context: 128000, efforts: [] },
  { id: 'deepseek:b', api: 'b', name: 'Deep B', provider: 'deepseek', group: '', context: 128000, efforts: [] },
  ...Array.from({ length: 17 }, (_, k) => ({
   id: `openai:m${k}`, api: `m${k}`, name: k === 0 ? 'Pinned One' : k === 1 ? 'Gamma Target' : `Family Model ${k}`,
   provider: 'openai', group: 'Family', context: 128000, efforts: [],
  })),
 ];
 const s3 = {
  models: models3, keys: { deepseek: 'x', openai: 'x' }, pinnedModels: [{ id: 'openai:m0' }],
  find: id => models3.find(m => m.id === id) || null,
  configFor: id => ({ id, efforts: [] }),
  isPinned: id => id === 'openai:m0',
  pinnedOf: own => own.filter(m => m.id === 'openai:m0').map(model => ({ model, effort: '' })),
  freshen() {}, providerName: p => p,
 };
 const b3 = makeEl('button');
 b3.setName = () => {}; b3.away = () => {}; b3.fadeName = () => {}; b3.labelRect = () => ({ width: 0 });
 const composer3 = makeEl('div'); composer3.classList.add('composer'); b3.parentNode = composer3;
 const chat3 = { model: 'deepseek:a', busy: false, isPlainChat: () => false, hasHistory: () => false, slotsOf: () => [], setModel() {}, setEffort() {} };
 const stage3 = new ModelStage({ button: b3, root: makeEl('div'), chat: chat3, settings: s3, input: makeEl('textarea') });
 const clearSearch = () => { stage3.close(); stage3.open(); };
 clearSearch();
 stage3.typed = { text: 'amm', at: 1e12 };
 stage3.type({ key: 'a', ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
 check('Typing a substring from provider A opens provider B, expands the list, opens the target group and focuses the unpinned model',
  stage3.activeProvider === 'openai' && stage3.showAll === true && !!stage3.companies.get('openai/Family')?.open &&
  stage3.focused?.dataset.model === 'openai:m1' && stage3.rows.some(r => r.dataset.model === 'openai:m1'),
  JSON.stringify({ provider: stage3.activeProvider, showAll: stage3.showAll, focused: stage3.focused?.dataset.model, open: stage3.companies.get('openai/Family')?.open }));
 clearSearch();
 stage3.typed = { text: 'gam', at: 1e12 };
 stage3.type({ key: 'm', ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
 check('Typing a prefix from provider A also expands the list, opens the target group and focuses the target',
  stage3.activeProvider === 'openai' && stage3.showAll === true && !!stage3.companies.get('openai/Family')?.open &&
  stage3.focused?.dataset.model === 'openai:m1' && stage3.rows.some(r => r.dataset.model === 'openai:m1'));
 clearSearch();
 check('Reopening resets the search to Favorites shortlist state',
  stage3.activeProvider === 'favorites' && stage3.showAll === false && stage3.rows.length === 1 && stage3.rows[0].dataset.model === 'openai:m0',
  JSON.stringify({ provider: stage3.activeProvider, showAll: stage3.showAll, rows: stage3.rows.map(r => r.dataset.model) }));
}

// Picking the already-active pinned model with an explicit effort still updates effort.
calls.length = 0;
stage.open();
stage.pick(stage.rows[0]);
check('Picking already-active pinned model still applies its locked effort',
 JSON.stringify(calls) === JSON.stringify([['effort', 'medium']]), JSON.stringify(calls));

// Type-to-find while Favorites is open auto-expands to reach an unpinned model ("claude").
stage.open();
check('Reopening resets to Favorites shortlist mode',
 stage.showAll === false && stage.activeProvider === 'favorites' && stage.rows.length === 1);
stage.type({ key: 'c', ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} });
check('Type-to-find auto-expands shortlist to focus matching unpinned model',
 stage.showAll === true && stage.focused?.dataset.model === 'anthropic:claude-sonnet');
stage.close();

// --- 2c. Favorites provider aggregates pinned models across providers --------------------------------------------
{
 const favModels = [
  { id: 'openai:gpt-5.4', api: 'gpt-5.4', name: 'GPT-5.4', provider: 'openai', context: 400000, efforts: ['low', 'high'] },
  { id: 'anthropic:claude-sonnet', api: 'claude-sonnet', name: 'Claude Sonnet', provider: 'anthropic', context: 200000, efforts: [] },
  { id: 'deepseek:deepseek-chat', api: 'deepseek-chat', name: 'DeepSeek', provider: 'deepseek', context: 128000, efforts: ['low', 'high'] },
 ];
 const favPins = [{ id: 'deepseek:deepseek-chat', effort: 'high' }, { id: 'openai:gpt-5.4' }];
 const favSettings = {
  models: favModels,
  pinnedModels: favPins,
  find: id => favModels.find(m => m.id === id) || null,
  pinnedOf: own => {
   const pool = new Map((own || []).map(m => [m.id, m]));
   return favPins.map(entry => { const model = pool.get(entry.id); return model ? { model, effort: entry.effort || '' } : null; }).filter(Boolean);
  },
  isPinned: id => favPins.some(entry => entry.id === id),
  togglePinned: id => {
   const at = favPins.findIndex(entry => entry.id === id);
   if (at >= 0) favPins.splice(at, 1); else favPins.push({ id });
  },
  configFor: id => ({ id, efforts: favModels.find(m => m.id === id)?.efforts || [] }),
  freshen() {},
  providerName: p => p,
 };
 const fbtn = makeEl('button');
 fbtn.setName = () => {}; fbtn.away = () => {}; fbtn.fadeName = () => {}; fbtn.labelRect = () => ({ width: 0 });
 const fcomposer = makeEl('div'); fcomposer.classList.add('composer'); fbtn.parentNode = fcomposer;
 const fchat = { model: 'deepseek:deepseek-chat', busy: false, isPlainChat: () => false, hasHistory: () => false, slotsOf: () => [], setModel() {}, setEffort() {} };
 const favStage = new ModelStage({ button: fbtn, root: makeEl('div'), chat: fchat, settings: favSettings, input: makeEl('textarea') });
 favStage.open();
 check('With pinned models, picker opens on Favorites and the provider column starts with Favorites',
  favStage.providerList[0] === 'favorites' && favStage.providerRows[0]?.dataset.provider === 'favorites' && favStage.activeProvider === 'favorites',
  JSON.stringify({ list: favStage.providerList, active: favStage.activeProvider }));
 check('Favorites shows every pinned model from all providers in pin order with no heading or All models row',
  favStage.rows.filter(r => r.dataset.model).map(r => r.dataset.model).join(',') === 'deepseek:deepseek-chat,openai:gpt-5.4' &&
  favStage.rows[0].dataset.effort === 'high' && favStage.groups.length === 0 &&
  !favStage.rows.some(r => r.dataset.more === 'all'),
  JSON.stringify({ rows: favStage.rows.map(r => r.dataset.model || r.dataset.more), groups: favStage.groups.length }));
 favStage.selectProvider('deepseek');
 check('Provider view labels the pinned group as Favorites',
  favStage.groups.length === 1 && favStage.groups[0].dataset.group === 'pinned' && favStage.groups[0].textContent === 'model.favorites',
  JSON.stringify({ groups: favStage.groups.map(g => ({ group: g.dataset.group, text: g.textContent })) }));
 favStage.close();
 favStage.open();
 check('Reopening with pinned models returns to Favorites',
  favStage.activeProvider === 'favorites' && favStage.rows[0].dataset.model === 'deepseek:deepseek-chat',
  JSON.stringify({ active: favStage.activeProvider, rows: favStage.rows.map(r => r.dataset.model) }));
 favStage.togglePin(favStage.rows[0]);
 check('Unpinning inside Favorites keeps the Favorites page while pins remain',
  favStage.activeProvider === 'favorites' && favStage.rows.length === 1 && favStage.rows[0].dataset.model === 'openai:gpt-5.4',
  JSON.stringify({ active: favStage.activeProvider, rows: favStage.rows.map(r => r.dataset.model) }));
 favStage.togglePin(favStage.rows[0]);
 check('Unpinning the last model removes Favorites and returns to the chosen provider',
  !favStage.providerList.includes('favorites') && !favStage.providerRows.some(r => r.dataset.provider === 'favorites') && favStage.activeProvider === 'deepseek',
  JSON.stringify({ list: favStage.providerList, active: favStage.activeProvider }));
 favStage.close();
}

// --- 3. All 7 locales define the new keys ---------------------------------------------------------------------------
const needed = ['model.pinned', 'model.favorites', 'model.all', 'model.pin', 'model.unpin', 'model.effort.default', 'model.effort.cycle'];
const en = read('i18n.js');
check('English i18n.js defines all 7 pinned-model keys', needed.every(k => en.includes(`'${k}'`)));
for (const lang of ['ru', 'uk', 'fr', 'it', 'pt', 'zh']) {
 const src = read(`i18n-${lang}.js`);
 check(`Locale ${lang} defines all 7 pinned-model keys`, needed.every(k => src.includes(`'${k}'`)));
}
check('Pinned section heading matches the All models typography', /\.model-group\s*\{[^}]*font-size:\s*var\(--model-name-base/.test(read('styles.css')));

console.log(`\nAll ${count} pinned-model checks passed.`);
