(() => {
'use strict';

// Settings → Extensions unified hub (Connectors | Plugins | MCP):
//  - Connectors tab: 25 live-verified 1-click cloud connectors (OAuth 2.1, free no-auth, PAT) + "+ Custom connector"
//  - Plugins tab: Claude Code / Cursor / Codex & OpenGhost bundles (GitHub URL, marketplace.json, .zip, folder, starter packs)
//  - MCP tab: animated Composer-style quick-add (JSON / CLI / TOML / URL), manual setup, external app import & per-tool toggles

const REFRESH_SVG = '<svg class="glyph" viewBox="24 24 72 72" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M80 60a20 20 0 1 1-5.4-13.7"/><path d="M80 38v12H68"/></svg>';
const CHEVRON_SVG = '<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const BACK_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5"/></svg>';
const SEARCH_SVG = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m13.5 13.5 3.2 3.2"/></svg>';
const FOLDER_SVG = '<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4.2l1.8 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10Z"/></svg>';
const PLUS_MINI_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
const ARROWS_SVG = '<svg class="lang-arrows" viewBox="0 0 10 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 5.2L5 2.4l2.8 2.8M2.2 8.8L5 11.6l2.8-2.8"/></svg>';
const CHECK_SVG = '<svg class="lang-check" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 6.3l2.3 2.3 4.6-4.9"/></svg>';
const PROVIDER_TITLES = {
 deepseek: 'DeepSeek', openai: 'OpenAI', chatgpt: 'ChatGPT', anthropic: 'Anthropic', openrouter: 'OpenRouter',
 'opencode-go': 'OpenCode Go', opencode: 'OpenCode', copilot: 'GitHub Copilot', local: 'Local', custom: 'Custom API',
 gemini: 'Google Gemini',
};

const GLIDE = { duration: 540, step: 24, maxDelay: 210, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

const STARTER_MARKS = {
 docs: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v17H7.5A2.5 2.5 0 0 1 5 17.5v-12Z" fill="var(--conn-c)" fill-opacity=".15" stroke="var(--conn-c)" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 8.5h6M9 12.5h4.5" stroke="var(--conn-c)" stroke-width="1.85" stroke-linecap="round"/></svg>',
 review: '<svg viewBox="0 0 24 24" fill="none"><circle cx="7" cy="6.5" r="2.2" fill="var(--conn-c)"/><circle cx="17" cy="17.5" r="2.2" fill="var(--conn-c)"/><path d="M7 8.7v8.8M7 10.5c0 2.6 10 1.4 10 4.8" stroke="var(--conn-c)" stroke-width="1.9" stroke-linecap="round"/><path d="m14.2 6.8 1.6 1.6 3.2-3.4" stroke="var(--conn-c)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 search: '<svg viewBox="0 0 24 24" fill="none"><circle cx="10.8" cy="10.8" r="6.2" fill="var(--conn-c)" fill-opacity=".15" stroke="var(--conn-c)" stroke-width="1.9"/><path d="m15.5 15.5 4.2 4.2M8.6 10.8h4.4M10.8 8.6v4.4" stroke="var(--conn-c)" stroke-width="1.85" stroke-linecap="round"/></svg>',
 debug: '<svg viewBox="0 0 24 24" fill="none"><rect x="7.5" y="7.5" width="9" height="10.5" rx="4.5" fill="var(--conn-c)" fill-opacity=".16" stroke="var(--conn-c)" stroke-width="1.8"/><path d="M9.5 7.5a2.5 2.5 0 0 1 5 0M4.5 10.5h3M16.5 10.5h3M4.5 14.5h3M16.5 14.5h3M12 10.5v7.5" stroke="var(--conn-c)" stroke-width="1.75" stroke-linecap="round"/></svg>',
 design: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="7" height="7" rx="2" fill="var(--conn-c)" fill-opacity=".22" stroke="var(--conn-c)" stroke-width="1.8"/><rect x="13" y="4" width="7" height="7" rx="3.5" fill="var(--conn-c)"/><rect x="4" y="13" width="16" height="7" rx="2.5" fill="var(--conn-c)" fill-opacity=".13" stroke="var(--conn-c)" stroke-width="1.8"/></svg>',
 writing: '<svg viewBox="0 0 24 24" fill="none"><path d="M15.8 4.4a2.2 2.2 0 0 1 3.1 3.1L9.6 16.8l-4.4 1.2 1.2-4.4 9.4-9.2Z" fill="var(--conn-c)" fill-opacity=".16" stroke="var(--conn-c)" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 20h14" stroke="var(--conn-c)" stroke-width="1.8" stroke-linecap="round"/></svg>',
 spec: '<svg viewBox="0 0 24 24" fill="none"><rect x="4.5" y="3.5" width="15" height="17" rx="3" fill="var(--conn-c)" fill-opacity=".14" stroke="var(--conn-c)" stroke-width="1.8"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" stroke="var(--conn-c)" stroke-width="1.85" stroke-linecap="round"/></svg>',
 ai: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.6 14.3 9.7 20.4 12l-6.1 2.3L12 20.4l-2.3-6.1L3.6 12l6.1-2.3L12 3.6Z" fill="var(--conn-c)" fill-opacity=".22" stroke="var(--conn-c)" stroke-width="1.8" stroke-linejoin="round"/></svg>',
};

const PASTE_KEY = /mac/i.test(navigator.platform || navigator.userAgent || '') ? '⌘V' : 'Ctrl+V';
const PASTE_SAMPLES = [
 { fmt: 'json', text: '{"mcpServers":{"notion":{"url":"..."}}}' },
 { fmt: 'cli', text: 'claude mcp add notion https://mcp.notion.com' },
 { fmt: 'npx', text: 'npx -y @modelcontextprotocol/server-github' },
 { fmt: 'url', text: 'https://mcp.linear.app/mcp' },
];
const PLUGIN_SAMPLES = [
 { fmt: 'gh', text: 'anthropics/claude-plugins-official' },
 { fmt: 'url', text: 'https://github.com/owner/my-plugin' },
 { fmt: 'zip', text: 'https://example.com/design-pack.zip' },
];

const t = (key, params) => I18n.t(key, params);
const esc = value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const transportLabel = tr => tr === 'stdio' ? 'Stdio' : tr === 'sse' ? 'SSE' : 'HTTP';

function toolsWord(count) {
 const n = Math.abs(Number(count) || 0), mod10 = n % 10, mod100 = n % 100;
 const key = mod10 === 1 && mod100 !== 11 ? 'mcp.tools.one'
  : (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) && I18n.has?.('mcp.tools.few')) ? 'mcp.tools.few'
  : 'mcp.tools.many';
 return t(key, { count: n });
}

function formatArgs(args) {
 return (args || []).map(a => /\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a).join(' ');
}

function splitArgs(line) {
 const out = [];
 let cur = '', q = '';
 const s = String(line || '').trim();
 for (let i = 0; i < s.length; i++) {
  const ch = s[i];
  if (q) {
   if (ch === '\\' && s[i + 1] === q) { cur += q; i++; continue; }
   if (ch === q) { q = ''; continue; }
   cur += ch;
  } else if (ch === '"' || ch === "'") {
   q = ch;
  } else if (/\s/.test(ch)) {
   if (cur) { out.push(cur); cur = ''; }
  } else {
   cur += ch;
  }
 }
 if (cur) out.push(cur);
 return out;
}

class McpSettings {
 constructor({ root, settings = null }) {
  this.root = root;
  this.settings = settings;
  if (!root) return;

  // Unified hub state
  this.tab = 'connectors'; // 'connectors' | 'plugins' | 'mcp'
  this.view = 'main';      // 'main' | 'edit' | 'import' | 'custom-connector'
  this.editingId = null;

  // Connectors state
  this.connQuery = '';
  this.connCategory = 'all';
  this.openTokenConn = '';
  this.busyConn = new Set();
  this.pendingConn = new Set();
  this.connItemsById = new Map();
  this.lastConnHtml = '';
  this.catKey = '';

  // MCP presets state
  this.openPresetField = '';
  this.busyPreset = new Set();

  // Plugins state
  this.pluginSampleIndex = 0;
  this.pluginFocused = false;
  this.pluginStaged = null;       // { token, plugin }
  this.pluginMarketplace = null;  // { name, owner, plugins: [...] }
  this.pluginExpanded = new Set();
  this.pluginConfirmRemove = new Map();
  this.busyPlugin = new Set();
  this.pluginTimer = 0;
  this.pluginScopeState = null;
  this.pluginScopeShut = 0;
  this.pluginScopeMenu = document.createElement('div');
  this.pluginScopeMenu.className = 'lang-menu ext-plugin-scope-menu';
  this.pluginScopeMenu.setAttribute('popover', '');
  this.pluginScopeMenu.setAttribute('role', 'dialog');
  this.pluginScopeMenu.setAttribute('aria-label', t('ext.plugin.scope'));
  (settings?.dialog || root).append(this.pluginScopeMenu);
  this.bindPluginScopeMenu();

  // MCP state
  this.expanded = new Set();
  this.stderrOpen = new Set();
  this.confirmRemove = new Map();
  this.parsed = null;
  this.parseTimer = 0;
  this.busyAdd = false;
  this.sampleIndex = 0;
  this.pasteFocused = false;

  this.build();

  if (window.MCP?.available) {
   this.unwatchMcp = MCP.watch(() => {
    this.syncTabBadges();
    if (this.view === 'main') {
     if (this.tab === 'connectors') this.renderConnectors();
     if (this.tab === 'mcp') this.renderList();
    }
   });
   MCP.load().then(() => {
    this.syncTabBadges();
    if (this.view === 'main') {
     if (this.tab === 'connectors') this.renderConnectors();
     if (this.tab === 'mcp') this.renderList();
    }
   });
  }

  if (window.Plugins?.available) {
   this.unwatchPlugins = Plugins.watch(() => {
    this.syncTabBadges();
    if (this.view === 'main' && this.tab === 'plugins') this.renderPlugins();
   });
   Plugins.load().then(() => {
    this.syncTabBadges();
    if (this.view === 'main' && this.tab === 'plugins') this.renderPlugins();
   });
  }
 }

 build() {
  this.root.innerHTML = `
   <div class="ext-view-main">
    <div class="ext-tabs" role="tablist" aria-label="${esc(t('settings.mcp'))}">
     <span class="ext-tabs-thumb" aria-hidden="true"></span>
     <button type="button" class="ext-tab is-active" role="tab" data-tab="connectors" aria-selected="true">
      <span>${esc(t('ext.tab.connectors'))}</span>
      <span class="ext-tab-count" data-count="connectors" hidden></span>
     </button>
     <button type="button" class="ext-tab" role="tab" data-tab="plugins" aria-selected="false">
      <span>${esc(t('ext.tab.plugins'))}</span>
      <span class="ext-tab-count" data-count="plugins" hidden></span>
     </button>
     <button type="button" class="ext-tab" role="tab" data-tab="mcp" aria-selected="false">
      <span>${esc(t('ext.tab.mcp'))}</span>
      <span class="ext-tab-count" data-count="mcp" hidden></span>
     </button>
    </div>

    <!-- TAB 1: CONNECTORS -->
    <div class="ext-pane" data-pane="connectors">
     <p class="settings-lead">${esc(t('ext.conn.lead'))}</p>
     <div class="ext-conn-toolbar">
      <div class="ext-search-box">
       ${SEARCH_SVG}
       <input type="text" class="ext-search-input" placeholder="${esc(t('ext.conn.search'))}" autocomplete="off" spellcheck="false">
      </div>
      <button type="button" class="settings-button ext-add-custom-btn">${PLUS_MINI_SVG}<span>${esc(t('ext.conn.addCustom'))}</span></button>
     </div>
     <div class="ext-cat-bar" role="group"></div>
     <p class="settings-status ext-conn-status" role="status"></p>
     <div class="ext-conn-content"></div>
    </div>

    <!-- TAB 2: PLUGINS -->
    <div class="ext-pane" data-pane="plugins" hidden>
     <p class="settings-lead">${esc(t('ext.plugin.lead'))}</p>
     <div class="mcp-quick ext-plugin-quick">
      <div class="mcp-quick-head">
       <span class="mcp-quick-title">${esc(t('ext.plugin.quickTitle'))}</span>
       <span class="mcp-quick-formats"><span data-pfmt="gh">GitHub</span> · <span data-pfmt="url">marketplace.json</span> · <span data-pfmt="zip">.zip</span></span>
      </div>
      <div class="mcp-paste-shell">
       <div class="mcp-paste-field ext-plugin-field">
        <div class="mcp-paste-ghost" aria-hidden="true">
         <span class="mcp-paste-ask">${esc(t('ext.plugin.pastePlaceholder'))}</span>
         <span class="mcp-paste-sample ext-plugin-sample"><span class="mcp-paste-sample-text ext-plugin-sample-text">${esc(PLUGIN_SAMPLES[0].text)}</span><i class="mcp-paste-caret"></i><kbd class="composer-key mcp-paste-key">${esc(PASTE_KEY)}</kbd></span>
        </div>
        <textarea class="mcp-paste-input ext-plugin-input" rows="2" spellcheck="false" aria-label="${esc(t('ext.plugin.pastePlaceholder'))}"></textarea>
       </div>
       <div class="mcp-paste-preview ext-plugin-preview" hidden></div>
       <div class="mcp-paste-foot">
        <div class="mcp-quick-actions">
         <button type="button" class="settings-button ext-plugin-pick-folder">${esc(t('ext.plugin.pickFolder'))}</button>
         <button type="button" class="settings-button ext-plugin-pick-zip">${esc(t('ext.plugin.pickZip'))}</button>
        </div>
        <button type="button" class="settings-button is-primary ext-plugin-install-btn" disabled>${esc(t('ext.plugin.card.install'))}</button>
       </div>
      </div>
      <p class="settings-status ext-plugin-status" role="status"></p>
     </div>

     <div class="ext-plugin-market" hidden></div>
     <div class="ext-plugin-installed-wrap"></div>
     <div class="ext-plugin-starters-wrap"></div>

     <div class="mcp-footer">
      <span class="mcp-footer-note">${esc(t('ext.plugin.compatNote'))}</span>
      <button type="button" class="mcp-link-btn ext-plugin-open-dir">${esc(t('ext.plugin.openFolder'))}</button>
     </div>
    </div>

    <!-- TAB 3: MCP -->
    <div class="ext-pane" data-pane="mcp" hidden>
     <p class="settings-lead">${esc(t('mcp.settings.lead'))}</p>
     <div class="mcp-quick ext-mcp-quick">
      <div class="mcp-quick-head">
       <span class="mcp-quick-title">${esc(t('mcp.settings.pasteTitle'))}</span>
       <span class="mcp-quick-formats"><span data-fmt="json">JSON</span> · <span data-fmt="npx">npx</span> · <span data-fmt="uvx">uvx</span> · <span data-fmt="cli">claude mcp add</span> · <span data-fmt="url">URL</span></span>
      </div>
      <div class="mcp-paste-shell">
       <div class="mcp-paste-field ext-mcp-field">
        <div class="mcp-paste-ghost" aria-hidden="true">
         <span class="mcp-paste-ask">${esc(t('mcp.settings.pastePlaceholder'))}</span>
         <span class="mcp-paste-sample ext-mcp-sample"><span class="mcp-paste-sample-text ext-mcp-sample-text">${esc(PASTE_SAMPLES[0].text)}</span><i class="mcp-paste-caret"></i><kbd class="composer-key mcp-paste-key">${esc(PASTE_KEY)}</kbd></span>
        </div>
        <textarea class="mcp-paste-input ext-mcp-input" rows="3" spellcheck="false" aria-label="${esc(t('mcp.settings.pastePlaceholder'))}"></textarea>
       </div>
       <div class="mcp-paste-preview ext-mcp-preview" hidden></div>
       <div class="mcp-paste-foot">
        <div class="mcp-quick-actions">
         <button type="button" class="settings-button mcp-open-manual">${esc(t('mcp.settings.manual'))}</button>
         <button type="button" class="settings-button mcp-open-import">${esc(t('mcp.settings.import'))}</button>
        </div>
        <button type="button" class="settings-button is-primary mcp-paste-add" disabled>${esc(t('mcp.card.connect'))}</button>
       </div>
      </div>
      <p class="settings-status mcp-quick-status" role="status"></p>
     </div>

     <div class="ext-sec-group ext-mcp-connected-wrap" hidden>
      <div class="mcp-section-head ext-mcp-connected-head">
       <span class="settings-label">${esc(t('ext.section.connected'))}</span>
       <span class="mcp-count"></span>
      </div>
      <div class="mcp-list ext-v1-rows"></div>
     </div>
     <div class="mcp-empty" hidden>
      <div class="mcp-empty-icon" aria-hidden="true">${Glyphs.mcp}</div>
      <p class="mcp-empty-text">${esc(t('mcp.settings.empty'))}</p>
     </div>

     <div class="ext-mcp-presets-wrap"></div>

     <div class="mcp-footer">
      <span class="mcp-footer-note">${esc(t('mcp.settings.secretsNote'))}</span>
      <button type="button" class="mcp-link-btn mcp-open-config">${esc(t('mcp.settings.openConfig'))}</button>
     </div>
    </div>
   </div>

   <div class="mcp-view-edit" hidden></div>
   <div class="mcp-view-import" hidden></div>
   <div class="ext-view-custom" hidden></div>`;

  // Core refs
  this.mainView = this.root.querySelector('.ext-view-main');
  this.editView = this.root.querySelector('.mcp-view-edit');
  this.importView = this.root.querySelector('.mcp-view-import');
  this.customView = this.root.querySelector('.ext-view-custom');

  // Tabs
  this.tabsBar = this.root.querySelector('.ext-tabs');
  this.tabsThumb = this.root.querySelector('.ext-tabs-thumb');
  for (const btn of this.root.querySelectorAll('.ext-tab')) {
   btn.addEventListener('click', () => this.setTab(btn.dataset.tab));
  }

  // Connectors refs & bindings
  this.connSearch = this.root.querySelector('.ext-search-input');
  this.connCatBar = this.root.querySelector('.ext-cat-bar');
  this.connStatus = this.root.querySelector('.ext-conn-status');
  this.connContent = this.root.querySelector('.ext-conn-content');
  this.connSearch.addEventListener('input', () => {
   this.connQuery = this.connSearch.value.trim().toLowerCase();
   this.renderConnectors({ glide: true });
  });
  this.root.querySelector('.ext-add-custom-btn').addEventListener('click', () => this.openCustomConnector(null));

  if (typeof ResizeObserver !== 'undefined') {
   this.thumbObserver = new ResizeObserver(() => {
    this.syncTabThumb(false);
    this.syncCatThumb(false);
   });
   this.thumbObserver.observe(this.tabsBar);
   this.thumbObserver.observe(this.connCatBar);
  }

  // Plugins refs & bindings
  this.pluginQuickBox = this.root.querySelector('.ext-plugin-quick');
  this.pluginField = this.root.querySelector('.ext-plugin-field');
  this.pluginSample = this.root.querySelector('.ext-plugin-sample');
  this.pluginSampleText = this.root.querySelector('.ext-plugin-sample-text');
  this.pluginFormatTags = [...this.root.querySelectorAll('[data-pfmt]')];
  this.pluginInput = this.root.querySelector('.ext-plugin-input');
  this.pluginPreview = this.root.querySelector('.ext-plugin-preview');
  this.pluginInstallBtn = this.root.querySelector('.ext-plugin-install-btn');
  this.pluginStatus = this.root.querySelector('.ext-plugin-status');
  this.pluginMarketEl = this.root.querySelector('.ext-plugin-market');
  this.pluginInstalledWrap = this.root.querySelector('.ext-plugin-installed-wrap');
  this.pluginStartersWrap = this.root.querySelector('.ext-plugin-starters-wrap');

  this.pluginSample.addEventListener('animationiteration', () => {
   this.pluginSampleIndex = (this.pluginSampleIndex + 1) % PLUGIN_SAMPLES.length;
   this.applyPluginSample();
  });
  this.pluginInput.addEventListener('input', () => { this.sizeTextarea(this.pluginInput, 46); this.syncPluginDemo(); this.onPluginInput(); });
  this.pluginInput.addEventListener('focus', () => { this.pluginFocused = true; this.syncPluginDemo(); });
  this.pluginInput.addEventListener('blur', () => { this.pluginFocused = false; this.syncPluginDemo(); });
  this.pluginInstallBtn.addEventListener('click', () => this.submitPluginInstall());
  this.root.querySelector('.ext-plugin-pick-folder').addEventListener('click', () => this.pickLocalPlugin('folder'));
  this.root.querySelector('.ext-plugin-pick-zip').addEventListener('click', () => this.pickLocalPlugin('zip'));
  this.root.querySelector('.ext-plugin-open-dir').addEventListener('click', () => window.Plugins?.openFolder?.());

  // MCP refs & bindings
  this.quickBox = this.root.querySelector('.ext-mcp-quick');
  this.pasteField = this.root.querySelector('.ext-mcp-field');
  this.pasteSample = this.root.querySelector('.ext-mcp-sample');
  this.pasteSampleText = this.root.querySelector('.ext-mcp-sample-text');
  this.formatTags = [...this.root.querySelectorAll('[data-fmt]')];
  this.pasteInput = this.root.querySelector('.ext-mcp-input');
  this.pastePreview = this.root.querySelector('.ext-mcp-preview');
  this.pasteAddBtn = this.root.querySelector('.mcp-paste-add');
  this.quickStatus = this.root.querySelector('.mcp-quick-status');
  this.listEl = this.root.querySelector('.mcp-list');
  this.emptyEl = this.root.querySelector('.mcp-empty');
  this.connectedWrapEl = this.root.querySelector('.ext-mcp-connected-wrap');
  this.connectedHeadEl = this.root.querySelector('.ext-mcp-connected-head');
  this.presetsWrapEl = this.root.querySelector('.ext-mcp-presets-wrap');
  this.countEl = this.root.querySelector('.mcp-count');

  this.pasteSample.addEventListener('animationiteration', () => {
   this.sampleIndex = (this.sampleIndex + 1) % PASTE_SAMPLES.length;
   this.applyPasteSample();
  });
  this.pasteInput.addEventListener('input', () => { this.sizeTextarea(this.pasteInput, 60); this.syncPasteDemo(); this.scheduleParse(); });
  this.pasteInput.addEventListener('focus', () => { this.pasteFocused = true; this.syncPasteDemo(); });
  this.pasteInput.addEventListener('blur', () => { this.pasteFocused = false; this.syncPasteDemo(); });
  this.pasteAddBtn.addEventListener('click', () => this.submitPaste());
  this.root.querySelector('.mcp-open-manual').addEventListener('click', () => this.openEditor(null));
  this.root.querySelector('.mcp-open-import').addEventListener('click', () => this.openImport());
  this.root.querySelector('.mcp-open-config').addEventListener('click', () => MCP.openConfig());

  this.applyPasteSample();
  this.applyPluginSample();
  this.syncPasteDemo();
  this.syncPluginDemo();
  this.syncTabBadges();
  this.renderConnectors();
  this.renderPlugins();
  this.renderList();
  requestAnimationFrame(() => {
   this.syncTabThumb(false);
   this.syncCatThumb(false);
  });
 }

 positionSlider(bar, thumb, activeEl, animate) {
  if (!bar || !thumb || !activeEl) return;
  if (!activeEl.offsetWidth || !activeEl.offsetHeight) {
   bar.classList.remove('has-thumb');
   return;
  }
  const instant = !animate || !bar.classList.contains('has-thumb') || reducedMotion();
  if (instant) thumb.classList.add('is-instant');
  thumb.style.width = `${activeEl.offsetWidth}px`;
  thumb.style.height = `${activeEl.offsetHeight}px`;
  thumb.style.transform = `translate3d(${activeEl.offsetLeft}px, ${activeEl.offsetTop}px, 0)`;
  bar.classList.add('has-thumb');
  if (instant) {
   void thumb.offsetWidth;
   thumb.classList.remove('is-instant');
  }
 }

 syncTabThumb(animate = true) {
  const active = this.tabsBar?.querySelector('.ext-tab.is-active');
  this.positionSlider(this.tabsBar, this.tabsThumb, active, animate);
 }

 syncCatThumb(animate = true) {
  const thumb = this.connCatBar?.querySelector('.ext-cat-thumb');
  const active = this.connCatBar?.querySelector('.ext-cat-pill.is-on');
  this.positionSlider(this.connCatBar, thumb, active, animate);
 }

 setTab(next) {
  if (!['connectors', 'plugins', 'mcp'].includes(next)) return;
  const changed = this.tab !== next;
  this.tab = next;
  if (this.view !== 'main') this.switchView('main');
  for (const btn of this.root.querySelectorAll('.ext-tab')) {
   const active = btn.dataset.tab === next;
   btn.classList.toggle('is-active', active);
   btn.setAttribute('aria-selected', String(active));
  }
  this.syncTabThumb(changed);
  for (const pane of this.root.querySelectorAll('.ext-pane')) {
   const show = pane.dataset.pane === next;
   pane.hidden = !show;
   if (show && changed && !reducedMotion()) {
    pane.getAnimations().forEach(a => a.id === 'ext-pane' && a.cancel());
    pane.animate(
     [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
     { duration: 300, easing: GLIDE.easing, fill: 'backwards', id: 'ext-pane' }
    );
   }
  }
  this.syncPasteDemo();
  this.syncPluginDemo();
  if (next === 'connectors') {
   this.lastConnHtml = '';
   this.renderConnectors();
   requestAnimationFrame(() => this.syncCatThumb(false));
  } else if (next === 'plugins') this.renderPlugins();
  else this.renderList();
 }

 switchView(next) {
  this.view = next;
  this.mainView.hidden = next !== 'main';
  this.editView.hidden = next !== 'edit';
  this.importView.hidden = next !== 'import';
  this.customView.hidden = next !== 'custom-connector';
  this.syncPasteDemo();
  this.syncPluginDemo();
  if (next === 'main') {
   this.lastConnHtml = '';
   this.syncTabBadges();
   if (this.tab === 'connectors') this.renderConnectors();
   else if (this.tab === 'plugins') this.renderPlugins();
   else this.renderList();
   requestAnimationFrame(() => {
    this.syncTabThumb(false);
    this.syncCatThumb(false);
   });
  }
 }

 syncTabBadges() {
  const servers = window.MCP?.servers?.() || [];
  const connCount = window.Connectors
   ? Connectors.catalog.filter(c => {
    const s = Connectors.matchServer(c, servers);
    return s && s.enabled && s.status === 'connected';
   }).length + Connectors.customServers(servers).filter(s => s.enabled && s.status === 'connected').length
   : 0;
  const pluginCount = window.Plugins?.enabledCount?.() || 0;
  const mcpCount = servers.filter(s => s.enabled && s.status === 'connected').length;

  const map = { connectors: connCount, plugins: pluginCount, mcp: mcpCount };
  for (const [key, val] of Object.entries(map)) {
   const el = this.root.querySelector(`.ext-tab-count[data-count="${key}"]`);
   if (!el) continue;
   el.hidden = !val;
   el.textContent = val ? String(val) : '';
  }
  requestAnimationFrame(() => this.syncTabThumb(false));
 }

 sizeTextarea(el, minH = 60) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(190, Math.max(minH, el.scrollHeight))}px`;
 }

 // ==========================================================================
 // TAB 1: CONNECTORS (Curated Verified Catalog + "+ Custom Connector")
 // ==========================================================================

 setConnStatus(text, tone = '') {
  if (!this.connStatus) return;
  this.connStatus.textContent = text || '';
  this.connStatus.dataset.tone = tone || '';
 }

 renderConnectors({ glide = false } = {}) {
  if (!this.connContent || !window.Connectors) return;
  const servers = window.MCP?.servers?.() || [];
  const custom = Connectors.customServers(servers);
  const userCats = Connectors.userCategories(servers);
  const uncategorizedCustom = custom.filter(s => Connectors.categoryKeyOf(s) === 'custom');

  // Category filter pills: built-in presets + free filter + user-created custom categories + uncategorized custom
  const cats = [
   { id: 'all', label: t('ext.cat.all') },
   ...Connectors.presetCategories.map(id => ({ id, label: t(`ext.cat.${id}`) })),
   { id: 'free', label: t('ext.cat.free') },
   ...userCats.map(uc => ({ id: uc.id, label: uc.count > 1 ? `${uc.label} (${uc.count})` : uc.label })),
   ...(uncategorizedCustom.length ? [{ id: 'custom', label: `${t('ext.cat.custom')} (${uncategorizedCustom.length})` }] : []),
  ];
  const validCatIds = new Set(cats.map(c => c.id));
  if (!validCatIds.has(this.connCategory)) this.connCategory = 'all';

  const catKey = cats.map(c => `${c.id}:${c.label}`).join('|');
  if (this.catKey !== catKey) {
   this.catKey = catKey;
   this.connCatBar.classList.remove('has-thumb');
   this.connCatBar.innerHTML = `<span class="ext-cat-thumb" aria-hidden="true"></span>${cats.map(c =>
    `<button type="button" class="ext-cat-pill${this.connCategory === c.id ? ' is-on' : ''}" data-cat="${esc(c.id)}">${esc(c.label)}</button>`
   ).join('')}`;
   for (const btn of this.connCatBar.querySelectorAll('.ext-cat-pill')) {
    btn.addEventListener('click', () => {
     if (this.connCategory === btn.dataset.cat) return;
     this.connCategory = btn.dataset.cat;
     this.renderConnectors({ glide: true });
    });
   }
  } else {
   for (const btn of this.connCatBar.querySelectorAll('.ext-cat-pill')) {
    btn.classList.toggle('is-on', btn.dataset.cat === this.connCategory);
   }
  }
  this.syncCatThumb(glide);

  const q = this.connQuery;
  const matchQ = (name, desc, url, catLabel = '') => !q || `${name} ${desc} ${url} ${catLabel}`.toLowerCase().includes(q);
  const matchCat = item => {
   if (this.connCategory === 'all') return true;
   if (this.connCategory === 'free') return item.auth === 'free';
   return item.category === this.connCategory;
  };

  // Build unified card entries: catalog items + custom user connectors
  const catalogItems = Connectors.catalog
   .map(c => ({
    kind: 'catalog',
    id: c.id,
    connector: c,
    name: c.name,
    desc: t(c.descKey),
    url: c.url,
    category: c.category,
    categoryLabel: t(`ext.cat.${c.category}`),
    auth: c.auth,
    light: c.light,
    dark: c.dark,
    server: Connectors.matchServer(c, servers),
   }))
   .filter(item => matchCat(item) && matchQ(item.name, item.desc, item.url, item.categoryLabel));

  const customItems = custom
   .map(s => {
    const catKeyOf = Connectors.categoryKeyOf(s);
    const catLabel = Connectors.isPresetCategory(catKeyOf)
     ? t(`ext.cat.${catKeyOf}`)
     : catKeyOf.startsWith('user:')
      ? String(s.connectorCategory || '').trim()
      : t('ext.conn.badgeCustom');
    return {
     kind: 'custom',
     id: s.id,
     name: s.name,
     desc: s.description || s.url,
     url: s.url,
     category: catKeyOf,
     categoryLabel: catLabel,
     auth: s.oauthConnected ? 'oauth' : (s.secretHeaders?.length ? 'token' : 'custom'),
     light: '#2563EB',
     dark: '#60A5FA',
     server: s,
    };
   })
   .filter(item => matchCat(item) && matchQ(item.name, item.desc, item.url, item.categoryLabel));

  const all = [...customItems, ...catalogItems];
  // A connector being linked right now (or waiting for browser sign-in) stays in its place under "Other" until the link
  // really works: it moves up once, on success, instead of jumping up on click and back down on cancel.
  // Built-in catalog connectors that are logged out or disabled also stay in "Other" rather than lingering in "Connected".
  const isPlacedConnected = item => {
   const s = item.server;
   if (!s || this.pendingConn.has(item.id)) return false;
   if (item.kind === 'catalog' && (!s.enabled || s.status === 'auth_required')) return false;
   return true;
  };
  const connectedItems = all.filter(isPlacedConnected);
  const otherItems = all.filter(item => !isPlacedConnected(item));
  this.connItemsById = new Map(all.map(item => [item.id, item]));

  if (!all.length) {
   this.lastConnHtml = '';
   this.connContent.innerHTML = `<div class="mcp-empty"><p class="mcp-empty-text">${esc(t('ext.conn.noResults'))}</p></div>`;
   return;
  }

  const sections = [];
  if (connectedItems.length) {
   sections.push(`
    <div class="ext-sec-group" data-sec="connected">
     <div class="mcp-section-head ext-sec-head" data-glide-key="head:connected">
      <span class="settings-label">${esc(t('ext.section.connected'))}</span>
      <span class="mcp-count">${connectedItems.length}</span>
     </div>
     <div class="ext-v1-grid">${connectedItems.map(item => this.connectorCardHtml(item, true)).join('')}</div>
    </div>`);
  }
  if (otherItems.length) {
   sections.push(`
    <div class="ext-sec-group" data-sec="other">
     <div class="mcp-section-head ext-sec-head" data-glide-key="head:other">
      <span class="settings-label">${esc(t('ext.section.other'))}</span>
      <span class="mcp-count">${otherItems.length}</span>
     </div>
     <div class="ext-v1-grid">${otherItems.map(item => this.connectorCardHtml(item, false)).join('')}</div>
    </div>`);
  }
  const html = sections.join('');
  // The live MCP snapshot arrives several times while one connector links; a render that would change nothing must not
  // rebuild the grid, or every cell in flight would restart its glide and stutter.
  if (html === this.lastConnHtml) return;
  this.lastConnHtml = html;

  // FLIP: remember where every cell and section header is on screen (mid-flight positions included) before the rebuild.
  const glideKey = el => el.dataset.connId ? `cell:${el.dataset.connId}` : el.dataset.glideKey;
  const prevEls = this.connContent.querySelectorAll('.ext-v1-cell, [data-glide-key]');
  const animate = !reducedMotion() && prevEls.length > 0;
  const prevMap = animate
   ? new Map([...prevEls].map(el => [glideKey(el), { rect: el.getBoundingClientRect(), sec: el.closest('[data-sec]')?.dataset.sec || '' }]))
   : null;

  this.connContent.innerHTML = html;
  this.bindConnectorEvents();

  if (!prevMap) return;
  // Only promote elements within or near the visible scroll viewport so Chromium creates ~12 GPU layers instead of 66.
  const scroller = this.root.closest('.settings-body') || document.documentElement;
  const viewRect = scroller.getBoundingClientRect();
  const pad = 260;
  const inBand = r => r.bottom >= viewRect.top - pad && r.top <= viewRect.bottom + pad;

  let enterIdx = 0;
  for (const el of this.connContent.querySelectorAll('.ext-v1-cell, [data-glide-key]')) {
   const prev = prevMap.get(glideKey(el));
   const next = el.getBoundingClientRect();
   if (prev) {
    if (!inBand(prev.rect) && !inBand(next)) continue;
    const dx = prev.rect.left - next.left;
    const dy = prev.rect.top - next.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    const nextSec = el.closest('[data-sec]')?.dataset.sec || '';
    const changedSection = !!el.dataset.connId && prev.sec && nextSec && prev.sec !== nextSec;
    el.classList.add('is-gliding');
    if (changedSection) el.classList.add('is-moving-card');
    const flight = el.animate(
     [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
     { duration: 460, easing: GLIDE.easing, id: 'ext-glide' }
    );
    const land = () => el.classList.remove('is-gliding', 'is-moving-card');
    flight.finished.then(land, land);
   } else if ((glide || el.dataset.glideKey) && inBand(next)) {
    const delay = el.dataset.glideKey ? 40 : Math.min(enterIdx++ * 14, 140);
    el.animate(
     [{ opacity: 0, transform: 'translate3d(0, 8px, 0) scale(0.985)' }, { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }],
     { duration: 360, delay, easing: GLIDE.easing, fill: 'backwards', id: 'ext-glide' }
    );
   }
  }
 }

 connectorCardHtml(item, inConnected = !!item.server) {
  const srv = item.server;
  const st = srv?.status || 'none';
  const pending = this.pendingConn.has(item.id);
  const busy = this.busyConn.has(item.id) || st === 'connecting';
  const isConnected = st === 'connected';
  const isAuthReq = st === 'auth_required';
  const isAuthorizing = st === 'authorizing';
  const isError = st === 'error';
  const toolsCount = (srv?.tools || []).length;
  const showTokenBox = item.kind === 'catalog' && item.auth === 'token' && this.openTokenConn === item.id && !isConnected;

  const markHtml = item.kind === 'catalog' ? Connectors.mark(item.id) : Connectors.mark('custom');
  const iconStyle = (item.light || item.dark)
   ? ` style="--conn-light:${item.light || 'var(--fg-primary)'};--conn-dark:${item.dark || 'var(--fg-primary)'}"`
   : '';

  let subText = '';
  let subCls = '';
  if (busy) {
   subText = t('mcp.status.connecting');
  } else if (isConnected) {
   const parts = [toolsCount ? toolsWord(toolsCount) : t('mcp.status.connected')];
   if (item.kind === 'custom' && item.category !== 'custom' && item.categoryLabel) parts.unshift(item.categoryLabel);
   subText = parts.join(' · ');
   subCls = 'is-live';
  } else if (isAuthorizing) {
   subText = t('mcp.status.authorizing');
  } else if (isAuthReq) {
   subText = t('mcp.status.authRequired');
  } else if (isError) {
   subText = srv?.error || t('mcp.status.error');
   subCls = 'is-err';
  } else if (item.auth === 'free') {
   subText = t('ext.conn.subFree');
  } else if (item.auth === 'token') {
   subText = t('ext.conn.subToken');
  } else if (item.kind === 'custom' && item.categoryLabel) {
   subText = item.categoryLabel;
  } else {
   subText = t('ext.conn.subOauth');
  }

  let rightHtml = '';
  const disconnectBtn = `<button type="button" class="ext-v1-quiet-btn ext-conn-act" data-act="disconnect">${esc(t('ext.conn.disconnect'))}</button>`;
  if (isAuthorizing) {
   rightHtml = `<button type="button" class="ext-v1-quiet-btn ext-conn-act" data-act="cancel-auth">${esc(t('mcp.oauth.cancel'))}</button>`;
  } else if (pending) {
   rightHtml = '';
  } else if (inConnected && isAuthReq) {
   // A link whose sign-in lapsed can be signed into again or let go of entirely.
   rightHtml = `
    <div class="ext-v1-cell-acts is-shown">
     <button type="button" class="ext-v1-quiet-btn ext-conn-act" data-act="login">${esc(t('mcp.oauth.signIn'))}</button>
     ${disconnectBtn}
    </div>`;
  } else if (showTokenBox) {
   rightHtml = `<button type="button" class="ext-v1-quiet-btn ext-conn-act" data-act="close-token">${esc(t('mcp.oauth.cancel'))}</button>`;
  } else if (inConnected && srv) {
   rightHtml = `
    <div class="ext-v1-cell-acts">
     ${item.kind === 'custom' ? `<button type="button" class="mcp-icon-btn ext-conn-act" data-act="edit-custom" title="${esc(t('mcp.settings.edit'))}">${Glyphs.pencil}</button>` : ''}
     ${disconnectBtn}
    </div>`;
  } else {
   rightHtml = `<span class="ext-v1-plus" aria-hidden="true">${PLUS_MINI_SVG}</span>`;
  }

  const tokenDrawer = showTokenBox ? `
   <div class="ext-conn-token-box">
    <div class="ext-conn-token-row">
     <div class="mcp-sheet-secret-wrap">
      <input type="password" class="mcp-sheet-secret-input ext-conn-token-input" autocomplete="off" spellcheck="false" placeholder="${esc(item.connector.tokenPlaceholder || 'Token…')}">
      <button type="button" class="mcp-sheet-eye ext-conn-token-eye" aria-label="${esc(t('settings.key.show'))}" aria-pressed="false">${Glyphs.eye}</button>
     </div>
     <button type="button" class="settings-button is-primary ext-conn-token-go">${esc(t('mcp.card.connect'))}</button>
    </div>
    ${item.connector.tokenHelpUrl ? `<p class="ext-conn-token-hint">${esc(t('ext.conn.tokenHint'))} <a href="${esc(item.connector.tokenHelpUrl)}" target="_blank" rel="noopener noreferrer">${esc(item.connector.tokenHelpHost || item.connector.tokenHelpUrl)}</a></p>` : ''}
   </div>` : '';

  const clickable = !inConnected && !showTokenBox && !busy && !isAuthorizing;

  return `
   <div class="ext-v1-cell${isConnected ? ' is-connected' : ''}${isError ? ' is-error' : ''}${showTokenBox ? ' is-token-open' : ''}${clickable ? ' is-clickable' : ''}" data-conn-id="${esc(item.id)}"${clickable ? ' role="button" tabindex="0"' : ''}>
    <div class="ext-v1-head">
     <span class="ext-v1-mark"${iconStyle} aria-hidden="true">${markHtml}</span>
     ${rightHtml}
    </div>
    <span class="ext-v1-name">${esc(item.name)}</span>
    <p class="ext-v1-desc" title="${esc(item.desc)}">${esc(item.desc)}</p>
    <span class="ext-v1-sub ${subCls}" title="${esc(subText)}">${esc(subText)}</span>
    ${tokenDrawer}
   </div>`;
 }

 bindConnectorEvents() {
  const byId = this.connItemsById || new Map();
  for (const cell of this.connContent.querySelectorAll('.ext-v1-cell')) {
   const item = byId.get(cell.dataset.connId);
   if (!item) continue;

   cell.addEventListener('click', async e => {
    const actBtn = e.target.closest('.ext-conn-act');
    if (actBtn) {
     e.stopPropagation();
     const act = actBtn.dataset.act;
     if (act === 'connect') await this.connectConnector(item);
     else if (act === 'close-token') { this.openTokenConn = ''; this.renderConnectors(); }
     else if (act === 'login' && item.server) await this.loginConnector(item.server.id, { connId: item.id, removeOnFail: false });
     else if (act === 'cancel-auth' && item.server) MCP.authCancel(item.server.id);
     else if (act === 'disconnect' && item.server) {
      await this.disconnectConnector(item);
     } else if (act === 'edit-custom' && item.server) {
      this.openCustomConnector(item.server);
     }
     return;
    }

    const eye = e.target.closest('.ext-conn-token-eye');
    if (eye) {
     e.stopPropagation();
     const inp = eye.previousElementSibling;
     const show = inp.type === 'password';
     inp.type = show ? 'text' : 'password';
     eye.setAttribute('aria-pressed', String(show));
     eye.classList.toggle('is-revealed', show);
     return;
    }

    const tokenGo = e.target.closest('.ext-conn-token-go');
    if (tokenGo) {
     e.stopPropagation();
     const inp = cell.querySelector('.ext-conn-token-input');
     const val = inp?.value.trim() || '';
     if (!val) { inp?.focus(); return; }
     await this.connectTokenConnector(item, val);
     return;
    }

    if (e.target.closest('.ext-conn-token-box')) return;

    // Clicking anywhere on an unconnected quiet cell connects directly (like Settings -> Providers)!
    if (cell.classList.contains('is-clickable')) {
     await this.connectConnector(item);
    }
   });

   cell.addEventListener('keydown', async e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === cell && cell.classList.contains('is-clickable')) {
     e.preventDefault();
     await this.connectConnector(item);
    }
   });

   const tokenInput = cell.querySelector('.ext-conn-token-input');
   tokenInput?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
     e.preventDefault();
     const val = tokenInput.value.trim();
     if (val) this.connectTokenConnector(item, val);
    }
   });
  }
 }

 async disconnectConnector(item) {
  if (!item?.server) return;
  this.setConnStatus('');
  this.busyConn.delete(item.id);
  this.pendingConn.delete(item.id);
  // Remove all server entries matching this catalog connector (in case it was also added via MCP preset/URL)
  const norm = u => String(u || '').trim().replace(/\/+$/, '').toLowerCase();
  const targetUrl = norm(item.url);
  const matching = (window.MCP?.servers?.() || []).filter(s =>
   s.id === item.server.id
   || (item.kind === 'catalog' && (s.connectorId === item.id || (targetUrl && norm(s.url) === targetUrl)))
  );
  const ids = matching.length ? matching.map(s => s.id) : [item.server.id];
  for (const id of ids) await MCP.remove(id);
  await MCP.refreshList();
  this.syncTabBadges();
  this.renderConnectors();
 }

 async connectConnector(item) {
  this.setConnStatus('');
  // Token-based catalog connector (like GitHub): open sleek inline encrypted token field!
  if (item.kind === 'catalog' && item.auth === 'token' && !item.server) {
   this.openTokenConn = this.openTokenConn === item.id ? '' : item.id;
   this.renderConnectors();
   this.connContent.querySelector(`.ext-v1-cell[data-conn-id="${CSS.escape(item.id)}"] .ext-conn-token-input`)?.focus();
   return;
  }

  const wasNew = !item.server;
  const keepInPlace = wasNew || (item.kind === 'catalog' && (!item.server.enabled || item.server.status === 'auth_required'));
  this.busyConn.add(item.id);
  if (keepInPlace) this.pendingConn.add(item.id);
  this.renderConnectors();
  let handedToLogin = false;
  try {
   let res;
   if (item.server) {
    if (item.server.status === 'auth_required' && item.server.enabled) {
     res = { ok: false, authRequired: true, server: item.server };
    } else {
     res = await MCP.toggle(item.server.id, true);
    }
   } else {
    res = await MCP.add({
     name: item.name,
     transport: item.connector?.transport || (/\/sse(?:[?#]|$)/i.test(item.url) ? 'sse' : 'http'),
     url: item.url,
     connectorId: item.id,
     description: item.desc,
     replaceExisting: true,
    }, { connectNow: true });
   }
   await MCP.refreshList();
   if (res?.authRequired && res.server?.id) {
    handedToLogin = true;
    this.busyConn.delete(item.id);
    await this.loginConnector(res.server.id, { connId: item.id, removeOnFail: wasNew });
    return;
   }
   if (wasNew && (!res?.ok || !res?.connected) && res?.server?.id) {
    await MCP.remove(res.server.id);
    await MCP.refreshList();
   }
   if (!res?.ok || (!res?.connected && res?.connectError)) {
    this.setConnStatus(res?.connectError || res?.error || '', 'error');
   }
  } finally {
   if (!handedToLogin) {
    this.busyConn.delete(item.id);
    this.pendingConn.delete(item.id);
    this.syncTabBadges();
    this.renderConnectors();
   }
  }
 }

 async connectTokenConnector(item, rawToken) {
  this.busyConn.add(item.id);
  this.pendingConn.add(item.id);
  this.openTokenConn = '';
  this.setConnStatus('');
  this.renderConnectors();
  try {
   const prefix = item.connector?.tokenPrefix || 'Bearer ';
   const headerName = item.connector?.tokenHeader || 'Authorization';
   const value = prefix && !rawToken.toLowerCase().startsWith(prefix.trim().toLowerCase()) ? `${prefix}${rawToken}` : rawToken;
   const res = await MCP.add({
    name: item.name,
    transport: 'http',
    url: item.url,
    headers: { [headerName]: value },
    connectorId: item.id,
    description: item.desc,
    replaceExisting: true,
   }, { connectNow: true });
   if (!res?.connected && res?.server?.id) {
    await MCP.remove(res.server.id);
   }
   await MCP.refreshList();
   if (!res?.connected) this.setConnStatus(res?.connectError || res?.error || '', 'error');
  } finally {
   this.busyConn.delete(item.id);
   this.pendingConn.delete(item.id);
   this.syncTabBadges();
   this.renderConnectors();
  }
 }

 async loginConnector(serverId, { connId = '', removeOnFail = false } = {}) {
  this.setConnStatus(t('mcp.status.authorizing'));
  let authRes = null;
  try {
   authRes = await MCP.authLogin(serverId);
   if (!authRes?.connected && removeOnFail) {
    await MCP.remove(serverId);
   }
   await MCP.refreshList();
  } finally {
   if (connId) {
    this.pendingConn.delete(connId);
    this.busyConn.delete(connId);
   }
   this.syncTabBadges();
   this.renderConnectors();
  }
  if (authRes?.connected) this.setConnStatus('');
  else if (authRes?.cancelled) this.setConnStatus('');
  else this.setConnStatus(authRes?.error || '', 'error');
 }

 // Custom Connector subview ("+ Custom connector") with category presets + custom category naming
 openCustomConnector(server = null) {
  const editing = !!server;
  const s = server || { name: '', url: '', description: '', connectorCategory: '', oauthClientId: '', hasOAuthClientSecret: false, headers: {}, secretHeaders: [] };
  const hasAuthHeader = s.secretHeaders?.some(h => h.key.toLowerCase() === 'authorization');
  const firstCustomHeader = (s.secretHeaders || []).find(h => h.key.toLowerCase() !== 'authorization')
   || Object.entries(s.headers || {}).map(([key, value]) => ({ key, value }))[0];
  let authMode = hasAuthHeader ? 'bearer' : firstCustomHeader ? 'header' : 'oauth';

  // Determine initial category selection: saved category (if editing) or currently browsed category (if creating)
  const servers = window.MCP?.servers?.() || [];
  const existingUserCats = window.Connectors?.userCategories(servers) || [];
  const rawCat = String(s.connectorCategory || '').trim();
  let catChoice = '';
  let customCatDraft = '';
  if (editing) {
   const key = Connectors.categoryKeyOf(s);
   if (!rawCat || key === 'custom') catChoice = '';
   else if (Connectors.isPresetCategory(key)) catChoice = key;
   else { catChoice = '__new__'; customCatDraft = rawCat; }
  } else {
   if (Connectors.isPresetCategory(this.connCategory)) catChoice = this.connCategory;
   else if (this.connCategory.startsWith('user:')) {
    const matched = existingUserCats.find(u => u.id === this.connCategory);
    if (matched) { catChoice = '__new__'; customCatDraft = matched.label; }
   }
  }

  const presetChips = (Connectors.presetCategories || []).map(id => ({ id, label: t(`ext.cat.${id}`) }));
  const reuseChips = existingUserCats
   .filter(uc => !customCatDraft || uc.label.toLowerCase() !== customCatDraft.toLowerCase())
   .map(uc => ({ id: `reuse:${uc.label}`, label: uc.label }));

  this.customView.innerHTML = `
   <div class="mcp-sub-head">
    <button type="button" class="mcp-back">${BACK_SVG}<span>${esc(t('mcp.settings.back'))}</span></button>
    <h3 class="mcp-edit-title">${esc(editing ? t('ext.conn.editCustomTitle') : t('ext.conn.newCustomTitle'))}</h3>
   </div>
   <div class="mcp-form">
    <div class="mcp-field">
     <label class="mcp-field-label">${esc(t('mcp.settings.nameLabel'))}</label>
     <input class="mcp-field-input" name="name" value="${esc(s.name)}" placeholder="Slack, Jira, Spotify, Home API…">
    </div>
    <div class="mcp-field">
     <label class="mcp-field-label">${esc(t('mcp.settings.urlLabel'))}</label>
     <input class="mcp-field-input is-mono" name="url" value="${esc(s.url)}" placeholder="https://mcp.example.com/mcp">
    </div>
    <div class="mcp-field">
     <label class="mcp-field-label">${esc(t('ext.conn.descLabel'))}</label>
     <input class="mcp-field-input" name="description" value="${esc(s.description || '')}" placeholder="${esc(t('ext.conn.descPlaceholder'))}">
    </div>
    <div class="mcp-field">
     <label class="mcp-field-label">${esc(t('ext.conn.catLabel'))}</label>
     <div class="ext-cat-picker" role="group" aria-label="${esc(t('ext.conn.catLabel'))}">
      <button type="button" class="ext-cat-chip${catChoice === '' ? ' is-on' : ''}" data-cchoice="">${esc(t('ext.cat.custom'))}</button>
      ${presetChips.map(c => `<button type="button" class="ext-cat-chip${catChoice === c.id ? ' is-on' : ''}" data-cchoice="${esc(c.id)}">${esc(c.label)}</button>`).join('')}
      ${reuseChips.map(c => `<button type="button" class="ext-cat-chip${catChoice === c.id ? ' is-on' : ''}" data-cchoice="${esc(c.id)}">${esc(c.label)}</button>`).join('')}
      <button type="button" class="ext-cat-chip is-new${catChoice === '__new__' ? ' is-on' : ''}" data-cchoice="__new__">+ ${esc(t('ext.conn.catCustomNew'))}</button>
     </div>
     <input class="mcp-field-input ext-custom-cat-input" name="customCategory" value="${esc(customCatDraft)}" placeholder="${esc(t('ext.conn.catCustomPlaceholder'))}" maxlength="48"${catChoice === '__new__' ? '' : ' hidden'}>
    </div>
    <div class="mcp-field">
     <label class="mcp-field-label">${esc(t('ext.conn.authLabel'))}</label>
     <div class="mcp-seg" role="group">
      <button type="button" class="mcp-seg-btn${authMode === 'oauth' ? ' is-on' : ''}" data-auth="oauth">${esc(t('ext.conn.authOauth'))}</button>
      <button type="button" class="mcp-seg-btn${authMode === 'bearer' ? ' is-on' : ''}" data-auth="bearer">${esc(t('ext.conn.authBearer'))}</button>
      <button type="button" class="mcp-seg-btn${authMode === 'header' ? ' is-on' : ''}" data-auth="header">${esc(t('ext.conn.authHeader'))}</button>
     </div>
    </div>

    <div class="ext-auth-pane" data-ap="oauth"${authMode === 'oauth' ? '' : ' hidden'}>
     <p class="settings-hint">${esc(t('ext.conn.authOauthHint'))}</p>
     <details class="ext-oauth-adv"${s.oauthClientId ? ' open' : ''}>
      <summary>${esc(t('ext.conn.customOauthSummary'))}</summary>
      <div class="ext-oauth-adv-body">
       <div class="mcp-field">
        <label class="mcp-field-label">OAuth Client ID</label>
        <input class="mcp-field-input is-mono" name="oauthClientId" value="${esc(s.oauthClientId || '')}" placeholder="optional">
       </div>
       <div class="mcp-field">
        <label class="mcp-field-label">OAuth Client Secret</label>
        <input class="mcp-field-input is-mono" type="password" name="oauthClientSecret" value="" placeholder="${esc(s.hasOAuthClientSecret ? t('mcp.settings.secretSaved') : 'optional')}">
       </div>
      </div>
     </details>
    </div>

    <div class="ext-auth-pane" data-ap="bearer"${authMode === 'bearer' ? '' : ' hidden'}>
     <div class="mcp-field">
      <label class="mcp-field-label">${esc(t('ext.conn.bearerLabel'))}</label>
      <input class="mcp-field-input is-mono" type="password" name="bearerToken" value="" placeholder="${esc(hasAuthHeader ? t('mcp.settings.secretSaved') : 'sk_… / pat_…')}">
     </div>
    </div>

    <div class="ext-auth-pane" data-ap="header"${authMode === 'header' ? '' : ' hidden'}>
     <div class="mcp-kv-row">
      <input class="mcp-field-input is-mono" name="headerKey" value="${esc(firstCustomHeader?.key || '')}" placeholder="X-API-Key">
      <input class="mcp-field-input is-mono" type="password" name="headerVal" value="" placeholder="${esc(firstCustomHeader?.hasValue ? t('mcp.settings.secretSaved') : t('mcp.settings.valuePlaceholder'))}">
     </div>
    </div>

    <p class="settings-status ext-custom-status" role="status"></p>
    <div class="mcp-form-actions">
     <button type="button" class="settings-button is-primary ext-custom-save">${esc(t('mcp.settings.saveConnect'))}</button>
     <button type="button" class="settings-button ext-custom-cancel">${esc(t('mcp.card.later'))}</button>
     ${editing ? `<button type="button" class="settings-button ext-custom-del">${esc(t('mcp.card.remove'))}</button>` : ''}
    </div>
   </div>`;

  const customCatInput = this.customView.querySelector('[name="customCategory"]');
  for (const chip of this.customView.querySelectorAll('.ext-cat-chip')) {
   chip.addEventListener('click', () => {
    catChoice = chip.dataset.cchoice;
    for (const other of this.customView.querySelectorAll('.ext-cat-chip')) other.classList.toggle('is-on', other === chip);
    const isNew = catChoice === '__new__';
    customCatInput.hidden = !isNew;
    if (isNew) customCatInput.focus();
   });
  }

  for (const btn of this.customView.querySelectorAll('.mcp-seg-btn')) {
   btn.addEventListener('click', () => {
    authMode = btn.dataset.auth;
    for (const b of this.customView.querySelectorAll('.mcp-seg-btn')) b.classList.toggle('is-on', b === btn);
    for (const p of this.customView.querySelectorAll('.ext-auth-pane')) p.hidden = p.dataset.ap !== authMode;
   });
  }
  this.customView.querySelector('.mcp-back').addEventListener('click', () => this.switchView('main'));
  this.customView.querySelector('.ext-custom-cancel').addEventListener('click', () => this.switchView('main'));
  this.customView.querySelector('.ext-custom-del')?.addEventListener('click', async () => {
   await MCP.remove(server.id);
   await MCP.refreshList();
   this.switchView('main');
  });

  const statusEl = this.customView.querySelector('.ext-custom-status');
  const saveBtn = this.customView.querySelector('.ext-custom-save');
  saveBtn.addEventListener('click', async () => {
   const name = this.customView.querySelector('[name="name"]').value.trim();
   const url = this.customView.querySelector('[name="url"]').value.trim();
   const description = this.customView.querySelector('[name="description"]').value.trim();
   let connectorCategory = catChoice === '__new__'
    ? customCatInput.value.trim().slice(0, 48)
    : catChoice.startsWith('reuse:')
     ? catChoice.slice(6)
     : catChoice;
   if (connectorCategory) {
    const lowCat = connectorCategory.toLowerCase();
    const matchedPreset = (Connectors.presetCategories || []).find(id =>
     id === lowCat || String(t(`ext.cat.${id}`) || '').trim().toLowerCase() === lowCat
    );
    if (matchedPreset) connectorCategory = matchedPreset;
    else if (lowCat === 'custom' || lowCat === String(t('ext.cat.custom') || '').trim().toLowerCase()) connectorCategory = '';
   }

   if (!/^https?:\/\//i.test(url)) {
    statusEl.textContent = t('mcp.settings.needUrl');
    statusEl.dataset.tone = 'error';
    return;
   }

   const headers = {}, keptSecrets = [];
   let oauthClientId = '', oauthClientSecret = undefined;
   if (authMode === 'oauth') {
    oauthClientId = this.customView.querySelector('[name="oauthClientId"]').value.trim();
    const cs = this.customView.querySelector('[name="oauthClientSecret"]').value.trim();
    if (cs) oauthClientSecret = cs;
   } else if (authMode === 'bearer') {
    const tok = this.customView.querySelector('[name="bearerToken"]').value.trim();
    if (tok) headers.Authorization = /^bearer\s+/i.test(tok) ? tok : `Bearer ${tok}`;
    else if (hasAuthHeader) keptSecrets.push('Authorization');
   } else if (authMode === 'header') {
    const hk = this.customView.querySelector('[name="headerKey"]').value.trim();
    const hv = this.customView.querySelector('[name="headerVal"]').value.trim();
    if (hk) {
     if (hv) headers[hk] = hv;
     else if (firstCustomHeader?.hasValue && firstCustomHeader.key === hk) keptSecrets.push(hk);
    }
   }

   saveBtn.disabled = true;
   statusEl.textContent = t('mcp.status.connecting');
   statusEl.dataset.tone = '';

   const payload = {
    name: name || (() => { try { return new URL(url).hostname; } catch { return 'Connector'; } })(),
    transport: /\/sse(?:[?#]|$)/i.test(url) ? 'sse' : 'http',
    url,
    description,
    customConnector: true,
    connectorCategory,
    headers,
    secretHeaderKeys: keptSecrets,
    oauthClientId,
    ...(oauthClientSecret !== undefined ? { oauthClientSecret } : {}),
    keepExistingSecrets: true,
   };

   const res = editing
    ? await MCP.update(server.id, payload, { reconnect: true })
    : await MCP.add(payload, { connectNow: true });
   saveBtn.disabled = false;
   if (!res?.ok) {
    statusEl.textContent = res?.error || 'Error';
    statusEl.dataset.tone = 'error';
    return;
   }
   await MCP.refreshList();
   // Focus the category the user assigned so they immediately see it there (or stay in All)
   if (this.connCategory !== 'all') {
    const targetCat = Connectors.categoryKeyOf({ connectorCategory });
    if (this.connCategory !== targetCat) this.connCategory = targetCat;
   }
   if (res.authRequired && res.server?.id) {
    this.switchView('main');
    await this.loginConnector(res.server.id);
    return;
   }
   this.switchView('main');
  });

  this.switchView('custom-connector');
  this.customView.querySelector('[name="name"]').focus();
 }

 // ==========================================================================
 // TAB 2: PLUGINS (Quick Install + Marketplace + Installed + Starter Packs)
 // ==========================================================================

 applyPluginSample() {
  const sample = PLUGIN_SAMPLES[this.pluginSampleIndex] || PLUGIN_SAMPLES[0];
  if (this.pluginSampleText) this.pluginSampleText.textContent = sample.text;
  for (const tag of this.pluginFormatTags || []) tag.classList.toggle('is-lit', tag.dataset.pfmt === sample.fmt);
 }

 syncPluginDemo() {
  if (!this.pluginQuickBox || !this.pluginInput) return;
  const hasVal = this.pluginInput.value.length > 0;
  const focused = this.pluginFocused || document.activeElement === this.pluginInput;
  this.pluginField?.classList.toggle('has-value', hasVal);
  this.pluginField?.classList.toggle('is-focused', focused);
  this.pluginQuickBox.classList.toggle('is-demo-paused', hasVal || focused || this.view !== 'main' || this.tab !== 'plugins');
 }

 setPluginStatus(text, tone = '') {
  if (!this.pluginStatus) return;
  this.pluginStatus.textContent = text || '';
  this.pluginStatus.dataset.tone = tone || '';
 }

 onPluginInput() {
  clearTimeout(this.pluginTimer);
  const raw = this.pluginInput.value.trim();
  this.setPluginStatus('');
  if (this.pluginStaged?.token) {
   window.Plugins?.discard?.(this.pluginStaged.token);
   this.pluginStaged = null;
  }
  this.pluginPreview.hidden = true;
  this.pluginPreview.innerHTML = '';
  this.pluginMarketplace = null;
  this.pluginMarketEl.hidden = true;
  this.pluginMarketEl.innerHTML = '';
  this.pluginInstallBtn.disabled = !raw;
 }

 async pickLocalPlugin(kind) {
  if (!window.Plugins?.available) return;
  const picked = await Plugins.pickLocal(kind);
  if (!picked) return;
  this.pluginInput.value = picked;
  this.sizeTextarea(this.pluginInput, 46);
  this.syncPluginDemo();
  this.onPluginInput();
  await this.submitPluginInstall();
 }

 async submitPluginInstall() {
  if (!window.Plugins?.available) return;
  // If already staged in preview with secrets ready, commit it!
  if (this.pluginStaged?.token) {
   const secretsByServer = {};
   for (const inp of this.pluginPreview.querySelectorAll('.mcp-preview-secret-input')) {
    const srv = inp.dataset.serverName, kind = inp.dataset.kind, key = inp.dataset.key, val = inp.value.trim();
    if (!srv || !key || !val) continue;
    if (!secretsByServer[srv]) secretsByServer[srv] = { env: {}, headers: {} };
    if (kind === 'header') secretsByServer[srv].headers[key] = val;
    else secretsByServer[srv].env[key] = val;
   }
   this.pluginInstallBtn.disabled = true;
   this.setPluginStatus(t('ext.plugin.installing'));
   const res = await Plugins.commit(this.pluginStaged.token, { secretsByServer, connectMcp: true });
   this.pluginStaged = null;
   this.pluginInput.value = '';
   this.sizeTextarea(this.pluginInput, 46);
   this.syncPluginDemo();
   this.pluginPreview.hidden = true;
   this.pluginPreview.innerHTML = '';
   await Promise.all([Plugins.refresh(), window.MCP?.refreshList?.()]);
   this.syncTabBadges();
   this.renderPlugins();
   if (res?.ok) this.setPluginStatus(t('ext.plugin.installedOk', { name: res.plugin?.displayName || res.plugin?.name || 'Plugin' }));
   else this.setPluginStatus(res?.error || 'Error', 'error');
   return;
  }

  const raw = this.pluginInput.value.trim();
  if (!raw) return;
  this.pluginInstallBtn.disabled = true;
  this.setPluginStatus(t('ext.plugin.loading'));
  const ready = await Plugins.prepare(raw, '');
  if (ready?.marketplace) {
   this.pluginMarketplace = ready.marketplace;
   this.setPluginStatus('');
   this.pluginInstallBtn.disabled = false;
   this.renderMarketplace();
   return;
  }
  if (!ready?.token) {
   this.pluginInstallBtn.disabled = false;
   this.setPluginStatus(ready?.error || t('ext.plugin.loadError'), 'error');
   return;
  }

  const p = ready.plugin;
  const missing = (p.mcpServers || []).flatMap(s => (s.missingSecrets || []).map(ms => ({ server: s.name, ...ms })));
  if (missing.length) {
   // Show inline encrypted secret inputs in preview before final commit!
   this.pluginStaged = ready;
   this.setPluginStatus('');
   this.pluginPreview.hidden = false;
   this.pluginPreview.innerHTML = `
    <div class="mcp-preview-head">${esc(p.displayName || p.name)} · ${esc(t('ext.plugin.needsKeys'))}</div>
    ${missing.map(m => `
     <div class="mcp-preview-secret">
      <label class="mcp-preview-secret-label">${esc(`${m.server} · ${m.key}`)}</label>
      <input class="mcp-preview-secret-input" type="password" autocomplete="off" spellcheck="false"
       data-server-name="${esc(m.server)}" data-kind="${esc(m.kind)}" data-key="${esc(m.key)}"
       placeholder="${esc(m.placeholder || t('mcp.card.secretPlaceholder'))}">
     </div>`).join('')}`;
   this.pluginInstallBtn.disabled = false;
   this.pluginPreview.querySelector('.mcp-preview-secret-input')?.focus();
   return;
  }

  // No missing secrets -> commit right away!
  this.setPluginStatus(t('ext.plugin.installing'));
  const res = await Plugins.commit(ready.token, { connectMcp: true });
  this.pluginInput.value = '';
  this.sizeTextarea(this.pluginInput, 46);
  this.syncPluginDemo();
  await Promise.all([Plugins.refresh(), window.MCP?.refreshList?.()]);
  this.syncTabBadges();
  this.renderPlugins();
  if (res?.ok) this.setPluginStatus(t('ext.plugin.installedOk', { name: res.plugin?.displayName || res.plugin?.name || 'Plugin' }));
  else this.setPluginStatus(res?.error || 'Error', 'error');
 }

 renderMarketplace() {
  const mk = this.pluginMarketplace;
  if (!mk?.plugins?.length) { this.pluginMarketEl.hidden = true; return; }
  const installedIds = new Set(Plugins.list().map(p => p.id));
  this.pluginMarketEl.hidden = false;
  this.pluginMarketEl.innerHTML = `
   <div class="mcp-section-head">
    <span class="settings-label">${esc(t('ext.plugin.marketplaceTitle', { name: mk.name }))}</span>
    <span class="mcp-count">${mk.plugins.length}</span>
   </div>
   <div class="ext-market-list">
    ${mk.plugins.map((item, idx) => {
     const already = installedIds.has(item.name.toLowerCase());
     const busy = this.busyPlugin.has(`mk:${idx}`);
     return `
      <div class="ext-market-row">
       <div class="ext-market-info">
        <div class="ext-market-name">${esc(item.displayName || item.name)}${item.version ? ` <span class="mcp-tr-tag">v${esc(item.version)}</span>` : ''}</div>
        ${item.description ? `<p class="ext-market-desc">${esc(item.description)}</p>` : ''}
       </div>
       <button type="button" class="settings-button ${already ? '' : 'is-primary'} ext-market-install" data-idx="${idx}" ${busy ? 'disabled' : ''}>${esc(busy ? t('ext.plugin.installing') : already ? t('ext.plugin.card.update') : t('ext.plugin.card.install'))}</button>
      </div>`;
    }).join('')}
   </div>`;

  for (const btn of this.pluginMarketEl.querySelectorAll('.ext-market-install')) {
   btn.addEventListener('click', async () => {
    const idx = Number(btn.dataset.idx);
    const item = mk.plugins[idx];
    if (!item?.installUrl) return;
    this.busyPlugin.add(`mk:${idx}`);
    this.renderMarketplace();
    const res = await Plugins.install(item.installUrl, { name: item.name });
    this.busyPlugin.delete(`mk:${idx}`);
    await Promise.all([Plugins.refresh(), window.MCP?.refreshList?.()]);
    this.syncTabBadges();
    this.renderPlugins();
    this.renderMarketplace();
    if (res?.ok) this.setPluginStatus(t('ext.plugin.installedOk', { name: res.plugin?.displayName || item.name }));
    else this.setPluginStatus(res?.error || 'Error', 'error');
   });
  }
 }

 renderPlugins() {
  if (!this.pluginInstalledWrap || !this.pluginStartersWrap) return;
  const installed = window.Plugins?.list?.() || [];
  const starters = window.Plugins?.starters?.() || [];
  const starterById = new Map(starters.map(s => [s.id, s]));

  // Connected / installed plugins section ("Подключённые")
  this.pluginInstalledWrap.hidden = !installed.length;
  if (installed.length) {
   this.pluginInstalledWrap.innerHTML = `
    <div class="mcp-section-head ext-sec-head">
     <span class="settings-label">${esc(t('ext.section.connected'))}</span>
     <span class="mcp-count">${installed.length}</span>
    </div>
    <div class="ext-v1-rows">${installed.map(p => this.pluginCardHtml(p, starterById.get(p.starterId || p.id))).join('')}</div>`;
   this.bindPluginCardEvents();
  } else {
   this.pluginInstalledWrap.innerHTML = '';
  }

  // Remaining available 1-click starter packs ("Остальные") — exclude already installed!
  const remaining = starters.filter(s => !s.installed);
  this.pluginStartersWrap.hidden = !remaining.length;
  if (remaining.length) {
   this.pluginStartersWrap.innerHTML = `
    <div class="mcp-section-head ext-sec-head">
     <span class="settings-label">${esc(t('ext.section.other'))}</span>
     <span class="mcp-count">${remaining.length}</span>
    </div>
    <div class="ext-v1-rows">
     ${remaining.map(s => {
      const busy = this.busyPlugin.has(`starter:${s.id}`);
      const parts = [
       s.counts?.mcp ? t('ext.plugin.count.mcp', { count: s.counts.mcp }) : '',
       s.counts?.skills ? t('ext.plugin.count.skills', { count: s.counts.skills }) : '',
       s.counts?.commands ? t('ext.plugin.count.commands', { count: s.counts.commands }) : '',
      ].filter(Boolean);
      const desc = I18n.has?.(s.descKey) ? t(s.descKey) : s.description;
      const mark = STARTER_MARKS[s.icon] || Plugins.glyph;
      const iconStyle = (s.light || s.dark)
       ? ` style="--conn-light:${s.light || 'var(--fg-primary)'};--conn-dark:${s.dark || 'var(--fg-primary)'}"`
       : '';
      return `
       <div class="ext-v1-row" data-starter-row="${esc(s.id)}">
        <div class="ext-v1-row-main is-center">
         <span class="ext-v1-mark"${iconStyle} aria-hidden="true">${mark}</span>
         <div class="ext-v1-row-body">
          <div class="ext-v1-name">${esc(s.name)}</div>
          <p class="ext-v1-row-desc">${esc(desc)}</p>
          ${parts.length ? `<div class="ext-v1-row-meta">${esc(parts.join(' · '))}</div>` : ''}
         </div>
         <button type="button" class="ext-v1-row-btn ext-starter-btn" data-starter="${esc(s.id)}" ${busy ? 'disabled' : ''}>${esc(busy ? t('ext.plugin.installing') : t('ext.plugin.card.install'))}</button>
        </div>
       </div>`;
     }).join('')}
    </div>`;

   for (const btn of this.pluginStartersWrap.querySelectorAll('.ext-starter-btn')) {
    btn.addEventListener('click', async e => {
     e.stopPropagation();
     const id = btn.dataset.starter;
     if (!id) return;
     this.busyPlugin.add(`starter:${id}`);
     this.setPluginStatus('');
     this.renderPlugins();
     const res = await Plugins.install(`starter:${id}`, { connectMcp: true });
     this.busyPlugin.delete(`starter:${id}`);
     await Promise.all([Plugins.refresh(), window.MCP?.refreshList?.()]);
     this.syncTabBadges();
     this.renderPlugins();
     if (res?.ok) this.setPluginStatus(t('ext.plugin.installedOk', { name: res.plugin?.displayName || id }));
     else this.setPluginStatus(res?.error || 'Error', 'error');
    });
   }
  } else {
   this.pluginStartersWrap.innerHTML = '';
  }
 }

 bindPluginScopeMenu() {
  const menu = this.pluginScopeMenu;
  menu.addEventListener('toggle', event => {
   if (event.newState === 'closed') {
    this.pluginScopeState?.button?.classList.remove('is-open');
    this.pluginScopeState?.button?.setAttribute('aria-expanded', 'false');
    this.pluginScopeState = null;
    this.pluginScopeShut = performance.now();
   }
  });
  if (this.settings?.dialog) {
   this.settings.dialog.addEventListener('cancel', event => {
    if (menu.matches(':popover-open') || performance.now() - this.pluginScopeShut < 200) event.preventDefault();
   });
  }
  menu.addEventListener('click', async event => {
   const opt = event.target.closest('.lang-option');
   if (!opt || !this.pluginScopeState) return;
   const { id } = this.pluginScopeState;
   const value = opt.dataset.value ?? '';
   menu.hidePopover();
   const res = await Plugins.setModels(id, value);
   if (!res?.ok) { this.setPluginStatus(res?.error || 'Error', 'error'); return; }
   await Plugins.refresh();
   this.renderPlugins();
   this.pluginInstalledWrap?.querySelector(`[data-plugin-id="${CSS?.escape ? CSS.escape(id) : id}"] .ext-plugin-scope-btn`)?.focus({ preventScroll: true });
  });
  menu.addEventListener('input', event => {
   if (!event.target.matches('.ext-plugin-scope-search') || !this.pluginScopeState) return;
   this.paintPluginScopeMenu(this.pluginScopeState.id, event.target.value);
  });
  menu.addEventListener('keydown', event => {
   if (!this.pluginScopeState) return;
   const opts = [...menu.querySelectorAll('.lang-option')];
   if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!opts.length) return;
    event.preventDefault();
    const cur = opts.indexOf(document.activeElement);
    const next = cur < 0 ? (event.key === 'ArrowDown' ? 0 : opts.length - 1) : (cur + (event.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
    opts[next].focus({ preventScroll: true });
   } else if ((event.key === 'Home' || event.key === 'End') && !event.target.matches('.ext-plugin-scope-search')) {
    if (!opts.length) return;
    event.preventDefault();
    opts[event.key === 'Home' ? 0 : opts.length - 1].focus({ preventScroll: true });
   } else if (event.key === 'Enter' && event.target.matches('.ext-plugin-scope-search') && opts.length) {
    event.preventDefault();
    opts[0].click();
   } else if (event.key === 'Escape') {
    const btn = this.pluginScopeState.button;
    event.preventDefault();
    menu.hidePopover();
    btn?.focus({ preventScroll: true });
   }
  });
 }

 providerTitle(provider) {
  return this.settings?.providerName?.(provider) || PROVIDER_TITLES[provider] || provider;
 }

 connectedModels() {
  return (this.settings?.models || []).filter(m => m && !m.media);
 }

 pluginScopeLabel(pattern) {
  const raw = String(pattern || '').trim();
  if (!raw) return t('ext.plugin.scope.all');
  const models = this.connectedModels();
  const exact = models.find(m => String(m.id || '').toLowerCase() === raw.toLowerCase());
  if (exact) return exact.name || exact.id;
  const provMatch = raw.match(/^([a-z0-9_-]+)(?::\*)?$/i);
  if (provMatch) {
   const p = provMatch[1].toLowerCase();
   if (PROVIDER_TITLES[p] || models.some(m => m.provider === p)) {
    return t('ext.plugin.scope.allOf', { provider: this.providerTitle(p) });
   }
  }
  return raw;
 }

 placePluginScopeMenu(button) {
  const menu = this.pluginScopeMenu;
  const host = (this.settings?.scroller || this.root.closest?.('.settings-page') || this.root).getBoundingClientRect();
  const edge = (this.settings?.dialog || this.root).getBoundingClientRect();
  const at = button.getBoundingClientRect();
  menu.style.maxWidth = `${Math.min(310, Math.floor(host.width - 16))}px`;
  menu.showPopover();
  const w = menu.offsetWidth, h = menu.offsetHeight;
  const left = Math.max(host.left + 8, Math.min(at.left, host.right - 8 - w));
  const below = at.bottom + 6;
  const top = below + h <= edge.bottom - 8 ? below : Math.max(edge.top + 8, at.top - 6 - h);
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
 }

 openPluginScopeMenu(id, button) {
  const menu = this.pluginScopeMenu;
  if (menu.matches?.(':popover-open') && this.pluginScopeState?.id === id) {
   menu.hidePopover();
   return;
  }
  if (menu.matches?.(':popover-open')) menu.hidePopover();
  this.pluginScopeState = { id, button };
  menu.innerHTML = `
   <div class="ext-plugin-scope-top"><input type="text" class="ext-plugin-scope-search" spellcheck="false" autocomplete="off" placeholder="${esc(t('ext.plugin.scope.search'))}" aria-label="${esc(t('ext.plugin.scope.search'))}"></div>
   <div class="ext-plugin-scope-list" role="listbox" aria-label="${esc(t('ext.plugin.scope'))}"></div>`;
  this.paintPluginScopeMenu(id, '');
  button.classList.add('is-open');
  button.setAttribute('aria-expanded', 'true');
  this.placePluginScopeMenu(button);
  menu.querySelector('.ext-plugin-scope-search')?.focus({ preventScroll: true });
 }

 paintPluginScopeMenu(id, query) {
  const list = this.pluginScopeMenu.querySelector('.ext-plugin-scope-list');
  if (!list) return;
  const plugin = Plugins.find(id);
  const currentRaw = String(plugin?.models || '').trim();
  const current = currentRaw.toLowerCase();
  const rawQuery = String(query || '').trim();
  const q = rawQuery.toLowerCase();
  const models = this.connectedModels();
  const groups = new Map();
  for (const model of models) {
   const provider = model.provider || 'other';
   if (!groups.has(provider)) groups.set(provider, []);
   groups.get(provider).push(model);
  }
  const html = [];
  const seen = new Set();
  let exactMatch = false;
  const allLabel = t('ext.plugin.scope.all');
  if (!q || allLabel.toLowerCase().includes(q) || 'all'.includes(q)) {
   seen.add('');
   html.push(`<button type="button" class="lang-option" role="option" data-value="" aria-selected="${!current}"><span class="lang-name">${esc(allLabel)}</span>${CHECK_SVG}</button>`);
  }
  for (const [provider, items] of groups) {
   const title = this.providerTitle(provider);
   const allVal = `${provider}:*`;
   const allValLow = allVal.toLowerCase();
   const allProvLabel = t('ext.plugin.scope.allOf', { provider: title });
   const rows = [];
   if (!seen.has(allValLow) && (!q || allProvLabel.toLowerCase().includes(q) || allValLow.includes(q) || title.toLowerCase().includes(q))) {
    seen.add(allValLow);
    if (q === allValLow) exactMatch = true;
    rows.push(`<button type="button" class="lang-option" role="option" data-value="${esc(allVal)}" aria-selected="${current === allValLow}"><span class="lang-name">${esc(allProvLabel)}</span>${CHECK_SVG}</button>`);
   }
   for (const model of items) {
    const mid = String(model.id || '');
    const low = mid.toLowerCase();
    if (!low || seen.has(low)) continue;
    const label = model.name || mid;
    if (q && !label.toLowerCase().includes(q) && !low.includes(q) && !title.toLowerCase().includes(q)) continue;
    seen.add(low);
    if (q === low) exactMatch = true;
    rows.push(`<button type="button" class="lang-option" role="option" data-value="${esc(mid)}" aria-selected="${current === low}"><span class="lang-name">${esc(label)}</span>${CHECK_SVG}</button>`);
   }
   if (rows.length) {
    html.push(`<div class="ext-plugin-scope-head">${esc(title)}</div>`, ...rows);
   }
  }
  if (currentRaw && !seen.has(current) && (!q || current.includes(q))) {
   seen.add(current);
   if (q === current) exactMatch = true;
   html.push(`<button type="button" class="lang-option is-custom" role="option" data-value="${esc(currentRaw)}" aria-selected="true"><span class="lang-name">${esc(currentRaw)}</span>${CHECK_SVG}</button>`);
  }
  if (rawQuery && !exactMatch && !seen.has(q)) {
   html.push(`<button type="button" class="lang-option is-custom" role="option" data-value="${esc(rawQuery)}" aria-selected="${current === q}"><span class="lang-name">${esc(t('ext.plugin.scope.usePattern', { pattern: rawQuery }))}</span>${CHECK_SVG}</button>`);
  }
  if (!html.length) {
   html.push(`<p class="ext-plugin-scope-empty">${esc(t('ext.plugin.scope.noModels'))}</p>`);
  }
  list.innerHTML = html.join('');
 }

 pluginCardHtml(p, starterMeta = null) {
  const expanded = this.pluginExpanded.has(p.id);
  const confirmDel = this.pluginConfirmRemove.has(p.id);
  const parts = [
   p.skills?.length ? t('ext.plugin.count.skills', { count: p.skills.length }) : '',
   p.commands?.length ? t('ext.plugin.count.commands', { count: p.commands.length }) : '',
   p.mcpServers?.length ? t('ext.plugin.count.mcp', { count: p.mcpServers.length }) : '',
   p.rules?.length ? t('ext.plugin.count.rules', { count: p.rules.length }) : '',
  ].filter(Boolean);

  const drawerItems = [
   ...(p.commands || []).map(c => `<div class="ext-plg-item"><span class="ext-plg-kind">/${esc(c.name)}</span><span class="ext-plg-desc">${esc(c.description)}</span></div>`),
   ...(p.skills || []).map(s => `<div class="ext-plg-item"><span class="ext-plg-kind">${esc(s.name)}</span><span class="ext-plg-desc">${esc(s.description)}</span></div>`),
   ...(p.mcpServers || []).map(m => `<div class="ext-plg-item"><span class="ext-plg-kind">MCP · ${esc(m.name)}</span><span class="ext-plg-desc">${esc(m.url || m.command)}</span></div>`),
   ...(p.rules || []).map(r => `<div class="ext-plg-item"><span class="ext-plg-kind">${esc(t('ext.plugin.part.rules'))} · ${esc(r.name)}</span><span class="ext-plg-desc">${esc(r.description)}</span></div>`),
  ];

  const mark = (starterMeta?.icon && STARTER_MARKS[starterMeta.icon]) || Plugins.glyph;
  const iconStyle = (starterMeta?.light || starterMeta?.dark)
   ? ` style="--conn-light:${starterMeta.light};--conn-dark:${starterMeta.dark}"`
   : '';
  const metaLine = [p.version ? `v${p.version}` : '', p.from || ''].filter(Boolean).join(' · ');

  return `
   <div class="ext-v1-row is-installed${p.enabled ? '' : ' is-disabled'}" data-plugin-id="${esc(p.id)}">
    <div class="ext-v1-row-main">
     <span class="ext-v1-mark"${iconStyle} aria-hidden="true">${mark}</span>
     <div class="ext-v1-row-body">
      <div class="ext-v1-row-head">
       <span class="ext-v1-name">${esc(p.displayName || p.name)}</span>
       ${metaLine ? `<span class="ext-v1-inline-meta">${esc(metaLine)}</span>` : ''}
      </div>
      ${p.description ? `<p class="ext-v1-row-desc">${esc(p.description)}</p>` : ''}
      <div class="ext-plugin-scope-row">
       <span class="ext-plugin-scope-label" id="ext-plugin-scope-label-${esc(p.id)}">${esc(t('ext.plugin.scope'))}</span>
       <button type="button" class="lang-button ext-plugin-scope-btn" data-pact="scope" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="ext-plugin-scope-label-${esc(p.id)} ext-plugin-scope-now-${esc(p.id)}" title="${esc(p.models || t('ext.plugin.scope.hint'))}"><span class="ext-plugin-scope-text" id="ext-plugin-scope-now-${esc(p.id)}">${esc(this.pluginScopeLabel(p.models))}</span>${ARROWS_SVG}</button>
      </div>
      <button type="button" class="mcp-expand-btn ext-v1-expand${expanded ? ' is-open' : ''}" data-pact="expand">
       <span>${esc(parts.join(' · ') || t('mcp.card.show'))}</span>
       ${CHEVRON_SVG}
      </button>
     </div>
     <div class="mcp-card-controls ext-v1-row-controls">
      <button type="button" class="mcp-icon-btn ext-v1-hover-icon" data-pact="folder" title="${esc(t('ext.plugin.openFolder'))}">${FOLDER_SVG}</button>
      <button type="button" class="mcp-icon-btn ext-v1-hover-icon${confirmDel ? ' is-danger' : ''}" data-pact="remove" title="${esc(confirmDel ? t('mcp.settings.confirmRemove') : t('mcp.card.remove'))}">${Glyphs.trash}</button>
      <button type="button" class="memory-switch mcp-server-switch" role="switch" aria-checked="${!!p.enabled}" data-pact="toggle" aria-label="${esc(p.displayName || p.name)}"><span class="memory-switch-knob"></span></button>
     </div>
    </div>
    ${expanded ? `<div class="mcp-drawer ext-v1-drawer"><div class="ext-plg-items">${drawerItems.join('') || `<p class="mcp-drawer-empty">${esc(p.dir || '')}</p>`}</div></div>` : ''}
   </div>`;
 }

 bindPluginCardEvents() {
  for (const card of this.pluginInstalledWrap.querySelectorAll('[data-plugin-id]')) {
   const id = card.dataset.pluginId;
   card.addEventListener('click', async e => {
    const btn = e.target.closest('[data-pact]');
    if (!btn) return;
    const act = btn.dataset.pact;
    if (act === 'scope') {
     this.openPluginScopeMenu(id, btn);
    } else if (act === 'toggle') {
     const p = Plugins.find(id);
     if (!p) return;
     await Plugins.toggle(id, !p.enabled);
     await Promise.all([Plugins.refresh(), window.MCP?.refreshList?.()]);
     this.syncTabBadges();
     this.renderPlugins();
    } else if (act === 'expand') {
     if (this.pluginExpanded.has(id)) this.pluginExpanded.delete(id);
     else this.pluginExpanded.add(id);
     this.renderPlugins();
    } else if (act === 'folder') {
     Plugins.openFolder(id);
    } else if (act === 'remove') {
     if (this.pluginConfirmRemove.has(id)) {
      clearTimeout(this.pluginConfirmRemove.get(id));
      this.pluginConfirmRemove.delete(id);
      await Plugins.remove(id);
      await Promise.all([Plugins.refresh(), window.MCP?.refreshList?.()]);
      this.syncTabBadges();
      this.renderPlugins();
     } else {
      const timer = setTimeout(() => { this.pluginConfirmRemove.delete(id); this.renderPlugins(); }, 3500);
      this.pluginConfirmRemove.set(id, timer);
      this.renderPlugins();
     }
    }
   });
  }
 }

 // ==========================================================================
 // TAB 3: MCP (Smart Paste + Manual + Import + All Servers & Tools Drawer)
 // ==========================================================================

 applyPasteSample() {
  const sample = PASTE_SAMPLES[this.sampleIndex] || PASTE_SAMPLES[0];
  if (this.pasteSampleText) this.pasteSampleText.textContent = sample.text;
  for (const tag of this.formatTags || []) tag.classList.toggle('is-lit', tag.dataset.fmt === sample.fmt);
 }

 syncPasteDemo() {
  if (!this.quickBox || !this.pasteInput) return;
  const hasVal = this.pasteInput.value.length > 0;
  const focused = this.pasteFocused || document.activeElement === this.pasteInput;
  this.pasteField?.classList.toggle('has-value', hasVal);
  this.pasteField?.classList.toggle('is-focused', focused);
  this.quickBox.classList.toggle('is-demo-paused', hasVal || focused || this.view !== 'main' || this.tab !== 'mcp');
 }

 setQuickStatus(text, tone = '') {
  this.quickStatus.textContent = text || '';
  this.quickStatus.dataset.tone = tone || '';
 }

 scheduleParse() {
  clearTimeout(this.parseTimer);
  const raw = this.pasteInput.value.trim();
  this.setQuickStatus('');
  if (!raw) {
   this.parsed = null;
   this.pastePreview.hidden = true;
   this.pastePreview.innerHTML = '';
   this.pasteAddBtn.disabled = true;
   return;
  }
  this.parseTimer = setTimeout(() => this.runParse(raw), 180);
 }

 async runParse(raw) {
  const res = await MCP.parse(raw);
  if (this.pasteInput.value.trim() !== raw) return;
  if (!res?.servers?.length) {
   this.parsed = null;
   this.pastePreview.hidden = false;
   this.pastePreview.innerHTML = `<div class="mcp-preview-err">${esc(t('mcp.settings.parseError'))}</div>`;
   this.pasteAddBtn.disabled = true;
   return;
  }
  this.parsed = res.servers;
  this.pasteAddBtn.disabled = false;
  this.pastePreview.hidden = false;
  this.pastePreview.innerHTML = `
   <div class="mcp-preview-head">${esc(res.servers.length === 1 ? t('mcp.settings.detectedOne') : t('mcp.settings.detectedMany', { count: res.servers.length }))}</div>
   ${res.servers.map((srv, idx) => {
    const target = srv.transport === 'stdio' ? [srv.command, ...(srv.args || [])].join(' ') : srv.url;
    const secrets = (srv.missingSecrets || []).map(ms => `
     <div class="mcp-preview-secret">
      <label class="mcp-preview-secret-label">${esc(ms.key)}</label>
      <input class="mcp-preview-secret-input" type="password" autocomplete="off" spellcheck="false"
       data-idx="${idx}" data-kind="${esc(ms.kind)}" data-key="${esc(ms.key)}"
       placeholder="${esc(ms.placeholder || t('mcp.card.secretPlaceholder'))}">
     </div>`).join('');
    return `
     <div class="mcp-preview-row">
      <div class="mcp-preview-top">
       <span class="mcp-preview-name">${esc(srv.name)}</span>
       <span class="mcp-tr-tag">${esc(transportLabel(srv.transport))}</span>
      </div>
      <code class="mcp-preview-code">${esc(target)}</code>
      ${secrets}
     </div>`;
   }).join('')}`;
 }

 async submitPaste() {
  if (this.busyAdd || !this.parsed?.length) return;
  this.busyAdd = true;
  this.pasteAddBtn.disabled = true;
  this.setQuickStatus(t('mcp.status.connecting'));

  const specs = this.parsed.map(s => ({ ...s, env: { ...(s.env || {}) }, headers: { ...(s.headers || {}) } }));
  for (const input of this.pastePreview.querySelectorAll('.mcp-preview-secret-input')) {
   const idx = Number(input.dataset.idx), kind = input.dataset.kind, key = input.dataset.key, val = input.value.trim();
   if (specs[idx] && key && val) {
    if (kind === 'header') specs[idx].headers[key] = val;
    else specs[idx].env[key] = val;
   }
  }

  let okCount = 0, failMsg = '', autoAuthId = '';
  for (const spec of specs) {
   const res = await MCP.add({ ...spec, replaceExisting: true }, { connectNow: true });
   if (res?.connected) okCount++;
   else if (res?.authRequired && res.server?.id && specs.length === 1) autoAuthId = res.server.id;
   else if (!res?.authRequired) failMsg = res?.connectError || res?.error || failMsg;
  }

  this.busyAdd = false;
  this.pasteInput.value = '';
  this.sizeTextarea(this.pasteInput, 60);
  this.syncPasteDemo();
  this.parsed = null;
  this.pastePreview.hidden = true;
  this.pastePreview.innerHTML = '';
  this.pasteAddBtn.disabled = true;
  await MCP.refreshList();
  this.syncTabBadges();
  this.renderList();
  if (autoAuthId) {
   this.setQuickStatus(t('mcp.status.authorizing'));
   const authRes = await MCP.authLogin(autoAuthId);
   await MCP.refreshList();
   this.syncTabBadges();
   this.renderList();
   if (authRes?.connected) this.setQuickStatus(t('mcp.settings.addedOk', { count: 1 }));
   else if (authRes?.cancelled) this.setQuickStatus('');
   else this.setQuickStatus(authRes?.error || '', 'error');
   return;
  }
  if (failMsg) this.setQuickStatus(failMsg, 'error');
  else if (okCount) this.setQuickStatus(t('mcp.settings.addedOk', { count: okCount }));
  else this.setQuickStatus('');
 }

 renderList() {
  if (!this.listEl) return;
  const servers = window.MCP?.servers?.() || [];
  const hasPresets = !!(window.Connectors?.mcpPresets?.length);
  this.countEl.textContent = servers.length ? String(servers.length) : '';
  if (this.connectedWrapEl) this.connectedWrapEl.hidden = !servers.length;
  if (this.connectedHeadEl) this.connectedHeadEl.hidden = !servers.length;
  this.listEl.hidden = !servers.length;
  this.emptyEl.hidden = servers.length > 0 || hasPresets;
  this.listEl.innerHTML = servers.map(s => this.serverCardHtml(s)).join('');
  this.bindCardEvents();
  this.renderMcpPresets(servers);
 }

 renderMcpPresets(servers = window.MCP?.servers?.() || []) {
  if (!this.presetsWrapEl || !window.Connectors?.mcpPresets?.length) return;
  // Remaining presets that aren't already added into "Подключённые"
  const remaining = Connectors.mcpPresets.filter(p => !Connectors.matchPreset(p, servers));
  if (!remaining.length) {
   this.presetsWrapEl.innerHTML = '';
   return;
  }
  this.presetsWrapEl.innerHTML = `
   <div class="mcp-section-head ext-sec-head">
    <span class="settings-label">${esc(t('ext.section.other'))}</span>
    <span class="mcp-count">${remaining.length}</span>
   </div>
   <div class="ext-v1-rows">
    ${remaining.map(p => {
     const busy = this.busyPreset.has(p.id);
     const showField = !!p.field && this.openPresetField === p.id;
     const iconStyle = ` style="--conn-light:${p.light};--conn-dark:${p.dark}"`;
     const metaLabel = p.url
      ? `HTTP · ${t('ext.conn.badgeFree')}`
      : `${p.command} · ${(p.args || []).filter(a => a !== '-y').join(' ')}`;

     const fieldDrawer = showField ? `
      <div class="ext-v1-drawer">
       <div class="ext-conn-token-box">
        <label class="mcp-preview-secret-label">${esc(t(p.field.labelKey))}</label>
        <div class="ext-conn-token-row">
         <div class="mcp-sheet-secret-wrap">
          <input type="${p.field.secret ? 'password' : 'text'}" class="mcp-sheet-secret-input ext-preset-input" autocomplete="off" spellcheck="false" placeholder="${esc(p.field.placeholder)}">
          ${p.field.secret ? `<button type="button" class="mcp-sheet-eye ext-preset-eye" aria-label="${esc(t('settings.key.show'))}" aria-pressed="false">${Glyphs.eye}</button>` : ''}
         </div>
         <button type="button" class="settings-button is-primary ext-preset-go">${esc(t('mcp.card.connect'))}</button>
        </div>
       </div>
      </div>` : '';

     return `
      <div class="ext-v1-row${showField ? ' is-open-drawer' : ''}" data-preset-id="${esc(p.id)}">
       <div class="ext-v1-row-main is-center">
        <span class="ext-v1-mark"${iconStyle} aria-hidden="true">${Connectors.mark(p.mark)}</span>
        <div class="ext-v1-row-body">
         <div class="ext-v1-name">${esc(p.name)}</div>
         <p class="ext-v1-row-desc">${esc(t(p.descKey))}</p>
         <div class="ext-v1-row-meta is-mono">${esc(metaLabel)}</div>
        </div>
        ${showField
         ? `<button type="button" class="ext-v1-row-btn ext-preset-act" data-pact="close-field">${esc(t('mcp.oauth.cancel'))}</button>`
         : `<button type="button" class="ext-v1-row-btn ext-preset-act" data-pact="connect" ${busy ? 'disabled' : ''}>${esc(busy ? t('mcp.status.connecting') : t('mcp.card.connect'))}</button>`}
       </div>
       ${fieldDrawer}
      </div>`;
    }).join('')}
   </div>`;

  const byId = new Map(remaining.map(p => [p.id, p]));
  for (const row of this.presetsWrapEl.querySelectorAll('[data-preset-id]')) {
   const preset = byId.get(row.dataset.presetId);
   if (!preset) continue;

   row.addEventListener('click', async e => {
    const act = e.target.closest('.ext-preset-act')?.dataset.pact;
    if (act === 'connect') {
     if (preset.field) {
      this.openPresetField = this.openPresetField === preset.id ? '' : preset.id;
      this.renderMcpPresets();
      this.presetsWrapEl.querySelector(`[data-preset-id="${CSS.escape(preset.id)}"] .ext-preset-input`)?.focus();
      return;
     }
     await this.connectPreset(preset, null, '');
     return;
    }
    if (act === 'close-field') {
     this.openPresetField = '';
     this.renderMcpPresets();
     return;
    }
    const eye = e.target.closest('.ext-preset-eye');
    if (eye) {
     const inp = eye.previousElementSibling;
     const show = inp.type === 'password';
     inp.type = show ? 'text' : 'password';
     eye.setAttribute('aria-pressed', String(show));
     eye.classList.toggle('is-revealed', show);
     return;
    }
    if (e.target.closest('.ext-preset-go')) {
     const inp = row.querySelector('.ext-preset-input');
     const val = inp?.value.trim() || '';
     if (!val) { inp?.focus(); return; }
     await this.connectPreset(preset, null, val);
    }
   });

   const inp = row.querySelector('.ext-preset-input');
   inp?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
     e.preventDefault();
     const val = inp.value.trim();
     if (val) this.connectPreset(preset, null, val);
    }
   });
  }
 }

 async connectPreset(preset, existingSrv, fieldValue) {
  this.busyPreset.add(preset.id);
  this.openPresetField = '';
  this.setQuickStatus('');
  this.renderMcpPresets();
  try {
   let res;
   if (existingSrv) {
    res = await MCP.toggle(existingSrv.id, true);
   } else if (preset.transport === 'http' || preset.transport === 'sse') {
    res = await MCP.add({
     name: preset.name,
     transport: preset.transport,
     url: preset.url,
     presetId: preset.id,
     description: t(preset.descKey),
     replaceExisting: true,
    }, { connectNow: true });
   } else {
    const args = [...(preset.args || [])];
    const env = {};
    if (preset.field && fieldValue) {
     if (preset.field.kind === 'env' && preset.field.envKey) env[preset.field.envKey] = fieldValue;
     else args.push(fieldValue);
    }
    res = await MCP.add({
     name: preset.name,
     transport: 'stdio',
     command: preset.command,
     args,
     env,
     presetId: preset.id,
     description: t(preset.descKey),
     replaceExisting: true,
    }, { connectNow: true });
   }
   await MCP.refreshList();
   if (!res?.ok || (!res?.connected && res?.connectError)) {
    this.setQuickStatus(res?.connectError || res?.error || '', 'error');
   } else if (res?.connected) {
    this.setQuickStatus(t('mcp.settings.addedOk', { count: 1 }));
   }
  } finally {
   this.busyPreset.delete(preset.id);
   this.syncTabBadges();
   this.renderList();
  }
 }

 serverCardHtml(s) {
  const expanded = this.expanded.has(s.id);
  const stderrShown = this.stderrOpen.has(s.id);
  const confirmDel = this.confirmRemove.has(s.id);
  const target = s.transport === 'stdio' ? [s.command, ...(s.args || [])].filter(Boolean).join(' ') : s.url;
  const disabled = new Set(s.disabledTools || []);
  const tools = s.tools || [];
  const enabledToolsCount = tools.filter(x => !disabled.has(x.name)).length;
  const st = s.status || 'idle';
  const statusText = st === 'connected' ? t('mcp.status.connected')
   : st === 'connecting' ? t('mcp.status.connecting')
   : st === 'auth_required' ? t('mcp.status.authRequired')
   : st === 'authorizing' ? t('mcp.status.authorizing')
   : st === 'error' ? t('mcp.status.error')
   : st === 'disabled' ? t('mcp.status.disabled')
   : t('mcp.status.idle');

  const matchedConn = window.Connectors && (s.connectorId ? Connectors.byId(s.connectorId) : null);
  const matchedPreset = window.Connectors && (s.presetId ? Connectors.mcpPresets.find(p => p.id === s.presetId) : Connectors.mcpPresets.find(p => Connectors.matchPreset(p, [s])));
  const markHtml = matchedConn
   ? Connectors.mark(matchedConn.id)
   : matchedPreset
    ? Connectors.mark(matchedPreset.mark)
    : (s.customConnector ? Connectors.mark('custom') : Glyphs.mcp);
  const iconLight = matchedConn?.light || matchedPreset?.light || (s.customConnector ? '#2563EB' : '');
  const iconDark = matchedConn?.dark || matchedPreset?.dark || (s.customConnector ? '#60A5FA' : '');
  const iconStyle = (iconLight || iconDark) ? ` style="--conn-light:${iconLight};--conn-dark:${iconDark}"` : '';

  const metaParts = [
   transportLabel(s.transport),
   s.oauthConnected ? 'OAuth' : '',
   statusText,
  ].filter(Boolean);

  return `
   <div class="ext-v1-row mcp-card is-${esc(st)}${s.enabled ? '' : ' is-disabled'}" data-id="${esc(s.id)}">
    <div class="ext-v1-row-main">
     <span class="ext-v1-mark"${iconStyle} aria-hidden="true">${markHtml}</span>
     <div class="ext-v1-row-body">
      <div class="ext-v1-row-head">
       <span class="ext-v1-name">${esc(s.name)}</span>
       <span class="ext-v1-inline-meta is-${esc(st)}">${esc(metaParts.join(' · '))}</span>
      </div>
      <div class="ext-v1-row-meta is-mono" title="${esc(target)}">${esc(target)}</div>
      ${s.enabled && (tools.length || (s.resources || []).length || (s.prompts || []).length || s.oauthConnected) ? `
       <div class="ext-v1-row-links">
        <button type="button" class="mcp-expand-btn ext-v1-expand${expanded ? ' is-open' : ''}" data-action="expand">
         <span>${esc(toolsWord(enabledToolsCount))}${tools.length !== enabledToolsCount ? ` / ${tools.length}` : ''}</span>
         ${CHEVRON_SVG}
        </button>
        ${s.oauthConnected ? `<button type="button" class="mcp-link-btn" data-action="auth-logout">${esc(t('mcp.oauth.signOut'))}</button>` : ''}
       </div>` : ''}
     </div>
     <div class="mcp-card-controls ext-v1-row-controls">
      ${s.enabled && st !== 'auth_required' && st !== 'authorizing' ? `<button type="button" class="mcp-icon-btn ext-v1-hover-icon" data-action="refresh" title="${esc(t('mcp.settings.reconnect'))}">${REFRESH_SVG}</button>` : ''}
      <button type="button" class="mcp-icon-btn ext-v1-hover-icon" data-action="edit" title="${esc(t('mcp.settings.edit'))}">${Glyphs.pencil}</button>
      <button type="button" class="mcp-icon-btn ext-v1-hover-icon${confirmDel ? ' is-danger' : ''}" data-action="remove" title="${esc(confirmDel ? t('mcp.settings.confirmRemove') : t('mcp.card.remove'))}">${Glyphs.trash}</button>
      <button type="button" class="memory-switch mcp-server-switch" role="switch" aria-checked="${!!s.enabled}" data-action="toggle" aria-label="${esc(s.name)}"><span class="memory-switch-knob"></span></button>
     </div>
    </div>

    ${s.enabled && (st === 'auth_required' || st === 'authorizing') ? `
     <div class="ext-v1-drawer">
      <div class="mcp-auth-banner">
       <span class="mcp-auth-banner-text">${esc(st === 'authorizing' ? t('mcp.status.authorizing') : t('mcp.oauth.needed'))}</span>
       <div class="mcp-auth-banner-actions">
        ${st === 'authorizing'
         ? `<button type="button" class="settings-button" data-action="auth-cancel">${esc(t('mcp.oauth.cancel'))}</button>`
         : `<button type="button" class="settings-button is-primary" data-action="auth-login">${esc(t('mcp.oauth.signIn'))}</button>`}
       </div>
      </div>
     </div>` : ''}

    ${s.error ? `
     <div class="ext-v1-drawer">
      <div class="mcp-error-box">
       <div class="mcp-error-msg">${esc(s.error)}</div>
       <div class="mcp-error-actions">
        <button type="button" class="mcp-link-btn" data-action="refresh">${esc(t('mcp.settings.reconnect'))}</button>
        ${s.stderr ? `<button type="button" class="mcp-link-btn" data-action="stderr">${esc(stderrShown ? t('mcp.settings.hideLogs') : t('mcp.settings.showLogs'))}</button>` : ''}
       </div>
       ${stderrShown && s.stderr ? `<pre class="mcp-stderr">${esc(s.stderr)}</pre>` : ''}
      </div>
     </div>` : ''}

    ${expanded ? `
     <div class="mcp-drawer ext-v1-drawer">
      ${tools.length ? `
       <div class="mcp-tool-list">
        ${tools.map(tool => {
         const on = !disabled.has(tool.name);
         const ro = tool.annotations?.readOnlyHint === true && !tool.annotations?.destructiveHint;
         const bad = tool.annotations?.destructiveHint === true;
         return `
          <div class="mcp-tool-row${on ? '' : ' is-off'}">
           <div class="mcp-tool-meta">
            <div class="mcp-tool-name">
             <span>${esc(tool.name)}</span>
             ${ro ? `<span class="mcp-tool-badge is-ro">${esc(t('mcp.badge.readOnly'))}</span>` : ''}
             ${bad ? `<span class="mcp-tool-badge is-danger">!</span>` : ''}
            </div>
            ${tool.description ? `<p class="mcp-tool-desc">${esc(tool.description)}</p>` : ''}
           </div>
           <button type="button" class="memory-switch mcp-tool-switch" role="switch" aria-checked="${on}" data-tool="${esc(tool.name)}" aria-label="${esc(tool.name)}"><span class="memory-switch-knob"></span></button>
          </div>`;
        }).join('')}
       </div>` : `<p class="mcp-drawer-empty">${esc(t('mcp.settings.noTools'))}</p>`}

      ${(s.resources || []).length ? `
       <div class="mcp-sub-list">
        <div class="mcp-sub-label">${esc(t('mcp.settings.resources'))} (${s.resources.length})</div>
        ${s.resources.slice(0, 12).map(r => `<div class="mcp-sub-item"><code>${esc(r.uri)}</code>${r.name ? ` <span>${esc(r.name)}</span>` : ''}</div>`).join('')}
       </div>` : ''}

      ${(s.prompts || []).length ? `
       <div class="mcp-sub-list">
        <div class="mcp-sub-label">${esc(t('mcp.settings.prompts'))} (${s.prompts.length})</div>
        ${s.prompts.slice(0, 12).map(p => `<div class="mcp-sub-item"><code>${esc(p.name)}</code>${p.description ? ` <span>${esc(p.description)}</span>` : ''}</div>`).join('')}
       </div>` : ''}
     </div>` : ''}
   </div>`;
 }

 bindCardEvents() {
  for (const card of this.listEl.querySelectorAll('.mcp-card')) {
   const id = card.dataset.id;
   card.addEventListener('click', async e => {
    const toolSw = e.target.closest('.mcp-tool-switch');
    if (toolSw) {
     const on = toolSw.getAttribute('aria-checked') !== 'true';
     await MCP.toggleTool(id, toolSw.dataset.tool, on);
     return;
    }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle') {
     const srv = MCP.servers().find(s => s.id === id);
     if (srv) await MCP.toggle(id, !srv.enabled);
    } else if (action === 'refresh') {
     await MCP.refresh(id);
    } else if (action === 'auth-login') {
     await MCP.authLogin(id);
    } else if (action === 'auth-cancel') {
     MCP.authCancel(id);
    } else if (action === 'auth-logout') {
     const srv = MCP.servers().find(s => s.id === id);
     // Signing out of a built-in catalog connector unlinks it cleanly so it leaves "Connected" immediately.
     if (srv?.connectorId && !srv.customConnector) await MCP.remove(id);
     else await MCP.authLogout(id);
     await MCP.refreshList();
     this.syncTabBadges();
     this.renderList();
    } else if (action === 'expand') {
     if (this.expanded.has(id)) this.expanded.delete(id);
     else this.expanded.add(id);
     this.renderList();
    } else if (action === 'stderr') {
     if (this.stderrOpen.has(id)) this.stderrOpen.delete(id);
     else this.stderrOpen.add(id);
     this.renderList();
    } else if (action === 'edit') {
     const srv = MCP.servers().find(s => s.id === id);
     if (srv) this.openEditor(srv);
    } else if (action === 'remove') {
     if (this.confirmRemove.has(id)) {
      clearTimeout(this.confirmRemove.get(id));
      this.confirmRemove.delete(id);
      await MCP.remove(id);
     } else {
      const timer = setTimeout(() => { this.confirmRemove.delete(id); this.renderList(); }, 3500);
      this.confirmRemove.set(id, timer);
      this.renderList();
     }
    }
   });
  }
 }

 openEditor(server) {
  this.editingId = server?.id || null;
  const s = server || { name: '', transport: 'stdio', command: '', args: [], url: '', env: {}, secretEnv: [], headers: {}, secretHeaders: [], autoApprove: false };
  const isRemote = s.transport === 'http' || s.transport === 'sse';
  const envRows = [
   ...Object.entries(s.env || {}).map(([key, value]) => ({ key, value, secret: false, hadSecret: false })),
   ...(s.secretEnv || []).map(item => ({ key: item.key, value: '', secret: true, hadSecret: !!item.hasValue })),
  ];
  const headerRows = [
   ...Object.entries(s.headers || {}).map(([key, value]) => ({ key, value, secret: false, hadSecret: false })),
   ...(s.secretHeaders || []).map(item => ({ key: item.key, value: '', secret: true, hadSecret: !!item.hasValue })),
  ];

  const kvRowHtml = (kind, row = { key: '', value: '', secret: false, hadSecret: false }) => `
   <div class="mcp-kv-row" data-kv-kind="${kind}" data-had-secret="${row.hadSecret ? '1' : '0'}">
    <input class="mcp-field-input mcp-kv-key" value="${esc(row.key)}" placeholder="${kind === 'env' ? 'API_KEY' : 'Authorization'}">
    <input class="mcp-field-input mcp-kv-val" type="${row.secret || /key|token|secret|auth/i.test(row.key) ? 'password' : 'text'}" value="${esc(row.value)}" placeholder="${esc(row.hadSecret ? t('mcp.settings.secretSaved') : t('mcp.settings.valuePlaceholder'))}">
    <button type="button" class="mcp-icon-btn mcp-kv-del" title="${esc(t('mcp.card.remove'))}">×</button>
   </div>`;

  this.editView.innerHTML = `
   <div class="mcp-sub-head">
    <button type="button" class="mcp-back">${BACK_SVG}<span>${esc(t('mcp.settings.back'))}</span></button>
    <h3 class="mcp-edit-title">${esc(server ? t('mcp.settings.editTitle') : t('mcp.settings.addTitle'))}</h3>
   </div>
   <div class="mcp-form">
    <div class="mcp-field">
     <label class="mcp-field-label">${esc(t('mcp.settings.nameLabel'))}</label>
     <input class="mcp-field-input" name="name" value="${esc(s.name)}" placeholder="GitHub, Notion, Linear…">
    </div>
    <div class="mcp-field">
     <label class="mcp-field-label">${esc(t('mcp.settings.transportLabel'))}</label>
     <div class="mcp-seg" role="group">
      <button type="button" class="mcp-seg-btn${s.transport === 'stdio' ? ' is-on' : ''}" data-tr="stdio">Stdio</button>
      <button type="button" class="mcp-seg-btn${s.transport === 'http' ? ' is-on' : ''}" data-tr="http">HTTP</button>
      <button type="button" class="mcp-seg-btn${s.transport === 'sse' ? ' is-on' : ''}" data-tr="sse">SSE</button>
     </div>
    </div>
    <div class="mcp-stdio-fields"${isRemote ? ' hidden' : ''}>
     <div class="mcp-field">
      <label class="mcp-field-label">${esc(t('mcp.settings.commandLabel'))}</label>
      <input class="mcp-field-input is-mono" name="command" value="${esc(s.command || '')}" placeholder="npx">
     </div>
     <div class="mcp-field">
      <label class="mcp-field-label">${esc(t('mcp.settings.argsLabel'))}</label>
      <input class="mcp-field-input is-mono" name="args" value="${esc(formatArgs(s.args))}" placeholder="-y @modelcontextprotocol/server-filesystem /path">
     </div>
     <div class="mcp-field">
      <div class="mcp-kv-head">
       <label class="mcp-field-label">${esc(t('mcp.settings.envLabel'))}</label>
       <button type="button" class="mcp-link-btn mcp-add-env">+ ${esc(t('mcp.settings.addVar'))}</button>
      </div>
      <div class="mcp-kv-list" data-kv="env">${envRows.map(r => kvRowHtml('env', r)).join('')}</div>
     </div>
    </div>
    <div class="mcp-http-fields"${isRemote ? '' : ' hidden'}>
     <div class="mcp-field">
      <label class="mcp-field-label">${esc(t('mcp.settings.urlLabel'))}</label>
      <input class="mcp-field-input is-mono" name="url" value="${esc(s.url || '')}" placeholder="https://mcp.example.com/mcp">
     </div>
     <div class="mcp-field">
      <div class="mcp-kv-head">
       <label class="mcp-field-label">${esc(t('mcp.settings.headersLabel'))}</label>
       <button type="button" class="mcp-link-btn mcp-add-header">+ ${esc(t('mcp.settings.addHeader'))}</button>
      </div>
      <div class="mcp-kv-list" data-kv="header">${headerRows.map(r => kvRowHtml('header', r)).join('')}</div>
     </div>
    </div>
    <div class="mcp-toggle-row">
     <div>
      <div class="settings-label">${esc(t('mcp.settings.autoApproveLabel'))}</div>
      <p class="settings-hint">${esc(t('mcp.settings.autoApproveHint'))}</p>
     </div>
     <button type="button" class="memory-switch mcp-auto-switch" role="switch" aria-checked="${!!s.autoApprove}"><span class="memory-switch-knob"></span></button>
    </div>
    <p class="settings-status mcp-edit-status" role="status"></p>
    <div class="mcp-form-actions">
     <button type="button" class="settings-button is-primary mcp-save-btn">${esc(t('mcp.settings.saveConnect'))}</button>
     <button type="button" class="settings-button mcp-cancel-btn">${esc(t('mcp.card.later'))}</button>
    </div>
   </div>`;

  let transport = s.transport || 'stdio';
  const stdioBox = this.editView.querySelector('.mcp-stdio-fields');
  const httpBox = this.editView.querySelector('.mcp-http-fields');
  for (const seg of this.editView.querySelectorAll('.mcp-seg-btn')) {
   seg.addEventListener('click', () => {
    transport = seg.dataset.tr;
    for (const each of this.editView.querySelectorAll('.mcp-seg-btn')) each.classList.toggle('is-on', each === seg);
    const remote = transport === 'http' || transport === 'sse';
    stdioBox.hidden = remote;
    httpBox.hidden = !remote;
   });
  }
  const addKv = kind => {
   const list = this.editView.querySelector(`.mcp-kv-list[data-kv="${kind}"]`);
   const wrap = document.createElement('div');
   wrap.innerHTML = kvRowHtml(kind);
   const row = wrap.firstElementChild;
   list.append(row);
   row.querySelector('.mcp-kv-key').focus();
  };
  this.editView.querySelector('.mcp-add-env').addEventListener('click', () => addKv('env'));
  this.editView.querySelector('.mcp-add-header').addEventListener('click', () => addKv('header'));
  this.editView.addEventListener('click', e => {
   const del = e.target.closest('.mcp-kv-del');
   if (del) del.closest('.mcp-kv-row')?.remove();
  });
  const autoSw = this.editView.querySelector('.mcp-auto-switch');
  autoSw.addEventListener('click', () => autoSw.setAttribute('aria-checked', String(autoSw.getAttribute('aria-checked') !== 'true')));
  this.editView.querySelector('.mcp-back').addEventListener('click', () => this.switchView('main'));
  this.editView.querySelector('.mcp-cancel-btn').addEventListener('click', () => this.switchView('main'));

  const statusEl = this.editView.querySelector('.mcp-edit-status');
  const saveBtn = this.editView.querySelector('.mcp-save-btn');
  saveBtn.addEventListener('click', async () => {
   const name = this.editView.querySelector('[name="name"]').value.trim();
   const command = this.editView.querySelector('[name="command"]').value.trim();
   const args = splitArgs(this.editView.querySelector('[name="args"]').value);
   const url = this.editView.querySelector('[name="url"]').value.trim();
   const autoApprove = autoSw.getAttribute('aria-checked') === 'true';

   if (transport === 'stdio' && !command) {
    statusEl.textContent = t('mcp.settings.needCommand');
    statusEl.dataset.tone = 'error';
    return;
   }
   if (transport !== 'stdio' && !/^https?:\/\//i.test(url)) {
    statusEl.textContent = t('mcp.settings.needUrl');
    statusEl.dataset.tone = 'error';
    return;
   }

   const collectKv = kind => {
    const map = {}, keptSecrets = [];
    for (const row of this.editView.querySelectorAll(`.mcp-kv-list[data-kv="${kind}"] .mcp-kv-row`)) {
     const k = row.querySelector('.mcp-kv-key').value.trim();
     const v = row.querySelector('.mcp-kv-val').value;
     if (!k) continue;
     if (v) map[k] = v;
     else if (row.dataset.hadSecret === '1') keptSecrets.push(k);
     else map[k] = '';
    }
    return { map, keptSecrets };
   };
   const envData = collectKv('env');
   const headerData = collectKv('header');

   saveBtn.disabled = true;
   statusEl.textContent = t('mcp.status.connecting');
   statusEl.dataset.tone = '';

   const payload = {
    name: name || undefined,
    transport,
    command: transport === 'stdio' ? command : '',
    args: transport === 'stdio' ? args : [],
    url: transport !== 'stdio' ? url : '',
    env: envData.map,
    secretEnvKeys: envData.keptSecrets,
    headers: headerData.map,
    secretHeaderKeys: headerData.keptSecrets,
    autoApprove,
    keepExistingSecrets: true,
   };

   const res = this.editingId
    ? await MCP.update(this.editingId, payload, { reconnect: true })
    : await MCP.add(payload, { connectNow: true });
   saveBtn.disabled = false;
   if (!res?.ok) {
    statusEl.textContent = res?.error || 'Error';
    statusEl.dataset.tone = 'error';
    return;
   }
   await MCP.refreshList();
   this.switchView('main');
  });

  this.switchView('edit');
  this.editView.querySelector('[name="name"]').focus();
 }

 async openImport() {
  this.switchView('import');
  this.importView.innerHTML = `
   <div class="mcp-sub-head">
    <button type="button" class="mcp-back">${BACK_SVG}<span>${esc(t('mcp.settings.back'))}</span></button>
    <h3 class="mcp-edit-title">${esc(t('mcp.settings.importTitle'))}</h3>
   </div>
   <p class="settings-lead">${esc(t('mcp.settings.importHint'))}</p>
   <div class="mcp-import-list"><div class="mcp-empty"><p class="mcp-empty-text">${esc(t('mcp.status.connecting'))}</p></div></div>`;
  this.importView.querySelector('.mcp-back').addEventListener('click', () => this.switchView('main'));

  const found = await MCP.discover();
  const existingNames = new Set(MCP.servers().map(s => s.name.toLowerCase()));
  const box = this.importView.querySelector('.mcp-import-list');
  if (!found.length) {
   box.innerHTML = `<div class="mcp-empty"><p class="mcp-empty-text">${esc(t('mcp.settings.importNone'))}</p></div>`;
   return;
  }
  box.innerHTML = found.map((srv, idx) => {
   const target = srv.transport === 'stdio' ? [srv.command, ...(srv.args || [])].join(' ') : srv.url;
   const already = existingNames.has(srv.name.toLowerCase());
   return `
    <div class="mcp-import-row">
     <div class="mcp-import-info">
      <div class="mcp-card-title-row">
       <span class="mcp-card-name">${esc(srv.name)}</span>
       <span class="mcp-tr-tag">${esc(transportLabel(srv.transport))}</span>
       <span class="mcp-source-tag">${esc(srv.importSource)}</span>
      </div>
      <div class="mcp-card-target">${esc(target)}</div>
     </div>
     <button type="button" class="settings-button ${already ? '' : 'is-primary'} mcp-import-one" data-idx="${idx}" ${already ? 'disabled' : ''}>${esc(already ? t('mcp.settings.imported') : t('mcp.settings.importOne'))}</button>
    </div>`;
  }).join('');

  for (const btn of box.querySelectorAll('.mcp-import-one')) {
   btn.addEventListener('click', async () => {
    const srv = found[Number(btn.dataset.idx)];
    if (!srv) return;
    btn.disabled = true;
    btn.textContent = t('mcp.status.connecting');
    await MCP.add({ ...srv, replaceExisting: true }, { connectNow: true });
    await MCP.refreshList();
    this.syncTabBadges();
    btn.textContent = t('mcp.settings.imported');
    btn.classList.remove('is-primary');
   });
  }
 }
}

window.McpSettings = McpSettings;
})();
