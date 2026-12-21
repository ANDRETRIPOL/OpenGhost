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

const VERSION = '9';
const LANGS = ['en', 'ru', 'uk', 'it', 'fr', 'pt', 'zh'];
// The chat the opening intro made, so a replay or a new visit never leaves a second copy of it.
const INTRO_KEY = 'openghost.demo.intro';
const KEYS = {
  anthropic: 'anthropic.apiKey',
  openai: 'openai.apiKey',
  deepseek: 'deepseek.apiKey',
  openrouter: 'openrouter.apiKey',
  local: 'local.address',
  huggingface: 'huggingface.apiKey',
  gemini: 'gemini.apiKey',
  fal: 'fal.apiKey',
  elevenlabs: 'elevenlabs.apiKey',
};
const DEMO_KEYS = {
  anthropic: 'sk-ant-demo',
  openai: 'sk-demo',
  deepseek: 'sk-demo',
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
if (LANGS.includes(params.get('lang'))) store.set('openghost.lang', params.get('lang'));
if (['light', 'dark', 'system'].includes(params.get('theme'))) store.set('openghost.theme', params.get('theme'));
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
  const data = api.seed(seedLang, Date.now());

  if (force) {
    // Start from a clean workspace: every chat of an earlier visit goes, the intro's included, so none piles up.
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('openghost:chats/') || k.startsWith('openghost:notes/') || k.startsWith('openghost:drafts/')) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
    store.drop(INTRO_KEY);
    store.drop('openghost.catalog');
    store.set('openghost.model', FIRST_MODEL);
    store.set('openghost.mode', 'full');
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
// A new visit (a new tab, or the site opened again later) always starts from the seeded workspace; a reload within
// the visit, such as a language switch, keeps what the visitor made.
let newVisit = false;
try {
  newVisit = !sessionStorage.getItem('openghost.demo.visit');
  sessionStorage.setItem('openghost.demo.visit', '1');
} catch {}
if (newVisit || store.get('openghost.demo') !== VERSION) {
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
      changed: async () => ['src/checkout.js'],
      changes: async () => ({ touched: ['src/checkout.js'], added: [], removed: [] }),
      ports: async () => [],
      cancel: () => {},
      run: async (_id, name, args = {}, cwd = '/demo/chats') => {
        await new Promise(r => setTimeout(r, 340));
        if (name === 'edit_file') return { path: args.path || 'src/crm-loyalty.js', replaced: 1 };
        if (name === 'write_file') return { path: args.path || 'src/index.js', created: true, lines: 42 };
        if (name === 'read_file') return { path: args.path || 'package.json', start: 1, end: 18, total: 18, text: '{"name":"roast-desk","scripts":{"test":"vitest run"}}' };
        if (name === 'run_zsh' || name === 'run_bash' || name === 'run_powershell') {
          return { code: 0, output: '✓ tests/crm-loyalty.test.js (14 tests) 118ms\n✓ tests/storefront.test.js (10 tests) 94ms\nTest Files  2 passed (2)\nTests      24 passed (24)' };
        }
        if (name === 'list_files') return { path: cwd, text: 'src/\n  crm-loyalty.js\n  storefront.css\ntests/\n  crm-loyalty.test.js\npackage.json' };
        if (name === 'git') return { code: 0, output: 'On branch feat/site-and-crm\nnothing to commit, working tree clean' };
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
        const t = mediaTimers.get(id);
        if (t) { clearTimeout(t); mediaTimers.delete(id); }
      },
      save: async () => ({ saved: true }),
      generate: (id, request = {}) => {
        const emit = payload => { for (const fn of mediaListeners) try { fn({ id, ...payload }); } catch {} };
        const kind = request.options?.kind || 'image';
        const prompt = String(request.prompt || '');
        const count = kind === 'image' ? Math.min(2, Number(request.options?.count) || 1) : 1;
        setTimeout(() => emit({ type: 'status', stage: 'working' }), 80);
        const timer = setTimeout(() => {
          mediaTimers.delete(id);
          if (kind === 'audio') {
            emit({ type: 'done', items: [{ kind: 'audio', url: demoAudioUrl(), mime: 'audio/wav', duration: 4.5 }] });
          } else {
            const url = /lisbon|tram|city|лиссабон|лісабон/i.test(prompt) ? 'demo-photos/lisbon.jpg'
              : /ramen|food|рамен/i.test(prompt) ? 'demo-photos/ramen.jpg'
              : /desk|studio|стол/i.test(prompt) ? 'demo-photos/desk.jpg'
              : 'demo-photos/coffee.jpg';
            const altUrl = url === 'demo-photos/coffee.jpg' ? 'demo-photos/desk.jpg' : 'demo-photos/coffee.jpg';
            const items = count > 1
              ? [{ kind: 'image', url, mime: 'image/jpeg' }, { kind: 'image', url: altUrl, mime: 'image/jpeg' }]
              : [{ kind: 'image', url, mime: 'image/jpeg' }];
            emit({ type: 'done', items });
          }
        }, 2400);
        mediaTimers.set(id, timer);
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
  huggingface: [
    { id: 'huggingface:deepseek-ai/DeepSeek-V3', provider: 'huggingface', api: 'deepseek-ai/DeepSeek-V3', name: 'DeepSeek V3 · HF Router', context: 128000, vision: false, tools: true, efforts: ['none', 'low', 'medium', 'high'], defaultEffort: 'medium', thinking: 'switch' },
    { id: 'huggingface:black-forest-labs/FLUX.1-dev', provider: 'huggingface', api: 'black-forest-labs/FLUX.1-dev', name: 'FLUX.1 dev', context: 128000, tools: false, ...NONE, media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2], i2i: true } },
  ],
  gemini: [
    { id: 'gemini:gemini-2.5-pro', provider: 'gemini', api: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', context: 1048576, vision: true, tools: true, efforts: ['none', 'low', 'medium', 'high'], defaultEffort: 'medium', thinking: 'switch' },
    { id: 'gemini:imagen-3.0-generate-002', provider: 'gemini', api: 'imagen-3.0-generate-002', name: 'Imagen 3', context: 128000, tools: false, ...NONE, media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3', '3:4'], qualities: ['1K', '2K'], counts: [1, 2, 4] } },
    { id: 'gemini:veo-3.0-generate-preview', provider: 'gemini', api: 'veo-3.0-generate-preview', name: 'Veo 3', context: 128000, tools: false, ...NONE, media: { kind: 'video', aspects: ['16:9', '9:16', '1:1'], durations: [5, 8], resolutions: ['720p', '1080p'], audioToggle: true, i2v: true } },
  ],
  fal: [
    { id: 'fal:fal-ai/flux-pro/v1.1-ultra', provider: 'fal', api: 'fal-ai/flux-pro/v1.1-ultra', name: 'FLUX 1.1 Pro Ultra', context: 128000, tools: false, ...NONE, media: { kind: 'image', aspects: ['1:1', '16:9', '9:16', '4:3'], qualities: ['1K', '2K'], counts: [1, 2], i2i: true } },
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
  if (prov === 'deepseek' || /deepseek|r1/.test(id)) return { key: 'deepseek', slotNum };
  if (prov === 'anthropic' || /claude/.test(id)) return { key: 'claude', slotNum };
  if (/gemini/.test(id) || slotNum === 4) return { key: 'alt', slotNum };
  return { key: slotNum === 2 ? 'gpt' : slotNum === 3 ? 'deepseek' : 'alt', slotNum };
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

  if (key === 'deepseek' || slotNum >= 3) {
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

function isHelperMessages(messages = [], session = '') {
  if (/-h\d+$/i.test(String(session || ''))) return true;
  return messages.some(m => m?.role === 'user' && /You are a helper of the main agent/i.test(textOf(m.content)));
}

let demoHelperDirectSent = false;
const demoGates = { planDone: true, helperDirectDone: true };

async function waitForGate(key, signal, maxMs = 20000) {
  const deadline = performance.now() + maxMs;
  while (performance.now() < deadline && !demoGates[key] && introController) {
    await wait(70, signal);
  }
}

async function streamHelper(config, { messages, signal, session, onReasoning, onContent } = {}) {
  const firstUser = messages.find(m => m?.role === 'user' && /You are a helper of the main agent/i.test(textOf(m.content)));
  const taskText = textOf(firstUser?.content);
  const isUiHelper = /storefront|вітрин|витрин|палитр|палітр|menu/i.test(taskText);
  const directMsg = messages.some(m => m?.role === 'user' && /user wrote to you directly/i.test(textOf(m.content)));
  const lang = langOf(taskText);
  const taken = messages.filter(m => m?.role === 'assistant' && m.tool_calls?.length).length;
  const partial = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
  const speed = pace(config);
  try {
    if (taken === 0) {
      const thought = isUiHelper
        ? say(lang, 'Styling warm storefront cards and mobile pickup drawer…', 'Собираю тёплую витрину кофейни и корзину предзаказа…', 'Збираю теплу вітрину кав’ярні й кошик передзамовлення…')
        : say(lang, 'Building mini-CRM guest profiles and 6th-coffee-free stamps…', 'Собираю мини-CRM гостей и логику «6-й кофе бесплатно»…', 'Збираю міні-CRM гостей і логіку «6-та кава безкоштовно»…');
      for (const piece of pieces(thought, 6)) {
        partial.reasoning += piece;
        onReasoning?.(piece, partial);
        await wait(16 * speed, signal);
      }
      await wait(isUiHelper ? 600 : 750, signal);
      const call = isUiHelper
        ? { name: 'edit_file', args: { path: 'src/storefront.css', old_string: '--card-bg: #fff;', new_string: '--card-bg: #f6efe7;', description: 'Apply warm minimal palette to storefront' } }
        : { name: 'edit_file', args: { path: 'src/crm-loyalty.js', old_string: 'const rewardAt = 10;', new_string: 'const rewardAt = 6;', description: 'Configure 6th-coffee-free loyalty rule in CRM' } };
      const usage = { prompt_tokens: 1800, completion_tokens: 48, cached_tokens: 1200 };
      window.Usage?.record?.(config, usage);
      return {
        ...partial,
        toolCalls: [{ id: `call_h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args) } }],
        finishReason: 'tool_calls',
        usage,
      };
    }
    // Keep Helper #1 alive while the showcase opens HelperIsland & sends a direct message straight to it.
    if (!isUiHelper && !directMsg && introController) {
      const waitNote = say(lang, 'Verifying CRM stamp counters and listening for updates…', 'Проверяю счётчик штампов в CRM и слушаю правки…', 'Перевіряю лічильник штампів у CRM і слухаю правки…');
      for (const piece of pieces(waitNote, 5)) {
        partial.reasoning += piece;
        onReasoning?.(piece, partial);
        await wait(18, signal);
      }
      const holdUntil = performance.now() + 18000;
      while (performance.now() < holdUntil && !demoHelperDirectSent && introController) {
        await wait(70, signal);
      }
    } else {
      await wait(450, signal);
    }
    const report = isUiHelper
      ? say(lang, 'Built `src/storefront.css` with warm palette (`#f6efe7` cards, `#1c1917` CTA) and mobile pickup slot picker.', 'Сверстал `src/storefront.css` в тёплой палитре (`#f6efe7` карточки, `#1c1917` CTA) и выбор времени самовывоза.', 'Зверстав `src/storefront.css` у теплій палітрі (`#f6efe7` картки, `#1c1917` CTA) і вибір часу самовивозу.')
      : directMsg
        ? say(lang, 'Built mini-CRM guest cards, 6th-coffee-free stamps, AND added CSV export as requested — 24/24 tests passing.', 'Собрал мини-CRM с карточками гостей, штампами «6-й бесплатно» и добавил экспорт в CSV по вашему запросу — 24/24 тестов зелёные.', 'Зібрав міні-CRM із картками гостей, штампами «6-та безкоштовно» та додав експорт у CSV за вашим запитом — 24/24 тестів зелені.')
        : say(lang, 'Built mini-CRM guest cards and 6th-coffee-free loyalty stamps — 24/24 tests passing.', 'Собрал мини-CRM с карточками гостей и бонусными штампами — 24/24 тестов зелёные.', 'Зібрав міні-CRM із картками гостей та бонусними штампами — 24/24 тестів зелені.');
    for (const piece of pieces(report, 10)) {
      partial.content += piece;
      onContent?.(piece, partial);
      await wait(8 * speed, signal);
    }
  } catch (error) {
    if (error?.name === 'AbortError') throw Object.assign(new DOMException('Aborted', 'AbortError'), { partial });
    throw error;
  }
  const usage = { prompt_tokens: 2100, completion_tokens: 64, cached_tokens: 1600 };
  window.Usage?.record?.(config, usage);
  return { ...partial, toolCalls: [], finishReason: 'stop', usage };
}

async function stream(config, { messages, signal, session, onReasoning, onContent } = {}) {
  if (isHelperMessages(messages, session)) {
    return streamHelper(config, { messages, signal, session, onReasoning, onContent });
  }
  const fuseInfo = findFuseInfo(messages);
  const fuseRaw = fuseInfo.raw;
  const isFuse = Boolean(session?.endsWith(':fuse') || fuseRaw);
  const userText = (isFuse && fuseInfo.prompt) ? fuseInfo.prompt : lastRealUser(messages);
  const { scenario, lang } = findScenario(userText);
  const prior = lastAssistant(messages);

  let chosen, calls = [], before = '', stepIndex = -1;
  if (isFuse) {
    chosen = buildDynamicFuse(fuseRaw, lang, scenario);
  } else if (session && /:(s\d+)$/i.test(session)) {
    const { key, slotNum } = personaKey(config, session);
    chosen = buildAlternativeReply(scenario, lang, key, slotNum, config, slotNum === 1 ? '' : prior);
  } else if (Array.isArray(scenario.steps)) {
    // A reply in steps: each request of the turn writes the next step and calls its tool(s), as a model would.
    const at = Math.min(stepsTaken(messages), scenario.steps.length - 1), step = scenario.steps[at];
    stepIndex = at;
    chosen = { thinking: at ? '' : scenario.thinking, content: step.reply.join('\n\n') };
    calls = Array.isArray(step.calls) ? step.calls : (step.call ? [step.call] : []);
    before = step.before || '';
  } else {
    chosen = {
      thinking: scenario.thinking,
      content: Array.isArray(scenario.reply) ? scenario.reply.join('\n\n') : String(scenario.reply || ''),
    };
  }

  const speed = pace(config) * (introController ? 1.18 : 1.0);
  const partial = { content: '', reasoning: '', toolCalls: [], finishReason: null, usage: null };
  try {
    // Synchronize showcase stages so Plan Island, HelperIsland and Notes NEVER overlap on screen!
    if (introController && stepIndex === 1) await waitForGate('planDone', signal, 14000);
    if (introController && stepIndex === 2) await waitForGate('helperDirectDone', signal, 24000);
    if (before === 'notes') await peekNotes(signal);
    await wait((240 + Math.random() * 160) * speed, signal);
    if (config?.effort !== 'none' && chosen.thinking) {
      for (const piece of pieces(chosen.thinking, 5)) {
        partial.reasoning += piece;
        onReasoning?.(piece, partial);
        await wait(16 * speed, signal);
      }
      await wait(240 * speed, signal);
    }
    let inFence = false;
    for (const piece of pieces(chosen.content, 9)) {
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
  // The site hears "done" once, when the whole turn is over (and not mid-choreography).
  if (!toolCalls.length && !introController) tell({ event: 'done' });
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
  const plain = value => String(value || '').toLowerCase().replace(/[\s,.!?ʼ’']+/g, ' ').trim();
  const known = window.DemoScenarios?.IMPROVE?.[lang];
  if (known && plain(known.draft) === plain(draft)) return kind === 'rephrase' ? known.rephrase : known.fix;
  const showcase = window.DemoScenarios?.SHOWCASE_SCRIPT?.[lang];
  if (showcase && plain(showcase.draft) === plain(draft)) return kind === 'rephrase' ? showcase.rephrase : tidyDraft(draft);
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
        const text = messages.map(m => textOf(m?.content)).join('\n');
        const lang = seedLangOf(window.I18n?.lang || activeUiLang());
        if (/roast\s*&\s*desk|vip\s+regulars|vip-гостей|vip-гості|мини-?crm|міні-?crm/i.test(text)) {
          return window.DemoScenarios?.SHOWCASE_SCRIPT?.[lang]?.prediction || '';
        }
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

// The agent has just written a note: the notes' button is pressed, the note it wrote is opened for a moment, and the
// notes close again before the reply goes on. Only in the chat on screen, the one at work.
async function peekNotes(signal) {
  const atWork = () => { try { return !!chat.active?.turn; } catch { return false; } };
  const btn = await waitForEl('.notes-toggle:not([hidden])', signal, 1600);
  if (!btn || !atWork() || btn.getAttribute('aria-expanded') === 'true') return;
  let opened = false;
  try {
    await wait(520, signal);
    btn.classList.add('demo-hover');
    await wait(420, signal);
    btn.classList.add('demo-press');
    await wait(150, signal);
    btn.classList.remove('demo-hover', 'demo-press');
    if (!atWork()) return;
    btn.click();
    opened = true;
    await wait(900, signal);
    document.querySelector('.notepad .notepad-card')?.click();
    await wait(2800, signal);
  } finally {
    btn.classList.remove('demo-hover', 'demo-press');
    if (opened) try { notepad?.close(); } catch {}
  }
  await wait(550, signal);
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

// ---- Live opening choreography: drop the RTX photo -> hover -> open its note -> type the question about the card ->
// ---- type "How is AI trained?" -> send -> one reply: training with drawings and a code widget, then the card ----
let introController = null;
const photoBlobs = new Map();
const INTRO_PHOTO = { url: 'demo-photos/rtx5090.jpg', name: 'geforce-rtx-5090.jpg' };

function cancelIntro() {
  demoGates.planDone = true;
  demoGates.helperDirectDone = true;
  demoHelperDirectSent = true;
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

// The intro's words in the interface language (English for the languages the scenarios do not speak).
function introWords() {
  const script = window.DemoScenarios?.INTRO_SCRIPT || {};
  return script[seedLangOf(window.I18n?.lang || activeUiLang())] || script.en;
}

// Remember the chat the intro opened once the app has saved it, so the next replay can take it away.
function rememberIntroChat() {
  const startedAt = performance.now();
  const poll = () => {
    const id = document.querySelector('.chat-row.is-active:not(.is-draft)')?.dataset?.id || '';
    if (id && !id.startsWith('demo-')) { store.set(INTRO_KEY, id); return; }
    if (performance.now() - startedAt < 5000) setTimeout(poll, 160);
  };
  setTimeout(poll, 220);
}

// A replay takes the previous intro chat away first, so the sidebar never shows two of them.
function dropPreviousIntro() {
  const id = store.get(INTRO_KEY);
  store.drop(INTRO_KEY);
  if (!id) return false;
  try {
    // chatList is the app's own sidebar (script.js); its remove() is what the row's delete button runs.
    if (typeof chatList !== 'undefined' && chatList?.rows?.has(id)) { chatList.remove(id); return true; }
  } catch {}
  return false;
}

async function pressSend(input, send, reduced, signal) {
  await wait(reduced ? 80 : 320, signal);
  send.removeAttribute('disabled');
  send.classList.add('demo-press');
  await wait(reduced ? 40 : 140, signal);
  send.classList.remove('demo-press');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
}

async function typeOrSet(el, text, ms, reduced, signal) {
  if (reduced) {
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    await typeInto(el, text, ms, signal);
  }
}

// ---- The smart composer: a rough draft typed into a fresh Ghost draft -> the AI button -> its menu -> Rephrase. ----
async function playImprove(kind = 'rephrase') {
  if (bootFailed) return;
  cancelIntro();
  const ctrl = new AbortController();
  introController = ctrl;
  const { signal } = ctrl;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const words = window.DemoScenarios?.IMPROVE?.[seedLangOf(window.I18n?.lang || activeUiLang())] || window.DemoScenarios?.IMPROVE?.en;
  try {
    if (!words) return;
    if (switchMode('ghost')) await wait(260, signal);
    ensureNotes(false);
    const activeSaved = document.querySelector('.chat-row.is-active:not(.is-draft)');
    const calOpen = document.querySelector('.is-calendar [aria-pressed="true"]');
    const hasExistingText = (document.querySelector('.composer-input')?.value || '').trim().length > 0;
    const hasExistingFiles = !!document.querySelector('.attachment');
    if (activeSaved || calOpen || hasExistingText || hasExistingFiles) {
      document.querySelector('.sidebar-new-chat')?.dispatchEvent(new CustomEvent('add', { bubbles: true, composed: true, detail: { keyboard: false } }));
      await wait(260, signal);
    }
    const input = await waitForEl('.composer-input', signal, 2000);
    if (!input) return;
    input.focus({ preventScroll: true });
    await typeOrSet(input, words.draft, 30, reduced, signal);
    const go = await waitForEl('.composer-improve.is-visible .improve-go', signal, 4000);
    if (!go) return;
    await wait(reduced ? 200 : 700, signal);
    go.classList.add('demo-ring');
    await wait(reduced ? 80 : 420, signal);
    go.classList.remove('demo-ring');
    go.click();
    // The menu draws its rows anew as it opens: the row is found again right before it is pressed.
    // The app's own two ways come first in the menu: Improve, then Rephrase.
    const pick = `.improve-menu .improve-menu-item.is-mode[data-index="${kind === 'fix' ? 0 : 1}"]`;
    if (!(await waitForEl(pick, signal, 3000))) return;
    await wait(reduced ? 200 : 900, signal);
    const item = document.querySelector(pick);
    if (!item) return;
    item.classList.add('demo-hover');
    await wait(reduced ? 80 : 520, signal);
    item.classList.remove('demo-hover');
    item.click();
    const until = performance.now() + 20000;
    await wait(400, signal);
    while (performance.now() < until && document.querySelector('.composer-improve.is-busy, .composer-improve-overlay')) await wait(120, signal);
  } finally {
    for (const el of document.querySelectorAll('.improve-go.demo-ring, .improve-menu-item.demo-hover')) el.classList.remove('demo-ring', 'demo-hover');
    if (introController === ctrl) introController = null;
    tell({ event: 'done' });
  }
}

function showcaseWords() {
  const script = window.DemoScenarios?.SHOWCASE_SCRIPT || {};
  return script[seedLangOf(window.I18n?.lang || activeUiLang())] || script.en;
}

async function waitUntil(pred, signal, timeoutMs = 15000, pollMs = 70) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const hit = pred();
      if (hit) return hit;
    } catch {}
    await wait(pollMs, signal);
  }
  return null;
}

// ---- Flagship v1.6.2 Live Showcase:
// Act 1 (Ghost): Photo + per-file note -> rough brief -> AI Rephrase -> Plan Island -> 2 Helpers Model Picker
//                (different models) -> Direct message to live Helper -> MCP + Code Edit + Tests + Calendar + Routine +
//                Notes -> Folded work + Mermaid + Code Tracer + Checklist -> Follow-up + Tab Prediction ->
//                Mini Chat -> Split View
// Act 2 (Chat):  4 Models streaming side-by-side -> Fuse the best + Radar chart ----
async function playIntro() {
  if (bootFailed) return;
  cancelIntro();
  const ctrl = new AbortController();
  introController = ctrl;
  const { signal } = ctrl;
  const words = showcaseWords();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!words) return;
  demoHelperDirectSent = false;
  demoGates.planDone = false;
  demoGates.helperDirectDone = false;

  try {
    // 1. Clean Ghost draft
    if (settings?.dialog?.open) settings.dialog.close();
    if (splitView?.opened) splitView.close({ forget: false, animate: false });
    for (const mini of [...(window.MiniChat?.visible || [])]) mini.close();
    if (switchMode('ghost')) await wait(260, signal);
    ensureNotes(false);
    if (dropPreviousIntro()) await wait(360, signal);
    const activeSaved = document.querySelector('.chat-row.is-active:not(.is-draft)');
    const calOpen = document.querySelector('.is-calendar [aria-pressed="true"]');
    const hasExistingText = (document.querySelector('.composer-input')?.value || '').trim().length > 0;
    const hasExistingFiles = !!document.querySelector('.attachment');
    if (activeSaved || calOpen || hasExistingText || hasExistingFiles) {
      document.querySelector('.sidebar-new-chat')?.dispatchEvent(new CustomEvent('add', { bubbles: true, composed: true, detail: { keyboard: false } }));
      await wait(240, signal);
    }

    await wait(reduced ? 120 : 480, signal);
    if (!document.querySelector('.composer-input') || !document.querySelector('.composer-send')) return;

    // 2. Attach reference photo + add per-file note
    const chip = await attachPhoto(words.photo, signal);
    if (chip) {
      await wait(reduced ? 100 : 720, signal);
      chip.classList.add('demo-hover');
      const noteBtn = chip.querySelector('.attachment-note');
      if (noteBtn) {
        await wait(reduced ? 60 : 480, signal);
        noteBtn.classList.add('demo-ring');
        await wait(reduced ? 50 : 380, signal);
        noteBtn.classList.remove('demo-ring');
        noteBtn.click();
        const noteInput = await waitForEl('.note-panel .note-input', signal, 2000);
        if (noteInput) {
          await wait(reduced ? 60 : 320, signal);
          await typeOrSet(noteInput, words.note, 24, reduced, signal);
          await wait(reduced ? 120 : 850, signal);
          const doneBtn = document.querySelector('.note-panel .note-done');
          if (doneBtn) {
            doneBtn.classList.add('demo-press');
            await wait(reduced ? 50 : 200, signal);
            doneBtn.classList.remove('demo-press');
            doneBtn.click();
          } else {
            noteInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
          }
        }
      }
      await wait(reduced ? 80 : 420, signal);
      chip.classList.remove('demo-hover');
    }

    // 3. Type rough draft -> AI button -> Rephrase (colour wave) -> Send
    const input = document.querySelector('.composer-input');
    const send = document.querySelector('.composer-send');
    if (!input || !send) return;
    await typeOrSet(input, words.draft, 22, reduced, signal);
    const go = await waitForEl('.composer-improve.is-visible .improve-go', signal, 4000);
    if (go) {
      await wait(reduced ? 120 : 620, signal);
      go.classList.add('demo-ring');
      await wait(reduced ? 60 : 420, signal);
      go.classList.remove('demo-ring');
      go.click();
      const pick = '.improve-menu .improve-menu-item.is-mode[data-index="1"]';
      const item = await waitForEl(pick, signal, 3000);
      if (item) {
        await wait(reduced ? 100 : 750, signal);
        item.classList.add('demo-hover');
        await wait(reduced ? 60 : 520, signal);
        item.classList.remove('demo-hover');
        item.click();
        const until = performance.now() + 20000;
        await wait(420, signal);
        while (performance.now() < until && document.querySelector('.composer-improve.is-busy, .composer-improve-overlay')) {
          await wait(90, signal);
        }
        await wait(reduced ? 180 : 1500, signal);
      }
    }
    await pressSend(input, send, reduced, signal);
    rememberIntroChat();

    // 4. Plan Island appears -> open calmly ALONE (Step 1 waits on demoGates.planDone!) -> close cleanly
    const planCap = await waitUntil(() => {
      const el = document.querySelector('.plan-island:not([hidden]) .plan-cap');
      return el && el.offsetWidth > 0 ? el : null;
    }, signal, 25000);
    if (planCap) {
      await wait(reduced ? 120 : 520, signal);
      planCap.click();
      await wait(reduced ? 450 : 2500, signal);
      try { planIsland?.close?.(); } catch {}
      document.querySelector('.plan-island .plan-head')?.click();
      await wait(reduced ? 120 : 520, signal);
    }
    demoGates.planDone = true;

    // 5. HelperLaunchCard appears -> open glass ModelMenu -> pick distinct model -> launch both helpers!
    const launchCard = await waitForEl('.is-helper-launch', signal, 25000);
    if (launchCard) {
      await wait(reduced ? 180 : 1250, signal);
      const modelBtns = launchCard.querySelectorAll('.routine-model');
      if (modelBtns[0]) {
        modelBtns[0].classList.add('demo-ring');
        await wait(reduced ? 100 : 560, signal);
        modelBtns[0].classList.remove('demo-ring');
        modelBtns[0].click();
        const menuRow = await waitForEl('.routine-model-menu .routine-model-row[data-model="deepseek:deepseek-reasoner"], .routine-model-menu .routine-model-row[data-model="openai:gpt-5.2"]', signal, 3000);
        if (menuRow) {
          await wait(reduced ? 150 : 1200, signal);
          menuRow.classList.add('demo-hover');
          await wait(reduced ? 100 : 650, signal);
          menuRow.classList.remove('demo-hover');
          menuRow.click();
        }
      }
      await wait(reduced ? 160 : 1050, signal);
      const startBtn = launchCard.querySelector('.helper-launch-start');
      if (startBtn) {
        startBtn.classList.add('demo-press');
        await wait(reduced ? 60 : 260, signal);
        startBtn.classList.remove('demo-press');
        startBtn.click();
      }
    }

    // 6. HelperIsland appears -> open ALONE (Step 2 waits on demoGates.helperDirectDone!) -> expand Helper #1 -> send crisp direct note!
    const helperCap = await waitUntil(() => {
      const el = document.querySelector('.helper-island:not([hidden]) .helper-cap');
      return el && el.offsetWidth > 0 ? el : null;
    }, signal, 14000);
    if (helperCap) {
      await wait(reduced ? 140 : 720, signal);
      helperCap.click();
      const firstRow = await waitForEl('.helper-island .helper-lane .helper-row', signal, 3000);
      if (firstRow) {
        await wait(reduced ? 140 : 850, signal);
        firstRow.click();
        const helperInput = await waitForEl('.helper-island .helper-lane.is-opened .helper-input', signal, 2500);
        if (helperInput && !helperInput.closest('.helper-form')?.hidden) {
          await wait(reduced ? 100 : 480, signal);
          await typeOrSet(helperInput, words.helperDirect, 28, reduced, signal);
          await wait(reduced ? 120 : 650, signal);
          const sendHelperBtn = helperInput.closest('.helper-form')?.querySelector('.helper-send');
          if (sendHelperBtn) sendHelperBtn.click();
          else helperInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
          demoHelperDirectSent = true;
          await wait(reduced ? 400 : 2100, signal);
        }
      }
      try { helperIsland?.close?.(); } catch {}
      document.querySelector('.helper-island .helper-head')?.click();
      await wait(reduced ? 120 : 520, signal);
    }
    demoGates.helperDirectDone = true;

    // 7. Wait for Ghost main turn (MCP, edit, test, Calendar, Routine, Notes peek, Plan done, Diagram + Code + Checklist) to finish
    await waitUntil(() => {
      try { return !chat.active?.turn && !chat.working; } catch { return true; }
    }, signal, 95000, 140);
    await wait(reduced ? 450 : 3200, signal);

    // 8. Intermediate follow-up + real composer Tab recommendation!
    const followInput = document.querySelector('.composer-input');
    const followSend = document.querySelector('.composer-send');
    if (followInput && followSend) {
      await typeOrSet(followInput, words.followUp, 26, reduced, signal);
      await wait(reduced ? 80 : 420, signal);
      await pressSend(followInput, followSend, reduced, signal);
      await waitUntil(() => {
        try { return !chat.active?.turn && !chat.working; } catch { return true; }
      }, signal, 30000, 120);
      // Let the grey Tab next-message recommendation appear clearly in the composer!
      await waitForEl('.composer-field.is-predicted', signal, 4000);
      await wait(reduced ? 500 : 2900, signal);
    }

    // 9. Floating Mini Chat: quick side question without cluttering the main thread
    if (window.MiniChat && chat?.active?.record) {
      const mini = MiniChat.open({ settings, source: chat, library });
      const miniInput = await waitForEl('.mini .composer-input', signal, 3000);
      const miniSend = document.querySelector('.mini .composer-send');
      if (miniInput && miniSend) {
        await wait(reduced ? 140 : 720, signal);
        await typeOrSet(miniInput, words.miniAsk, 26, reduced, signal);
        await wait(reduced ? 80 : 380, signal);
        await pressSend(miniInput, miniSend, reduced, signal);
        await waitUntil(() => !mini?.chat?.busy, signal, 25000, 120);
        await wait(reduced ? 450 : 2500, signal);
      }
      mini?.close?.();
      await wait(reduced ? 140 : 620, signal);
    }

    // 10. Split View: open a second project chat side-by-side when viewport fits
    if (typeof splitView !== 'undefined' && splitView?.canFit?.()) {
      splitView.open('demo-launch');
      await wait(reduced ? 600 : 3400, signal);
      splitView.close({ forget: true, animate: !reduced });
      await wait(reduced ? 160 : 720, signal);
    }

    // 11. Act 2A — Transition to Chat mode: 4 models research + Fuse the best!
    await runChat4Act(signal, reduced, words);
    await wait(reduced ? 400 : 2800, signal);

    // 12. Act 2B — Stay in Chat mode: live Photo Generation (MediaBar + living dot-matrix -> hero photo)!
    await runChatPhotoAct(signal, reduced, words);
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
  } finally {
    demoGates.planDone = true;
    demoGates.helperDirectDone = true;
    demoHelperDirectSent = true;
    for (const el of document.querySelectorAll('.demo-hover, .demo-ring, .demo-press')) el.classList.remove('demo-hover', 'demo-ring', 'demo-press');
    if (introController === ctrl) introController = null;
    tell({ event: 'done' });
  }
}

async function runChat4Act(signal, reduced, words) {
  if (switchMode('chat')) await wait(reduced ? 160 : 700, signal);
  ensureNotes(false);
  clickRow('demo-chat-quad');
  await wait(reduced ? 200 : 950, signal);
  const input = document.querySelector('.composer-input');
  const send = document.querySelector('.composer-send');
  if (!input || !send) return;
  await typeOrSet(input, words.chat4Ask, 24, reduced, signal);
  await wait(reduced ? 90 : 420, signal);
  await pressSend(input, send, reduced, signal);
  // Wait for all 4 solid-black Liquid Glass cards to finish streaming
  const fuseBtn = await waitUntil(() => {
    const btn = document.querySelector('.multi-fuse-btn');
    const busy = document.querySelector('.multi-turn.is-streaming, .multi-card.is-streaming');
    return btn && !btn.disabled && !busy ? btn : null;
  }, signal, 55000, 140);
  if (fuseBtn) {
    await wait(reduced ? 350 : 2800, signal);
    fuseBtn.classList.add('demo-ring');
    await wait(reduced ? 120 : 720, signal);
    fuseBtn.classList.remove('demo-ring');
    fuseBtn.click();
    await waitUntil(() => {
      try { return !chat.active?.turn && !chat.working; } catch { return true; }
    }, signal, 40000, 140);
  }
}

async function runChatPhotoAct(signal, reduced, words) {
  if (switchMode('chat')) await wait(reduced ? 160 : 520, signal);
  ensureNotes(false);
  document.querySelector('.sidebar-new-chat')?.dispatchEvent(new CustomEvent('add', { bubbles: true, composed: true, detail: { keyboard: false } }));
  await wait(reduced ? 140 : 420, signal);
  const modelId = 'huggingface:black-forest-labs/FLUX.1-dev';
  if (typeof chat !== 'undefined' && typeof settings !== 'undefined') {
    settings.setModel(modelId);
    if (chat.active) {
      chat.active.slots = null;
      chat.setModel(modelId);
    }
    window.mediaBar?.sync?.();
  }
  await wait(reduced ? 160 : 950, signal);
  // Click 16:9 ratio chip in the live MediaBar so visitors see dynamic media controls in action!
  const ratio16 = document.querySelector('.media-bar .media-chip[data-param="aspect"][data-value="16:9"]');
  if (ratio16) {
    ratio16.classList.add('demo-ring');
    await wait(reduced ? 80 : 480, signal);
    ratio16.classList.remove('demo-ring');
    ratio16.click();
    await wait(reduced ? 100 : 520, signal);
  }
  const input = document.querySelector('.composer-input');
  const send = document.querySelector('.composer-send');
  if (!input || !send) return;
  await typeOrSet(input, words.mediaPrompt, 24, reduced, signal);
  await wait(reduced ? 100 : 450, signal);
  await pressSend(input, send, reduced, signal);
  await waitUntil(() => {
    try { return !chat.active?.turn && !chat.working; } catch { return true; }
  }, signal, 18000, 120);
}

async function playChat4() {
  if (bootFailed) return;
  cancelIntro();
  const ctrl = new AbortController();
  introController = ctrl;
  const { signal } = ctrl;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    if (settings?.dialog?.open) settings.dialog.close();
    await runChat4Act(signal, reduced, showcaseWords());
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
  } finally {
    if (introController === ctrl) introController = null;
    tell({ event: 'done' });
  }
}

async function playMedia(kind = 'image') {
  if (bootFailed) return;
  cancelIntro();
  const ctrl = new AbortController();
  introController = ctrl;
  const { signal } = ctrl;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const lang = seedLangOf(window.I18n?.lang || activeUiLang());
  try {
    if (settings?.dialog?.open) settings.dialog.close();
    if (switchMode('chat')) await wait(260, signal);
    ensureNotes(false);
    document.querySelector('.sidebar-new-chat')?.dispatchEvent(new CustomEvent('add', { bubbles: true, composed: true, detail: { keyboard: false } }));
    await wait(240, signal);
    const modelId = kind === 'audio' ? 'elevenlabs:eleven_music_v1' : 'huggingface:black-forest-labs/FLUX.1-dev';
    if (typeof chat !== 'undefined' && typeof settings !== 'undefined') {
      settings.setModel(modelId);
      if (chat.active) {
        chat.active.slots = null;
        chat.setModel(modelId);
      }
      window.mediaBar?.sync?.();
    }
    await wait(reduced ? 220 : 1400, signal);
    const input = document.querySelector('.composer-input');
    const send = document.querySelector('.composer-send');
    if (!input || !send) return;
    const prompt = kind === 'audio'
      ? say(lang, 'Warm lo-fi Rhodes chords for a morning coffee shop, 92 BPM', 'Тёплый лоу-фай бит на Rhodes для утренней кофейни, 92 BPM', 'Теплий лоу-фай біт на Rhodes для ранкової кав’ярні, 92 BPM')
      : say(lang, 'Warm sunlit specialty coffee bar with ceramic pour-over, editorial 35mm photography', 'Уютная кофейня в утреннем солнце, керамический пуровер, журнальное фото на 35мм', 'Затишна кав’ярня в ранковому сонці, керамічний пуровер, журнальне фото на 35мм');
    await typeOrSet(input, prompt, 36, reduced, signal);
    await wait(reduced ? 120 : 600, signal);
    await pressSend(input, send, reduced, signal);
    await waitUntil(() => {
      try { return !chat.active?.turn && !chat.working; } catch { return true; }
    }, signal, 18000, 120);
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
  } finally {
    if (introController === ctrl) introController = null;
    tell({ event: 'done' });
  }
}

async function playParallel() {
  if (bootFailed) return;
  cancelIntro();
  const ctrl = new AbortController();
  introController = ctrl;
  const { signal } = ctrl;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const words = showcaseWords();
  try {
    if (settings?.dialog?.open) settings.dialog.close();
    if (switchMode('ghost')) await wait(240, signal);
    ensureNotes(false);
    clickRow('demo-coffee');
    await wait(240, signal);
    if (typeof splitView !== 'undefined' && splitView?.canFit?.()) {
      splitView.open('demo-launch');
      await wait(reduced ? 300 : 1800, signal);
    }
    if (window.MiniChat && chat?.active?.record) {
      const mini = MiniChat.open({ settings, source: chat, library });
      const miniInput = await waitForEl('.mini .composer-input', signal, 3000);
      const miniSend = document.querySelector('.mini .composer-send');
      if (miniInput && miniSend) {
        await wait(reduced ? 160 : 900, signal);
        await typeOrSet(miniInput, words.miniAsk, 38, reduced, signal);
        await wait(reduced ? 100 : 500, signal);
        await pressSend(miniInput, miniSend, reduced, signal);
        await waitUntil(() => !mini?.chat?.busy, signal, 20000, 120);
      }
    }
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
  } finally {
    if (introController === ctrl) introController = null;
    tell({ event: 'done' });
  }
}

window.addEventListener('message', event => {
  const data = event.data;
  if (!data || data.type !== 'openghost-demo') return;

  if (data.playIntro) {
    playIntro().catch(() => {});
    return;
  }

  if (data.playChat4) {
    playChat4().catch(() => {});
    return;
  }

  if (data.playMedia) {
    playMedia(typeof data.playMedia === 'string' ? data.playMedia : 'image').catch(() => {});
    return;
  }

  if (data.playParallel) {
    playParallel().catch(() => {});
    return;
  }

  if (data.openExtensions) {
    cancelIntro();
    const settingsBtn = document.querySelector('.sidebar-settings');
    if (settingsBtn) settingsBtn.dispatchEvent(new CustomEvent('settings-open', { bubbles: true, composed: true }));
    else if (typeof settings !== 'undefined') settings.open();
    setTimeout(() => {
      document.querySelector('.settings-tab[data-page="mcp"]')?.click();
      if (typeof data.openExtensions === 'string' && ['connectors', 'plugins', 'mcp'].includes(data.openExtensions)) {
        setTimeout(() => {
          document.querySelector(`.ext-tab[data-tab="${data.openExtensions}"]`)?.click();
        }, 120);
      }
    }, 100);
    tell({ event: 'done' });
    return;
  }

  if (data.improve) {
    playImprove(data.improve).catch(() => {});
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
    // demo-intro is the chat the opening intro made; when it is not there (yet), the intro plays.
    const introId = store.get(INTRO_KEY);
    const targetId = data.openChat === 'demo-intro' ? introId : data.openChat;
    if (!targetId || !document.querySelector(`.chat-row[data-id="${CSS.escape(targetId)}"]`)) {
      if (data.openChat === 'demo-intro') { playIntro().catch(() => {}); return; }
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

  // Warm the intro photo cache via <img> (CSP-safe) so the intro drops it into the composer with zero lag.
  setTimeout(() => { loadPhotoBlob('demo-photos/coffee.jpg'); loadPhotoBlob(INTRO_PHOTO.url); }, 180);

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
// Starts on a clean empty Ghost draft so the host website triggers the live intro (a question, then a photo with a note)
// as soon as the visitor scrolls the demo into view (if opened standalone, starts automatically).
window.addEventListener('load', () => {
  const app = document.querySelector('.app');
  if (innerWidth < 720 && app && !app.classList.contains('is-sidebar-collapsed')) {
    document.querySelector('.sidebar-toggle')?.dispatchEvent(new CustomEvent('sidebar-toggle'));
  }

  tell({ ready: true, ok: !bootFailed, theme: window.Theme?.current, lang: window.I18n?.lang });
  if (window.parent === window && !bootFailed) {
    setTimeout(() => playIntro().catch(() => {}), 550);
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
