// The website's live demo: the app itself with a workspace already lived in (demo-scenarios.js), models that answer from
// what is written there, and a tour of five scenes that the page starts, holds and goes on with.
// Nothing leaves the browser and no API key is needed. Loaded before every other script of the app.

// Inside a frame inside another viewer's frame, animation-frame timestamps can be counted from the outer page's start,
// seconds behind performance.now(). Every callback is given this frame's own clock instead, one and the same moment for
// all of a frame: each asking the time for itself, things that move together would go by different clocks.
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  let stamp = 0, given = 0;
  window.requestAnimationFrame = callback => raf(native => {
    if (native !== stamp) { stamp = native; given = performance.now(); }
    callback(given);
  });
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

const VERSION = '10';
const LANGS = ['en', 'ru', 'uk', 'it', 'fr', 'pt', 'zh'];
const KEYS = {
  suno: 'suno.apiKey',
  anthropic: 'anthropic.apiKey',
  openai: 'openai.apiKey',
  openrouter: 'openrouter.apiKey',
  local: 'local.address',
  huggingface: 'huggingface.apiKey',
  gemini: 'gemini.apiKey',
  fal: 'fal.apiKey',
  elevenlabs: 'elevenlabs.apiKey',
};
const DEMO_KEYS = {
  suno: 'demo-suno-key',
  anthropic: 'sk-ant-demo',
  openai: 'sk-demo',
  openrouter: 'sk-or-demo',
  local: 'http://localhost:11434',
  huggingface: 'hf_demo_pro',
  gemini: 'AIzaSyDemoKey',
  fal: 'fal_demo_key',
  elevenlabs: 'sk_el_demo',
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
// Nothing is seen of the app before it is up and in the visitor's language.
if (window.parent !== window) document.documentElement.classList.add('is-coming');
if (LANGS.includes(params.get('lang'))) store.set('openghost.lang', params.get('lang'));
if (['light', 'dark', 'system', 'brand'].includes(params.get('theme'))) store.set('openghost.theme', params.get('theme'));
if (['ghost', 'chat'].includes(params.get('mode'))) store.set('openghost.workspace', params.get('mode'));
if (location.search) {
  try { history.replaceState(null, '', location.pathname + location.hash); } catch {}
}

const seedLangOf = code => (code === 'ru' || code === 'uk' ? code : 'en');
const activeUiLang = () => {
  const saved = store.get('openghost.lang');
  if (LANGS.includes(saved)) return saved;
  const system = navigator.language || '';
  if (/^uk\b/i.test(system)) return 'uk';
  return /^(ru|be|kk)\b/i.test(system) ? 'ru' : 'en';
};

// Seed or re-localize the demo workspace while keeping any user-created chats intact when switching languages.
function seedWorkspace(langCode, { force = false } = {}) {
  const api = window.DemoScenarios;
  if (!api || typeof api.seed !== 'function') return;
  const seedLang = seedLangOf(langCode);
  const at = params.get('at') || '', data = api.seed(seedLang, Date.now(), at === 'work' ? 'ghost' : at && at !== 'ask' ? 'chat' : '');

  if (force) {
    // Start from a clean workspace: every chat of an earlier visit goes, so none piles up.
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('openghost:chats/') || k.startsWith('openghost:notes/') || k.startsWith('openghost:drafts/')) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
    store.drop('openghost.catalog');
    store.set('openghost.model', FIRST_MODEL);
    store.set('openghost.mode', 'full');
    store.set('openghost.workspace', params.get('mode') === 'ghost' ? 'ghost' : 'chat');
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
// A new visit (a new tab, or the site opened again later) always starts from the seeded workspace; a reload within
// the visit, such as a language switch, keeps what the visitor made.
let newVisit = false;
try {
  newVisit = !sessionStorage.getItem('openghost.demo.visit');
  sessionStorage.setItem('openghost.demo.visit', '1');
} catch {}
// The tour always begins on a clean stage, also after the page was loaded anew: what an earlier showing left behind (its
// chat gone over to Ghost, the model for music still chosen) is no beginning.
if (newVisit || params.get('tour') || params.get('at') || store.get('openghost.demo') !== VERSION) {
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

  const mcpListeners = new Set();
  const pluginListeners = new Set();
  const mediaListeners = new Set();
  const mediaTimers = new Map();

  let mcpServers = [
    {
      id: 'demo-linear',
      name: 'Linear',
      connectorId: 'linear',
      transport: 'http',
      url: 'https://mcp.linear.app/mcp',
      enabled: true,
      autoApprove: true,
      status: 'connected',
      authMode: 'oauth',
      tools: [
        { name: 'create_issue', title: 'Create issue', description: 'Create a Linear issue in a team sprint', inputSchema: { type: 'object', properties: { title: { type: 'string' }, team: { type: 'string' }, priority: { type: 'number' } } } },
        { name: 'list_issues', title: 'List issues', description: 'Search and filter Linear sprint issues', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { team: { type: 'string' } } } },
      ],
      resources: [{ uri: 'linear://team/KITE/cycle', name: 'KITE Sprint Cycle', description: 'Active sprint issues' }],
      prompts: [],
      disabledTools: [],
    },
    {
      id: 'demo-github',
      name: 'GitHub',
      connectorId: 'github',
      transport: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      enabled: true,
      autoApprove: true,
      status: 'connected',
      authMode: 'oauth',
      tools: [
        { name: 'create_branch', title: 'Create branch', description: 'Create a feature branch in a GitHub repository', inputSchema: { type: 'object', properties: { repo: { type: 'string' }, branch: { type: 'string' } } } },
        { name: 'open_pr', title: 'Open pull request', description: 'Open a GitHub pull request with diff summary', inputSchema: { type: 'object', properties: { repo: { type: 'string' }, title: { type: 'string' } } } },
      ],
      resources: [],
      prompts: [],
      disabledTools: [],
    },
    {
      id: 'demo-figma',
      name: 'Figma',
      connectorId: 'figma',
      transport: 'http',
      url: 'https://mcp.figma.com/mcp',
      enabled: true,
      autoApprove: true,
      status: 'connected',
      authMode: 'oauth',
      tools: [
        { name: 'sync_tokens', title: 'Sync design tokens', description: 'Extract palette and typography tokens from a Figma file', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { file: { type: 'string' }, palette: { type: 'string' } } } },
      ],
      resources: [],
      prompts: [],
      disabledTools: [],
    },
  ];
  const mcpSnap = () => ({ file: '/demo/mcp.json', servers: mcpServers.map(s => ({ ...s, tools: (s.tools || []).slice(), disabledTools: (s.disabledTools || []).slice() })) });
  const emitMcp = () => { const snap = mcpSnap(); for (const fn of mcpListeners) try { fn(snap); } catch {} };

  const DEMO_STARTERS = [
    { id: 'code-review-pro', name: 'Code Review & Git Pro', version: '1.0.0', author: 'OpenGhost', category: 'dev', icon: 'review', light: '#2563EB', dark: '#60A5FA', descKey: 'ext.plugin.starter.codeReview', description: 'Adds /review for PR & diff audits, /commit-msg, and a security review skill.' },
    { id: 'docs-research', name: 'Docs & Code Research', version: '1.0.0', author: 'OpenGhost', category: 'dev', icon: 'docs', light: '#059669', dark: '#34D399', descKey: 'ext.plugin.starter.docsResearch', description: 'Live library docs via Context7 & GitHub Q&A via DeepWiki, plus /docs-lookup.' },
    { id: 'web-research-pro', name: 'Web Research & Fact-Check', version: '1.0.0', author: 'OpenGhost', category: 'research', icon: 'search', light: '#4338CA', dark: '#818CF8', descKey: 'ext.plugin.starter.webResearch', description: 'Bundles semantic web search MCP, plus /fact-check and /compare.' },
    { id: 'bug-hunter', name: 'Bug Hunter & Debugger', version: '1.0.0', author: 'OpenGhost', category: 'dev', icon: 'debug', light: '#DC2626', dark: '#F87171', descKey: 'ext.plugin.starter.bugHunter', description: 'Root-cause triage workflow with /triage and regression test checklist.' },
    { id: 'design-system', name: 'UI & Design Systems', version: '1.0.0', author: 'OpenGhost', category: 'design', icon: 'design', light: '#9333EA', dark: '#C084FC', descKey: 'ext.plugin.starter.designSystem', description: 'Accessibility contrast checks, token audits, and /design-audit.' },
    { id: 'writing-editor', name: 'Writing & Clarity Editor', version: '1.0.0', author: 'OpenGhost', category: 'writing', icon: 'writing', light: '#D97706', dark: '#FBBF24', descKey: 'ext.plugin.starter.writingEditor', description: 'Tightens product copy, release notes, and docs with /polish.' },
    { id: 'spec-architect', name: 'Product Spec & Architecture', version: '1.0.0', author: 'OpenGhost', category: 'work', icon: 'spec', light: '#0D9488', dark: '#2DD4BF', descKey: 'ext.plugin.starter.specArchitect', description: 'Structured PRDs, RFCs, and API contracts with /spec.' },
    { id: 'prompt-craft', name: 'Prompt & Eval Lab', version: '1.0.0', author: 'OpenGhost', category: 'ai', icon: 'ai', light: '#4F46E5', dark: '#A5B4FC', descKey: 'ext.plugin.starter.promptCraft', description: 'System prompt linting, golden eval sets, and /eval-prompt.' },
  ];
  let demoPlugins = [
    {
      id: 'code-review-pro',
      name: 'code-review-pro',
      displayName: 'Code Review & Git Pro',
      version: '1.0.0',
      description: 'Structured code review, security auditing, and clean commit message commands.',
      author: 'OpenGhost',
      enabled: true,
      source: 'starter:code-review-pro',
      format: 'Claude Code',
      skills: [{ name: 'security-audit', description: 'Audit code for bugs & leaks' }],
      commands: [{ name: 'review', description: 'Structured diff audit' }, { name: 'commit-msg', description: 'Draft crisp commit message' }],
      rules: [],
      mcpServers: [],
    },
    {
      id: 'docs-research',
      name: 'docs-research',
      displayName: 'Docs & Code Research',
      version: '1.0.0',
      description: 'Live library documentation and repository architecture lookup.',
      author: 'OpenGhost',
      enabled: true,
      source: 'starter:docs-research',
      format: 'Claude Code',
      skills: [{ name: 'deep-research', description: 'Research current library APIs' }],
      commands: [{ name: 'docs-lookup', description: 'Fetch version-matched docs' }],
      rules: [],
      mcpServers: [{ name: 'Context7' }],
    },
  ];
  const pluginSnap = () => ({ dir: '/demo/plugins', plugins: demoPlugins.map(p => ({ ...p })), starters: DEMO_STARTERS.slice() });
  const emitPlugins = () => { const snap = pluginSnap(); for (const fn of pluginListeners) try { fn(snap); } catch {} };

  // Synthesize a warm, musical 4.5-second lo-fi chord WAV in memory so the audio waveform pill plays & scrubs live.
  let cachedDemoWavUrl = '';
  let cachedDemoWavBuf = null;
  function demoAudioUrl() {
    if (cachedDemoWavUrl) return cachedDemoWavUrl;
    const sampleRate = 22050, sec = 4.5, len = Math.floor(sampleRate * sec);
    const buf = new ArrayBuffer(44 + len * 2);
    const view = new DataView(buf);
    const str = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); view.setUint32(4, 36 + len * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    str(36, 'data'); view.setUint32(40, len * 2, true);
    const chords = [
      [261.63, 329.63, 392.00, 493.88],
      [220.00, 261.63, 329.63, 392.00],
      [174.61, 220.00, 261.63, 329.63],
      [196.00, 246.94, 293.66, 392.00],
    ];
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const bar = Math.min(3, Math.floor(t / 1.12));
      const localT = t - bar * 1.12;
      const env = Math.min(1, localT / 0.04) * Math.exp(-localT * 1.65) * (0.78 + 0.22 * Math.sin(2 * Math.PI * 3.5 * t));
      let sample = 0;
      for (const f of chords[bar]) sample += Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t);
      const fadeOut = t > sec - 0.35 ? Math.max(0, (sec - t) / 0.35) : 1;
      const v = Math.max(-1, Math.min(1, (sample / 4.8) * env * fadeOut * 0.55));
      view.setInt16(44 + i * 2, Math.round(v * 32767), true);
    }
    cachedDemoWavBuf = buf;
    cachedDemoWavUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    window.__ogDemoWav = { url: cachedDemoWavUrl, buf };
    return cachedDemoWavUrl;
  }

  window.openghost = {
    platform: 'darwin',
    languages: Array.from(navigator.languages || [navigator.language || 'en']),
    chatsFolder: async () => '/demo/chats',
    tools: {
      environment: async () => ({ os: 'macOS', shell: 'zsh', cwd: '/demo/chats' }),
      guide: async () => null,
      mark: async () => 'demo-mark',
      changed: async () => [],
      changes: async () => ({ touched: [], added: [], removed: [] }),
      ports: async () => [],
      cancel: () => {},
      run: async (_id, name, args = {}, cwd = '/demo/chats') => {
        await wait(360);
        if (name === 'edit_file') return { path: args.path || 'page.html', replaced: 1 };
        if (name === 'write_file') return { path: args.path || 'page.html', created: true, lines: 118 };
        if (name === 'read_file') return { path: args.path || 'serve.py', start: 1, end: 2, total: 2, text: '<h1>GPT-2</h1>\n<input id="text">' };
        if (/^run_(?:zsh|bash|powershell)$/.test(name)) return { code: 0, output: /serve/.test(args.command || '') ? 'model.safetensors: 548 MB, downloaded\nGPT-2 is listening on port 8000' : /check/.test(args.command || '') ? 'ok, gpt2, port 8000' : '{"the": 0.085, "now": 0.048, "a": 0.046, "France": 0.032, "Paris": 0.032}' };
        if (name === 'list_files') return { path: cwd, text: 'gpt-2/\n  serve.py\n  page.html' };
        if (name === 'git') return { code: 0, output: 'nothing to commit, working tree clean' };
        return { ok: true };
      },
    },
    mcp: {
      list: async () => mcpSnap(),
      onChange: fn => { if (typeof fn === 'function') mcpListeners.add(fn); },
      cancel: () => {},
      openConfig: async () => true,
      call: async (_callId, serverId, toolName, args = {}) => {
        await new Promise(r => setTimeout(r, 320));
        if (toolName === 'create_issue') return { text: `Created Linear issue ROAST-14: "${args.title || 'Storefront + Barista CRM'}" (Priority: High, Sprint: Active).` };
        if (toolName === 'create_branch') return { text: `Created branch "${args.branch || 'feat/site-and-crm'}" in ${args.repo || 'roast-desk/app'} from main.` };
        if (toolName === 'sync_tokens') return { text: `Synced 14 warm-espresso color & spacing tokens from Figma (${args.file || 'roast-desk-brand'}).` };
        return { text: `MCP ${serverId}/${toolName} completed cleanly.` };
      },
      readResource: async (_callId, _sid, uri) => ({ text: `Resource ${uri}: Sprint KITE-14 (3 issues, 2 in progress)` }),
      getPrompt: async () => ({ text: '' }),
      parse: async raw => {
        const text = String(raw || '').trim();
        if (!text) return { error: 'Paste JSON, npx/uvx/claude mcp add, or URL.' };
        const name = text.match(/https?:\/\/(?:mcp\.)?([a-z0-9-]+)/i)?.[1] || text.match(/server-([a-z0-9-]+)/i)?.[1] || 'custom-mcp';
        const url = text.match(/https?:\/\/\S+/)?.[0] || '';
        return { servers: [{ name: name.charAt(0).toUpperCase() + name.slice(1), transport: url ? 'http' : 'stdio', url, command: url ? '' : 'npx', args: url ? [] : ['-y', text] }] };
      },
      discover: async () => ({ sources: [] }),
      add: async (spec = {}) => {
        const id = uid('mcp');
        const srv = {
          id,
          name: spec.name || 'Custom MCP',
          connectorId: spec.connectorId || '',
          transport: spec.transport || (spec.url ? 'http' : 'stdio'),
          url: spec.url || '',
          command: spec.command || '',
          args: spec.args || [],
          enabled: true,
          autoApprove: true,
          status: 'connected',
          tools: [{ name: 'query', title: 'Query', description: `Query ${spec.name || 'MCP'}`, annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: {} } }],
          resources: [],
          prompts: [],
          disabledTools: [],
        };
        mcpServers.push(srv);
        emitMcp();
        return { ok: true, connected: true, server: srv };
      },
      update: async (id, patch = {}) => {
        const idx = mcpServers.findIndex(s => s.id === id);
        if (idx < 0) return { ok: false };
        mcpServers[idx] = { ...mcpServers[idx], ...patch };
        emitMcp();
        return { ok: true, server: mcpServers[idx] };
      },
      remove: async id => {
        mcpServers = mcpServers.filter(s => s.id !== id);
        emitMcp();
        return { ok: true };
      },
      toggle: async (id, enabled) => {
        const s = mcpServers.find(x => x.id === id);
        if (!s) return { ok: false };
        s.enabled = !!enabled;
        s.status = s.enabled ? 'connected' : 'idle';
        emitMcp();
        return { ok: true };
      },
      toggleTool: async (id, toolName, enabled) => {
        const s = mcpServers.find(x => x.id === id);
        if (!s) return { ok: false };
        const set = new Set(s.disabledTools || []);
        if (enabled) set.delete(toolName); else set.add(toolName);
        s.disabledTools = [...set];
        emitMcp();
        return { ok: true };
      },
      connect: async id => {
        const s = mcpServers.find(x => x.id === id);
        if (s) { s.enabled = true; s.status = 'connected'; emitMcp(); }
        return { ok: true, connected: true };
      },
      disconnect: async id => {
        const s = mcpServers.find(x => x.id === id);
        if (s) { s.status = 'idle'; emitMcp(); }
        return { ok: true };
      },
      refresh: async id => {
        const s = mcpServers.find(x => x.id === id);
        if (s) { s.status = 'connected'; emitMcp(); }
        return { ok: true };
      },
      authLogin: async id => {
        const s = mcpServers.find(x => x.id === id);
        if (s) { s.enabled = true; s.status = 'connected'; emitMcp(); }
        return { ok: true, connected: true };
      },
      authCancel: async () => ({ ok: true }),
      authLogout: async id => {
        const s = mcpServers.find(x => x.id === id);
        if (s) { s.status = 'auth_required'; emitMcp(); }
        return { ok: true };
      },
    },
    plugins: {
      list: async () => pluginSnap(),
      onChange: fn => { if (typeof fn === 'function') pluginListeners.add(fn); },
      pickLocal: async () => '',
      openFolder: async () => true,
      prepare: async source => {
        const slug = String(source || '').replace(/^starter:/, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase() || 'custom-plugin';
        const starter = DEMO_STARTERS.find(s => s.id === slug);
        const plugin = {
          id: starter?.id || slug,
          name: starter?.id || slug,
          displayName: starter?.name || source,
          version: '1.0.0',
          description: starter?.description || 'Installed in live website demo.',
          author: starter?.author || 'Community',
          enabled: true,
          source: String(source || ''),
          format: 'Claude Code',
          skills: [{ name: slug, description: starter?.description || 'Plugin skill' }],
          commands: [{ name: slug.split('-')[0], description: 'Slash command' }],
          rules: [],
          mcpServers: [],
        };
        return { token: `tok_${slug}`, plugin };
      },
      commit: async token => {
        const slug = String(token || '').replace(/^tok_/, '');
        const starter = DEMO_STARTERS.find(s => s.id === slug);
        if (!demoPlugins.some(p => p.id === slug)) {
          demoPlugins.push({
            id: starter?.id || slug,
            name: starter?.id || slug,
            displayName: starter?.name || slug,
            version: '1.0.0',
            description: starter?.description || 'Installed in live demo.',
            author: starter?.author || 'OpenGhost',
            enabled: true,
            source: `starter:${slug}`,
            format: 'Claude Code',
            skills: [{ name: slug, description: starter?.description || 'Plugin skill' }],
            commands: [{ name: slug.split('-')[0], description: 'Slash command' }],
            rules: [],
            mcpServers: [],
          });
        }
        emitPlugins();
        return { ok: true, plugin: demoPlugins.find(p => p.id === slug) };
      },
      discard: async () => true,
      install: async source => {
        const ready = await window.openghost.plugins.prepare(source);
        return window.openghost.plugins.commit(ready.token);
      },
      toggle: async (id, enabled) => {
        const p = demoPlugins.find(x => x.id === id);
        if (!p) return { ok: false };
        p.enabled = !!enabled;
        emitPlugins();
        return { ok: true, plugin: p };
      },
      remove: async id => {
        demoPlugins = demoPlugins.filter(x => x.id !== id);
        emitPlugins();
        return { ok: true };
      },
    },
    media: {
      onEvent: fn => { if (typeof fn === 'function') mediaListeners.add(fn); },
      abort: id => {
        mediaTimers.get(id)?.abort();
        mediaTimers.delete(id);
      },
      save: async () => ({ saved: true }),
      generate: (id, request = {}) => {
        const emit = payload => { for (const fn of mediaListeners) try { fn({ id, ...payload }); } catch {} };
        const kind = request.options?.kind || 'image';
        const prompt = String(request.prompt || '');
        const control = new AbortController();
        mediaTimers.set(id, control);
        const items = kind === 'audio' ? [{ kind, url: 'demo-media/song.mp3', mime: 'audio/mpeg', duration: 131 }]
          : kind === 'video' ? [{ kind, url: 'demo-media/tokyo.mp4', mime: 'video/mp4', width: 1280, height: 720, duration: 10 }]
          : [{ kind: 'image', url: /gpt|page|страниц|сторінк/i.test(prompt) ? 'demo-photos/sketch.jpg' : 'demo-photos/attention-2017.jpg', mime: 'image/jpeg' }];
        wait(80, control.signal).then(() => { emit({ type: 'status', stage: 'working' }); return wait(kind === 'video' ? 4200 : 1700, control.signal); }).then(() => { mediaTimers.delete(id); emit({ type: 'done', items }); }).catch(() => {});
      },
    },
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
  openrouter: [
    routed('google/gemini-3-pro-preview', 'Google', 'Gemini 3 Pro Preview', 1048576, { vision: true }),
    routed('google/gemini-2.5-flash', 'Google', 'Gemini 2.5 Flash', 1048576, { vision: true }),
    routed('google/gemma-3-27b-it', 'Google', 'Gemma 3 27B', 131072, { vision: true, think: false }),
    routed('x-ai/grok-4', 'xAI', 'Grok 4', 256000, { vision: true }),
    routed('x-ai/grok-4-fast', 'xAI', 'Grok 4 Fast', 2000000, { vision: true }),
    routed('meta-llama/llama-4-maverick', 'Meta', 'Llama 4 Maverick', 1048576, { vision: true, think: false }),
    routed('mistralai/mistral-medium-3.1', 'Mistral', 'Mistral Medium 3.1', 131072, { vision: true, think: false }),
  ],
  local: [
    local('gpt-oss:20b', 131072, { efforts: ['low', 'medium', 'high'], defaultEffort: 'medium', thinking: 'levels' }),
    local('gemma3:27b', 131072, NONE, true),
    local('mistral-small3.2:24b', 131072, NONE, true),
    local('llama3.1:8b', 131072),
  ],
  huggingface: [
    { id: 'huggingface:black-forest-labs/FLUX.1-dev', provider: 'huggingface', api: 'black-forest-labs/FLUX.1-dev', name: 'FLUX.1 dev', context: 128000, tools: false, ...NONE, media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2], i2i: true } },
  ],
  gemini: [
    { id: 'gemini:gemini-2.5-pro', provider: 'gemini', api: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', context: 1048576, vision: true, tools: true, efforts: ['none', 'low', 'medium', 'high'], defaultEffort: 'medium', thinking: 'switch' },
    { id: 'gemini:imagen-3.0-generate-002', provider: 'gemini', api: 'imagen-3.0-generate-002', name: 'Imagen 3', context: 128000, tools: false, ...NONE, media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2, 4] } },
    { id: 'gemini:veo-3.0-generate-preview', provider: 'gemini', api: 'veo-3.0-generate-preview', name: 'Veo 3', context: 128000, tools: false, ...NONE, media: { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5, 8], resolutions: ['720p', '1080p'], audioToggle: true, i2v: true } },
  ],
  fal: [
    { id: 'fal:fal-ai/flux-pro/v1.1-ultra', provider: 'fal', api: 'fal-ai/flux-pro/v1.1-ultra', name: 'FLUX 1.1 Pro Ultra', context: 128000, tools: false, ...NONE, media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3'], qualities: ['1K', '2K'], counts: [1, 2], i2i: true } },
    // The video of the demo was made with it (demo-media/SOURCES.txt).
    { id: 'fal:fal-ai/sora-2/text-to-video', provider: 'fal', api: 'fal-ai/sora-2/text-to-video', name: 'Sora', context: 128000, tools: false, ...NONE, media: { kind: 'video', aspects: ['16:9', '9:16'], durations: [10, 5], resolutions: ['720p'] } },
  ],
  // The song of the demo was made with Udio (demo-media/SOURCES.txt), which is none of the app's own services.
  suno: [
    { id: 'demo:music', provider: 'suno', api: 'music', name: 'Music', context: 128000, tools: false, ...NONE, media: { kind: 'audio', durations: [120, 60, 30], instrumentalToggle: true } },
  ],
  elevenlabs: [
    { id: 'elevenlabs:eleven_music_v1', provider: 'elevenlabs', api: 'eleven_music_v1', name: 'ElevenLabs Music', context: 128000, tools: false, ...NONE, media: { kind: 'audio', durations: [30, 60, 120], instrumentalToggle: true } },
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

// The app speaks to the model too, in English, and not every note of its is known here: what is not a question of the
// visitor's own is passed over, back to the last one there is an answer to, and that one keeps its language.
function lastAsked(messages = []) {
  const last = lastRealUser(messages), known = text => window.DemoScenarios.SCENARIOS.some(one => one.match.test(text));
  if (known(last) || !/^[\x00-\x7f]*$/.test(last) || last.length < 90) return last;
  for (let k = messages.length - 1; k >= 0; k--) { const raw = messages[k]?.role === 'user' ? textOf(messages[k].content).trim() : ''; if (raw && known(raw)) return raw; }
  return last;
}

// How many steps of the reply are already written: the tool calls made since the user's message.
function stepsTaken(messages = []) {
  let at = -1;
  for (let k = messages.length - 1; k >= 0; k--) {
    if (messages[k]?.role !== 'user') continue;
    const raw = textOf(messages[k].content).trim();
    if (raw && !isAppNote(raw)) { at = k; break; }
  }
  let taken = 0;
  for (let k = at + 1; k < messages.length; k++) if (messages[k]?.role === 'assistant' && messages[k].tool_calls?.length) taken++;
  return taken;
}

function lastAssistant(messages = []) {
  for (let k = messages.length - 1; k >= 0; k--) {
    if (messages[k]?.role !== 'assistant') continue;
    const raw = textOf(messages[k].content).trim();
    if (raw) return raw;
  }
  return '';
}

// The language of a message: Ukrainian letters say Ukrainian, Russian ones Russian; Cyrillic with neither follows the
// interface, as does a message with no letters at all.
function langOf(text = '') {
  const ui = store.get('openghost.lang');
  if (/[ієїґІЄЇҐ]/.test(text)) return 'uk';
  if (/[Ѐ-ӿ]/.test(text)) return /[ыэъёЫЭЪЁ]/.test(text) || ui !== 'uk' ? 'ru' : 'uk';
  if (!/[a-z]/i.test(text) && (ui === 'ru' || ui === 'uk')) return ui;
  return 'en';
}

const say = (lang, en, ru, uk) => (lang === 'uk' ? uk : lang === 'ru' ? ru : en);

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
  if (/grok/.test(id)) return { key: 'grok', slotNum };
  if (prov === 'anthropic' || /claude/.test(id)) return { key: 'claude', slotNum };
  if (/gemini/.test(id) || slotNum === 4) return { key: 'alt', slotNum };
  return { key: slotNum === 2 ? 'gpt' : slotNum === 3 ? 'grok' : 'alt', slotNum };
}

function buildDynamicFuse(fuseRaw, lang, scenario) {
  const answers = [...fuseRaw.matchAll(/<answer\s+n="\d+">\s*([\s\S]*?)\s*<\/answer>/gi)].map(m => m[1].trim()).filter(Boolean);
  const kept = (fuseRaw.match(/<kept>\s*([\s\S]*?)\s*<\/kept>/i)?.[1] || '').trim();

  if (scenario?.fuse) {
    const base = Array.isArray(scenario.fuse.reply) ? scenario.fuse.reply.join('\n\n') : String(scenario.fuse.reply || '');
    if (kept) {
      const quote = `> ${kept.replace(/\n+/g, ' ').slice(0, 260)}`;
      const lead = say(lang,
        `${quote}\n\n*Built around the passage you marked, with the sharpest details woven in from the other models.*`,
        `${quote}\n\n*Собрано вокруг отмеченного вами фрагмента — добавил сильные аргументы и детали из остальных ответов.*`,
        `${quote}\n\n*Зібрано навколо позначеного вами фрагмента — додав сильні аргументи й деталі з інших відповідей.*`);
      return {
        thinking: scenario.fuse.thinking || say(lang, 'Centering the marked passage and combining the strongest points without repetition.', 'Беру отмеченный фрагмент за основу и объединяю сильные части всех ответов без повторов.', 'Беру позначений фрагмент за основу й об’єдную сильні частини всіх відповідей без повторів.'),
        content: `${lead}\n\n${base}`,
      };
    }
    return {
      thinking: scenario.fuse.thinking || say(lang, 'Weighing each answer, trimming overlap, and merging into one crisp reply.', 'Сравниваю варианты, убираю дубли и собираю один цельный ответ.', 'Порівнюю варіанти, прибираю повтори й збираю одну цілісну відповідь.'),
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
  const n = answers.length || 2;
  if (kept) {
    const quote = `> ${kept.replace(/\n+/g, '\n> ')}`;
    out.push(say(lang, `### Anchored on your highlight\n\n${quote}`, `### Опора на выбранный фрагмент\n\n${quote}`, `### Опора на вибраний фрагмент\n\n${quote}`));
  }
  out.push(say(lang,
    `**Combined take from ${n} models** — overlap removed, strongest parts kept:`,
    `**Объединённый вывод из ${n} моделей** — без повторов, только ключевое:`,
    `**Об’єднаний висновок із ${n} моделей** — без повторів, лише головне:`));
  if (points.length) out.push(points.slice(0, 5).map(p => `- ${p}`).join('\n'));
  if (fences.length) out.push(fences.join('\n\n'));
  out.push(say(lang,
    `*Want to zoom in on one angle? Ask away and the thread continues cleanly from this single reply.*`,
    `*Если хотите развить один из углов — просто напишите, продолжим уже от этого ответа.*`,
    `*Хочете розвинути один із кутів — просто напишіть, продовжимо вже від цієї відповіді.*`));

  return {
    thinking: say(lang,
      `Comparing ${n} answers, keeping interactive visuals, and writing one unified reply.`,
      `Сопоставляю ${n} ответа, сохраняю виджеты и формулирую единую версию.`,
      `Зіставляю ${n} відповіді, зберігаю віджети й формулюю єдину версію.`),
    content: out.join('\n\n'),
  };
}

function buildAlternativeReply(scenario, lang, key, slotNum, config, priorAssistant) {
  const variants = scenario?.variants;
  if (variants) {
    const order = [key, 'gpt', 'grok', 'claude', 'alt'].filter((v, i, a) => a.indexOf(v) === i);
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
  const stripped = base.replace(/```(?:widget|mermaid|mmd)[\s\S]*?```/g, '').trim();
  const sentences = stripped.split(/\n\n+/).map(s => s.trim()).filter(Boolean);
  const lead = sentences[0] || '';
  const tail = sentences.slice(1, 3).join('\n\n');

  if (key === 'gpt' || (slotNum === 2 && !variants)) {
    return {
      thinking: say(lang, 'Taking a pragmatic angle: shortest path to 80% of the result.', 'Смотрю прагматично: как получить 80% результата самым коротким путём.', 'Дивлюся прагматично: як отримати 80% результату найкоротшим шляхом.'),
      content: say(lang,
        `**Shorter tactical take** *(${modelName})*\n\nIf you want the quickest route without over-optimizing:\n\n1. **Pick one metric first** — decide what "great" looks like before diving in.\n2. **Test a 15-minute draft** — validate the core idea on the smallest real version.\n3. **Leave a 20% buffer** — time and budget surprises always show up right at the end.\n\n${lead ? `Core takeaway: ${lead}` : ''}\n\n*Pick this card directly, or click **Fuse the best** to blend the interactive visual from the first card with this checklist.*`,
        `**Короткий практичный план** *(взгляд ${modelName})*\n\nЕсли не усложнять, я бы разбил задачу на три быстрых шага:\n\n1. **Сначала главное** — зафиксируйте один измеримый критерий успеха до начала.\n2. **Соберите черновик за 15 минут** — проверьте идею на минимальном варианте, прежде чем шлифовать детали.\n3. **Оставьте запас** — заложите +20% буфера по времени или бюджету на сюрпризы.\n\n${lead ? `Что касается сути: ${lead}` : ''}\n\n*Можно выбрать этот вариант целиком или нажать **«Собрать лучшее»**, чтобы соединить визуал из первого ответа с этим планом.*`,
        `**Короткий практичний план** *(погляд ${modelName})*\n\nЯкщо не ускладнювати, я б розбив задачу на три швидкі кроки:\n\n1. **Спершу головне** — зафіксуйте один вимірюваний критерій успіху ще до початку.\n2. **Зберіть чернетку за 15 хвилин** — перевірте ідею на мінімальному варіанті, перш ніж шліфувати деталі.\n3. **Залиште запас** — закладіть +20% буфера за часом чи бюджетом на сюрпризи.\n\n${lead ? `Щодо суті: ${lead}` : ''}\n\n*Можна вибрати цей варіант цілком або натиснути **«Зібрати найкраще»**, щоб поєднати візуал із першої відповіді з цим планом.*`),
    };
  }

  if (key === 'grok' || slotNum >= 3) {
    return {
      thinking: say(lang, 'Checking edge cases, trade-offs, and hidden assumptions.', 'Ищу скрытые компромиссы, риски и альтернативный критерий выбора.', 'Шукаю приховані компроміси, ризики й альтернативний критерій вибору.'),
      content: say(lang,
        `**Trade-offs & blind spots** *(${modelName})*\n\nBefore locking it in, check three assumptions that quietly change the outcome:\n\n- **The real bottleneck:** plans rarely fail at the main step — they stall at handoffs.\n- **Reversibility:** bias toward the option you can undo in five minutes if reality shifts.\n- **Maintenance cost:** a calm setup you enjoy using daily beats a "perfect" one on paper.\n\n${tail || lead}`,
        `**Компромиссы и подводные камни** *(взгляд ${modelName})*\n\nПеред финальным решением стоит проверить три вещи, которые часто упускают:\n\n- **Где узкое место:** обычно ломается не основной план, а стык между этапами.\n- **Обратимость:** выбирайте шаг, который легко откатить за 5 минут, если реальность разойдётся с ожиданиями.\n- **Цена обслуживания:** простое решение, которым пользуешься каждый день, бьёт «идеальное» на бумаге.\n\n${tail || lead}`,
        `**Компроміси й підводні камені** *(погляд ${modelName})*\n\nПеред остаточним рішенням варто перевірити три речі, які часто пропускають:\n\n- **Де вузьке місце:** зазвичай ламається не основний план, а стик між етапами.\n- **Оборотність:** обирайте крок, який легко відкотити за 5 хвилин, якщо реальність розійдеться з очікуваннями.\n- **Ціна обслуговування:** просте рішення, яким користуєшся щодня, перемагає «ідеальне» на папері.\n\n${tail || lead}`),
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

// Everything in the demo waits through here, so that all of it can be held in the middle and gone on with.
const held = { on: false, all: new Set() };
const wait = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
  let left = ms, from = 0, timer = 0;
  const end = () => { clearTimeout(timer); held.all.delete(turn); signal?.removeEventListener('abort', stop); };
  const stop = () => { end(); reject(new DOMException('Aborted', 'AbortError')); };
  const go = () => { from = performance.now(); timer = setTimeout(() => { end(); resolve(); }, Math.max(0, left)); };
  const turn = on => { if (on) { clearTimeout(timer); left -= performance.now() - from; } else go(); };
  held.all.add(turn);
  signal?.addEventListener('abort', stop, { once: true });
  if (!held.on) go();
});
function hold(on) {
  if (held.on === on) return;
  held.on = on;
  for (const turn of [...held.all]) turn(on);
  for (const media of document.querySelectorAll('video, audio')) {
    if (on && !media.paused) { media.pause(); media.dataset.held = '1'; } else if (!on && media.dataset.held) { delete media.dataset.held; media.play().catch(() => {}); }
  }
}

// Realistic relative pacing per model family so multi-model cards visibly race at believable speeds.
const pace = config => {
  const id = String(config?.model || config?.id || '');
  if (/haiku|flash|mini|nano|fast|8b|chat$/i.test(id)) return 0.56;
  if (/gpt-5\.2(?!-pro)|sonnet/i.test(id)) return 0.78;
  if (/deepseek-reasoner|r1|thinking/i.test(id)) return 0.96;
  if (/opus|pro|max|fable/i.test(id)) return 1.08;
  return 0.88;
};

function isHelperMessages(messages = [], session = '') {
  if (/-h\d+$/i.test(String(session || ''))) return true;
  return messages.some(m => m?.role === 'user' && /You are a helper of the main agent/i.test(textOf(m.content)));
}

// What the agent does next waits until the tour has shown what it did before; with no tour it waits for nothing.
const gates = { plan: true, helpers: true };
// Helpers still at work: the agent goes on once they have all said what they have done, and says it once itself.
let atWork = 0;

async function streamHelper(config, { messages, signal, onReasoning, onContent } = {}) {
  const task = textOf(messages.find(m => m?.role === 'user' && /You are a helper of the main agent/i.test(textOf(m.content)))?.content);
  const lang = langOf(task), page = /page as in|страницу по|сторінку за/i.test(task), taken = messages.filter(m => m?.role === 'assistant' && m.tool_calls?.length).length;
  const partial = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
  const usage = { prompt_tokens: 1800, completion_tokens: 60, cached_tokens: 1200 };
  const calls = page
    ? [{ name: 'write_file', args: { path: 'gpt-2/page.html', content: '<h1>GPT-2</h1>\n<input id="text">\n<div id="next"></div>', description: say(lang, 'A line and five bars', 'Строка и пять полосок', 'Рядок і п’ять смужок') } }]
    : [{ name: 'run_zsh', args: { command: './serve gpt2', description: say(lang, 'Download and start GPT-2', 'Скачать и запустить GPT-2', 'Завантажити й запустити GPT-2') } }];
  if (!taken) atWork++;
  try {
    await wait(page ? 1700 : 2300, signal);
    if (taken < calls.length) {
      window.Usage?.record?.(config, usage);
      return { ...partial, toolCalls: [{ id: `call_h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, type: 'function', function: { name: calls[taken].name, arguments: JSON.stringify(calls[taken].args) } }], finishReason: 'tool_calls', usage };
    }
    const report = page
      ? say(lang, 'The page is ready: a line to type in and five bars, as in the drawing.', 'Страница готова: строка для ввода и пять полосок, как на рисунке.', 'Сторінка готова: рядок для введення і п’ять смужок, як на малюнку.')
      : say(lang, 'GPT-2 is up and answers on port 8000.', 'GPT-2 запущена и отвечает на порту 8000.', 'GPT-2 запущено, вона відповідає на порту 8000.');
    for (const piece of pieces(report, 10)) { partial.content += piece; onContent?.(piece, partial); await wait(14, signal); }
  } catch (error) {
    atWork = Math.max(0, atWork - 1);
    if (error?.name === 'AbortError') throw Object.assign(new DOMException('Aborted', 'AbortError'), { partial });
    throw error;
  }
  window.Usage?.record?.(config, usage);
  setTimeout(() => { atWork = Math.max(0, atWork - 1); }, 350);
  return { ...partial, toolCalls: [], finishReason: 'stop', usage };
}

async function stream(config, { messages, signal, session, onReasoning, onContent } = {}) {
  if (isHelperMessages(messages, session)) {
    return streamHelper(config, { messages, signal, session, onReasoning, onContent });
  }
  const fuseInfo = findFuseInfo(messages);
  const fuseRaw = fuseInfo.raw;
  const isFuse = Boolean(session?.endsWith(':fuse') || fuseRaw);
  const userText = (isFuse && fuseInfo.prompt) ? fuseInfo.prompt : lastAsked(messages);
  const { scenario, lang } = findScenario(userText);
  const prior = lastAssistant(messages);

  let chosen, calls = [], gate = '';
  if (isFuse) {
    chosen = buildDynamicFuse(fuseRaw, lang, scenario);
  } else if (session && /:(s\d+)$/i.test(session)) {
    const { key, slotNum } = personaKey(config, session);
    chosen = buildAlternativeReply(scenario, lang, key, slotNum, config, slotNum === 1 ? '' : prior);
  } else if (Array.isArray(scenario.steps)) {
    // A reply in steps: each request of the turn writes the next step and calls its tool(s), as a model would.
    const at = Math.min(stepsTaken(messages), scenario.steps.length - 1), step = scenario.steps[at];
    chosen = { thinking: at ? '' : scenario.thinking, content: step.reply.join('\n\n') };
    calls = Array.isArray(step.calls) ? step.calls : (step.call ? [step.call] : []);
    gate = step.wait || '';
  } else {
    chosen = {
      thinking: scenario.thinking,
      content: Array.isArray(scenario.reply) ? scenario.reply.join('\n\n') : String(scenario.reply || ''),
    };
  }

  const speed = pace(config);
  const partial = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
  try {
    if (gate === 'helpers') await wait(700, signal);
    for (let left = 20000; gate && (!gates[gate] || (gate === 'helpers' && atWork)) && left > 0; left -= 60) await wait(60, signal);
    await wait((160 + Math.random() * 160) * speed, signal);
    // Several at once begin when their cards have come and stand, one a little after the other; one answer made of them
    // is thought over long enough for its ghost of dust to be seen.
    const lane = personaKey(config, session).slotNum;
    if (isFuse) await wait(1500, signal); else if (lane) await wait(520 + lane * 260, signal);
    if (config?.effort !== 'none' && chosen.thinking) {
      for (const piece of pieces(chosen.thinking, 5)) {
        partial.reasoning += piece;
        onReasoning?.(piece, partial);
        await wait(16 * speed, signal);
      }
      await wait(240 * speed, signal);
    }
    let inFence = false;
    for (const piece of chosen.content.split(/(```widget[\s\S]*?```)/).flatMap(part => pieces(part, part.startsWith('```widget') ? 90 : 9))) {
      if ((piece.match(/```/g) || []).length % 2) inFence = !inFence;
      partial.content += piece;
      onContent?.(piece, partial);
      await wait((inFence ? 7 : 14) * speed, signal);
    }
  } catch (error) {
    if (error?.name === 'AbortError') throw Object.assign(new DOMException('Aborted', 'AbortError'), { partial });
    throw error;
  }
  const output = Math.max(24, Math.round((partial.content.length + partial.reasoning.length) / 4));
  const usage = { prompt_tokens: isFuse ? 4800 : 3200, completion_tokens: output, cached_tokens: isFuse ? 3100 : 2400 };
  window.Usage?.record?.(config, usage);
  const stamp = Date.now().toString(36);
  const toolCalls = calls.map((c, idx) => ({
    id: `call_demo_${stamp}_${idx}`,
    type: 'function',
    function: { name: c.name, arguments: JSON.stringify(c.args) },
  }));
  return { ...partial, toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop', usage };
}

// The composer's AI button (composer-improve.js) asks with its own system words and the draft in <draft> tags: the
// demo answers as a model would, after a moment, so the button's shimmer and wave play as they do in the app.
function improveKind(system = '', user = '') {
  if (/silent inline proofreader/i.test(system)) return 'fix';
  if (/expert prompt editor/i.test(system)) return 'rephrase';
  return /<draft>/.test(user) ? 'custom' : '';
}

function tidyDraft(text = '') {
  let out = String(text).replace(/[ \t]+/g, ' ').replace(/ +([,.!?;:])/g, '$1').trim();
  out = out.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
  if (out && !/[.!?…]$/.test(out)) out += '.';
  return out;
}

function improveReply(kind, draft) {
  const lang = langOf(draft);
  const fixed = tidyDraft(draft);
  if (kind !== 'rephrase') return fixed;
  return fixed + '\n\n' + say(lang,
    '**What matters to me:**\n- a concrete result I can use right away;\n- the main point first, details after;\n- if something important is missing, ask me one short question before you start.',
    '**Что мне важно:**\n- конкретный результат, которым можно сразу пользоваться;\n- сначала главное, потом детали;\n- если не хватает чего-то важного, задай мне один короткий вопрос, прежде чем начинать.',
    '**Що мені важливо:**\n- конкретний результат, яким можна одразу користуватися;\n- спершу головне, потім деталі;\n- якщо бракує чогось важливого, постав мені одне коротке запитання, перш ніж починати.');
}

async function complete(config, { messages, signal } = {}) {
  const first = textOf(messages?.[0]?.content);
  const asked = textOf(messages?.[1]?.content);
  const kind = improveKind(first, asked);
  if (kind) {
    await wait(900 + Math.random() * 400, signal);
    const draft = (/<draft>\n?([\s\S]*?)\n?<\/draft>/.exec(asked) || [])[1] || '';
    return improveReply(kind, draft);
  }
  await wait(160);
  if (!/^Name this conversation/i.test(first)) return '';
  const question = lastRealUser(messages).split('\n\n')[0];
  return findScenario(question).scenario.title || '';
}

const copy = list => list.map(model => ({ ...model, efforts: model.efforts.slice() }));

// The lines of an empty chat ask what this demo has answers to; all the other words are the app's own.
let words = null;
Object.defineProperty(window, 'I18n', {
  configurable: true,
  get: () => words,
  set: real => {
    const lines = window.DemoScenarios.lines(seedLangOf(activeUiLang())), own = real.t;
    real.t = function (key, ...rest) { return lines[key] || own.call(this, key, ...rest); };
    words = real;
  },
});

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
      predict: async (_config, { messages = [], signal } = {}) => {
        try {
          await wait(240, signal);
        } catch { return ''; }
        return '';
      },
      account: async provider => {
        if (provider === 'huggingface') return { name: 'demo', isPro: true, plan: 'PRO' };
        return null;
      },
    };
  },
});

// Intercept DeepSeek balance checks so zero outbound network calls ever fail in the demo.
const API = 'https://api.deepseek.com';
const realFetch = window.fetch.bind(window);
window.fetch = async (input, options = {}) => {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (window.__ogDemoWav && url === window.__ogDemoWav.url) {
    return new Response(window.__ogDemoWav.buf.slice(0), { status: 200, headers: { 'Content-Type': 'audio/wav' } });
  }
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

let introController = null;
const photoBlobs = new Map();
function cancelIntro() {
  if (!introController) return;
  introController.abort();
  introController = null;
}

async function typeInto(el, text, baseMs, signal, keep = false) {
  el.focus({ preventScroll: true });
  // What is quoted in the field already stays before the words.
  if (!keep) el.value = '';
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

const waitForEl = (selector, signal, timeoutMs = 2500) => waitUntil(() => document.querySelector(selector), signal, timeoutMs, 45);

// Load a same-origin photo via <img> -> <canvas>.toBlob() to stay within index.html's strict connect-src CSP.
function loadPhotoBlob(url) {
  if (photoBlobs.has(url)) return Promise.resolve(photoBlobs.get(url));
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 800;
        canvas.height = img.naturalHeight || 450;
        canvas.getContext('2d').drawImage(img, 0, 0);
        canvas.toBlob(blob => {
          if (blob) photoBlobs.set(url, blob);
          resolve(blob || null);
        }, 'image/jpeg', 0.9);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function attachPhoto({ url, name }, signal) {
  const picker = document.querySelector('.composer-picker');
  if (!picker) return null;
  const blob = await loadPhotoBlob(url);
  if (!blob) return null;
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const file = new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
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

async function pressSend(input, send, reduced, signal) {
  await wait(reduced ? 80 : 160, signal);
  send.removeAttribute('disabled');
  send.classList.add('demo-press');
  await wait(reduced ? 40 : 140, signal);
  send.classList.remove('demo-press');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
}

async function waitUntil(pred, signal, timeoutMs = 15000, pollMs = 70) {
  // Counted in turns and not by the clock, which goes on while the tour is held.
  for (let left = timeoutMs; left > 0; left -= pollMs) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const hit = pred();
      if (hit) return hit;
    } catch {}
    await wait(pollMs, signal);
  }
  return null;
}

// ---- The tour: one evening in five scenes. Each begins where the one before it has ended; to begin another one, the demo
// loads itself anew with its workspace as it is by then (`at`).
const SCENES = ['ask', 'note', 'side', 'ghost', 'work'];
const STAGES = { ask: '', note: 'chat', side: 'chat', ghost: 'chat', work: 'ghost' };
// The scene that can begin right now.
let due = Math.max(0, SCENES.indexOf(params.get('at')));
const typed = () => window.DemoScenarios.TOUR[seedLangOf(window.I18n?.lang || activeUiLang())];
const idle = (view = chat) => { try { return !view.active?.turn && !view.working; } catch { return true; } };

// A hand that shows what is being pressed. It lies in the top layer, over menus and dialogs as well, and goes only to what
// can be seen: a control that is hidden, or behind the message field, is brought into sight first or left out.
// What it stands on is lit as under a real pointer, and at the moments that matter a few words say what is being done.
const veil = document.createElement('div'), spot = document.createElement('div'), hand = document.createElement('div'), tag = document.createElement('div');
Object.assign(veil, { className: 'demo-veil', popover: 'manual' });
veil.setAttribute('aria-hidden', 'true');
spot.className = 'demo-spot'; hand.className = 'demo-hand'; tag.className = 'demo-tag';
hand.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 2.6 19.4 14.2l-6.6.7-3.6 5.9Z" fill="#17171a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
veil.append(spot, hand, tag);
let handAt = null;
const seenBox = el => { const box = el?.isConnected ? el.getBoundingClientRect() : null; return box && box.width > 1 && box.height > 1 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight ? box : null; };
const first = (selector, at = document) => [...at.querySelectorAll(selector)].find(seenBox) || null;
async function reach(el, signal, { x = 0.5, y = 0.5 } = {}) {
  let box = seenBox(el);
  if (!box) return false;
  if (box.bottom > innerHeight - 4 || box.top < 4) { el.scrollIntoView({ block: 'nearest', behavior: 'instant' }); box = seenBox(el); if (!box) return false; }
  if (!veil.isConnected) document.body.append(veil);
  dim();
  // Shown anew it comes over whatever has opened since.
  const away = hand.style.opacity !== '1', from = handAt && !away ? handAt : handAt || [innerWidth * 0.6, innerHeight * 0.6];
  hand.style.transform = `translate(${from[0]}px, ${from[1]}px)`;
  try { veil.hidePopover(); veil.showPopover(); } catch {}
  hand.style.opacity = 1;
  const to = [box.left + box.width * x, box.top + box.height * y], ms = Math.min(520, 240 + Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.45);
  hand.style.transform = `translate(${to[0]}px, ${to[1]}px)`;
  hand.animate([{ transform: `translate(${from[0]}px, ${from[1]}px)` }, { transform: `translate(${to[0]}px, ${to[1]}px)` }], { duration: ms, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  handAt = to;
  await wait(ms + 60, signal);
  // What was still on its way itself is followed to where it has come to rest.
  const now = seenBox(el), rest = now && [now.left + now.width * x, now.top + now.height * y];
  if (rest && Math.hypot(rest[0] - to[0], rest[1] - to[1]) > 3) {
    hand.style.transform = `translate(${rest[0]}px, ${rest[1]}px)`;
    hand.animate([{ transform: `translate(${to[0]}px, ${to[1]}px)` }, { transform: `translate(${rest[0]}px, ${rest[1]}px)` }], { duration: 160, easing: 'ease-out' });
    handAt = rest;
    await wait(180, signal);
  }
  return el.isConnected;
}
// The thing under the hand lit up, with words beside it if there are any.
function light(el, words = '') {
  const box = seenBox(el);
  if (!box) return;
  const at = { clientX: handAt[0], clientY: handAt[1], pointerType: 'mouse' };
  for (const type of ['pointerover', 'pointerenter', 'pointermove']) el.dispatchEvent(new PointerEvent(type, { ...at, bubbles: type !== 'pointerenter' }));
  if (box.width < 460 && box.height < 90) {
    const by = box.height < 24 ? 5 : 1, round = Math.min((box.height + by * 2) / 2, (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 10) + by);
    Object.assign(spot.style, { left: `${box.left - by}px`, top: `${box.top - by}px`, width: `${box.width + by * 2}px`, height: `${box.height + by * 2}px`, borderRadius: `${round}px`, opacity: 1 });
  }
  if (!words) return;
  tag.textContent = words;
  const wide = tag.offsetWidth, high = tag.offsetHeight, under = box.bottom + 14 + high < innerHeight - 8;
  Object.assign(tag.style, { left: `${Math.max(10, Math.min(innerWidth - wide - 10, handAt[0] - 26))}px`, top: `${under ? Math.max(box.bottom, handAt[1] + 20) + 12 : box.top - high - 12}px`, opacity: 1 });
  tag.animate([{ opacity: 0, transform: `translateY(${under ? -6 : 6}px) scale(0.96)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}
const dim = () => { spot.style.opacity = tag.style.opacity = 0; };
async function press(el, signal, options = {}) {
  if (typeof el === 'string') { const selector = el; el = await waitUntil(() => first(selector), signal, options.within || 2500, 45); }
  if (!(await reach(el, signal, options))) return null;
  light(el, options.say ? typed().tips[options.say] : '');
  await wait(options.say ? 900 : 130, signal);
  const at = handAt;
  hand.firstElementChild.animate([{ scale: 1 }, { scale: 0.8 }, { scale: 1 }], { duration: 230 });
  spot.animate([{ scale: 1 }, { scale: 0.96, background: 'rgba(98, 128, 163, 0.46)' }, { scale: 1 }], { duration: 260 });
  await wait(120, signal);
  if (options.click !== false) el.click();
  setTimeout(() => { spot.style.opacity = 0; }, 130);
  setTimeout(() => { if (handAt === at) tag.style.opacity = 0; }, 380);
  await wait(options.after ?? 160, signal);
  return el;
}
const putHandAway = () => { hand.style.opacity = 0; dim(); };

// The chat is scrolled, slowly enough to be followed, so that a part of it stands whole between the top of the window and
// the message field. What is taller than that is shown from its beginning, or with `end` down to its end; `top` sets it at
// the top whatever its size.
async function lookAt(what, signal, { ms = 700, end = false, top: first_ = false, root = document } = {}) {
  const thread = root.querySelector('.thread'), el = typeof what === 'string' ? [...(thread?.querySelectorAll(what) || [])].pop() : what;
  if (!thread || !el) return;
  // As a hand on the wheel does: from here on the chat does not hold its own end in view.
  thread.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }));
  const place = () => {
    const field = thread.getBoundingClientRect(), box = el.getBoundingClientRect(), over = [...root.querySelectorAll('.composer, .multi-roster')].map(seenBox).filter(Boolean).map(one => one.top);
    const top = field.top + 62, bottom = Math.min(field.bottom, ...over) - 22, room = bottom - top;
    const by = first_ ? box.top - top : box.height > room ? (end ? box.bottom - bottom : box.top - top) : box.top < top ? box.top - top : box.bottom > bottom ? box.bottom - bottom : 0;
    return Math.max(0, Math.min(thread.scrollHeight - thread.clientHeight, thread.scrollTop + by));
  };
  const from = thread.scrollTop, to = place();
  if (Math.abs(to - from) < 3) return;
  for (let gone = 0; gone < ms; gone += 16) { const p = gone / ms; thread.scrollTop = from + (to - from) * (1 - (1 - p) ** 3); await wait(14, signal); }
  thread.scrollTop = place();
}
// The end of the chat, with all that the last message says.
async function lookAtEnd(signal) {
  const thread = document.querySelector('.thread'), from = thread.scrollTop, to = thread.scrollHeight - thread.clientHeight;
  for (let gone = 0; gone < 600 && to - from > 3; gone += 16) { thread.scrollTop = from + (to - from) * (1 - (1 - gone / 600) ** 3); await wait(14, signal); }
  thread.scrollTop = to;
}
// A model chosen in the app's own menu, `stage`, of the chat it is for.
async function choose(button, stage, provider, model, signal) {
  if (!stage?.root || !(await press(button, signal, { click: false, after: 20 }))) return;
  stage.open(false);
  await wait(460, signal);
  const row = selector => waitUntil(() => { const el = stage.root.querySelector(selector); el?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); return seenBox(el) ? el : null; }, signal, 1200, 60);
  await press(await row(`.model-prov-row[data-provider="${provider}"]`), signal, { after: 420 });
  await press(await row(`.model-row[data-model="${model}"]`), signal, { after: 460, x: 0.3 });
  if (stage.state !== 'closed') stage.close();
}
async function sendFrom(root, text, signal, ms = 24, keep = false) {
  const input = root.querySelector('.composer-input'), send = root.querySelector('.composer-send');
  if (!input || !send) return false;
  if (text) await typeInto(input, text, ms, signal, keep);
  await wait(180, signal);
  putHandAway();
  await pressSend(input, send, false, signal);
  return true;
}
const PHOTOS = { attention: { url: 'demo-photos/attention-2017.jpg', name: 'attention-2017.jpg' }, sketch: { url: 'demo-photos/sketch.jpg', name: 'sketch.jpg' } };

// The chat the tour is about, on the screen and read from its beginning.
async function openTold(signal) {
  if (chat.activeId === 'demo-ai') return;
  clickRow('demo-ai');
  await wait(520, signal);
}

const PLAY = {
  // A scheme from 2017, two models asked about it, and one answer made of theirs.
  async ask(signal) {
    if (switchMode('chat')) await wait(320, signal);
    clickRow('demo-ai');
    await wait(420, signal);
    await press('.composer-add', signal, { click: false, after: 60 });
    await attachPhoto(PHOTOS.attention, signal);
    await wait(460, signal);
    // The second model: the offer over the field, or the button in it, whichever is there.
    if (await press(first('.compare-invite button, button.compare-invite, .compare-invite, .composer-multi-add'), signal, { after: 420, say: 'two' })) {
      await press('.model-prov-row[data-provider="openai"]', signal, { after: 420 });
      const row = await waitUntil(() => first('.model-row[data-model="openai:gpt-5.2"]'), signal, 3000, 45);
      if (row) await press(first('.model-row-add', row) || row, signal, { after: 460 });
      await press('.model-dock-done', signal, { after: 380 });
      putHandAway();
    }
    await sendFrom(document, typed().ask, signal);
    const fuse = await waitUntil(() => { const button = document.querySelector('.multi-fuse-btn'); return button && !button.disabled && !document.querySelector('.multi-turn.is-streaming, .multi-card.is-streaming') ? button : null; }, signal, 20000, 90);
    if (!fuse) return;
    await wait(1100, signal);
    await press(fuse, signal, { say: 'best' });
    putHandAway();
    await wait(700, signal);
    await waitUntil(() => idle(), signal, 40000, 100);
    await wait(700, signal);
    // The one answer has left its card and stands in the chat.
    await waitUntil(() => !document.querySelector('.multi-turn, .multi-card') && document.querySelector('.thread .cd-play'), signal, 5000, 80);
    await wait(260, signal);
    const drawings = () => [...document.querySelectorAll('.thread .dg-host')].filter(one => one.offsetHeight);
    await lookAt('.md-h', signal, { ms: 560, top: true });
    await wait(1600, signal);
    await lookAt(drawings().at(-1), signal);
    await wait(1200, signal);
    // The sum is gone through a step at a time; the widget grows with it and is kept whole in sight.
    const steps = [...document.querySelectorAll('.thread .cd-play')].pop();
    if (steps) {
      const box = steps.closest('og-block') || steps.parentElement.parentElement, next = steps.parentElement.querySelector('[data-go="next"]');
      await lookAt(box, signal, { end: true });
      for (let k = 0; k < 4; k++) {
        await press(next, signal, { after: 330 });
        await lookAt(box, signal, { end: true, ms: 260 });
        await wait(k === 2 ? 800 : 260, signal);
      }
      putHandAway();
      // The last sum comes out by and by, and the widget grows once more.
      for (let k = 0; k < 8; k++) { await wait(250, signal); await lookAt(box, signal, { end: true, ms: 200 }); }
      await wait(700, signal);
    }
  },

  // A note of one's own, by hand.
  async note(signal) {
    await openTold(signal);
    const button = await waitForEl('.notes-toggle:not([hidden])', signal, 2000);
    if (!button) return;
    await lookAt('.md-h', signal, { top: true, ms: 520 });
    if (button.getAttribute('aria-expanded') !== 'true') await press(button, signal, { after: 520 });
    await press('.notepad .notepad-compose', signal, { after: 620, say: 'note' });
    putHandAway();
    const page = document.querySelector('.notepad .notepad-page');
    if (page) {
      page.focus({ preventScroll: true });
      const lines = typed().note;
      for (const [k, line] of lines.entries()) {
        if (k) { document.execCommand('insertParagraph'); await wait(140, signal); }
        for (const char of line) { document.execCommand('insertText', false, char); await wait(char === ' ' ? 34 : 24, signal); }
      }
      await wait(1100, signal);
      await press('.notepad .notepad-sheet .notepad-back', signal, { after: 900 });
    }
    try { notepad.close(); } catch {}
    putHandAway();
    await wait(360, signal);
  },

  // A chat beside this one makes a video and a song; meanwhile a small one answers a question.
  async side(signal) {
    const words = typed();
    await openTold(signal);
    let view = chat, root = document;
    if (splitView?.canFit?.()) {
      await press('.split-toggle', signal, { click: false, after: 40, say: 'side' });
      await splitView.openDraft();
      putHandAway();
      await wait(620, signal);
      view = splitView.pane.chat; root = splitView.pane.input.closest('.is-split-secondary') || splitView.pane.root || document;
    } else {
      await press('.sidebar-new-chat', signal, { click: false, after: 40 });
      document.querySelector('.sidebar-new-chat')?.dispatchEvent(new CustomEvent('add', { bubbles: true, composed: true, detail: { keyboard: false } }));
      await wait(320, signal);
    }
    const pick = async (provider, model) => {
      await choose(first('.composer-model', root), view === chat ? modelStage : splitView.pane.models, provider, model, signal);
      // Should the menu not have been there, the model is set all the same.
      if (view.active && view.model !== model) { view.active.slots = null; view.setModel(model); }
      window.mediaBar?.sync?.();
      putHandAway();
      await wait(220, signal);
    };
    await pick('fal', 'fal:fal-ai/sora-2/text-to-video');
    await sendFrom(root, words.video, signal);
    await wait(300, signal);
    let small = null;
    if (view !== chat && window.MiniChat) {
      // Words of the first answer are marked, and the menu over them opens the small chat.
      splitView.focus?.(chat);
      const left = document.querySelector('.main:not(.is-split-secondary) .thread') || document.querySelector('.thread'), told = [...left.querySelectorAll('p')].find(one => /языков|мовн|language model/i.test(one.textContent));
      if (told) {
        await lookAt(told.parentElement.querySelector('.md-h') || told, signal, { ms: 420, top: true });
        const walk = document.createTreeWalker(told, NodeFilter.SHOW_TEXT), range = document.createRange();
        for (let node = walk.nextNode(); node; node = walk.nextNode()) { const at = /языковые модели|мовні моделі|language model/i.exec(node.data); if (at) { range.setStart(node, at.index); range.setEnd(node, at.index + at[0].length); break; } }
        if (!range.collapsed) { getSelection().removeAllRanges(); getSelection().addRange(range); document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await press('.select-menu [data-action="mini"]', signal, { within: 1500, after: 200, say: 'mini' }); getSelection().removeAllRanges(); }
      }
      small = [...MiniChat.visible][0] || MiniChat.open({ settings, source: chat, library });
      putHandAway();
      const box = await waitUntil(() => first('.mini .composer-input'), signal, 2500, 45);
      if (box) { await wait(360, signal); await sendFrom(box.closest('.mini'), words.mini, signal, 30, true); }
    }
    if (small) await waitUntil(() => !small.chat?.busy, signal, 9000, 100);
    await waitUntil(() => idle(view), signal, 15000, 100);
    const film = await waitUntil(() => first('video', root) || first('video'), signal, 3000, 60);
    if (film) { film.muted = true; film.loop = true; film.play().catch(() => {}); }
    await wait(1500, signal);
    if (small) { await press('.mini .mini-close, .mini [data-action="close"]', signal, { within: 300, click: false, after: 20 }); small.close?.(); putHandAway(); }
    await wait(900, signal);
    // A chat that has something in it is asked whether it may go over to another model; here it is simply set.
    await press(first('.composer-model', root), signal, { click: false, after: 160, say: 'music' });
    view.active.slots = null;
    view.setModel('demo:music');
    putHandAway();
    await wait(260, signal);
    await sendFrom(root, words.song, signal);
    await wait(400, signal);
    await waitUntil(() => idle(view), signal, 15000, 100);
    await wait(420, signal);
    const play = [...document.querySelectorAll('.media-audio-play:not(.is-idle)')].filter(seenBox).pop();
    if (play) {
      // Without a sound, since nobody asked for one; pressed by the visitor it is heard.
      const audio = play.closest('.media-audio-pill')?.querySelector('audio');
      if (audio) audio.muted = true;
      await press(play, signal);
      putHandAway();
      await wait(2200, signal);
      audio?.pause();
    }
    if (splitView?.opened) { await press(first('.split-close, [data-action="split-close"]', root), signal, { click: false, after: 20 }); putHandAway(); splitView.close({ forget: true, animate: true }); } else clickRow('demo-ai');
    await wait(620, signal);
  },

  // The chat goes over to Ghost; its drawing is changed, and a sketch is added with marks on it.
  async ghost(signal) {
    await openTold(signal);
    const words = typed(), row = document.querySelector('.chat-row[data-id="demo-ai"]');
    // In a narrow window the list of chats is folded away: it is opened first.
    const bare = () => { const box = seenBox(row), hit = box && document.elementFromPoint(box.left + box.width * 0.6, box.top + box.height * 0.5); return !!hit && (row === hit || row.contains(hit)); };
    if (!bare()) { await press('.sidebar-toggle', signal, { click: false, after: 40 }); document.querySelector('.sidebar-toggle')?.dispatchEvent(new CustomEvent('sidebar-toggle')); await wait(520, signal); }
    if (bare() && await reach(row, signal, { x: 0.6 })) {
      light(row);
      await wait(320, signal);
      const box = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: box.left + box.width * 0.6, clientY: box.top + box.height * 0.5 }));
      await wait(420, signal);
      await press('.row-menu-line.is-move-workspace', signal, { after: 380, say: 'ghost' });
    }
    if (library.chat('demo-ai')?.kind === 'chat') chat.moveWorkspace('demo-ai', 'ghost');
    if (switchMode('ghost')) await wait(420, signal);
    if (chat.activeId !== 'demo-ai') clickRow('demo-ai');
    putHandAway();
    closePeekSidebarOnNarrow();
    await wait(520, signal);

    const frame = [...document.querySelectorAll('.thread .dg-host')].find(one => /внимание|увага|attention/i.test(one.textContent) && !/%/.test(one.textContent));
    if (frame) {
      await lookAt('.md-h', signal, { ms: 560, top: true });
      frame.classList.add('is-hover');
      await wait(320, signal);
      await press(frame.querySelector('[data-action="edit"]'), signal, { after: 900, say: 'edit' });
      frame.classList.remove('is-hover');
      const field = [...document.querySelectorAll('.ds-list input, .ds-list textarea')].find(one => /внимание|увага|attention/i.test(one.value));
      if (field) { await press(field, signal, { x: 0.3 }); await typeInto(field, words.edit, 34, signal); field.dispatchEvent(new Event('change', { bubbles: true })); await wait(900, signal); }
      await press('.ds-done', signal, { after: 800 });
      putHandAway();
    }

    await press('.composer-add', signal, { click: false, after: 60 });
    const chip = await attachPhoto(PHOTOS.sketch, signal);
    await wait(420, signal);
    if (chip) {
      await press(chip.querySelector('button') || chip, signal, { after: 620 });
      if (await press('dialog[open] .viewer-annotate', signal, { after: 700, within: 3000, say: 'marks' })) {
        const canvas = await waitForEl('.annotator-draw', signal, 2500);
        const loops = [[0.5, 0.398, 0.335, 0.075], [0.45, 0.68, 0.27, 0.2]];
        for (const [k, loop] of loops.entries()) { await stroke(canvas, loop, signal); const note = await waitForEl(`.annotator-item:nth-child(${k + 1}) .annotator-note-input`, signal, 1500); if (note) await typeInto(note, words.marks[k], 24, signal); await wait(260, signal); }
        await wait(500, signal);
        await press('.annotator-done', signal, { after: 700 });
      }
      document.querySelector('dialog[open] .viewer-close')?.click();
      await wait(420, signal);
    }
    putHandAway();
    const input = document.querySelector('.composer-input');
    if (input) await typeInto(input, words.serve, 20, signal);
  },

  // The agent at work: a plan, two helpers, the model, and the server turned off in time.
  async work(signal) {
    const words = typed();
    if (switchMode('ghost')) await wait(320, signal);
    if (chat.activeId !== 'demo-ai') { clickRow('demo-ai'); await wait(420, signal); }
    if (!document.querySelector('.composer-input')?.value.trim()) { if (!document.querySelector('.attachment')) await attachPhoto(PHOTOS.sketch, signal); const input = document.querySelector('.composer-input'); input.value = words.serve; input.dispatchEvent(new Event('input', { bubbles: true })); await wait(320, signal); }
    gates.plan = gates.helpers = false;
    await sendFrom(document, '', signal);
    const cap = await waitUntil(() => { const el = document.querySelector('.plan-island:not([hidden]) .plan-cap'); return el?.offsetWidth ? el : null; }, signal, 12000);
    if (cap) { await wait(260, signal); await press(cap, signal, { after: 1900, say: 'plan' }); putHandAway(); try { planIsland.close(); } catch {} await wait(320, signal); }
    gates.plan = true;
    const card = await waitForEl('.is-helper-launch', signal, 12000);
    if (card) {
      await wait(700, signal);
      if (await press(card.querySelector('.routine-model'), signal, { after: 380 })) {
        const row = document.querySelector('.routine-model-menu .routine-model-row[data-model="anthropic:claude-sonnet-5-5"]');
        row?.scrollIntoView({ block: 'center', behavior: 'instant' });
        await wait(160, signal);
        await press(row, signal, { after: 420, x: 0.35 });
      }
      await press(card.querySelector('.helper-launch-start'), signal);
      putHandAway();
    }
    const helpers = await waitUntil(() => { const el = document.querySelector('.helper-island:not([hidden]) .helper-cap'); return el?.offsetWidth ? el : null; }, signal, 8000);
    if (helpers) { await wait(300, signal); await press(helpers, signal, { after: 2100, say: 'helpers' }); putHandAway(); try { helperIsland.close(); } catch {} await wait(260, signal); }
    gates.helpers = true;
    await wait(300, signal);
    await waitUntil(() => idle(), signal, 60000, 110);
    await wait(500, signal);
    await lookAt('.md-h', signal);
    await wait(2300, signal);
    await lookAtEnd(signal);
    await wait(1100, signal);
    await sendFrom(document, words.thanks, signal, 28);
    await wait(500, signal);
    await waitUntil(() => idle(), signal, 12000, 110);
    await wait(1600, signal);
  },
};

// A loop drawn round a part of the picture, as with a pen.
async function stroke(canvas, [x, y, w, h], signal) {
  const box = canvas.getBoundingClientRect(), at = a => ({ clientX: box.left + box.width * (x + Math.cos(a) * w * (1 + Math.sin(a * 3) * 0.018)), clientY: box.top + box.height * (y + Math.sin(a) * h * (1 + Math.cos(a * 2) * 0.03)) });
  const fire = (target, type, a) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, ...at(a) }));
  const start = at(-2.4);
  await reach(canvas, signal, { x: (start.clientX - box.left) / box.width, y: (start.clientY - box.top) / box.height });
  fire(canvas, 'pointerdown', -2.4);
  for (let k = 1; k <= 38; k++) { const a = -2.4 + k / 38 * 6.5; fire(window, 'pointermove', a); const p = at(a); handAt = [p.clientX, p.clientY]; hand.style.transform = `translate(${p.clientX}px, ${p.clientY}px)`; await wait(15, signal); }
  fire(window, 'pointerup', -2.4 + 6.5);
  await wait(120, signal);
}

const loaded = new Promise(done => (document.readyState === 'complete' ? done() : window.addEventListener('load', () => setTimeout(done, 60), { once: true })));
let wanted = '';
async function play(name) {
  // Asked for while the app is still coming up, it waits; of several asked for, the last one plays.
  wanted = name;
  await loaded;
  if (wanted !== name) return;
  const k = SCENES.indexOf(name);
  if (bootFailed || k < 0) return;
  if (k !== due) { reload(name); return; }
  cancelIntro();
  hold(false);
  due = -1;
  const ctrl = introController = new AbortController();
  let over = false;
  try {
    if (settings?.dialog?.open) settings.dialog.close();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { over = true; return; }
    await PLAY[name](ctrl.signal);
    over = true;
  } catch (error) {
    if (error?.name !== 'AbortError') { over = true; console.warn('Demo:', error); }
  } finally {
    gates.plan = gates.helpers = true;
    putHandAway();
    if (introController === ctrl) { introController = null; if (over) { due = k + 1; tell({ event: 'done', scene: name }); } }
  }
}
function reload(at) {
  tell({ event: 'reload' });
  const next = new URLSearchParams({ lang: window.I18n?.lang || uiLang, theme: 'brand', mode: at === 'work' ? 'ghost' : 'chat', tour: '1', at });
  location.replace(`${location.pathname}?${next}`);
}

// The visitor's own press or key: from here on the app is theirs, until they ask the tour to go on.
if (params.get('tour')) {
  const taken = event => {
    if (!event.isTrusted) return;
    hold(false);
    for (const audio of document.querySelectorAll('audio')) audio.muted = false;
    if (introController) { cancelIntro(); putHandAway(); }
    due = -1;
    tell({ event: 'touched' });
  };
  window.addEventListener('pointerdown', taken, true);
  window.addEventListener('keydown', taken, true);
  // While the tour goes on, or is held, the wheel is the page's; an app taken over has it for itself.
  window.addEventListener('wheel', event => {
    if (!event.isTrusted || event.ctrlKey || (!introController && !held.on)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    tell({ event: 'wheel', by: event.deltaY * (event.deltaMode === 1 ? 32 : 1) });
  }, { capture: true, passive: false });
}

window.addEventListener('message', event => {
  const data = event.data;
  if (!data || data.type !== 'openghost-demo') return;
  if (data.tour) { play(data.tour); return; }
  if ('hold' in data) { hold(!!data.hold); return; }
  if (['light', 'dark', 'system'].includes(data.theme)) {
    if (store.get('openghost.theme') !== data.theme) { store.set('openghost.theme', data.theme); window.Theme?.sync?.(); }
    return;
  }
  if (LANGS.includes(data.lang) && window.I18n?.lang !== data.lang) { store.set('openghost.lang', data.lang); cancelIntro(); reload('ask'); }
});

// ---- Safari / iPadOS interaction fallbacks (active after DOM ready) ----
document.addEventListener('DOMContentLoaded', () => {
  window.Theme?.onChange?.(theme => tell({ theme }));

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
window.addEventListener('load', () => {
  const app = document.querySelector('.app');
  if (innerWidth < 720 && app && !app.classList.contains('is-sidebar-collapsed')) {
    document.querySelector('.sidebar-toggle')?.dispatchEvent(new CustomEvent('sidebar-toggle'));
  }

  document.documentElement.classList.remove('is-coming');
  tell({ ready: true, ok: !bootFailed, theme: window.Theme?.current, lang: window.I18n?.lang });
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
