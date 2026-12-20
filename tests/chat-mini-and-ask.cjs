'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

let passed = 0;
function check(name, cond) {
  assert.ok(cond, name);
  passed++;
  console.log(`ok  ${name}`);
}

function makeEl(tag = 'div') {
  const classes = new Set();
  const children = [];
  const attrs = new Map();
  const listeners = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    hidden: false,
    disabled: false,
    value: '',
    innerHTML: '',
    textContent: '',
    dataset: {},
    style: { setProperty() {}, removeProperty() {} },
    parentElement: null,
    isConnected: true,
    offsetHeight: 50,
    scrollTop: 0,
    scrollHeight: 100,
    clientHeight: 100,
    children,
    classList: {
      add(...xs) { for (const x of xs) classes.add(x); el.className = [...classes].join(' '); },
      remove(...xs) { for (const x of xs) classes.delete(x); el.className = [...classes].join(' '); },
      toggle(x, f) { const on = f === undefined ? !classes.has(x) : !!f; on ? classes.add(x) : classes.delete(x); el.className = [...classes].join(' '); return on; },
      contains(x) { return classes.has(x); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); },
    removeEventListener(type, fn) { const l = listeners.get(type); if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } },
    append(...nodes) { for (const n of nodes) if (n && typeof n === 'object') { n.parentElement = el; children.push(n); } },
    prepend(...nodes) { for (const n of nodes.reverse()) if (n && typeof n === 'object') { n.parentElement = el; children.unshift(n); } },
    before(node) {
      if (!el.parentElement) return;
      const list = el.parentElement.children;
      const i = list.indexOf(el);
      if (i >= 0) { node.parentElement = el.parentElement; list.splice(i, 0, node); }
    },
    insertBefore(node, ref) {
      if (!node || typeof node !== 'object') return node;
      node.parentElement = el;
      const i = ref ? children.indexOf(ref) : -1;
      if (i >= 0) children.splice(i, 0, node);
      else children.push(node);
      return node;
    },
    replaceWith(...nodes) {
      if (!el.parentElement) return;
      const list = el.parentElement.children;
      const i = list.indexOf(el);
      if (i >= 0) {
        const valid = nodes.filter(n => n && typeof n === 'object');
        for (const n of valid) n.parentElement = el.parentElement;
        list.splice(i, 1, ...valid);
        el.parentElement = null;
      }
    },
    insertAdjacentElement() {},
    getBoundingClientRect() { return { top: 0, bottom: 50, left: 0, right: 300, width: 300, height: 50 }; },
    after(node) {
      if (!el.parentElement) return;
      const list = el.parentElement.children;
      const i = list.indexOf(el);
      if (i >= 0) { node.parentElement = el.parentElement; list.splice(i + 1, 0, node); }
    },
    replaceChildren(...nodes) { children.length = 0; el.append(...nodes); },
    remove() { if (el.parentElement) { const l = el.parentElement.children; const i = l.indexOf(el); if (i >= 0) l.splice(i, 1); el.parentElement = null; } },
    querySelector(sel) {
      if (sel === '.composer') return el.__composer || children.find(c => c.classList.contains('composer')) || null;
      if (sel === '.thread-list') return children.find(c => c.classList.contains('thread-list')) || null;
      if (sel === '.message-content') return el.__content ||= makeEl('div');
      if (sel === '.message-status') return el.__status ||= makeEl('div');
      if (sel === '.message-tools') return null;
      if (sel.startsWith('.multi-')) return el[`__${sel}`] ||= makeEl('div');
      return null;
    },
    querySelectorAll() { return []; },
    closest() { return null; },
    getAnimations() { return []; },
    animate() { return { finished: Promise.resolve(), cancel() {} }; },
  };
  return el;
}

function buildHarness() {
  const streamCalls = [];
  let streamHandler = async () => ({ content: 'ok', finishReason: 'stop', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });
  const sideStore = new Map();
  const askShown = [];

  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, structuredClone,
    requestAnimationFrame: fn => { fn(0); return 1; },
    cancelAnimationFrame() {},
    AbortController, URL, Date, Math, JSON, Map, Set, Promise, Object, Array, String, Number, Boolean, RegExp, Error,
    performance: { now: () => 0 },
    matchMedia: () => ({ matches: true }),
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '', rowGap: '0' }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: {
      documentElement: { dataset: { workspace: 'chat' }, classList: { contains: () => false, add() {}, remove() {}, toggle() {} } },
      createElement: tag => makeEl(tag),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    window: {},
    I18n: { t: (k, v) => v ? `${k}:${JSON.stringify(v)}` : k },
    Glyphs: { ghost: '<svg/>', fork: '<svg/>', copy: '<svg/>', check: '<svg/>', quote: '<svg/>', bubble: '<svg/>', bolt: '<svg/>' },
    Markdown: { COPY_ICON: '', TONES: ['a'], render: () => {} },
    EffortStage: { nameOf: v => v ? v[0].toUpperCase() + v.slice(1) : '' },
    ProviderMarks: { openai: '<svg/>', anthropic: '<svg/>', deepseek: '<svg/>' },
    StreamView: class { static render(el, src) { el.textContent = src; } constructor(el) { this.el = el; } push(src) { this.el.textContent = src; } checkpoint() {} finish() { return Promise.resolve(); } },
    RowGlide: class { constructor() {} hide() {} },
    MessageFold: { settle() {}, watch() {} },
    MessageDates: { now: () => 1700000000000, mark() {}, watch() {}, unwatch() {}, sync() {}, time: () => makeEl('time') },
    QueuedRing: { put() {}, lift() {}, pull: () => Promise.resolve() },
    MemoryPill: { build: () => makeEl('div'), enter() {} },
    NotePill: { build: () => makeEl('div'), enter() {} },
    ChatPreview: { of: () => ({ text: '', mine: false, photo: '' }) },
    Usage: { parts: u => u ? { input: u.prompt_tokens || 0, cached: 0, written: 0, output: u.completion_tokens || 0 } : null, record() {} },
    UserContext: { ready: Promise.resolve(), prompt: () => '', pictures: () => [] },
    Memory: { ready: Promise.resolve(), on: true, lines: () => '' },
    Routines: { available: true, lines: () => '' },
    Skills: { load() {}, lines: () => '', mentions: () => [], loaded: () => new Set(), refresh: async () => {}, fill: (el, t) => { el.textContent = t; } },
    CalendarAgent: { HEAD: '# Cal', note: () => '' },
    Economy: { ghost: () => null, ghostLevel: 0, level: 0, limit: () => ({ on: false, limit: 1e9, room: 1e9 }) },
    Predictions: { clear() {}, left() {}, used() {} },
    AgentLine: { deed: (n) => ({ verb: n, what: '' }), thought: () => null, show() {} },
    AgentPlan: { PLAN: { nudge: 99, returns: 0 }, saw: () => false, open: () => false, check: () => null },
    NoteFormat: { toText: s => s },
    Notify: { replied() {}, look() {} },
    Providers: {
      stream: (cfg, opts) => { streamCalls.push({ cfg, opts }); return streamHandler(cfg, opts); },
      complete: async () => 'Title',
      retry: async () => false,
    },
    AskRecord: { build: entry => { const e = makeEl('div'); e.classList.add('thread-asked'); e.__entry = entry; return e; }, enter() {} },
    ApprovalDeck: class { show() {} },
    ApprovalCard: class { constructor() { this.el = makeEl('div'); } settle() {} },
  };
  ctx.window = ctx;
  ctx.window.openghost = { platform: 'win32', tools: { run: async () => '' }, calendar: {} };
  vm.createContext(ctx);

  // Load real modules
  vm.runInContext(read('agent-prompt.js'), ctx);
  vm.runInContext(read('agent-tools.js'), ctx);
  vm.runInContext(read('ask-card.js'), ctx);
  vm.runInContext(read('multi-chat.js'), ctx);
  vm.runInContext(read('chat.js'), ctx);

  // Wrap AskDeck so we can observe show/hide cleanly in headless VM
  const RealAskDeck = ctx.AskDeck;
  class MockAskDeck {
    constructor(host) { this.host = host; this.ask = null; }
    show(ask) { this.ask = ask; this.host.classList.add('is-asking'); askShown.push(ask); }
    hide() { this.ask = null; this.host.classList.remove('is-asking'); }
    drop() { this.hide(); }
    focus() {}
  }
  ctx.AskDeck = ctx.window.AskDeck = Object.assign(MockAskDeck, {
    clean: RealAskDeck.clean,
    report: RealAskDeck.report,
    record: RealAskDeck.record,
  });

  const models = [
    { id: 'anthropic:claude', name: 'Claude', provider: 'anthropic', tools: true, ready: true, window: 200000, effort: 'medium', efforts: ['low', 'medium', 'high'] },
    { id: 'openai:gpt', name: 'GPT', provider: 'openai', tools: true, ready: true, window: 400000, effort: 'medium', efforts: ['low', 'medium', 'high'] },
  ];
  const settings = {
    mode: 'ask',
    model: 'anthropic:claude',
    models,
    legacyEffort: '',
    resolve: id => models.find(m => m.id === id)?.id || models[0].id,
    find: id => models.find(m => m.id === id) || models[0],
    configFor: (id, effort) => { const m = models.find(x => x.id === id) || models[0]; return { ...m, effort: effort || m.effort, speed: 'standard' }; },
    windowOf: id => models.find(m => m.id === id)?.window || 200000,
    open() {},
  };

  const records = new Map();
  const messagesByChat = new Map();
  let nextId = 1;
  const library = {
    folders: [],
    chats: [],
    notes: true,
    chat: id => records.get(id) || null,
    create({ folder, text, kind = '' }) {
      const rec = { id: `c${nextId++}`, title: text.slice(0, 20), folder, kind, created: Date.now(), updated: Date.now(), pinned: false, named: true, model: settings.model, effort: 'medium', speed: 'standard' };
      records.set(rec.id, rec);
      library.chats.push(rec);
      messagesByChat.set(rec.id, []);
      return rec;
    },
    update(id, changes) { const r = records.get(id); if (r) Object.assign(r, changes, { updated: Date.now() }); return r; },
    conversation: async id => ({ messages: messagesByChat.get(id) || [], tokens: 0 }),
    saveMessages: async (id, msgs) => { messagesByChat.set(id, msgs); },
    side: async id => sideStore.get(id) || { messages: [], tokens: 0, seen: 0 },
    saveSide: async (id, body) => { sideStore.set(id, body); },
    clearSide: async id => { sideStore.delete(id); },
    isProtected: () => false,
    isLocked: () => false,
    isHome: () => true,
    cwdOf: () => 'C:\\project',
    record: async () => '',
    saveRecord: async () => {},
    permissions: async () => [],
    allowPermission: async () => true,
  };

  const makeChatEnv = () => {
    const main = makeEl('main');
    const composer = makeEl('div');
    composer.classList.add('composer');
    main.__composer = composer;
    main.append(composer);
    const thread = makeEl('div');
    const list = makeEl('div');
    list.classList.add('thread-list');
    thread.append(list);
    const bottom = makeEl('button');
    return { main, composer, thread, bottom };
  };

  return {
    ctx, settings, library, streamCalls, askShown,
    setStreamHandler(fn) { streamHandler = fn; },
    makeChatEnv,
  };
}

async function main() {
  const h = buildHarness();
  const { ctx, settings, library, streamCalls, askShown, makeChatEnv } = h;

  // 1. Prompt tests
  const chatPromptWithAsk = ctx.AgentPrompt.chat({ search: true, ask: true, notepad: true, routines: true, calendar: true, memory: true });
  const chatPromptNoAsk = ctx.AgentPrompt.chat({ search: true, ask: false, notepad: true, routines: true, calendar: true, memory: true });
  const ghostPrompt = ctx.AgentPrompt.build({ env: { shell: 'PowerShell' } });

  check('AgentPrompt.chat includes # Asking the user and ask_user by default', chatPromptWithAsk.includes('# Asking the user') && chatPromptWithAsk.includes('ask_user'));
  check('AgentPrompt.chat({ ask: true }) stays clean of Ghost file/command wording', !chatPromptWithAsk.includes('running a command') && !chatPromptWithAsk.includes('not their files'));
  check('AgentPrompt.chat({ ask: false }) omits # Asking the user', !chatPromptNoAsk.includes('# Asking the user'));
  check('Ghost AgentPrompt.build still contains original # Asking the user untouched', ghostPrompt.includes('# Asking the user') && ghostPrompt.includes('not their files'));

  // 2. Single-model Chat mode + ask_user end-to-end
  const env = makeChatEnv();
  const chat = new ctx.Chat({
    main: env.main, thread: env.thread, bottom: env.bottom, settings, library,
    onChange() {}, onList() {}, onUnload() {},
  });
  chat.workspaceMode = 'chat';
  chat.active.kind = 'chat';

  const tools = chat.chatToolsFor(chat.active, settings.configFor('anthropic:claude'));
  const toolNames = tools.map(t => t.function.name);
  check('Chat mode exposes ask_user tool alongside web_search, fetch_url, notepad, routine, calendar, memory',
    ['web_search', 'fetch_url', 'ask_user', 'notepad', 'routine', 'calendar', 'memory'].every(n => toolNames.includes(n)));
  check('Chat mode omits ask_user when { ask: false } is passed',
    !chat.chatToolsFor(chat.active, settings.configFor('anthropic:claude'), { ask: false }).some(t => t.function.name === 'ask_user'));
  check('Chat mode never exposes Ghost shell/file/browser tools',
    !toolNames.some(n => n.startsWith('browser_') || n === 'read_file' || n === 'run_powershell' || n === 'git'));

  let step = 0;
  let capturedToolReply = '';
  h.setStreamHandler(async (_cfg, opts) => {
    step++;
    if (step === 1) {
      check('Single-model Chat sends ask_user schema to provider', opts.tools.some(t => t.function.name === 'ask_user'));
      return {
        content: 'Уточню пару деталей.',
        toolCalls: [{
          id: 'call_ask_1',
          function: {
            name: 'ask_user',
            arguments: JSON.stringify({
              questions: [{
                question: 'Какой бюджет?',
                header: 'Бюджет',
                options: [
                  { label: 'Эконом (Recommended)', description: 'До 500 €' },
                  { label: 'Комфорт', description: 'Около 1500 €' },
                ],
              }],
            }),
          },
        }],
        finishReason: 'tool_calls',
        usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 },
      };
    }
    const toolMsg = opts.messages.find(m => m.role === 'tool' && m.tool_call_id === 'call_ask_1');
    capturedToolReply = toolMsg?.content || '';
    return { content: 'Отлично, собрал бюджетный план!', finishReason: 'stop', usage: { prompt_tokens: 150, completion_tokens: 30, total_tokens: 180 } };
  });

  const sent = chat.send('Спланируй поездку в Лиссабон');
  check('Single-model Chat send starts cleanly', sent);
  // Wait for ask_user to appear
  await new Promise(r => setTimeout(r, 25));
  check('Single-model Chat opens AskDeck card in composer', !!chat.active.ask && env.composer.classList.contains('is-asking'));
  check('AskDeck cleaned Recommended tag and options', chat.active.ask.questions[0].options[0].label === 'Эконом' && chat.active.ask.questions[0].options[0].recommended === true);

  // Answer the card
  chat.active.ask.settle([{ picks: [0], text: '' }]);
  await new Promise(r => setTimeout(r, 40));

  check('After answering, conv.ask clears and composer leaves is-asking', !chat.active.ask && !env.composer.classList.contains('is-asking'));
  check('Model receives structured answer report back from ask_user', capturedToolReply.includes('Эконом'));
  check('Answered pill (role: asked) is persisted in Chat messages', chat.active.messages.some(m => m.role === 'asked' && m.items?.[0]?.answer === 'Эконом'));
  check('Model finishes tailored response after ask_user', chat.active.messages.some(m => m.role === 'assistant' && m.content.includes('бюджетный план')));

  // 3. SideChat (Mini Chat) over a Chat-mode conversation
  const miniEnv = makeChatEnv();
  const originConv = chat.active;
  const side = new ctx.SideChat({
    main: miniEnv.main, thread: miniEnv.thread, bottom: miniEnv.bottom,
    settings, library, origin: originConv, model: settings.model, effort: 'medium',
    onChange() {}, onList() {}, onUnload() {},
  });
  await side.start();

  check('SideChat over Chat-mode origin inherits kind="chat" and workspaceMode="chat"',
    side.active.record.kind === 'chat' && side.workspaceMode === 'chat' && side.isPlainChat(side.active) === true);
  check('SideChat over Chat-mode origin is NOT a Ghost agent and has no browser',
    side.agent(side.active) === false && side.browserOf(side.active) === null);

  const sideToolNames = side.activeTools(side.active).map(t => t.function.name);
  check('Chat-mode SideChat includes web_search, fetch_url, ask_user, calendar, memory',
    ['web_search', 'fetch_url', 'ask_user', 'calendar', 'memory'].every(n => sideToolNames.includes(n)));
  check('Chat-mode SideChat excludes routine and Ghost tools',
    !sideToolNames.includes('routine') && !sideToolNames.includes('read_file') && !sideToolNames.includes('git'));

  // Test ask_user inside Chat-mode SideChat
  let sideStep = 0;
  h.setStreamHandler(async (_cfg, opts) => {
    sideStep++;
    if (sideStep === 1) {
      check('Chat-mode SideChat sends Chat system prompt (not Ghost)', opts.messages[0].content.includes('Chat mode') && !opts.messages[0].content.includes('PowerShell'));
      return {
        content: 'Уточню.',
        toolCalls: [{
          id: 'call_mini_ask',
          function: {
            name: 'ask_user',
            arguments: JSON.stringify({
              questions: [{
                question: 'Считать в евро?',
                header: 'Валюта',
                options: [{ label: 'EUR', description: 'Евро' }, { label: 'USD', description: 'Доллары' }],
              }],
            }),
          },
        }],
        finishReason: 'tool_calls',
        usage: { prompt_tokens: 50, completion_tokens: 20, total_tokens: 70 },
      };
    }
    return { content: 'Готово в EUR.', finishReason: 'stop', usage: { prompt_tokens: 80, completion_tokens: 15, total_tokens: 95 } };
  });

  side.send('Пересчитай бюджет');
  await new Promise(r => setTimeout(r, 15));
  check('Chat-mode SideChat opens AskDeck in mini composer', !!side.active.ask && miniEnv.composer.classList.contains('is-asking'));

  // Check MiniChat.state reports "waiting" when parked during ask_user
  vm.runInContext(read('mini-chat.js'), ctx);
  ctx.MiniChat.away.set(originConv, { chat: side });
  check('MiniChat.state returns "waiting" when parked mini chat awaits ask_user', ctx.MiniChat.state(originConv) === 'waiting');
  ctx.MiniChat.away.delete(originConv);

  side.active.ask.settle([{ picks: [0], text: '' }]);
  await new Promise(r => setTimeout(r, 25));
  check('Chat-mode SideChat finishes after answering ask_user', !side.active.ask && side.active.messages.some(m => m.role === 'assistant' && m.content.includes('EUR')));

  // 4. Multi-model Chat + shared ask_user + unpicked multi snapshot in SideChat
  chat.addModel('openai:gpt');
  check('Promoted Chat to 2 models for multi-model ask_user check', chat.slotsOf(chat.active).length === 2);

  const slotSteps = new Map();
  const slotToolReplies = new Map();
  let multiAskPromptCount = 0;
  const beforeAskCount = askShown.length;

  h.setStreamHandler(async (cfg, opts) => {
    const n = (slotSteps.get(cfg.id) || 0) + 1;
    slotSteps.set(cfg.id, n);
    if (n === 1) {
      return {
        content: '',
        toolCalls: [{
          id: `call_m_${cfg.id}`,
          function: {
            name: 'ask_user',
            arguments: JSON.stringify({
              questions: [{
                question: 'Уровень владения?',
                header: 'Уровень',
                options: [
                  { label: 'С нуля', description: 'Базовый старт' },
                  { label: 'Средний', description: 'B1–B2' },
                ],
              }],
            }),
          },
        }],
        finishReason: 'tool_calls',
        usage: { prompt_tokens: 90, completion_tokens: 30, total_tokens: 120 },
      };
    }
    const toolMsg = opts.messages.findLast(m => m.role === 'tool');
    slotToolReplies.set(cfg.id, toolMsg?.content || '');
    return { content: `План от ${cfg.name} с нуля`, finishReason: 'stop', usage: { prompt_tokens: 140, completion_tokens: 25, total_tokens: 165 } };
  });

  chat.send('Хочу выучить испанский');
  await new Promise(r => setTimeout(r, 20));
  check('Multi-model Chat opens AskDeck when parallel models call ask_user', !!chat.active.ask);
  chat.active.ask.settle([{ picks: [0], text: '' }]);
  await new Promise(r => setTimeout(r, 35));

  multiAskPromptCount = askShown.length - beforeAskCount;
  check('User is asked ONLY ONCE even when both parallel models call ask_user', multiAskPromptCount === 1);
  check('Both models received the user answer ("С нуля") and produced tailored cards',
    (slotToolReplies.get('anthropic:claude') || '').includes('С нуля') &&
    (slotToolReplies.get('openai:gpt') || '').includes('С нуля'));
  const lastMulti = chat.active.messages.findLast(m => m.role === 'multi');
  check('Both comparison cards finished with tailored responses',
    !!lastMulti && lastMulti.responses.every(r => r.status === 'done' && r.content.includes('с нуля')));
  const askedIdx = chat.active.messages.findLastIndex(m => m.role === 'asked');
  const multiIdx = chat.active.messages.indexOf(lastMulti);
  check('Asked pill is placed cleanly right before the multi-model turn', askedIdx >= 0 && askedIdx < multiIdx);

  // 5. SideChat history over an unpicked multi-model turn includes ALL visible cards
  const sideHist = side.history(side.active);
  const combinedAssistant = sideHist.find(m => m.role === 'assistant' && typeof m.content === 'string' && m.content.includes('[Claude]') && m.content.includes('[GPT]'));
  check('SideChat.history over unpicked multi-model turn includes all visible cards labeled by model', !!combinedAssistant);

  // 6. Source guards: SelectionMenu, script.js, split-view.js, chat-mode.css, multi-chat.css
  check('SelectionMenu no longer hides Mini Chat in Chat mode', !read('selection-menu.js').includes("dataset.workspace === 'chat'"));
  check('script.js no longer blocks onMini, miniToggle, or mini notifications in Chat mode',
    !read('script.js').includes('if (workspaceMode?.isChat) return;') &&
    !read('script.js').includes("workspaceMode?.isChat ? '' : (chat.active") &&
    !read('script.js').includes("kind === 'mini' && !workspaceMode?.isChat"));
  check('split-view.js no longer blocks signalMini in Chat mode',
    !read('split-view.js').includes("this.chat?.workspaceMode === 'chat' ? '' : (this.chat?.active"));
  check('chat-mode.css no longer hides .mini-toggle or forces --top-count: 1',
    !read('chat-mode.css').includes('.mini-toggle') && !read('chat-mode.css').includes('--top-count: 1'));
  check('multi-chat.css hides .multi-roster while .composer.is-asking is active',
    read('multi-chat.css').includes('.composer:not(.is-asking) > .multi-roster:not([hidden])'));

  // 7. AskDeck keyboard shortcut: typing a leading digit (e.g. "4") in empty .ask-own must NOT pick option 4
  {
    const askBox = { window: { matchMedia: () => ({ matches: true }) }, console };
    askBox.window.window = askBox.window;
    vm.createContext(askBox);
    vm.runInContext(read('ask-card.js'), askBox, { filename: 'ask-card.js' });
    const picked = [];
    const ownInput = { tagName: 'INPUT', value: '', isContentEditable: false, closest: () => null };
    const cardBtn = { tagName: 'BUTTON', isContentEditable: false, closest: () => null };
    const deck = Object.create(askBox.window.AskDeck.prototype);
    deck.ask = {
      index: 0,
      questions: [{ options: [{ label: 'A' }, { label: 'B' }, { label: 'C' }, { label: 'D' }] }],
      answers: [{ picks: [], text: '' }],
    };
    deck.card = { querySelector: sel => (sel === '.ask-own' ? ownInput : null) };
    deck.pick = k => picked.push(k);
    let preventedInInput = false;
    deck.onKey({ key: '4', target: ownInput, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { preventedInInput = true; } });
    check('Typing digit "4" into empty .ask-own does not hijack input to pick option 4', picked.length === 0 && !preventedInInput);
    let preventedOnCard = false;
    deck.onKey({ key: '4', target: cardBtn, isComposing: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { preventedOnCard = true; } });
    check('Pressing digit "4" outside text field still selects option 4', picked.length === 1 && picked[0] === 3 && preventedOnCard);
  }

  console.log(`\n${passed} checks passed`);
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
