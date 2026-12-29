'use strict';
// The agent's helpers (helpers.js, helper-island.js), read from the files: only the main window's chat and the second
// pane of Split View have them, a helper never speaks for the chat (no questions to the user, no plan, no memory), and
// every word the island shows is there in the four languages.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), results = [];
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); results.push(name); };

const tools = read('agent-tools.js'), helpers = read('helpers.js'), island = read('helper-island.js'), html = read('index.html');
const OWN = ['spawn_agent', 'wait_agent', 'send_message', 'interrupt_agent', 'list_agents'];
check('The agent has the five tools of helpers', OWN.every(name => tools.includes(`fn('${name}'`)));
check('Only a chat with an island of helpers gets them', /return this\.helpersOn \|\| this\.helpersListed \? all : all\.filter\(tool => !OWN\.has/.test(helpers) && /chat\.helpersOn = true/.test(island));
const kept = /const KEPT = new Set\(\[\.\.\.OWN, ([^\]]+)\]\)/.exec(helpers)?.[1] || '';
check('A helper cannot ask the user, plan, keep notes, routines, memory, the record or show pictures', ['ask_user', 'plan', 'notepad', 'routine', 'memory', 'record', 'show_pictures'].every(name => kept.includes(`'${name}'`)), kept);
check('A helper starts no helpers of its own', /if \(!this\.helpersOn \|\| conv\.helperOf\) return 'Error: helpers are not available here\.'/.test(helpers));
const chatJs = read('chat.js'), endWrap = /proto\.end = function[\s\S]*?\n\};/.exec(helpers)?.[0] || '';
check('End stops the chat\'s agent and its helpers together, also with the agent not at work', /proto\.abort = function \(conv\) \{\s*abort\.call\(this, conv\);\s*this\.stopHelpers\(conv\);/.test(helpers) && /proto\.stop = function[\s\S]{0,140}if \(working\(conv\)\.length\) this\.stopHelpers\(conv\)/.test(helpers));
check('The end of the agent\'s turn leaves its helpers at work', endWrap && !/stopHelper/.test(endWrap) && !/addEventListener\('abort', \(\) => this\.stopHelper/.test(helpers));
check('A turn that ends while helpers work just ends; unread reports are read first', /const news = this\.helperNews\(conv\);\s*if \(news\) return news;\s*if \(working\(conv\)\.length\) return '';/.test(helpers));
check('Reports reach the agent by themselves, in a note at its next step', /proto\.notes = function[\s\S]*const news = this\.helperNews\(conv\);\s*if \(news\) out\.push/.test(helpers));
check('Helpers that finished bring the agent back once all are done, never after End or for helpers the user stopped', /proto\.wakeAgent = function[\s\S]{0,260}conv\.helpersHeld \|\| working\(conv\)\.length/.test(helpers) && /BY_USER = new Set\(\['user', 'restart'\]\)/.test(helpers) && /this\.resume\(conv, config\)/.test(helpers) && /finally \{[\s\S]{0,400}this\.wakeAgent\(parent\);/.test(helpers));
check('A stopped helper goes on from where it stopped, its conversation kept', /const again = helper\.state === 'stopped';\s*if \(again\) helper\.messages\.push\(\{ role: 'user', content: NOTE\.resumed\(helper\.stoppedBy\) \}\)/.test(helpers));
check('Helpers are kept on the disk with the chat, and one at work when the app closed comes back stopped', /this\.library\.saveHelpers\(conv\.id, listOf\(conv\)\.map\(stored\)\)/.test(helpers) && /stoppedBy: stopped \? 'restart'/.test(helpers) && /saveHelpers\(id, items\)/.test(read('library.js')) && /'permissions', 'helpers'\]\.map\(kind => this\.store\.remove/.test(read('library.js')));
check('The chat counts as at work while only its helpers are: End shows and the window stays awake', /Object\.defineProperty\(proto, 'working'/.test(helpers) && /busy: chat\.working, suggest: chat\.busy/.test(read('script.js')) && /conv\.turn \|\| window\.Helpers\?\.working\(conv\)\.length/.test(read('script.js')));
check('A helper\'s step waits for the user\'s OK in the chat\'s own card, named, also with the agent not at work', /const host = parent\.turn \|\| \{ approvals: \(parent\.helperApprovals \|\|= new Set\(\)\)/.test(helpers) && /helper: helper\.title, signal: turn\.controller\.signal/.test(helpers) && /request\.helper\) about\.title = I18n\.t\('helpers\.asks'/.test(chatJs) && /request\.signal\?\.addEventListener\('abort', \(\) => card\.settle\('deny'\)/.test(chatJs) && /\.\.\.\(conv\?\.helperApprovals \|\| \[\]\)/.test(chatJs));
check('The line beside the ghost goes along under a message that waits, and says when the model thinks', /if \(turn\.deed && !turn\.writing\) this\.say\(turn, turn\.next, turn\.deed\)/.test(chatJs) && /onReasoning: \(delta, stream\) => \{ this\.connected\(turn\); this\.think\(turn, view, stream\.reasoning\); \}/.test(chatJs) && /onReasoning: \(delta, stream\) => this\.helperThinks\(parent, helper, stream\.reasoning\)/.test(helpers));
{
 // What the model thinks about, from its thinking so far: GPT's latest heading, else the latest finished sentence.
 const context = { window: { matchMedia: () => ({ matches: false }) }, I18n: { t: key => key }, AgentTools: {} };
 require('node:vm').runInNewContext(read('agent-line.js'), context);
 const thought = context.window.AgentLine.thought;
 check('A thought is GPT\'s latest heading', thought('**Planning parallel research**\n\nI need…**Составляю план**') === 'Составляю план');
 check('A thought is the latest finished sentence of a model that thinks aloud, never one still being written', thought('The user wants prices. I should check OpenAI first. Then Anthrop') === 'I should check OpenAI first');
 check('A long thought is cut at a word, with an ellipsis', /…$/.test(thought(`${'слово '.repeat(30)}конец.`)) && thought(`${'слово '.repeat(30)}конец.`).length <= 71);
}
check('A stream that brings nothing for too long counts as a lost connection', /QUIET = \{ chatgpt: 30000, other: 300000 \}/.test(read('desktop/openai.js')) && /within\(reader\.read\(\)\)/.test(read('deepseek.js')));
check('helpers.js comes after chat.js, the island after the plan\'s', html.indexOf('chat.js') < html.indexOf('helpers.js') && html.indexOf('plan-island.js') < html.indexOf('helper-island.js'));
const script = read('script.js'), split = read('split-view.js');
check('The main window has the island, the quick chat\'s window none', /if \(MAIN_WINDOW\) helperIsland = new HelperIsland\(\{ main, chat, plan: planIsland \}\)/.test(script));
check('The second pane of Split View has its own', /this\.helpers = new HelperIsland\(\{ main, chat: this\.chat, plan: this\.plan \}\)/.test(split));
check('The mini chat has none', !/HelperIsland/.test(read('mini-chat.js')) && !/HelperIsland/.test(read('quick-chat.js')));
const keys = [...new Set([...`${island}\n${helpers}\n${read('agent-line.js')}\n${read('chat.js')}`.matchAll(/I18n\.t\(`?'?((?:helpers|deed)\.[A-Za-z]+)/g)].map(match => match[1]))]
 .filter(key => key.startsWith('helpers.') || ['deed.helper', 'deed.helpers', 'deed.tellHelper', 'deed.stopHelper'].includes(key));
const states = ['helpers.done', 'helpers.stopped', 'helpers.failed'];
for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-fr.js', 'i18n-it.js']) {
 const text = read(file), missing = [...keys, ...states, 'deed.helper', 'deed.helpers', 'deed.tellHelper', 'deed.stopHelper'].filter(key => !text.includes(`'${key}':`));
 check(`${file} has every word of the helpers`, !missing.length, missing.join(', '));
}
check('A helper\'s conversation is summed up near its model\'s limit, with the chat\'s own words for it, and it goes on', /proto\.compactHelper = async function/.test(helpers) && /content: COMPACT\.prompt/.test(helpers) && /: room \* HELPERS\.compact;\s*if \(used > due && !helper\.warned[\s\S]{0,160}compactHelper\(parent, helper, config\)[\s\S]{0,120}\) continue;/.test(helpers));
check('The plan island leaves room for the helpers\' one', /- \(this\.beside \|\| 0\)/.test(read('plan-island.js')));
check('A class on the plan island is set only when it changes (no endless watch)', /const flag = \(el, name, on\) => \{ if \(el\.classList\.contains\(name\) !== on\)/.test(island) && !/plan\.root\.classList\.(remove|add)\(/.test(island));

// Runtime tests for per-helper model/effort selection, persistence, resume, fail-closed validation, and own-window auto-compaction
{
 const vm = require('node:vm');
 const dispatched = [];
 const streamed = [];
 const compacted = [];
 class FakeConv { constructor(record) { this.record = record; this.messages = []; } }
 function FakeChat() {
  this.helpersOn = true;
  this.main = null;
  this.tools = 0;
  this.library = { chat: () => ({ id: 'c1' }), saveHelpers: async () => {} };
  this.settings = {
   models: [
    { id: 'openai:gpt-5', provider: 'openai', api: 'gpt-5', name: 'GPT-5', context: 400000, tools: true, efforts: ['low', 'medium', 'high'], defaultEffort: 'high' },
    { id: 'deepseek:deepseek-chat', provider: 'deepseek', api: 'deepseek-chat', name: 'DeepSeek Chat', context: 128000, tools: true, efforts: ['none', 'high'], defaultEffort: 'high' },
    { id: 'deepseek:deepseek-reasoner', provider: 'deepseek', api: 'deepseek-reasoner', name: 'DeepSeek Reasoner', context: 128000, tools: true, efforts: ['high'], defaultEffort: 'high' },
    { id: 'openrouter:no-tools', provider: 'openrouter', api: 'no-tools', name: 'Plain', context: 128000, tools: false, efforts: ['none'], defaultEffort: 'none' },
    { id: 'fal:flux-pro', provider: 'fal', api: 'flux-pro', name: 'FLUX Pro', context: 0, tools: false, media: { kind: 'image' } },
   ],
   connected: p => p === 'openai' || p === 'deepseek' || p === 'openrouter' || p === 'fal',
   windowOf: id => ({ 'openai:gpt-5': 400000, 'deepseek:deepseek-chat': 128000, 'deepseek:deepseek-reasoner': 128000 }[id] || 128000),
   configFor(id, preferred = '') {
    const m = this.models.find(item => item.id === id);
    if (!m) return { id, ready: false };
    const efforts = m.efforts || ['none'];
    const effort = efforts.includes(preferred) ? preferred : (m.defaultEffort || efforts[0]);
    return { id: m.id, provider: m.provider, model: m.api, name: m.name, ready: this.connected(m.provider), tools: m.tools !== false, media: m.media || null, effort, efforts, window: m.context };
   },
  };
 }
 FakeChat.prototype.toolSchemas = function () { return []; };
 FakeChat.prototype.useTool = function () { return ''; };
 FakeChat.prototype.planBack = function () { return ''; };
 FakeChat.prototype.abort = function () {};
 FakeChat.prototype.stop = function () {};
 FakeChat.prototype.isBusy = function () { return false; };
 FakeChat.prototype.end = function () {};
 FakeChat.prototype.run = function () {};
 FakeChat.prototype.load = function () { return Promise.resolve(); };
 FakeChat.prototype.seat = function () { return null; };
 FakeChat.prototype.peerName = function () { return 'peer'; };
 FakeChat.prototype.taskOf = function () { return 'task'; };
 FakeChat.prototype.notes = function () { return []; };
 FakeChat.prototype.browserOf = function () { return null; };
 FakeChat.prototype.agent = function () { return true; };
 FakeChat.prototype.session = function () { return 's1'; };
 FakeChat.prototype.resume = function () {};
 FakeChat.prototype.viewOf = function () { return null; };
 FakeChat.prototype.modelOf = function (c) { return c.model || 'openai:gpt-5'; };
 FakeChat.prototype.config = function (c) { return this.settings.configFor(this.modelOf(c), c.effort || 'high'); };
 FakeChat.prototype.system = async function () { return ['sys']; };
 FakeChat.prototype.rules = async function () { return null; };
 FakeChat.prototype.ruleStopping = async function () { return ''; };
 FakeChat.prototype.span = function (parent, cfg) { return { on: false, limit: Math.floor((cfg.window || 128000) * 0.9) }; };
 FakeChat.internals = {
  Desk: { enter() {}, leave() {}, refresh: async () => {}, holder: () => null, claim() {} },
  TOOL_NOTES: { cancelled: 'cancelled', reconnect: 'reconnect', declined: 'declined' },
  assistantStep: r => ({ role: 'assistant', content: r.content || '', tool_calls: r.toolCalls || [] }),
  imageStep: () => ({ role: 'user', content: 'img' }),
  estimate: msgs => msgs.reduce((n, m) => n + Math.ceil(String(m.content || '').length / 4), 0),
  spend: () => {},
  sharedKinds: () => null,
  CONTEXT: { chars: 4 },
  COMPACT: { total: 120000, prompt: 'sum', head: 'HEAD', resume: 'RESUME' },
  compactRoom: () => 2000,
  parts: arr => [arr.join('\n')],
 };
 const ctx = {
  Chat: FakeChat,
  AgentTools: { schemas: [] },
  I18n: { t: k => k, has: () => true },
  Providers: {
   stream: async (cfg, opts) => {
    streamed.push({ id: cfg.id, effort: cfg.effort, len: opts.messages.length });
    return { content: 'Done!', toolCalls: [], usage: { prompt_tokens: 1500 } };
   },
   complete: async (cfg) => { compacted.push(cfg.id); return 'Compact summary'; },
   retry: async () => false,
  },
  CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
  AbortController,
  window: { dispatchEvent: e => dispatched.push(e) },
  setTimeout, clearTimeout,
 };
 vm.runInNewContext(helpers, ctx);
 const chat = new FakeChat();
 const parent = new FakeConv({ id: 'c1' });
 parent.id = 'c1';
 parent.model = 'openai:gpt-5';
 parent.effort = 'high';
 const turn = { id: 't1', controller: new AbortController(), config: chat.settings.configFor('openai:gpt-5', 'high'), approvals: new Set() };

 (async () => {
  // 1. Fail-closed validation checks
  const rBad = await chat.spawnHelper(parent, turn, { task_name: 'Bad', message: 'do', model: 'anthropic:claude-nonexistent' });
  check('spawnHelper rejects disconnected/unknown model', rBad.startsWith('Error:'));
  const rMedia = await chat.spawnHelper(parent, turn, { task_name: 'Media', message: 'do', model: 'fal:flux-pro' });
  check('spawnHelper rejects media-generation model', rMedia.includes('media-generation'));
  const rNoTools = await chat.spawnHelper(parent, turn, { task_name: 'NoTools', message: 'do', model: 'openrouter:no-tools' });
  check('spawnHelper rejects model without tools', rNoTools.includes('does not support tools'));
  const rAmbig = await chat.spawnHelper(parent, turn, { task_name: 'Ambig', message: 'do', model: 'deepseek' });
  check('spawnHelper rejects ambiguous model query with candidates', rAmbig.includes('ambiguous') && rAmbig.includes('deepseek:deepseek-chat'));

  // 2. Spawn GPT parent -> DeepSeek helper with effort clamping
  const rOk = await chat.spawnHelper(parent, turn, { task_name: 'Research', message: 'Check docs', model: 'deepseek:deepseek-chat', effort: 'none' });
  await new Promise(r => setTimeout(r, 20));
  check('spawnHelper starts helper on chosen connected model & effort', rOk.includes('DeepSeek Chat') && streamed[0]?.id === 'deepseek:deepseek-chat' && streamed[0]?.effort === 'none');
  const h = [...parent.helpers.values()][0];
  check('helper stores its own model, modelName, effort & updates helperConv', h.model === 'deepseek:deepseek-chat' && h.effort === 'none' && h.conv.model === 'deepseek:deepseek-chat');

  // 3. Resume via send_message keeps helper's own model (never reverts to parent GPT)
  streamed.length = 0;
  chat.messageHelper(parent, turn, { target: 'Research', message: 'Follow up' });
  await new Promise(r => setTimeout(r, 20));
  check('send_message resumes helper on its own persisted model & effort', streamed[0]?.id === 'deepseek:deepseek-chat' && streamed[0]?.effort === 'none');

  // 4. Compact helper runs against the helper's own model config
  h.controller = new AbortController();
  const didCompact = await chat.compactHelper(parent, h, chat.settings.configFor(h.model, h.effort));
  check('compactHelper summarizes using the helper\'s own model config', didCompact === true && compacted[0] === 'deepseek:deepseek-chat' && h.compacted === 1);

  // 5. Batch launch of 3 helpers at once opens one HelperLaunchCard with all 3 items and honors per-helper picks
  const seenBatches = [];
  ctx.window.RoutinePanel = { ModelMenu: class {} };
  ctx.window.HelperLaunchCard = class {
   constructor({ items }) {
    seenBatches.push(items);
    this.info = { title: 'Helpers' };
    this.answer = Promise.resolve({
     action: 'allow',
     picks: {
      c_1: { model: 'deepseek:deepseek-chat', effort: 'none' },
      c_2: { model: 'deepseek:deepseek-reasoner', effort: 'high' },
      c_3: { model: 'openai:gpt-5', effort: 'medium' },
     },
    });
   }
   settle() {}
  };
  chat.main = { querySelector: () => ({}) };
  const parent2 = new FakeConv({ id: 'c2' });
  parent2.id = 'c2'; parent2.model = 'openai:gpt-5'; parent2.effort = 'high';
  const turn2 = { id: 't2', controller: new AbortController(), config: chat.settings.configFor('openai:gpt-5', 'high'), approvals: new Set() };
  const calls3 = [
   { id: 'c_1', function: { name: 'spawn_agent', arguments: JSON.stringify({ task_name: 'Docs', message: 'Read docs' }) } },
   { id: 'c_2', function: { name: 'spawn_agent', arguments: JSON.stringify({ task_name: 'Audit', message: 'Check code' }) } },
   { id: 'c_3', function: { name: 'spawn_agent', arguments: JSON.stringify({ task_name: 'Tests', message: 'Run tests' }) } },
  ];
  streamed.length = 0;
  await chat.prepareHelperBatch(parent2, turn2, calls3);
  for (const call of calls3) await chat.spawnHelper(parent2, turn2, JSON.parse(call.function.arguments), call.id);
  await new Promise(r => setTimeout(r, 20));
  const started2 = [...parent2.helpers.values()];
  check('prepareHelperBatch opens one card for 3 parallel spawn_agent calls and launches each on its picked model & effort',
   seenBatches.length === 1 && seenBatches[0].length === 3 &&
   started2.length === 3 &&
   started2[0].model === 'deepseek:deepseek-chat' && started2[0].effort === 'none' &&
   started2[1].model === 'deepseek:deepseek-reasoner' && started2[1].effort === 'high' &&
   started2[2].model === 'openai:gpt-5' && started2[2].effort === 'medium');

  // 6. Declining a batch declines all helpers without prompting again
  seenBatches.length = 0;
  ctx.window.HelperLaunchCard = class {
   constructor({ items }) { seenBatches.push(items); this.info = { title: 'Helpers' }; this.answer = Promise.resolve('deny'); }
   settle() {}
  };
  const parent3 = new FakeConv({ id: 'c3' });
  parent3.id = 'c3'; parent3.model = 'openai:gpt-5'; parent3.effort = 'high';
  const turn3 = { id: 't3', controller: new AbortController(), config: chat.settings.configFor('openai:gpt-5', 'high'), approvals: new Set() };
  await chat.prepareHelperBatch(parent3, turn3, calls3);
  const declReplies = [];
  for (const call of calls3) declReplies.push(await chat.spawnHelper(parent3, turn3, JSON.parse(call.function.arguments), call.id));
  check('declining a 3-helper batch declines all 3 in a single prompt',
   seenBatches.length === 1 && declReplies.every(r => r.includes('declined')) && (!parent3.helpers || parent3.helpers.size === 0));

  // 7. Clicking "Remember for chat" persists helperDefault and auto-launches subsequent helpers without prompting
  const savedStore = new Map([['c4', { id: 'c4', kind: 'ghost' }]]);
  chat.library = {
   chat: id => savedStore.get(id) || null,
   update: (id, patch) => { const c = savedStore.get(id); if (c) Object.assign(c, patch); return c; },
  };
  seenBatches.length = 0;
  started2.length = 0;
  chat.runHelper = (p, h, cfg) => { started2.push({ title: h.title, model: cfg.id, effort: cfg.effort }); h.state = 'done'; };
  ctx.window.HelperLaunchCard = class {
   constructor({ items }) {
    seenBatches.push(items);
    this.info = { title: 'Helpers' };
    const picks = {};
    for (const item of items) picks[item.callId] = { model: 'deepseek:deepseek-chat', effort: 'none' };
    this.answer = Promise.resolve({ action: 'allow', picks, remember: true });
   }
   settle() {}
  };
  const parent4 = new FakeConv(savedStore.get('c4'));
  parent4.id = 'c4'; parent4.model = 'openai:gpt-5'; parent4.effort = 'high';
  const turn4 = { id: 't4', controller: new AbortController(), config: chat.settings.configFor('openai:gpt-5', 'high'), approvals: new Set() };
  await chat.spawnHelper(parent4, turn4, { task_name: 'First', message: 'Task 1' }, 'rem-1');
  check('remember for chat saves helperDefault on chat record and library',
   seenBatches.length === 1 &&
   savedStore.get('c4').helperDefault?.model === 'deepseek:deepseek-chat' &&
   started2[0]?.model === 'deepseek:deepseek-chat');

  // Second spawn in the same chat must NOT show HelperLaunchCard and must auto-use remembered model
  await chat.spawnHelper(parent4, turn4, { task_name: 'Second', message: 'Task 2' }, 'rem-2');
  check('subsequent spawn_agent auto-launches with remembered model without showing confirmation card',
   seenBatches.length === 1 &&
   started2.length === 2 &&
   started2[1]?.model === 'deepseek:deepseek-chat');

  // 8. If the remembered model becomes unavailable, fall back cleanly to prompting
  savedStore.get('c4').helperDefault = { model: 'disconnected:ghost', effort: 'high' };
  await chat.spawnHelper(parent4, turn4, { task_name: 'Third', message: 'Task 3' }, 'rem-3');
  check('unavailable remembered helper model falls back to showing HelperLaunchCard',
   seenBatches.length === 2 && started2.length === 3);

  // 9. Resetting helperDefault (as the sidebar three-dot menu does) restores prompting on next spawn
  chat.library.update('c4', { helperDefault: null });
  parent4.helperDefault = null;
  await chat.spawnHelper(parent4, turn4, { task_name: 'Fourth', message: 'Task 4' }, 'rem-4');
  check('after resetting helperDefault, spawn_agent shows HelperLaunchCard again',
   seenBatches.length === 3 && started2.length === 4);

  // 10. Sidebar three-dot menu shows reset-helpers only on unlocked Ghost chats with helperDefault set
  const listCtx = {
   window: { matchMedia: () => ({ matches: true }) },
   I18n: { t: key => key },
   Glyphs: { pencil: 'p', fork: 'f', padlock: 'l', shield: 's', ghost: 'g', trash: 'd' },
   console, setTimeout, clearTimeout,
  };
  vm.createContext(listCtx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'chat-list.js'), 'utf8'), listCtx);
  const rowStub = () => ({ rename: { disabled: false }, lock: { disabled: false, getAttribute: () => '' } });
  const chatsMap = new Map([
   ['g1', { id: 'g1', kind: 'ghost', helperDefault: { model: 'deepseek:deepseek-chat', effort: 'none' } }],
   ['g2', { id: 'g2', kind: 'ghost' }],
   ['p1', { id: 'p1', kind: 'chat', helperDefault: { model: 'deepseek:deepseek-chat', effort: 'none' } }],
  ]);
  const lockedIds = new Set();
  const listStub = {
   workspace: 'ghost',
   rows: new Map([['g1', rowStub()], ['g2', rowStub()], ['p1', rowStub()]]),
   chat: { settings: { mode: 'auto' } },
   library: {
    chat: id => chatsMap.get(id) || null,
    isLocked: id => lockedIds.has(id),
    permissions: async () => [],
    resetPermissions() {},
   },
  };
  const mG1 = await listCtx.window.ChatList.prototype.menuItems.call(listStub, 'g1');
  const mG2 = await listCtx.window.ChatList.prototype.menuItems.call(listStub, 'g2');
  const mP1 = await listCtx.window.ChatList.prototype.menuItems.call(listStub, 'p1');
  lockedIds.add('g1');
  const mG1Locked = await listCtx.window.ChatList.prototype.menuItems.call(listStub, 'g1');
  check('sidebar three-dot menu shows reset-helpers only for unlocked Ghost chats with saved helperDefault',
   mG1.some(i => i.name === 'reset-helpers') &&
   !mG2.some(i => i.name === 'reset-helpers') &&
   !mP1.some(i => i.name === 'reset-helpers') &&
   !mG1Locked.some(i => i.name === 'reset-helpers'));

  // 11. Up to 10 concurrent helpers are supported (11th is refused) with 10 distinct ghost tones
  check('Helpers cap is 10 concurrent helpers with 10 distinct tones',
   ctx.window.Helpers.HELPERS.most === 10 && ctx.window.Helpers.TONES.length >= 10);
  const parent10 = new FakeConv({ id: 'c10', kind: 'ghost', helperDefault: { model: 'deepseek:deepseek-chat', effort: 'none' } });
  parent10.id = 'c10'; parent10.model = 'openai:gpt-5'; parent10.effort = 'high';
  const turn10 = { id: 't10', controller: new AbortController(), config: chat.settings.configFor('openai:gpt-5', 'high'), approvals: new Set() };
  chat.runHelper = (p, h) => { h.state = 'working'; };
  for (let i = 1; i <= 10; i++) {
   const r = await chat.spawnHelper(parent10, turn10, { task_name: `Part ${i}`, message: `Work ${i}` }, `c10-${i}`);
   assert.ok(r.includes('started'), `Helper ${i} should start: ${r}`);
  }
  const eleventh = await chat.spawnHelper(parent10, turn10, { task_name: 'Part 11', message: 'Overflow' }, 'c10-11');
  check('10 helpers run concurrently and the 11th is refused cleanly',
   ctx.window.Helpers.working(parent10).length === 10 && eleventh.includes('10 helpers are at work already'));

  clearTimeout(parent.helperSave);
  clearTimeout(parent2.helperSave);
  clearTimeout(parent3.helperSave);
  clearTimeout(parent4.helperSave);
  clearTimeout(parent10.helperSave);
  for (const name of results) console.log(`ok  ${name}`);
  console.log(`\n${results.length} checks passed`);
 })().catch(err => { console.error(err); process.exit(1); });
 return;
}
for (const name of results) console.log(`ok  ${name}`);
console.log(`\n${results.length} checks passed`);
