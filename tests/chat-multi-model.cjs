'use strict';
// Real MultiChat, Chat, Settings, Library, ChatLock, Economy, ChatPreview, FactKeeper, and Blocks.settle
// inside an isolated Node VM. No app profile, network, or live API keys touched.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
let passed = 0;
const check = (name, cond) => { assert.ok(cond, name); passed++; console.log('ok  ' + name); };

class El {
 constructor(tag = 'div') {
  this.tagName = tag.toUpperCase();
  this.className = '';
  this.dataset = {};
  this.attributes = {};
  this.style = {
   setProperty(k, v) { this[k] = v; },
   removeProperty(k) { delete this[k]; },
  };
  this.children = [];
  this.parentElement = null;
  this.hidden = false;
  this.disabled = false;
  this.isConnected = true;
  this._text = '';
  this._html = '';
  this._listeners = new Map();
  this.classList = {
   _set: new Set(),
   add: (...names) => { for (const n of names) if (n) this.classList._set.add(n); this.className = [...this.classList._set].join(' '); },
   remove: (...names) => { for (const n of names) this.classList._set.delete(n); this.className = [...this.classList._set].join(' '); },
   toggle: (n, force) => {
    const on = force === undefined ? !this.classList._set.has(n) : !!force;
    if (on) this.classList._set.add(n); else this.classList._set.delete(n);
    this.className = [...this.classList._set].join(' ');
    return on;
   },
   contains: n => this.classList._set.has(n),
  };
 }
 get textContent() { return this._text; }
 set textContent(v) { this._text = String(v ?? ''); }
 get innerHTML() { return this._html; }
 set innerHTML(v) { this._html = String(v ?? ''); }
 get childElementCount() { return this.children.length; }
 get clientWidth() { return this._width || 1100; }
 get offsetWidth() { return this._width || 1100; }
 get offsetHeight() { return 40; }
 get offsetLeft() { return 0; }
 hasChildNodes() { return this.children.length > 0; }
 addEventListener(type, fn) {
  const list = this._listeners.get(type) || [];
  list.push(fn);
  this._listeners.set(type, list);
 }
 dispatchEvent(ev) {
  for (const fn of this._listeners.get(ev.type) || []) fn(ev);
 }
 setAttribute(k, v) { this.attributes[k] = String(v); }
 getAttribute(k) { return this.attributes[k] ?? null; }
 removeAttribute(k) { delete this.attributes[k]; }
 hasAttribute(k) { return k in this.attributes; }
 toggleAttribute(k, force) { const on = force === undefined ? !(k in this.attributes) : !!force; if (on) this.attributes[k] = ''; else delete this.attributes[k]; }
 append(...nodes) {
  for (const n of nodes) {
   if (n && typeof n === 'object') {
    n.parentElement = this;
    n.isConnected = true;
    this.children.push(n);
   }
  }
 }
 prepend(...nodes) {
  for (const n of nodes.reverse()) {
   if (n && typeof n === 'object') {
    n.parentElement = this;
    n.isConnected = true;
    this.children.unshift(n);
   }
  }
 }
 before(node) {
  if (!this.parentElement) return;
  const idx = this.parentElement.children.indexOf(this);
  if (idx >= 0) { node.parentElement = this.parentElement; this.parentElement.children.splice(idx, 0, node); }
 }
 replaceWith(node) {
  if (!this.parentElement) return;
  const idx = this.parentElement.children.indexOf(this);
  if (idx >= 0) {
   node.parentElement = this.parentElement;
   this.parentElement.children.splice(idx, 1, node);
   this.parentElement = null;
   this.isConnected = false;
  }
 }
 replaceChildren(...nodes) {
  for (const c of this.children) { c.parentElement = null; }
  this.children = [];
  this.append(...nodes);
 }
 remove() {
  if (!this.parentElement) return;
  const idx = this.parentElement.children.indexOf(this);
  if (idx >= 0) this.parentElement.children.splice(idx, 1);
  this.parentElement = null;
  this.isConnected = false;
 }
 querySelector(sel) {
  const map = this._parts ||= new Map();
  if (map.has(sel)) return map.get(sel);
  const child = new El('div');
  child.parentElement = this;
  map.set(sel, child);
  return child;
 }
 querySelectorAll() { return []; }
 closest() { return null; }
 getBoundingClientRect() { return { left: 0, top: 0, width: this._width || 400, height: 100, right: this._width || 400, bottom: 100 }; }
 animate() { return { finished: Promise.resolve(), cancel() {} }; }
 getAnimations() { return []; }
 focus() {}
 scrollIntoView() {}
 setCount(n) { this._count = n; }
 setLevel(i) { this._level = i; }
}

function makeSandbox() {
 const disk = new Map();
 const store = {
  read: async key => copy(disk.get(key)),
  write: async (key, val) => { disk.set(key, copy(val)); },
  remove: async key => { disk.delete(key); },
  onChange() {},
 };
 const local = new Map();
 const streamCalls = [];
 const completeCalls = [];
 let streamHandler = async () => ({ content: 'ok', reasoning: '', toolCalls: [], finishReason: 'stop', usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } });
 let completeHandler = async () => 'Compact summary of earlier turns';

 const memorySaved = [];
 const toolRuns = [];

 const ctx = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  requestAnimationFrame: fn => setTimeout(() => fn(Date.now()), 0),
  cancelAnimationFrame: id => clearTimeout(id),
  performance: { now: () => Date.now() },
  AbortController, DOMException, TextEncoder, TextDecoder, Uint8Array, btoa, atob, Intl,
  crypto: require('node:crypto').webcrypto,
  localStorage: {
   getItem: k => local.get(k) ?? null,
   setItem: (k, v) => local.set(k, String(v)),
   removeItem: k => local.delete(k),
   get length() { return local.size; },
  },
  matchMedia: () => ({ matches: true }), // reducedMotion = true for crisp deterministic unit tests
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  MutationObserver: class { observe() {} disconnect() {} },
  document: {
   documentElement: { dataset: { workspace: 'chat' }, classList: { contains: () => false, add() {}, remove() {}, toggle() {} }, lang: 'en' },
   createElement: tag => new El(tag),
   querySelector: () => null,
   querySelectorAll: () => [],
  },
  getComputedStyle: () => ({ rowGap: '28px', paddingTop: '0px', getPropertyValue: () => '16px' }),
  window: {},
  I18n: { lang: 'en', has: () => true, t: (k, p = {}) => Object.entries(p).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), k) },
  Glyphs: { fork: '<svg/>', bolt: '<svg/>' },
  Markdown: { COPY_ICON: '<svg/>', TONES: ['a'] },
  EffortStage: { nameOf: v => v ? v[0].toUpperCase() + v.slice(1) : '' },
  ProviderMarks: { openai: '<svg id="oa"/>', anthropic: '<svg id="an"/>', deepseek: '<svg id="ds"/>' },
  StreamView: class {
   static render(root, src) { root.textContent = src; }
   constructor(root) { this.root = root; this.source = ''; }
   push(src) { this.source = src; this.root.textContent = src; }
   checkpoint() {}
   finish() { return Promise.resolve(); }
  },
  RowGlide: class { hide() {} },
  MessageFold: { settle() {}, watch() {} },
  MessageDates: { now: () => 1700000000000, mark() {}, watch() {}, unwatch() {}, sync() {}, time: () => new El('time') },
  QueuedRing: { put() {}, lift() {}, pull: () => Promise.resolve() },
  Skills: { blocks: () => '', loaded: () => new Set(), mentions: () => [], lines: () => '', fill: (el, text) => { el.textContent = text; } },
  Routines: { available: false, lines: () => '' },
  Memory: {
   on: true,
   ready: Promise.resolve(),
   lines: () => memorySaved.map((x, i) => `[m${i + 1}] ${x}`).join('\n'),
   add: text => { memorySaved.push(text); return { id: `m${memorySaved.length}`, text }; },
   save: text => { memorySaved.push(text); return { id: `m${memorySaved.length}`, text }; },
   edit: () => null,
   update: () => null,
   remove: () => null,
  },
  MemoryPill: { build: () => new El('div') },
  NotePill: { build: () => new El('div') },
  UserContext: { ready: Promise.resolve(), prompt: () => '', pictures: () => [] },
  Usage: {
   parts: u => u ? {
    input: u.prompt_tokens || 0,
    cached: u.cached_tokens || 0,
    written: u.written_tokens || 0,
    output: u.completion_tokens || 0,
   } : null,
   record() {},
  },
  AgentLine: {
   thought: () => '',
   deed: (name, args) => ({ verb: name, what: JSON.stringify(args || {}) }),
   show() {},
  },
  AgentTools: {
   available: true,
   shell: 'run_shell',
   schemas: [
    { type: 'function', function: { name: 'web_search', description: 'search', parameters: { type: 'object' } } },
    { type: 'function', function: { name: 'fetch_url', description: 'fetch', parameters: { type: 'object' } } },
    { type: 'function', function: { name: 'memory', description: 'memory', parameters: { type: 'object' } } },
    { type: 'function', function: { name: 'notepad', description: 'notepad', parameters: { type: 'object' } } },
    { type: 'function', function: { name: 'write_file', description: 'write', parameters: { type: 'object' } } },
   ],
   run: async (name, args, meta) => {
    toolRuns.push({ name, args, id: meta.id });
    return `Result for ${name}:${args.query || args.url || ''}`;
   },
   cancel() {},
   needsApproval: () => false,
  },
  FileKinds: { word: info => info?.name || '', describe: () => ({}), formatSize: n => `${n}B` },
  Predictions: { due: () => false, left() {}, used() {} },
  Providers: {
   NEED: 107000,
   stream: async (config, opts) => {
    streamCalls.push({ config: copy(config), messages: copy(opts.messages), tools: copy(opts.tools), session: opts.session });
    return streamHandler(config, opts);
   },
   complete: async (config, opts) => {
    completeCalls.push({ config: copy(config), messages: copy(opts.messages), maxTokens: opts.maxTokens });
    const text = await completeHandler(config, opts);
    opts.onUsage?.({ prompt_tokens: 500, completion_tokens: 100, total_tokens: 600 });
    return text;
   },
   retry: async () => false,
  },
  Blocks: {
   settle() {},
   Alarms: { own() {} },
   fenceOf: () => 0,
   keep() {},
  },
 };
 ctx.window = ctx;
 vm.createContext(ctx);
 for (const file of ['settings.js', 'economy.js', 'chat-lock.js', 'library.js', 'chat-preview.js', 'fact-keeper.js', 'agent-plan.js', 'plan-proof.js', 'agent-prompt.js', 'multi-chat.js', 'chat.js']) {
  vm.runInContext(read(file), ctx);
 }

 const catalog = [
  { id: 'anthropic:claude', provider: 'anthropic', api: 'claude-sonnet', name: 'Claude Sonnet', context: 200000, output: 8192, efforts: ['none', 'low', 'medium', 'high', 'max'], defaultEffort: 'high', vision: true, tools: true, steps: [100000] },
  { id: 'openai:gpt', provider: 'openai', api: 'gpt-5', name: 'GPT-5', context: 400000, output: 16384, efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium', fast: true, vision: true, tools: true, steps: [272000] },
  { id: 'deepseek:ds', provider: 'deepseek', api: 'deepseek-chat', name: 'DeepSeek', context: 128000, output: 8192, efforts: ['none', 'low', 'high', 'max'], defaultEffort: 'high', vision: false, tools: true },
  { id: 'local:plain', provider: 'local', api: 'plain-llm', name: 'Local Plain', context: 131072, output: 4096, efforts: ['none'], defaultEffort: 'none', vision: false, tools: false },
  { id: 'openrouter:extra', provider: 'openrouter', api: 'extra-5', name: 'Extra 5', context: 1000000, output: 8192, efforts: ['low', 'high'], defaultEffort: 'low', vision: true, tools: true },
 ];
 const disconnected = new Set();
 const settings = Object.create(ctx.window.Settings.prototype);
 Object.assign(settings, {
  models: copy(catalog),
  model: 'anthropic:claude',
  shown: '',
  effort: 'high',
  efforts: ['none', 'low', 'medium', 'high', 'max'],
  keys: { anthropic: 'k1', openai: 'k2', deepseek: 'k3', openrouter: 'k4' },
  hand: { custom: {} },
  connected: p => !disconnected.has(p),
  open() {},
  setModel(id) { this.model = id; },
 });

 ctx.window.Economy = new ctx.window.Economy.Class(store, null);

 return {
  ctx, disk, store, settings, disconnected, streamCalls, completeCalls, memorySaved, toolRuns,
  setStream: fn => { streamHandler = fn; },
  setComplete: fn => { completeHandler = fn; },
 };
}

async function main() {
 const env = makeSandbox();
 const { ctx, store, disk, settings, disconnected, streamCalls, completeCalls, memorySaved, toolRuns } = env;
 const lib = new ctx.window.Library(store, () => {});
 await lib.ready;
 const mainEl = new El('main');
 const threadEl = new El('div');
 const bottomEl = new El('button');
 const chat = new ctx.window.Chat({ main: mainEl, thread: threadEl, bottom: bottomEl, settings, library: lib, onChange() {} });
 chat.workspaceMode = 'chat';
 chat.newChat();
 // Stub useMemory to write directly into memorySaved without needing full Memory DOM store.
 chat.useMemory = (_conv, _turn, args) => { memorySaved.push(args.text); return `Saved: ${args.text}`; };

 // 1. Ghost mode & single-model isolation
 chat.workspaceMode = 'ghost';
 check('Ghost mode has empty slotsOf and refuses addModel', chat.slotsOf().length === 0 && !chat.addModel('openai:gpt'));
 chat.workspaceMode = 'chat';
 chat.newChat();
 check('Fresh Chat draft starts single-model', !chat.isMulti() && chat.slotsOf().length === 0);

 // 2. Adding, toggling, capping at MAX_MODELS=4, replacing, removing
 check('addModel promotes single Chat draft to 2 models', chat.addModel('openai:gpt') && chat.slotsOf().length === 2);
 check('addModel adds 3rd model (DeepSeek 128K)', chat.addModel('deepseek:ds') && chat.slotsOf().length === 3);
 check('addModel adds 4th model (Local Plain, tools:false)', chat.addModel('local:plain') && chat.slotsOf().length === 4);
 check('5th model is rejected at MAX_MODELS=4', !chat.addModel('openrouter:extra') && chat.slotsOf().length === 4);
 const s4 = chat.slotsOf()[3].id;
 check('removeModelSlot drops 4th model cleanly back to 3', chat.removeModelSlot(s4) && chat.slotsOf().length === 3);

 // 3. Independent per-slot effort & fast speed
 const [slotClaude, slotGpt, slotDs] = chat.slotsOf();
 check('setSlotEffort sets Claude to max', chat.setSlotEffort(slotClaude.id, 'max'));
 check('setSlotEffort sets GPT to low without altering Claude', chat.setSlotEffort(slotGpt.id, 'low'));
 check('setSlotSpeed enables fast on GPT', chat.setSlotSpeed(slotGpt.id, 'fast'));
 check('setSlotSpeed rejects fast on Claude (unsupported)', !chat.setSlotSpeed(slotClaude.id, 'fast'));
 check('setSlotEffort rejects unsupported xhigh on Claude', !chat.setSlotEffort(slotClaude.id, 'xhigh'));
 check('setSlotEffort sets DeepSeek to none', chat.setSlotEffort(slotDs.id, 'none'));
 const [c1, c2, c3] = chat.slotsOf().map(s => chat.slotConfig(chat.active, s));
 check('Each slot retains distinct effort & speed',
  c1.effort === 'max' && c1.speed === 'standard' &&
  c2.effort === 'low' && c2.speed === 'fast' &&
  c3.effort === 'none' && c3.speed === 'standard');

 // 4. Parallel 3-model send on Turn 1 (including tools:false check via 4th slot)
 chat.addModel('local:plain');
 env.setStream(async (config, opts) => {
  const reply = config.id === 'anthropic:claude' ? 'Claude winning reply ALPHA'
   : config.id === 'openai:gpt' ? 'GPT secret discarded BETA'
   : config.id === 'deepseek:ds' ? 'DeepSeek secret discarded GAMMA'
   : 'Local plain discarded DELTA';
  opts.onContent?.(reply, { content: reply });
  return {
   content: reply,
   reasoning: config.id === 'anthropic:claude' ? 'claude-internal-thought' : 'other-thought',
   native: config.id === 'anthropic:claude' ? [{ type: 'thinking', signature: 'sig-claude-1', thinking: 'hmm' }] : [{ type: 'thinking', signature: 'sig-other' }],
   toolCalls: [],
   finishReason: 'stop',
   usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100, cached_tokens: 200 },
  };
 });
 check('send() starts parallel 4-model turn', chat.send('привет'));
 // Wait for all async lane promises to settle
 await new Promise(r => setTimeout(r, 80));
 const conv = chat.active;
 check('Turn completed and conv.turn cleared', conv.turn === null);
 check('All 4 providers were called in parallel', streamCalls.length === 4);
 const byId = Object.fromEntries(streamCalls.map(c => [c.config.id, c]));
 check('Per-slot efforts & speed reached Providers.stream accurately',
  byId['anthropic:claude'].config.effort === 'max' &&
  byId['openai:gpt'].config.effort === 'low' && byId['openai:gpt'].config.speed === 'fast' &&
  byId['deepseek:ds'].config.effort === 'none');
 check('Each slot gets its own distinct cache session key',
  new Set(streamCalls.map(c => c.session)).size === 4);
 check('tools:false model gets tools:null while tools:true models get Chat tools',
  byId['local:plain'].tools === null &&
  Array.isArray(byId['anthropic:claude'].tools) &&
  byId['anthropic:claude'].tools.some(t => t.function.name === 'web_search') &&
  !byId['anthropic:claude'].tools.some(t => t.function.name === 'write_file'));
 const multiEntry = conv.messages.find(m => m.role === 'multi');
 check('Unpicked turn stored as role:multi with 4 responses', multiEntry && multiEntry.responses.length === 4);

 // 5. Pending-pick guard blocks sending Turn 2 until the user picks a winner
 let nudged = 0;
 chat.onNeedPick = () => { nudged++; };
 check('pendingMulti returns the unpicked multi turn', chat.pendingMulti(conv) === multiEntry);
 check('send() refuses Turn 2 before choosing and fires onNeedPick', !chat.send('второй вопрос') && nudged === 1);

 // 6. Preview & FactKeeper handle unpicked multi entry safely
 const prev = ctx.window.ChatPreview.of(conv.messages, e => chat.promptOf(e));
 check('ChatPreview extracts clean preview from multi entry', prev.text.includes('Claude winning reply'));
 const fkText = ctx.window.FactKeeper.exchange(conv.messages);
 check('FactKeeper.exchange reads multi entry cleanly', fkText.includes('Claude winning reply'));

 // 7. Choose-and-Discard (pickSlot on Claude s1)
 const pickedOk = await chat.pickSlot(conv, multiEntry, slotClaude.id);
 check('pickSlot resolves cleanly', pickedOk);
 check('No role:multi entry remains after picking', !conv.messages.some(m => m.role === 'multi'));
 const canonical = conv.messages.find(m => m.role === 'assistant');
 check('Winning reply promoted to canonical role:assistant with chosen:true',
  canonical && canonical.chosen === true && canonical.model === 'anthropic:claude' && canonical.content === 'Claude winning reply ALPHA');
 const serialized = JSON.stringify(conv.messages);
 check('Discarded replies text & foreign signatures are 100% purged from conv.messages',
  !serialized.includes('BETA') && !serialized.includes('GAMMA') && !serialized.includes('DELTA') && !serialized.includes('sig-other'));
 check('Discarded numeric token counts retained strictly in extraUsage for stats',
  Array.isArray(canonical.extraUsage) && canonical.extraUsage.length === 3 && canonical.extraUsage[0].usage.input === 1000);
 await new Promise(r => setTimeout(r, 30));
 const savedFile = JSON.stringify(disk.get(`chats/${conv.id}`));
 check('Saved disk chat file contains ZERO rejected answer text',
  savedFile.includes('ALPHA') && !savedFile.includes('BETA') && !savedFile.includes('GAMMA') && !savedFile.includes('DELTA'));
 const stats = await chat.stats(conv);
 check('StatsCard accounts for all 4 models spent tokens', stats.models.length === 4 && stats.models.every(m => m.input === 1000 && m.output === 100));

 // 8. Turn 2 sends [User 1, Chosen Claude Reply, User 2] to ALL active models
 // Drop local:plain back to 3 models for clarity
 chat.removeModelSlot(chat.slotsOf()[3].id);
 streamCalls.length = 0;
 check('send() succeeds now that Turn 1 was chosen', chat.send('второй вопрос'));
 await new Promise(r => setTimeout(r, 80));
 check('Turn 2 called all 3 active models', streamCalls.length === 3);
 const t2ById = Object.fromEntries(streamCalls.map(c => [c.config.id, c]));
 const claudeHist = JSON.stringify(t2ById['anthropic:claude'].messages);
 const gptHist = JSON.stringify(t2ById['openai:gpt'].messages);
 const dsHist = JSON.stringify(t2ById['deepseek:ds'].messages);
 check('Claude (winner) receives its own signed native thinking & cache seam',
  claudeHist.includes('sig-claude-1') && t2ById['anthropic:claude'].messages.some(m => m.cache === true));
 check('GPT receives User 1 + Claude chosen reply as clean text (NO rejected BETA, NO Claude signature)',
  gptHist.includes('привет') && gptHist.includes('Claude winning reply ALPHA') && gptHist.includes('второй вопрос') &&
  !gptHist.includes('BETA') && !gptHist.includes('GAMMA') && !gptHist.includes('sig-claude-1'));
 check('DeepSeek receives User 1 + Claude chosen reply as clean text (NO rejected GAMMA, NO Claude signature)',
  dsHist.includes('привет') && dsHist.includes('Claude winning reply ALPHA') && dsHist.includes('второй вопрос') &&
  !dsHist.includes('BETA') && !dsHist.includes('GAMMA') && !dsHist.includes('sig-claude-1'));

 // Pick GPT on Turn 2
 const multi2 = conv.messages.find(m => m.role === 'multi');
 await chat.pickSlot(conv, multi2, slotGpt.id);

 // 9. Per-model independent auto-compaction based on each model's OWN context window!
 // DeepSeek window = 128K (90% limit = 115,200), Claude = 200K (180K), GPT = 400K (360K).
 // Push history token counts to 118K across all 3 slots.
 for (const s of chat.slotsOf(conv)) {
  const st = chat.slotStateOf(conv, s.id, chat.slotConfig(conv, s));
  st.tokens = 118000;
  st.real = 118000;
  st.ratio = 1;
 }
 completeCalls.length = 0;
 streamCalls.length = 0;
 check('Turn 3 triggers auto-compaction check across mixed windows', chat.send('третий вопрос'));
 await new Promise(r => setTimeout(r, 90));
 check('ONLY DeepSeek (128K) auto-compacted; Claude (200K) and GPT (400K) did NOT compact',
  completeCalls.length === 1 && completeCalls[0].config.id === 'deepseek:ds');
 const scopedCompacts = conv.messages.filter(m => m.role === 'compact' && m.slot === slotDs.id);
 check('Scoped compact entry stored strictly for DeepSeek slot', scopedCompacts.length === 1);
 check('entryView hides per-slot compact dividers from shared thread', chat.entryView(scopedCompacts[0]) === null);
 const multi3 = conv.messages.find(m => m.role === 'multi');
 const dsResp3 = multi3.responses.find(r => r.slot === slotDs.id);
 const clResp3 = multi3.responses.find(r => r.slot === slotClaude.id);
 check('DeepSeek card records compacted count while Claude card stays 0', dsResp3.compacted > 0 && clResp3.compacted === 0);
 const t3Ds = streamCalls.find(c => c.config.id === 'deepseek:ds');
 const t3Cl = streamCalls.find(c => c.config.id === 'anthropic:claude');
 check('DeepSeek request started from its compact summary while Claude kept full verbatim history',
  JSON.stringify(t3Ds.messages).includes('Compact summary of earlier turns') &&
  !JSON.stringify(t3Cl.messages).includes('Compact summary of earlier turns'));
 await chat.pickSlot(conv, multi3, slotClaude.id);

 // 10. Per-model Economy price-step clamping
 chat.setEconomy(150000);
 const clPlan = chat.spanForSlot(conv, chat.slotConfig(conv, slotClaude), { base: 18000 });
 const gptPlan = chat.spanForSlot(conv, chat.slotConfig(conv, slotGpt), { base: 18000 });
 const dsPlan = chat.spanForSlot(conv, chat.slotConfig(conv, slotDs), { base: 18000 });
 check('Economy clamps Claude under its 100K step (97K), GPT at 150K, DeepSeek at its 90% window (115.2K)',
  clPlan.limit === 97000 && clPlan.by === 'step' &&
  gptPlan.limit === 150000 && gptPlan.by === 'value' &&
  dsPlan.limit === Math.floor(128000 * 0.9) && dsPlan.by === 'window');
 chat.setEconomy(0);

 // 11. Partial error isolation + single-slot retry + unready provider isolation
 disconnected.add('deepseek');
 let failGpt = true;
 env.setStream(async (config, opts) => {
  if (config.id === 'openai:gpt' && failGpt) throw Object.assign(new Error('Rate limit'), { status: 429 });
  const text = `Reply from ${config.id}`;
  opts.onContent?.(text, { content: text });
  return { content: text, toolCalls: [], finishReason: 'stop', usage: { prompt_tokens: 500, completion_tokens: 50, total_tokens: 550 } };
 });
 check('Turn 4 sends even when 1 of 3 providers is unready', chat.send('четвертый'));
 await new Promise(r => setTimeout(r, 80));
 const multi4 = conv.messages.find(m => m.role === 'multi');
 check('Claude succeeded, GPT errored, DeepSeek marked unready independently',
  multi4.responses.find(r => r.slot === slotClaude.id).status === 'done' &&
  multi4.responses.find(r => r.slot === slotGpt.id).status === 'error' &&
  multi4.responses.find(r => r.slot === slotDs.id).errorCode === 'unready');
 failGpt = false;
 streamCalls.length = 0;
 await chat.retrySlot(conv, multi4, slotGpt.id);
 check('retrySlot re-ran ONLY GPT and recovered cleanly',
  streamCalls.length === 1 && streamCalls[0].config.id === 'openai:gpt' &&
  multi4.responses.find(r => r.slot === slotGpt.id).status === 'done' &&
  multi4.responses.find(r => r.slot === slotGpt.id).content === 'Reply from openai:gpt');
 disconnected.delete('deepseek');

 // 12. Per-slot Stop aborts only that lane while siblings finish
 await chat.pickSlot(conv, multi4, slotGpt.id);
 env.setStream(async (config, opts) => {
  if (config.id === 'openai:gpt') {
   return new Promise((_resolve, reject) => {
    opts.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
   });
  }
  await new Promise(r => setTimeout(r, 25));
  opts.onContent?.('fast ok', { content: 'fast ok' });
  return { content: 'fast ok', toolCalls: [], finishReason: 'stop', usage: { prompt_tokens: 200, completion_tokens: 10, total_tokens: 210 } };
 });
 chat.send('stop one');
 await new Promise(r => setTimeout(r, 10));
 chat.stopSlot(conv, slotGpt.id);
 await new Promise(r => setTimeout(r, 60));
 const multi5 = conv.messages.find(m => m.role === 'multi');
 check('stopSlot stops ONLY GPT while Claude & DeepSeek complete',
  multi5.responses.find(r => r.slot === slotGpt.id).status === 'stopped' &&
  multi5.responses.find(r => r.slot === slotClaude.id).status === 'done' &&
  multi5.responses.find(r => r.slot === slotDs.id).status === 'done');
 await chat.pickSlot(conv, multi5, slotClaude.id);

 // 13. Concurrent web_search + serialized deduplicated memory writes
 memorySaved.length = 0;
 toolRuns.length = 0;
 const stepCounter = new Map();
 env.setStream(async (config, opts) => {
  const n = (stepCounter.get(config.id) || 0) + 1;
  stepCounter.set(config.id, n);
  if (n === 1) {
   return {
    content: '',
    toolCalls: [
     { id: `ws_${config.id}`, function: { name: 'web_search', arguments: JSON.stringify({ query: 'paris weather' }) } },
     { id: `mem_${config.id}`, function: { name: 'memory', arguments: JSON.stringify({ action: 'save', text: 'User lives in Paris' }) } },
    ],
    finishReason: 'tool_calls',
    usage: { prompt_tokens: 300, completion_tokens: 40, total_tokens: 340 },
   };
  }
  opts.onContent?.('Done with tools', { content: 'Done with tools' });
  return { content: 'Done with tools', toolCalls: [], finishReason: 'stop', usage: { prompt_tokens: 400, completion_tokens: 30, total_tokens: 430 } };
 });
 chat.send('Remember I live in Paris and check weather');
 await new Promise(r => setTimeout(r, 100));
 check('All 3 models executed web_search concurrently', toolRuns.filter(r => r.name === 'web_search').length === 3);
 check('Duplicate memory save across 3 parallel models wrote ONLY ONCE', memorySaved.length === 1 && memorySaved[0] === 'User lives in Paris');

 // 14. Fork preserves multi lineup & forkSlot creates focused single-model chat
 const multi6 = conv.messages.find(m => m.role === 'multi');
 const forkedFull = await lib.fork(conv.id, { messages: copy(conv.messages), tokens: conv.tokens });
 check('Library.fork preserves multi-model slots by default', Array.isArray(forkedFull.models) && forkedFull.models.length === 3);
 let openedId = '';
 chat.open = async id => { openedId = id; };
 await chat.forkSlot(conv, multi6, slotDs.id);
 const soloFork = lib.chat(openedId);
 check('forkSlot creates a single-model chat on the chosen card model',
  soloFork && soloFork.model === 'deepseek:ds' && !soloFork.models);

 // 15. Continue alone collapses back to single-model chat & discards other replies
 await chat.continueWithSlot(conv, multi6, slotClaude.id);
 check('continueWithSlot keeps winning answer and exits multi-model cleanly',
  !chat.isMulti(conv) && chat.modelOf(conv) === 'anthropic:claude' && !conv.messages.some(m => m.role === 'multi'));

 // 16. Password encryption (ChatLock) round-trip with multi-model chat
 chat.addModel('openai:gpt');
 await lib.persist();
 const protectedOk = await lib.protect(conv.id, 'secret-pass-123', { messages: conv.messages, tokens: conv.tokens });
 check('ChatLock protects multi-model chat cleanly', protectedOk && lib.isLocked(conv.id));
 check('Encrypted chat unlocks and preserves chosen messages',
  await lib.unlock(conv.id, 'secret-pass-123') && (await lib.conversation(conv.id)).messages.some(m => m.chosen));

 // 17. All 6 locales contain every new multi.* key + effort.fast.short
 const i18nCtx = { window: {}, localStorage: { getItem: () => 'en', setItem() {}, length: 1 }, navigator: { languages: ['en'] }, document: { documentElement: {} } };
 vm.createContext(i18nCtx);
 for (const f of ['i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-zh.js', 'i18n.js']) vm.runInContext(read(f), i18nCtx);
 const requiredKeys = [
  'effort.fast.short', 'multi.roster', 'multi.add', 'multi.add.hint', 'multi.add.more', 'multi.add.row',
  'multi.remove', 'multi.limit', 'multi.stage.count', 'multi.pick', 'multi.picked', 'multi.pick.hint',
  'multi.picked.hint', 'multi.choose.banner', 'multi.view.focus', 'multi.view.grid', 'multi.fork',
  'multi.solo', 'multi.compacted', 'multi.tok', 'multi.unready', 'multi.context.of', 'multi.economy.note',
  'multi.second', 'multi.second.hint', 'multi.fuse', 'multi.fuse.hint', 'multi.fuse.kept', 'multi.fuse.kept.hint',
  'multi.fuse.failed', 'multi.fused', 'multi.collect.clear', 'select.keep',
 ];
 for (const lang of ['it', 'fr', 'pt', 'ru', 'uk', 'zh']) {
  const dict = i18nCtx.window.I18nMore[lang];
  const missing = requiredKeys.filter(k => typeof dict[k] !== 'string' || !dict[k].trim());
  check(`Locale ${lang} defines all ${requiredKeys.length} multi-model keys`, missing.length === 0);
 }

 // 18. Breakpoints ensure narrow / 500px window switches to Tab Deck
 check('500px window uses Tab Deck for 2, 3, and 4 models',
  ctx.window.MultiChat.narrowBreakpoint(2) > 500 &&
  ctx.window.MultiChat.narrowBreakpoint(3) > 500 &&
  ctx.window.MultiChat.narrowBreakpoint(4) > 500);

 // 19. Prompt instructions untouched (agent-prompt.js unchanged)
 const ap = read('agent-prompt.js');
 check('AgentPrompt.chat instructions untouched', ap.includes('You are running inside the OpenGhost desktop app in Chat mode.'));

 console.log(`\n${passed} checks passed`);
}

main().catch(err => { console.error(err); process.exit(1); });
