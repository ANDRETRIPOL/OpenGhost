// The website's live demo layer: the real OpenGhost interface, pre-seeded with realistic chats, photos, folders,
// pinned items, rich per-chat Notes, Memory, Routines, Calendar, and both Ghost & multi-model Chat scenarios.
// Nothing leaves the browser and no API key is needed. Loaded before every other script of the app.

// Inside a frame inside another viewer's frame, animation-frame timestamps can be counted from the outer page's start,
// seconds behind performance.now(). Normalise every callback to this frame's own clock while keeping native IDs.
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => raf(() => callback(performance.now()));
})();

// Safari (macOS & iPadOS, plus all iPadOS browsers) does not ship requestIdleCallback by default.
if (typeof window.requestIdleCallback !== 'function') {
  window.requestIdleCallback = (cb, opts) => {
    const start = performance.now();
    const delay = opts && typeof opts.timeout === 'number' ? Math.min(opts.timeout, 48) : 24;
    return setTimeout(() => cb({ didTimeout: false, timeRemaining: () => Math.max(0, 50 - (performance.now() - start)) }), delay);
  };
  window.cancelIdleCallback = id => clearTimeout(id);
}

// Older iPadOS/Safari (< 16) lacks Array.prototype.with (used in chat.js attachment replay).
if (!Array.prototype.with) {
  Object.defineProperty(Array.prototype, 'with', {
    configurable: true,
    writable: true,
    value(index, value) {
      const copy = Array.from(this);
      const i = index < 0 ? copy.length + index : index;
      if (i < 0 || i >= copy.length) throw new RangeError('Invalid index');
      copy[i] = value;
      return copy;
    },
  });
}

// Strict Safari ITP inside nested third-party iframes can throw SecurityError on localStorage access.
// Provide a seamless in-memory fallback when native storage is blocked.
(() => {
  try {
    const probe = '__og_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
  } catch {
    const mem = new Map();
    const fallback = {
      get length() { return mem.size; },
      key: i => Array.from(mem.keys())[i] ?? null,
      getItem: k => (mem.has(String(k)) ? mem.get(String(k)) : null),
      setItem: (k, v) => { mem.set(String(k), String(v)); },
      removeItem: k => { mem.delete(String(k)); },
      clear: () => { mem.clear(); },
    };
    try { Object.defineProperty(window, 'localStorage', { configurable: true, get: () => fallback }); } catch {}
  }
})();

// WebKit / Firefox do not support SVG url(#...) inside backdrop-filter and drop the entire declaration (killing blur).
// Replace LiquidGlass with a lightweight constructible no-op outside Chromium so native frosted blur stays intact.
(() => {
  const ua = navigator.userAgent || '';
  const isChromium = /chrome|chromium|edg|opr|electron/i.test(ua) && !/firefox|fxios|crios|edgios|opios/i.test(ua);
  const supportsUrlFilter = typeof CSS !== 'undefined' && CSS.supports?.('backdrop-filter', 'url(#a) blur(1px)');
  if (isChromium && supportsUrlFilter) return;
  class NoopLiquidGlass {
    constructor() {}
    update() {}
    refresh() {}
    resize() {}
    destroy() {}
    dispose() {}
  }
  try {
    Object.defineProperty(window, 'LiquidGlass', {
      configurable: true,
      get: () => NoopLiquidGlass,
      set: () => {},
    });
  } catch {}
})();

(() => {
'use strict';

const VERSION = '6';
const LANGS = ['en', 'ru', 'it', 'fr', 'pt', 'zh'];
const KEYS = {
  anthropic: 'anthropic.apiKey',
  openai: 'openai.apiKey',
  deepseek: 'deepseek.apiKey',
  openrouter: 'openrouter.apiKey',
  local: 'local.address',
};
const DEMO_KEYS = {
  anthropic: 'sk-ant-demo',
  openai: 'sk-demo',
  deepseek: 'sk-demo',
  openrouter: 'sk-or-demo',
  local: 'http://localhost:11434',
};
const FIRST_MODEL = 'anthropic:claude-opus-5-5';
const DEFAULT_LOOK = {
  light: { ground: 'paper', bubble: 'navy' },
  dark: { ground: 'graphite', bubble: 'bone' },
};
const ROUTINES_KEY = 'openghost:demo-routines';
const CALENDAR_KEY = 'openghost:demo-calendar';

const store = {
  get: key => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch {} },
  drop: key => { try { localStorage.removeItem(key); } catch {} },
  json: (key, fallback = null) => {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
  },
  write: (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  },
};

// Track any uncaught boot error before load so the host website never assumes a dead frame is ready.
let bootFailed = false;
window.addEventListener('error', event => {
  if (event?.filename && /\/app\/[^/]+\.js/.test(event.filename)) bootFailed = true;
});

// Read initial language, theme and mode query hints from the host website once, then clear from URL.
const params = new URLSearchParams(location.search);
if (LANGS.includes(params.get('lang'))) store.set('openghost.lang', params.get('lang'));
if (['light', 'dark', 'system'].includes(params.get('theme'))) store.set('openghost.theme', params.get('theme'));
if (['ghost', 'chat'].includes(params.get('mode'))) store.set('openghost.workspace', params.get('mode'));
if (location.search) {
  try { history.replaceState(null, '', location.pathname + location.hash); } catch {}
}

const seedLangOf = code => (code === 'ru' ? 'ru' : 'en');
const activeUiLang = () => {
  const saved = store.get('openghost.lang');
  if (LANGS.includes(saved)) return saved;
  return /^(ru|be|uk|kk)\b/i.test(navigator.language || '') ? 'ru' : 'en';
};

// Seed or re-localize the demo workspace while keeping any user-created chats intact when switching languages.
function seedWorkspace(langCode, { force = false } = {}) {
  const api = window.DemoScenarios;
  if (!api || typeof api.seed !== 'function') return;
  const seedLang = seedLangOf(langCode);
  const data = api.seed(seedLang, Date.now());

  if (force) {
    // Clear older demo keys cleanly.
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('openghost:chats/demo-') || k.startsWith('openghost:notes/demo-') || k.startsWith('openghost:drafts/demo-')) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
    store.drop('openghost.catalog');
    store.set('openghost.model', FIRST_MODEL);
    store.set('openghost.workspace', 'ghost');
    store.write('openghost.look', DEFAULT_LOOK);
    store.write('openghost:index', data.index);
    for (const [id, payload] of Object.entries(data.chats)) store.write(`openghost:chats/${id}`, payload);
    for (const [id, payload] of Object.entries(data.notes)) store.write(`openghost:notes/${id}`, payload);
    store.write('openghost:memory', data.memory);
    store.write(ROUTINES_KEY, data.routines);
    store.write(CALENDAR_KEY, data.calendar);
    store.write('openghost:tour', { seen: 1, skipped: 'demo' });
    store.set('openghost.notes.layout', 'list');
    store.drop('openghost.routines.collapsed');
    store.set('openghost.demo', VERSION);
    store.set('openghost.demo.lang', seedLang);
    return;
  }

  // Language switch re-localization: update demo-* entries in place, keep any chats the visitor created.
  const current = store.json('openghost:index');
  const demoIds = new Set(data.index.chats.map(c => c.id));
  const userChats = Array.isArray(current?.chats) ? current.chats.filter(c => !demoIds.has(c.id) && !String(c.id).startsWith('demo-')) : [];
  const demoFolderPaths = new Set(data.index.folders.map(f => f.path.toLowerCase()));
  const userFolders = Array.isArray(current?.folders) ? current.folders.filter(f => !demoFolderPaths.has(String(f.path || '').toLowerCase())) : [];
  store.write('openghost:index', {
    version: 1,
    home: current?.home || { collapsed: false },
    folders: [...data.index.folders, ...userFolders],
    chats: [...userChats, ...data.index.chats],
  });
  for (const [id, payload] of Object.entries(data.chats)) store.write(`openghost:chats/${id}`, payload);
  for (const [id, payload] of Object.entries(data.notes)) store.write(`openghost:notes/${id}`, payload);
  store.write('openghost:memory', data.memory);
  const existingRoutines = store.json(ROUTINES_KEY, []);
  const userRoutines = Array.isArray(existingRoutines) ? existingRoutines.filter(r => !String(r.id || '').startsWith('demo-r')) : [];
  store.write(ROUTINES_KEY, [...data.routines, ...userRoutines]);
  store.write(CALENDAR_KEY, data.calendar);
  store.set('openghost.demo.lang', seedLang);
}

const uiLang = activeUiLang();
if (store.get('openghost.demo') !== VERSION) {
  seedWorkspace(uiLang, { force: true });
} else if (store.get('openghost.demo.lang') !== seedLangOf(uiLang)) {
  seedWorkspace(uiLang, { force: false });
}
if (!store.get('openghost:tour')) store.write('openghost:tour', { seen: 1, skipped: 'demo' });
if (!store.get('openghost.look')) store.write('openghost.look', DEFAULT_LOOK);
for (const [provider, name] of Object.entries(KEYS)) if (!store.get(name)) store.set(name, DEMO_KEYS[provider]);
if (!store.get('openghost.model')) store.set('openghost.model', FIRST_MODEL);

// Lightweight browser bridge for Routines and Calendar (intentionally omits desktop/llm/store/glass/browser).
(() => {
  const routineListeners = new Set();
  const routineRunListeners = new Set();
  const calListeners = new Set();
  let awake = false;

  const uid = prefix => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const readRoutines = () => {
    const items = store.json(ROUTINES_KEY, []);
    return Array.isArray(items) ? items : [];
  };
  const writeRoutines = items => {
    store.write(ROUTINES_KEY, items);
    for (const fn of routineListeners) try { fn(items.slice()); } catch {}
  };
  const computeNext = (rule, after = Date.now()) => {
    try {
      if (window.RoutineRule?.next) return window.RoutineRule.next(rule, after) || 0;
    } catch {}
    return after + 12 * 3600 * 1000;
  };

  const readCal = () => {
    const view = store.json(CALENDAR_KEY);
    if (view && Array.isArray(view.items)) return view;
    return { items: [], tags: [], feeds: [], zone: 'local' };
  };
  const writeCal = view => {
    store.write(CALENDAR_KEY, view);
    for (const fn of calListeners) try { fn(structuredClone ? structuredClone(view) : JSON.parse(JSON.stringify(view))); } catch {}
  };

  window.openghost = {
    languages: Array.from(navigator.languages || [navigator.language || 'en']),
    routines: {
      list: async () => readRoutines(),
      add: async data => {
        const text = String(data?.text || '').trim();
        const rule = window.RoutineRule?.clean ? window.RoutineRule.clean(data?.rule) : data?.rule;
        if (!text) return { error: 'text' };
        if (!rule) return { error: 'rule' };
        if (!data?.chat) return { error: 'chat' };
        const next = computeNext(rule, Date.now());
        const item = {
          id: uid('r'),
          text,
          chat: data.chat,
          own: !!data.own,
          effort: typeof data.effort === 'string' ? data.effort : '',
          rule,
          paused: false,
          by: data.by === 'agent' ? 'agent' : 'user',
          created: Date.now(),
          next,
          last: 0,
          runs: 0,
        };
        const items = readRoutines();
        items.push(item);
        writeRoutines(items);
        return { item };
      },
      update: async (id, changes = {}) => {
        const items = readRoutines();
        const idx = items.findIndex(r => r.id === id);
        if (idx < 0) return { error: 'missing' };
        const cur = { ...items[idx] };
        if (typeof changes.text === 'string' && changes.text.trim()) cur.text = changes.text.trim();
        if (changes.rule) cur.rule = window.RoutineRule?.clean ? (window.RoutineRule.clean(changes.rule) || cur.rule) : changes.rule;
        if (typeof changes.effort === 'string') cur.effort = changes.effort;
        if (typeof changes.paused === 'boolean') cur.paused = changes.paused;
        cur.next = cur.paused ? cur.next : computeNext(cur.rule, Date.now());
        items[idx] = cur;
        writeRoutines(items);
        return { item: cur };
      },
      remove: async id => {
        writeRoutines(readRoutines().filter(r => r.id !== id));
        return { ok: true };
      },
      now: async id => {
        const items = readRoutines();
        const idx = items.findIndex(r => r.id === id);
        if (idx < 0) return { error: 'missing' };
        const at = Date.now();
        items[idx] = { ...items[idx], last: at, runs: (items[idx].runs || 0) + 1, next: computeNext(items[idx].rule, at) };
        writeRoutines(items);
        for (const fn of routineRunListeners) try { fn({ id, at }); } catch {}
        return { ok: true };
      },
      forget: async chatId => {
        writeRoutines(readRoutines().filter(r => r.chat !== chatId));
        return { ok: true };
      },
      onChange: fn => { if (typeof fn === 'function') routineListeners.add(fn); },
      onRun: fn => { if (typeof fn === 'function') routineRunListeners.add(fn); },
      ready: () => {},
      awake: {
        get: async () => awake,
        set: async next => { awake = !!next; return awake; },
      },
    },
    calendar: {
      get: async () => readCal(),
      add: async data => {
        const view = readCal();
        const now = Date.now();
        const item = {
          id: uid('cal'),
          kind: data?.kind === 'event' ? 'event' : 'task',
          title: String(data?.title || '').trim() || 'Untitled',
          note: data?.note || '',
          place: data?.place || '',
          date: data?.date || null,
          time: data?.time || null,
          dur: data?.dur ?? null,
          days: data?.days ?? null,
          zone: data?.zone || 'local',
          rule: data?.rule || null,
          exdates: Array.isArray(data?.exdates) ? data.exdates : [],
          moved: data?.moved && typeof data.moved === 'object' ? data.moved : {},
          done: !!data?.done,
          doneKeys: Array.isArray(data?.doneKeys) ? data.doneKeys : [],
          remind: data?.remind ?? null,
          tag: data?.tag ?? null,
          priority: Number(data?.priority) || 0,
          by: data?.by || 'user',
          chat: data?.chat || null,
          created: now,
          updated: now,
        };
        view.items.push(item);
        writeCal(view);
        return { item, view };
      },
      update: async (id, changes = {}) => {
        const view = readCal();
        const idx = view.items.findIndex(i => i.id === id);
        if (idx < 0) return { error: 'missing' };
        view.items[idx] = { ...view.items[idx], ...changes, id, updated: Date.now() };
        writeCal(view);
        return { item: view.items[idx], view };
      },
      remove: async id => {
        const view = readCal();
        const removed = view.items.find(i => i.id === id) || null;
        view.items = view.items.filter(i => i.id !== id);
        writeCal(view);
        return { ok: true, removed, view };
      },
      restore: async data => {
        if (!data?.id) return { error: 'missing' };
        const view = readCal();
        const idx = view.items.findIndex(i => i.id === data.id);
        if (idx >= 0) view.items[idx] = data;
        else view.items.push(data);
        writeCal(view);
        return { item: data, view };
      },
      tags: async tags => {
        const view = readCal();
        view.tags = Array.isArray(tags) ? tags : view.tags;
        writeCal(view);
        return { tags: view.tags, view };
      },
      snooze: async () => ({ ok: true }),
      feed: async () => ({ error: 'demo' }),
      feedUpdate: async () => ({ error: 'demo' }),
      feedRemove: async () => ({ ok: true }),
      feedRefresh: async () => ({ ok: true }),
      import: async () => ({ error: 'demo' }),
      onChange: fn => { if (typeof fn === 'function') calListeners.add(fn); },
      onRemind: () => {},
      onOpen: () => {},
      ready: () => {},
    },
  };
})();

// Model catalog (all entries keep context >= 128000 so settings.js never drops them under Providers.NEED = 107000).
const ALL = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];
const claude = (api, name, context, efforts = ALL) => ({
  id: `anthropic:${api}`, provider: 'anthropic', api, name, context, output: 128000, vision: true, efforts, defaultEffort: 'high', thinking: 'adaptive',
});
const gpt = (api, name, context, efforts, vision = true) => ({
  id: `openai:${api}`, provider: 'openai', api, name, context, vision, efforts, defaultEffort: efforts.includes('medium') ? 'medium' : efforts[0],
});
const routed = (api, group, name, context, { vision = false, think = true } = {}) => ({
  id: `openrouter:${api}`, provider: 'openrouter', api, name, group, context, output: 0, vision, tools: true,
  ...(think ? { efforts: ['none', 'low', 'medium', 'high'], defaultEffort: 'medium', thinking: 'switch' } : { efforts: ['none'], defaultEffort: 'none', thinking: 'none' }),
});
const NONE = { efforts: ['none'], defaultEffort: 'none', thinking: 'none' };
const local = (api, context, think = NONE, vision = false) => ({
  id: `local:${api}`, provider: 'local', api, name: api, context, limit: context, output: 0, vision, tools: true, ...think,
});

const CATALOG = {
  anthropic: [
    claude('claude-opus-5-5', 'Claude Opus 5.5', 1000000),
    claude('claude-sonnet-5-5', 'Claude Sonnet 5.5', 1000000),
    claude('claude-haiku-5-5', 'Claude Haiku 5.5', 1000000, ['none', 'low', 'medium', 'high']),
    claude('claude-fable-5-1', 'Claude Fable 5.1', 1000000),
    claude('claude-sonnet-5', 'Claude Sonnet 5', 1000000),
    { ...claude('claude-haiku-4-5', 'Claude Haiku 4.5', 200000, ['none', 'low', 'high']), output: 64000, thinking: 'budget' },
  ],
  openai: [
    gpt('gpt-5.2', 'GPT-5.2', 400000, ['none', 'low', 'medium', 'high', 'xhigh']),
    gpt('gpt-5.2-pro', 'GPT-5.2 Pro', 400000, ['medium', 'high', 'xhigh']),
    gpt('gpt-5.1-codex', 'GPT-5.1 Codex', 400000, ['low', 'medium', 'high']),
    gpt('gpt-5-mini', 'GPT-5 mini', 400000, ['minimal', 'low', 'medium', 'high']),
    gpt('gpt-5-nano', 'GPT-5 nano', 400000, ['minimal', 'low', 'medium', 'high']),
    gpt('gpt-4.1', 'GPT-4.1', 1047576, ['none']),
  ],
  deepseek: [
    { id: 'deepseek:deepseek-reasoner', provider: 'deepseek', api: 'deepseek-reasoner', name: 'DeepSeek Reasoner', context: 128000, efforts: ['none', 'low', 'high', 'max'], defaultEffort: 'high', vision: false },
    { id: 'deepseek:deepseek-chat', provider: 'deepseek', api: 'deepseek-chat', name: 'DeepSeek Chat', context: 128000, efforts: ['none'], defaultEffort: 'none', vision: false },
  ],
  openrouter: [
    routed('google/gemini-3-pro-preview', 'Google', 'Gemini 3 Pro Preview', 1048576, { vision: true }),
    routed('google/gemini-2.5-flash', 'Google', 'Gemini 2.5 Flash', 1048576, { vision: true }),
    routed('google/gemma-3-27b-it', 'Google', 'Gemma 3 27B', 131072, { vision: true, think: false }),
    routed('x-ai/grok-4', 'xAI', 'Grok 4', 256000, { vision: true }),
    routed('x-ai/grok-4-fast', 'xAI', 'Grok 4 Fast', 2000000, { vision: true }),
    routed('meta-llama/llama-4-maverick', 'Meta', 'Llama 4 Maverick', 1048576, { vision: true, think: false }),
    routed('mistralai/mistral-medium-3.1', 'Mistral', 'Mistral Medium 3.1', 131072, { vision: true, think: false }),
    routed('qwen/qwen3-max', 'Qwen', 'Qwen3 Max', 262144),
    routed('qwen/qwen3-coder', 'Qwen', 'Qwen3 Coder 480B', 262144, { think: false }),
    routed('moonshotai/kimi-k2-thinking', 'MoonshotAI', 'Kimi K2 Thinking', 262144),
    routed('z-ai/glm-4.6', 'Z.AI', 'GLM 4.6', 202752),
  ],
  local: [
    local('gpt-oss:20b', 131072, { efforts: ['low', 'medium', 'high'], defaultEffort: 'medium', thinking: 'levels' }),
    local('qwen3:30b', 262144, { efforts: ['none', 'on'], defaultEffort: 'on', thinking: 'levels' }),
    local('gemma3:27b', 131072, NONE, true),
    local('deepseek-r1:14b', 131072, { efforts: ['on'], defaultEffort: 'on', thinking: 'fixed' }),
    local('mistral-small3.2:24b', 131072, NONE, true),
    local('llama3.1:8b', 131072),
    local('qwen3-coder:14b', 131072),
  ],
};

// Message parsing helpers: ignore internal app notes appended after the user's real message.
function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(part => part?.text || '').join(' ');
  return '';
}

function isAppNote(text) {
  const s = text.trim();
  return /^This (?:message |note )?comes from the app/i.test(s)
    || /<answer\s+n="1">/i.test(s)
    || /^\[(?:Note from the app|App note|Chat notes|Memory|System)/i.test(s)
    || /^The user picked a skill/i.test(s)
    || /^<system-reminder>/i.test(s);
}

function findFuseInfo(messages = []) {
  for (let k = messages.length - 1; k >= 0; k--) {
    const raw = textOf(messages[k]?.content);
    if (/<answer\s+n="1">/i.test(raw)) {
      let prompt = '';
      for (let j = k - 1; j >= 0; j--) {
        if (messages[j]?.role !== 'user') continue;
        const cand = textOf(messages[j].content).trim();
        if (cand && !isAppNote(cand)) { prompt = cand; break; }
      }
      return { raw, prompt };
    }
  }
  return { raw: '', prompt: '' };
}

function lastRealUser(messages = []) {
  for (let k = messages.length - 1; k >= 0; k--) {
    if (messages[k]?.role !== 'user') continue;
    const raw = textOf(messages[k].content).trim();
    if (!raw || isAppNote(raw)) continue;
    return raw;
  }
  return '';
}

function lastAssistant(messages = []) {
  for (let k = messages.length - 1; k >= 0; k--) {
    if (messages[k]?.role !== 'assistant') continue;
    const raw = textOf(messages[k].content).trim();
    if (raw) return raw;
  }
  return '';
}

function langOf(text = '') {
  if (/[Ѐ-ӿ]/.test(text)) return 'ru';
  if (!/[a-z]/i.test(text) && store.get('openghost.lang') === 'ru') return 'ru';
  return 'en';
}

function findScenario(text = '') {
  const { SCENARIOS, FALLBACK } = window.DemoScenarios;
  const hit = SCENARIOS.find(item => item.match.test(text)) || FALLBACK;
  const lang = langOf(text);
  return { scenario: hit[lang] || hit.en, lang };
}

function personaKey(config = {}, session = '') {
  const slotMatch = /:s(\d+)$/i.exec(session || '');
  const slotNum = slotMatch ? Number(slotMatch[1]) : 0;
  const prov = String(config.provider || '').toLowerCase();
  const id = String(config.id || config.model || '').toLowerCase();
  if (prov === 'openai' || /gpt|o3|codex/.test(id)) return { key: 'gpt', slotNum };
  if (prov === 'deepseek' || /deepseek|r1/.test(id)) return { key: 'deepseek', slotNum };
  if (prov === 'anthropic' || /claude/.test(id)) return { key: 'claude', slotNum };
  return { key: slotNum === 2 ? 'gpt' : slotNum === 3 ? 'deepseek' : 'alt', slotNum };
}

function buildDynamicFuse(fuseRaw, lang, scenario) {
  const answers = [...fuseRaw.matchAll(/<answer\s+n="\d+">\s*([\s\S]*?)\s*<\/answer>/gi)].map(m => m[1].trim()).filter(Boolean);
  const kept = (fuseRaw.match(/<kept>\s*([\s\S]*?)\s*<\/kept>/i)?.[1] || '').trim();
  const isRu = lang === 'ru';

  if (scenario?.fuse) {
    const base = Array.isArray(scenario.fuse.reply) ? scenario.fuse.reply.join('\n\n') : String(scenario.fuse.reply || '');
    if (kept) {
      const lead = isRu
        ? `> ${kept.replace(/\n+/g, ' ').slice(0, 260)}\n\n*Собрано вокруг отмеченного вами фрагмента — добавил сильные аргументы и детали из остальных ответов.*`
        : `> ${kept.replace(/\n+/g, ' ').slice(0, 260)}\n\n*Built around the passage you marked, with the sharpest details woven in from the other models.*`;
      return {
        thinking: scenario.fuse.thinking || (isRu ? 'Беру отмеченный фрагмент за основу и объединяю сильные части всех ответов без повторов.' : 'Centering the marked passage and combining the strongest points without repetition.'),
        content: `${lead}\n\n${base}`,
      };
    }
    return {
      thinking: scenario.fuse.thinking || (isRu ? 'Сравниваю варианты, убираю дубли и собираю один цельный ответ.' : 'Weighing each answer, trimming overlap, and merging into one crisp reply.'),
      content: base,
    };
  }

  // Generic intelligent merger preserving widgets & mermaid drawings from all answers.
  const fences = [];
  const cleanProse = answers.map(ans => ans.replace(/```(?:widget|mermaid|mmd)[\s\S]*?```/g, block => {
    if (fences.length < 2 && !fences.includes(block)) fences.push(block);
    return '';
  }).trim());

  const points = [];
  for (const text of cleanProse) {
    const lines = text.split(/\n+/).map(l => l.trim()).filter(l => l && !/^#{1,4}\s/.test(l) && !/^---+$/.test(l));
    for (const line of lines.slice(0, 2)) {
      const stripped = line.replace(/^[-*•]\s+/, '');
      if (stripped.length > 24 && !points.some(p => p.slice(0, 35) === stripped.slice(0, 35))) {
        points.push(stripped);
      }
    }
  }

  const out = [];
  if (kept) {
    out.push(isRu
      ? `### Опора на выбранный фрагмент\n\n> ${kept.replace(/\n+/g, '\n> ')}`
      : `### Anchored on your highlight\n\n> ${kept.replace(/\n+/g, '\n> ')}`);
  }
  out.push(isRu
    ? `**Объединённый вывод из ${answers.length || 2} моделей** — без повторов, только ключевое:`
    : `**Combined take from ${answers.length || 2} models** — overlap removed, strongest parts kept:`);
  if (points.length) out.push(points.slice(0, 5).map(p => `- ${p}`).join('\n'));
  if (fences.length) out.push(fences.join('\n\n'));
  out.push(isRu
    ? `*Если хотите развить один из углов — просто напишите, продолжим уже от этого ответа.*`
    : `*Want to zoom in on one angle? Ask away and the thread continues cleanly from this single reply.*`);

  return {
    thinking: isRu
      ? `Сопоставляю ${answers.length || 2} ответа, сохраняю виджеты и формулирую единую версию.`
      : `Comparing ${answers.length || 2} answers, keeping interactive visuals, and writing one unified reply.`,
    content: out.join('\n\n'),
  };
}

function buildAlternativeReply(scenario, lang, key, slotNum, config, priorAssistant) {
  const variants = scenario?.variants;
  if (variants) {
    const order = [key, 'gpt', 'deepseek', 'claude', 'alt'].filter((v, i, a) => a.indexOf(v) === i);
    for (const candidate of order) {
      const v = variants[candidate];
      if (!v) continue;
      const body = Array.isArray(v.reply) ? v.reply.join('\n\n') : String(v.reply || '');
      if (!priorAssistant || body.slice(0, 60) !== priorAssistant.slice(0, 60)) {
        return { thinking: v.thinking || scenario.thinking, content: body };
      }
    }
  }

  const base = Array.isArray(scenario.reply) ? scenario.reply.join('\n\n') : String(scenario.reply || '');
  const isMulti = slotNum > 0;
  if (!isMulti && (!priorAssistant || base.slice(0, 60) !== priorAssistant.slice(0, 60))) {
    return { thinking: scenario.thinking, content: base };
  }

  // Distinct second/third model perspectives when a scenario only defines one primary reply.
  const modelName = config?.name || config?.model || 'Model';
  const isRu = lang === 'ru';
  const stripped = base.replace(/```(?:widget|mermaid|mmd)[\s\S]*?```/g, '').trim();
  const sentences = stripped.split(/\n\n+/).map(s => s.trim()).filter(Boolean);
  const lead = sentences[0] || '';
  const tail = sentences.slice(1, 3).join('\n\n');

  if (key === 'gpt' || (slotNum === 2 && !variants)) {
    return {
      thinking: isRu ? 'Смотрю прагматично: как получить 80% результата самым коротким путём.' : 'Taking a pragmatic angle: shortest path to 80% of the result.',
      content: isRu
        ? `**Короткий практичный план** *(взгляд ${modelName})*\n\nЕсли не усложнять, я бы разбил задачу на три быстрых шага:\n\n1. **Сначала главное** — зафиксируйте один измеримый критерий успеха до начала.\n2. **Соберите черновик за 15 минут** — проверьте идею на минимальном варианте, прежде чем шлифовать детали.\n3. **Оставьте запас** — заложите +20% буфера по времени или бюджету на сюрпризы.\n\n${lead ? `Что касается сути: ${lead}` : ''}\n\n*Можно выбрать этот вариант целиком или нажать **«Собрать лучшее»**, чтобы соединить визуал из первого ответа с этим планом.*`
        : `**Shorter tactical take** *(${modelName})*\n\nIf you want the quickest route without over-optimizing:\n\n1. **Pick one metric first** — decide what "great" looks like before diving in.\n2. **Test a 15-minute draft** — validate the core idea on the smallest real version.\n3. **Leave a 20% buffer** — time and budget surprises always show up right at the end.\n\n${lead ? `Core takeaway: ${lead}` : ''}\n\n*Pick this card directly, or click **Fuse the best** to blend the interactive visual from the first card with this checklist.*`,
    };
  }

  if (key === 'deepseek' || slotNum >= 3) {
    return {
      thinking: isRu ? 'Ищу скрытые компромиссы, риски и альтернативный критерий выбора.' : 'Checking edge cases, trade-offs, and hidden assumptions.',
      content: isRu
        ? `**Компромиссы и подводные камни** *(взгляд ${modelName})*\n\nПеред финальным решением стоит проверить три вещи, которые часто упускают:\n\n- **Где узкое место:** обычно ломается не основной план, а стык между этапами.\n- **Обратимость:** выбирайте шаг, который легко откатить за 5 минут, если реальность разойдётся с ожиданиями.\n- **Цена обслуживания:** простое решение, которым пользуешься каждый день, бьёт «идеальное» на бумаге.\n\n${tail || lead}`
        : `**Trade-offs & blind spots** *(${modelName})*\n\nBefore locking it in, check three assumptions that quietly change the outcome:\n\n- **The real bottleneck:** plans rarely fail at the main step — they stall at handoffs.\n- **Reversibility:** bias toward the option you can undo in five minutes if reality shifts.\n- **Maintenance cost:** a calm setup you enjoy using daily beats a "perfect" one on paper.\n\n${tail || lead}`,
    };
  }

  return { thinking: scenario.thinking, content: base };
}

function pieces(text, size) {
  const out = [];
  for (let at = 0; at < text.length;) {
    const step = size + Math.floor(Math.random() * size);
    out.push(text.slice(at, at + step));
    at += step;
  }
  return out;
}

const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
});

// Realistic relative pacing per model family so multi-model cards visibly race at believable speeds.
const pace = config => {
  const id = String(config?.model || config?.id || '');
  if (/haiku|flash|mini|nano|fast|8b|chat$/i.test(id)) return 0.56;
  if (/gpt-5\.2(?!-pro)|sonnet/i.test(id)) return 0.78;
  if (/deepseek-reasoner|r1|thinking/i.test(id)) return 0.96;
  if (/opus|pro|max|fable/i.test(id)) return 1.08;
  return 0.88;
};

async function stream(config, { messages, signal, session, onReasoning, onContent } = {}) {
  const fuseInfo = findFuseInfo(messages);
  const fuseRaw = fuseInfo.raw;
  const isFuse = Boolean(session?.endsWith(':fuse') || fuseRaw);
  const userText = (isFuse && fuseInfo.prompt) ? fuseInfo.prompt : lastRealUser(messages);
  const { scenario, lang } = findScenario(userText);
  const prior = lastAssistant(messages);

  let chosen;
  if (isFuse) {
    chosen = buildDynamicFuse(fuseRaw, lang, scenario);
  } else if (session && /:(s\d+)$/i.test(session)) {
    const { key, slotNum } = personaKey(config, session);
    chosen = buildAlternativeReply(scenario, lang, key, slotNum, config, slotNum === 1 ? '' : prior);
  } else {
    chosen = {
      thinking: scenario.thinking,
      content: Array.isArray(scenario.reply) ? scenario.reply.join('\n\n') : String(scenario.reply || ''),
    };
  }

  const speed = pace(config);
  const partial = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
  try {
    await wait((240 + Math.random() * 180) * speed, signal);
    if (config?.effort !== 'none' && chosen.thinking) {
      for (const piece of pieces(chosen.thinking, 4)) {
        partial.reasoning += piece;
        onReasoning?.(piece, partial);
        await wait(16 * speed, signal);
      }
      await wait(190 * speed, signal);
    }
    let inFence = false;
    for (const piece of pieces(chosen.content, 7)) {
      if ((piece.match(/```/g) || []).length % 2) inFence = !inFence;
      partial.content += piece;
      onContent?.(piece, partial);
      await wait((inFence ? 6 : 13) * speed, signal);
    }
  } catch (error) {
    if (error?.name === 'AbortError') throw Object.assign(new DOMException('Aborted', 'AbortError'), { partial });
    throw error;
  }
  const output = Math.max(24, Math.round((partial.content.length + partial.reasoning.length) / 4));
  const usage = { prompt_tokens: isFuse ? 4800 : 3200, completion_tokens: output, cached_tokens: isFuse ? 3100 : 2400 };
  window.Usage?.record?.(config, usage);
  tell({ event: 'done' });
  return { ...partial, finishReason: 'stop', usage };
}

async function complete(config, { messages } = {}) {
  await wait(160);
  const first = textOf(messages?.[0]?.content);
  if (!/^Name this conversation/i.test(first)) return '';
  const question = lastRealUser(messages).split('\n\n')[0];
  return findScenario(question).scenario.title || '';
}

const copy = list => list.map(model => ({ ...model, efforts: model.efforts.slice() }));

// Intercept window.Providers once providers.js initializes it.
let providers = null;
Object.defineProperty(window, 'Providers', {
  configurable: true,
  get: () => providers,
  set: real => {
    providers = {
      ...real,
      models: async (provider, key, extra) => CATALOG[provider] ? copy(CATALOG[provider]) : real.models(provider, key, extra),
      stream,
      complete,
      predict: async () => '',
      account: async () => null,
    };
  },
});

// Intercept DeepSeek balance checks so zero outbound network calls ever fail in the demo.
const API = 'https://api.deepseek.com';
const realFetch = window.fetch.bind(window);
window.fetch = async (input, options = {}) => {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (!url.startsWith(API)) return realFetch(input, options);
  const body = url.slice(API.length).startsWith('/user/balance')
    ? { is_available: true, balance_infos: [{ currency: 'USD', total_balance: '24.80' }] }
    : {};
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const tell = data => {
  if (window.parent !== window) {
    try { window.parent.postMessage({ type: 'openghost-app', ...data }, '*'); } catch {}
  }
};

// UI automation helpers for host website chips & quick-tour triggers.
function switchMode(mode) {
  if (mode !== 'chat' && mode !== 'ghost') return false;
  if (document.documentElement.dataset.workspace === mode) return false;
  const tab = document.querySelector(`.workspace-switch .workspace-tab[data-mode="${mode}"]`);
  if (tab) { tab.click(); return true; }
  return false;
}

function closePeekSidebarOnNarrow() {
  const app = document.querySelector('.app');
  if (innerWidth < 720 && app && (app.classList.contains('is-sidebar-peek') || !app.classList.contains('is-sidebar-collapsed'))) {
    document.querySelector('.sidebar-toggle')?.dispatchEvent(new CustomEvent('sidebar-toggle'));
  }
}

function clickRow(id) {
  const row = document.querySelector(`.chat-row[data-id="${CSS.escape(id)}"]`);
  if (!row) return false;
  row.click();
  closePeekSidebarOnNarrow();
  return true;
}

function ensureNotes(open, openFirst = false) {
  const btn = document.querySelector('.notes-toggle');
  if (!btn || btn.hidden) return;
  const isOpen = Boolean(document.querySelector('.notepad.is-open, .notepad:popover-open, .app.is-notes-open') || btn.getAttribute('aria-expanded') === 'true' || btn.classList.contains('is-open'));
  if (open && !isOpen) btn.click();
  if (!open && isOpen) btn.click();
  if (open && openFirst) {
    setTimeout(() => {
      const card = document.querySelector('.notepad .notepad-card');
      if (card) card.click();
    }, 180);
  }
}

function scrollThreadTop() {
  const snapTop = () => {
    const thread = document.querySelector('.thread');
    if (thread) thread.scrollTop = 0;
  };
  requestAnimationFrame(snapTop);
  setTimeout(snapTop, 140);
  setTimeout(snapTop, 360);
}

function sendPromptText(prompt) {
  const input = document.querySelector('.composer-input');
  const send = document.querySelector('.composer-send');
  if (!input || !send) return;
  input.focus({ preventScroll: true });
  input.value = prompt;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  setTimeout(() => {
    send.removeAttribute('disabled');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
  }, 140);
}

// ---- Live opening choreography: attach Tram 28E photo -> hover -> open note popover -> type caption -> type prompt -> send ----
let introController = null;
let lastLisbonChatId = '';
let cachedTramBlob = null;

function cancelIntro() {
  if (!introController) return;
  introController.abort();
  introController = null;
  for (const el of document.querySelectorAll('.demo-hover, .demo-ring, .demo-press')) {
    el.classList.remove('demo-hover', 'demo-ring', 'demo-press');
  }
}

async function typeInto(el, text, baseMs, signal) {
  el.focus({ preventScroll: true });
  el.value = '';
  el.dispatchEvent(new Event('input', { bubbles: true }));
  for (let i = 0; i < text.length; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const ch = text[i];
    el.value += ch;
    try { el.setSelectionRange(el.value.length, el.value.length); } catch {}
    el.dispatchEvent(new Event('input', { bubbles: true }));
    const pause = ch === '—' || ch === ',' ? baseMs * 2.6 : ch === ' ' ? baseMs * 1.15 : baseMs * (0.72 + Math.random() * 0.56);
    await wait(pause, signal);
  }
}

async function waitForEl(selector, signal, timeoutMs = 2500) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const hit = document.querySelector(selector);
    if (hit) return hit;
    await wait(45, signal);
  }
  return null;
}

// Load same-origin image via <img> -> <canvas>.toBlob() to stay 100% compliant with index.html's strict connect-src CSP.
function loadTramBlob() {
  if (cachedTramBlob) return Promise.resolve(cachedTramBlob);
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 800;
        canvas.height = img.naturalHeight || 597;
        canvas.getContext('2d').drawImage(img, 0, 0);
        canvas.toBlob(blob => {
          if (blob) cachedTramBlob = blob;
          resolve(blob || null);
        }, 'image/jpeg', 0.9);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = 'demo-photos/lisbon.jpg';
  });
}

async function attachTramPhoto(signal) {
  const picker = document.querySelector('.composer-picker');
  if (!picker) return null;
  const blob = await loadTramBlob();
  if (!blob) return null;
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const file = new File([blob], 'alfama-tram-28.jpg', { type: 'image/jpeg', lastModified: Date.now() });
  try {
    const dt = new DataTransfer();
    dt.items.add(file);
    picker.files = dt.files;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
  } catch {
    return null;
  }
  return waitForEl('.attachment', signal, 2500);
}

function attachLisbonNotesToNewChat(lang) {
  const startedAt = performance.now();
  const poll = () => {
    const active = document.querySelector('.chat-row.is-active:not(.is-draft)');
    const id = active?.dataset?.id || '';
    if (id && !id.startsWith('demo-')) {
      lastLisbonChatId = id;
      const seedData = window.DemoScenarios?.seed?.(seedLangOf(lang), Date.now());
      const notePayload = seedData?.notes?.['demo-lisbon'];
      if (notePayload && !store.get(`openghost:notes/${id}`)) {
        store.write(`openghost:notes/${id}`, notePayload);
      }
      return;
    }
    if (performance.now() - startedAt < 4000) setTimeout(poll, 160);
  };
  setTimeout(poll, 220);
}

async function playLisbonIntro() {
  if (bootFailed) return;
  cancelIntro();
  const ctrl = new AbortController();
  introController = ctrl;
  const { signal } = ctrl;
  const isRu = (window.I18n?.lang || activeUiLang()) === 'ru';
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const caption = isRu
    ? 'Хочу поймать этот же свет без толп'
    : 'Catch this same morning light without crowds';
  const prompt = isRu
    ? 'Собери спокойные 3 дня в Лиссабоне — погода, маршрут и бюджет'
    : 'Plan 3 calm days in Lisbon — forecast, route and budget';

  try {
    // Ensure Ghost workspace and a fresh empty composer draft.
    if (switchMode('ghost')) await wait(260, signal);
    ensureNotes(false);
    const activeSaved = document.querySelector('.chat-row.is-active:not(.is-draft)');
    const calOpen = document.querySelector('.is-calendar [aria-pressed="true"]');
    const hasExistingText = (document.querySelector('.composer-input')?.value || '').trim().length > 0;
    const hasExistingFiles = !!document.querySelector('.attachment');
    if (activeSaved || calOpen || hasExistingText || hasExistingFiles) {
      const newBtn = document.querySelector('.sidebar-new-chat');
      newBtn?.dispatchEvent(new CustomEvent('add', { bubbles: true, composed: true, detail: { keyboard: false } }));
      await wait(240, signal);
    }

    await wait(reduced ? 120 : 420, signal);

    // 1. Drop Tram 28E photo into the real Attachments tray.
    const chip = await attachTramPhoto(signal);
    if (chip) {
      await wait(reduced ? 100 : 620, signal);

      // 2. Reveal the hover controls so visitors spot the per-file note button.
      chip.classList.add('demo-hover');
      const noteBtn = chip.querySelector('.attachment-note');
      if (noteBtn) {
        await wait(reduced ? 80 : 420, signal);
        noteBtn.classList.add('demo-ring');
        await wait(reduced ? 60 : 280, signal);
        noteBtn.classList.remove('demo-ring');
        noteBtn.click();

        // 3. Type a short per-photo note inside OpenGhost's native .note-panel popover.
        const noteInput = await waitForEl('.note-panel .note-input', signal, 1400);
        if (noteInput) {
          await wait(reduced ? 60 : 260, signal);
          if (reduced) {
            noteInput.value = caption;
            noteInput.dispatchEvent(new Event('input', { bubbles: true }));
          } else {
            await typeInto(noteInput, caption, 34, signal);
          }
          await wait(reduced ? 120 : 680, signal);
          const doneBtn = document.querySelector('.note-panel .note-done');
          if (doneBtn) {
            doneBtn.classList.add('demo-press');
            await wait(reduced ? 40 : 160, signal);
            doneBtn.classList.remove('demo-press');
            doneBtn.click();
          } else {
            noteInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
          }
        }
      }
      await wait(reduced ? 80 : 300, signal);
      chip.classList.remove('demo-hover');
    }

    // 4. Type the user's message naturally into the composer.
    const input = document.querySelector('.composer-input');
    const send = document.querySelector('.composer-send');
    if (!input || !send) return;
    if (reduced) {
      input.value = prompt;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      await typeInto(input, prompt, 23, signal);
    }

    // 5. Press send -> message enters the thread and Claude Opus 5.5 answers live!
    await wait(reduced ? 80 : 320, signal);
    send.removeAttribute('disabled');
    send.classList.add('demo-press');
    await wait(reduced ? 40 : 140, signal);
    send.classList.remove('demo-press');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
    attachLisbonNotesToNewChat(isRu ? 'ru' : 'en');
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
  } finally {
    if (introController === ctrl) introController = null;
  }
}

window.addEventListener('message', event => {
  const data = event.data;
  if (!data || data.type !== 'openghost-demo') return;

  if (data.playIntro) {
    playLisbonIntro().catch(() => {});
    return;
  }

  if (data.resetDemo) {
    cancelIntro();
    seedWorkspace(activeUiLang(), { force: true });
    location.reload();
    return;
  }

  if (['light', 'dark', 'system'].includes(data.theme)) {
    if (store.get('openghost.theme') !== data.theme) {
      store.set('openghost.theme', data.theme);
      window.Theme?.sync?.();
    }
    return;
  }

  if (LANGS.includes(data.lang)) {
    cancelIntro();
    if (window.I18n?.lang !== data.lang) {
      seedWorkspace(data.lang, { force: false });
      store.set('openghost.lang', data.lang);
      if (window.I18n?.set) window.I18n.set(data.lang);
      location.reload();
    }
    return;
  }

  cancelIntro();

  if (data.openCalendar) {
    const calBtn = document.querySelector('.is-calendar .chats-folder-head, .is-calendar button, .chats-calendar');
    if (calBtn) { calBtn.click(); closePeekSidebarOnNarrow(); }
    tell({ event: 'done' });
    return;
  }

  if (data.openChat) {
    const targetId = (data.openChat === 'demo-lisbon' && lastLisbonChatId) ? lastLisbonChatId : data.openChat;
    if (targetId === 'demo-lisbon' && !document.querySelector('.chat-row[data-id="demo-lisbon"]')) {
      playLisbonIntro().catch(() => {});
      return;
    }
    const modeChanged = data.mode ? switchMode(data.mode) : false;
    setTimeout(() => {
      clickRow(targetId);
      if (typeof data.openNotes === 'boolean') {
        setTimeout(() => ensureNotes(data.openNotes, !!data.openNoteItem), 260);
      }
      if (data.triggerFuse) {
        setTimeout(() => {
          const fuseBtn = document.querySelector('.multi-fuse-btn');
          if (fuseBtn && !fuseBtn.disabled) fuseBtn.click();
          else tell({ event: 'done' });
        }, 340);
      } else if (data.triggerCompare) {
        setTimeout(() => {
          const cmpBtn = document.querySelector('.message-compare, .compare-btn, [data-action="compare"]');
          if (cmpBtn) cmpBtn.click();
          tell({ event: 'done' });
        }, 320);
      } else {
        if (data.scrollTop) scrollThreadTop();
        setTimeout(() => tell({ event: 'done' }), 200);
      }
    }, modeChanged ? 220 : 20);
    return;
  }

  if (typeof data.prompt === 'string') {
    const targetMode = data.multi ? 'chat' : (data.mode || 'ghost');
    const modeChanged = switchMode(targetMode);
    setTimeout(() => {
      ensureNotes(false);
      if (data.multi) {
        // Open the ready-to-stream 3-model Chat thread (already has 3 slots active & no unpicked blocker).
        clickRow('demo-chat-fused');
        setTimeout(() => sendPromptText(data.prompt), 260);
        return;
      }
      if (data.fresh !== false) {
        const newBtn = document.querySelector('.sidebar-new-chat');
        newBtn?.dispatchEvent(new CustomEvent('add', { bubbles: true, composed: true, detail: { keyboard: false } }));
      }
      setTimeout(() => sendPromptText(data.prompt), 220);
    }, modeChanged ? 240 : 20);
  }
});

// ---- Safari / iPadOS interaction fallbacks (active after DOM ready) ----
document.addEventListener('DOMContentLoaded', () => {
  window.Theme?.onChange?.(theme => tell({ theme }));

  // Any real visitor click/tap or keystroke immediately stops the auto-playing intro animation.
  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, e => { if (e.isTrusted) cancelIntro(); }, { capture: true, passive: true });
  }

  // Warm the tram photo cache via <img> (CSP-safe) so the intro drops it into the composer with zero lag.
  setTimeout(() => { loadTramBlob(); }, 180);

  // Passive touchstart avoids iPadOS Safari iframe touch-routing & popover light-dismiss dead-zones.
  document.addEventListener('touchstart', () => {}, { passive: true });

  // Safari does not support <dialog closedby="any"> backdrop clicks.
  document.addEventListener('click', event => {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement) || !dialog.open) return;
    if (dialog.getAttribute('closedby') !== 'any') return;
    if (window.Theme?.moving) return;
    const rect = dialog.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) {
      try { dialog.close(); } catch {}
    }
  });

  // Safari < 26.2 lacks CSS field-sizing: content on textareas.
  if (typeof CSS === 'undefined' || !CSS.supports?.('field-sizing: content')) {
    const input = document.querySelector('.composer-input');
    if (input) {
      input.setAttribute('rows', '1');
      const syncHeight = () => {
        input.style.height = 'auto';
        const max = Math.min(200, Math.round(window.innerHeight * 0.34));
        input.style.height = `${Math.min(max, Math.max(24, input.scrollHeight))}px`;
      };
      input.addEventListener('input', syncHeight);
      syncHeight();
      // Catch programmatic clears after sending a message.
      new MutationObserver(syncHeight).observe(input, { attributes: true, attributeFilter: ['style', 'class'] });
    }
  }

  // Safari < 26 lacks CSS Anchor Positioning (position-area) for .effort-panel, .dock, and .note-panel.
  if (typeof CSS === 'undefined' || !CSS.supports?.('position-area: top')) {
    document.documentElement.classList.add('demo-no-anchor');
    const anchorFor = el => {
      if (el.classList.contains('effort-panel')) return document.querySelector('.composer-effort, effort-button');
      if (el.classList.contains('dock')) return document.querySelector('.composer-add, .add-menu-trigger');
      if (el.classList.contains('note-panel')) return document.querySelector('.attachment.is-editing, .attachment, .composer-attachments, .composer');
      return null;
    };
    const placePopover = el => {
      const anchor = anchorFor(el);
      if (!anchor) return;
      const a = anchor.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const w = box.width || 240;
      const h = box.height || 130;
      const pad = 10;
      const rawLeft = el.classList.contains('note-panel') ? a.left : (a.left + a.width / 2 - w / 2);
      const left = Math.min(Math.max(pad, rawLeft), window.innerWidth - w - pad);
      const top = Math.max(pad, a.top - h - 10);
      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    };
    document.addEventListener('toggle', event => {
      const el = event.target;
      if (!(el instanceof HTMLElement) || event.newState !== 'open') return;
      if (el.matches('.effort-panel, .dock, .note-panel')) requestAnimationFrame(() => placePopover(el));
    }, true);
    window.addEventListener('resize', () => {
      for (const el of document.querySelectorAll('.effort-panel:popover-open, .dock:popover-open, .note-panel:popover-open')) {
        placePopover(el);
      }
    }, { passive: true });
  }
});

// Initial view setup: fold sidebar ONLY if not already collapsed on narrow frames.
// Starts on a clean empty Ghost draft so the host website triggers the live Lisbon photo + note + typing intro
// as soon as the visitor scrolls the demo into view (if opened standalone, starts automatically).
window.addEventListener('load', () => {
  const app = document.querySelector('.app');
  if (innerWidth < 720 && app && !app.classList.contains('is-sidebar-collapsed')) {
    document.querySelector('.sidebar-toggle')?.dispatchEvent(new CustomEvent('sidebar-toggle'));
  }

  tell({ ready: true, ok: !bootFailed, theme: window.Theme?.current, lang: window.I18n?.lang });
  if (window.parent === window && !bootFailed) {
    setTimeout(() => playLisbonIntro().catch(() => {}), 550);
  }
});
})();

// Never let the embedded iframe steal page scroll while a visitor reads the website above it.
if (window.top !== window) {
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.hasAttribute('autofocus')) node.removeAttribute('autofocus');
        for (const inner of node.querySelectorAll?.('[autofocus]') || []) inner.removeAttribute('autofocus');
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  const nativeFocus = HTMLElement.prototype.focus;
  let touched = false;
  for (const type of ['pointerdown', 'keydown']) {
    addEventListener(type, e => { if (e.isTrusted) touched = true; }, { capture: true });
  }
  HTMLElement.prototype.focus = function (options) {
    return nativeFocus.call(this, touched ? options : { ...(options || {}), preventScroll: true });
  };
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('.composer-input')?.removeAttribute('autofocus');
  });
}
