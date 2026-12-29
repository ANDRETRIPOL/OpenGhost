(() => {
'use strict';

const STORAGE = { effort: 'deepseek.effort', mode: 'openghost.mode', model: 'openghost.model', favorites: 'openghost.models.favorites', catalog: 'openghost.catalog', copilot: 'copilot.enabled', customProviders: 'openghost.customProviders' };
const KEYS = {
 openai: 'openai.apiKey', anthropic: 'anthropic.apiKey', xai: 'xai.apiKey', deepseek: 'deepseek.apiKey', openrouter: 'openrouter.apiKey',
 'opencode-go': 'opencode-go.apiKey', opencode: 'opencode.apiKey', copilot: 'copilot.token', local: 'local.address',
 huggingface: 'huggingface.apiKey', fal: 'fal.apiKey', replicate: 'replicate.apiKey', gemini: 'gemini.apiKey', elevenlabs: 'elevenlabs.apiKey', suno: 'suno.apiKey',
};
// The order built-in providers appear in, in the settings and in the model picker. Custom API providers follow them.
const ORDER = ['chatgpt', 'openai', 'anthropic', 'grok', 'xai', 'deepseek', 'openrouter', 'opencode-go', 'opencode', 'copilot', 'local', 'huggingface', 'fal', 'replicate', 'gemini', 'elevenlabs', 'suno'];
// The provider the app starts with: the settings ask for its key when nothing is connected, and new chats take its first
// model until the user picks another.
const FIRST_PROVIDER = 'deepseek';
const EFFORTS = ['none', 'low', 'high', 'max'];
const DEFAULT_EFFORT = 'high';
const DEFAULT_CONTEXT = 1000000;
// How long a provider's list of models counts as fresh. Opening the model picker after that reads the lists again.
const FRESH = 10 * 60 * 1000;
const LINKS = {
 openai: ['https://platform.openai.com/api-keys', 'platform.openai.com'],
 anthropic: ['https://console.anthropic.com/settings/keys', 'console.anthropic.com'],
 xai: ['https://console.x.ai', 'console.x.ai'],
 deepseek: ['https://platform.deepseek.com/api_keys', 'platform.deepseek.com'],
 openrouter: ['https://openrouter.ai/keys', 'openrouter.ai'],
 'opencode-go': ['https://opencode.ai/console', 'opencode.ai'],
 opencode: ['https://opencode.ai/console', 'opencode.ai'],
 huggingface: ['https://huggingface.co/settings/tokens', 'huggingface.co'],
 fal: ['https://fal.ai/dashboard/keys', 'fal.ai'],
 replicate: ['https://replicate.com/account/api-tokens', 'replicate.com'],
 gemini: ['https://aistudio.google.com/apikey', 'aistudio.google.com'],
 elevenlabs: ['https://elevenlabs.io/app/settings/api-keys', 'elevenlabs.io'],
 suno: ['https://sunoapi.org', 'sunoapi.org'],
};
// What the user may write in by hand where a provider's own word is not enough. `models`: names of models its list
// does not hold. `context`: the size of the window, for the providers whose servers may not tell it. `address`: where a
// service lives, for the one that is reached by address and not only by key.
const HAND = {
 openai: { models: 'openai.models' },
 anthropic: { models: 'anthropic.models' },
 local: { models: 'local.models', context: 'local.context' },
 huggingface: { models: 'huggingface.models' },
 fal: { models: 'fal.models' },
 replicate: { models: 'replicate.models' },
 suno: { address: 'suno.address' },
};
// A local server stands where a key would: its address is kept as one. `window`: the window a model is taken to have
// when neither the server nor the user says. For a remote custom API that omits context size, default above Providers.NEED.
const LOCAL = { window: 32768, presets: [['Ollama', 'http://localhost:11434'], ['LM Studio', 'http://localhost:1234']] };
const CUSTOM_WINDOW = 131072;
const isCustom = provider => window.Providers?.isCustom ? window.Providers.isCustom(provider) : (provider === 'custom' || /^custom-[a-z0-9_-]{1,32}$/.test(String(provider || '')));
// The providers reached by an address the user gives.
const isServed = provider => provider === 'local' || isCustom(provider);
const keyStorage = provider => KEYS[provider] || `${provider}.apiKey`;
const handKeys = provider => isCustom(provider)
 ? { title: `${provider}.title`, models: `${provider}.models`, context: `${provider}.context`, address: `${provider}.address` }
 : HAND[provider];
const customService = id => ({ id, label: 'settings.custom.short', glyph: 'globe' });
const PLACEHOLDERS = {
 anthropic: 'sk-ant-…', xai: 'xai-…', openrouter: 'sk-or-…', 'opencode-go': 'oc_sk_…', opencode: 'oc_sk_…', copilot: 'github_pat_…',
 huggingface: 'hf_…', fal: 'key_id:key_secret', replicate: 'r8_…', gemini: 'AIza…', elevenlabs: 'sk_…', suno: 'sk-…',
};
// The services of the Providers page as its grid shows them: the section each opens, its mark (provider-marks.js, or a
// glyph of the app's own where no brand has one), the colour of a mark that has one, a tag where two share a mark, and
// the sources whose models it gives (OpenAI gives those of ChatGPT and of its API key, Grok those of a plan and of a key).
const SERVICES = [
 { id: 'openai', name: 'OpenAI', mark: 'openai', sources: ['chatgpt', 'openai'] },
 { id: 'anthropic', name: 'Anthropic', mark: 'anthropic', color: '#D97757' },
 { id: 'xai', name: 'Grok', mark: 'xai', sources: ['grok', 'xai'] },
 { id: 'deepseek', name: 'DeepSeek', mark: 'deepseek', color: '#5786FE' },
 { id: 'openrouter', name: 'OpenRouter', mark: 'openrouter', color: '#94A3B8' },
 { id: 'opencode-go', name: 'OpenCode Go', mark: 'opencode', tag: 'Go' },
 { id: 'opencode', name: 'OpenCode', mark: 'opencode' },
 { id: 'copilot', name: 'GitHub Copilot', mark: 'copilot' },
 { id: 'local', label: 'settings.local.name', glyph: 'terminal' },
 { id: 'custom', label: 'settings.custom.short', glyph: 'globe' },
 { id: 'huggingface', name: 'Hugging Face', mark: 'huggingface', color: '#FFD21E' },
 { id: 'fal', name: 'fal.ai', mark: 'fal', color: '#9B72FF' },
 { id: 'replicate', name: 'Replicate', mark: 'replicate' },
 { id: 'gemini', name: 'Google Gemini', mark: 'gemini', color: '#4285F4' },
 { id: 'elevenlabs', name: 'ElevenLabs', mark: 'elevenlabs' },
 { id: 'suno', name: 'Suno', mark: 'suno', color: '#FF5C5C' },
];
const CHEV = '<svg class="custom-api-chev" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3"/></svg>';
// The mark flies between the grid and the head of its service's page; what is around it comes in after it.
const FLIGHT = { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const BACK = '<svg class="provider-back-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>';
const MODES = ['ask', 'auto', 'full'];
const DEFAULT_MODE = 'ask';
const CHECK_DELAY = 400;
const PAGE = { duration: 460, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const checking = provider => {
 const key = isCustom(provider) ? 'custom' : provider;
 return I18n.t(I18n.has(`settings.${key}.checking`) ? `settings.${key}.checking` : 'settings.key.checking');
};

function keyRow(provider) {
 const [href, host] = LINKS[provider];
 const note = I18n.has(`settings.${provider}.note`) ? ` ${escapeHtml(I18n.t(`settings.${provider}.note`))}` : '';
 return `
  <div class="settings-row">
   <div class="settings-text">
    <label class="settings-label" for="settings-key-${provider}">${escapeHtml(I18n.t(`settings.${provider}.key`))}</label>
    <p class="settings-hint"><span>${escapeHtml(I18n.t(`settings.${provider}.hint`))}</span> <a href="${href}" target="_blank" rel="noopener noreferrer">${host}</a>.${note}</p>
   </div>
   <div class="settings-control">
    <div class="settings-key-box">
     <input id="settings-key-${provider}" class="settings-key" data-provider="${provider}" type="password" placeholder="${PLACEHOLDERS[provider] || 'sk-…'}" autocomplete="off" spellcheck="false">
     <button type="button" class="settings-key-eye" aria-label="${escapeHtml(I18n.t('settings.key.show'))}" aria-pressed="false">${Glyphs.eye}</button>
    </div>
    <p class="settings-status" data-provider="${provider}" role="status"></p>
   </div>
  </div>`;
}

// A field for what is written by hand: a model's name, the size of a window, an address.
function handRow(provider, name, placeholder, extra = '') {
 const key = isCustom(provider) ? 'custom' : provider;
 const t = part => escapeHtml(I18n.t(`settings.${key}.${part}`));
 return `
  <div class="settings-row">
   <div class="settings-text">
    <label class="settings-label" for="settings-${provider}-${name}">${t(name)}</label>
    <p class="settings-hint">${t(`${name}.hint`)}</p>
   </div>
   <div class="settings-control">
    <input id="settings-${provider}-${name}" class="settings-key settings-field" data-hand="${provider}.${name}" type="text" placeholder="${placeholder}" autocomplete="off" spellcheck="false">${extra}
   </div>
  </div>`;
}

function localRows() {
 const t = name => escapeHtml(I18n.t(`settings.local.${name}`));
 return `
  <div class="settings-row">
   <div class="settings-text">
    <label class="settings-label" for="settings-key-local">${t('key')}</label>
    <p class="settings-hint">${t('hint')}</p>
   </div>
   <div class="settings-control">
    <div class="settings-key-box">
     <input id="settings-key-local" class="settings-key settings-field" data-provider="local" type="text" placeholder="${LOCAL.presets[0][1]}" autocomplete="off" spellcheck="false">
    </div>
    <div class="settings-presets">${LOCAL.presets.map(([name, address]) => `<button type="button" class="settings-preset" data-address="${address}">${name}</button>`).join('')}</div>
    <p class="settings-status" data-provider="local" role="status"></p>
   </div>
  </div>${handRow('local', 'models', 'my-model')}${handRow('local', 'context', '131072')}`;
}

// A service that speaks the OpenAI API: where it lives, the key it asks for if it asks for one, and by hand what it
// does not tell.
function customRows(provider) {
 const t = name => escapeHtml(I18n.t(`settings.custom.${name}`));
 return `${handRow(provider, 'title', 'Groq, Together, DeepSeek…')}${handRow(provider, 'address', 'https://api.example.com/v1', `\n    <p class="settings-status" data-provider="${provider}" role="status"></p>`)}
  <div class="settings-row">
   <div class="settings-text">
    <label class="settings-label" for="settings-key-${provider}">${t('key')}</label>
    <p class="settings-hint">${t('hint')}</p>
   </div>
   <div class="settings-control">
    <div class="settings-key-box">
     <input id="settings-key-${provider}" class="settings-key" data-provider="${provider}" type="password" placeholder="sk-…" autocomplete="off" spellcheck="false">
     <button type="button" class="settings-key-eye" aria-label="${escapeHtml(I18n.t('settings.key.show'))}" aria-pressed="false">${Glyphs.eye}</button>
    </div>
   </div>
  </div>${handRow(provider, 'models', 'model-id')}${handRow(provider, 'context', '131072')}
  <div class="settings-row" data-remove-row="${provider}">
   <div class="settings-text">
    <span class="settings-label">${t('remove')}</span>
    <p class="settings-hint">${t('remove.hint')}</p>
   </div>
   <div class="settings-control">
    <button type="button" class="settings-button is-danger" data-remove-custom="${provider}">${t('remove.action')}</button>
   </div>
  </div>`;
}

function accountRow() {
 return `
  <div class="settings-row">
   <div class="settings-text">
    <span class="settings-label">${escapeHtml(I18n.t('settings.chatgpt.label'))}</span>
    <p class="settings-hint">${escapeHtml(I18n.t('settings.chatgpt.hint'))}</p>
   </div>
   <div class="settings-control settings-account" data-account="chatgpt">
    <div class="settings-account-row">
     <span class="settings-account-who"></span>
     <button type="button" class="settings-button is-primary" data-action="login">${escapeHtml(I18n.t('settings.chatgpt.login'))}</button>
     <button type="button" class="settings-button" data-action="cancel">${escapeHtml(I18n.t('settings.chatgpt.cancel'))}</button>
     <button type="button" class="settings-button" data-action="logout">${escapeHtml(I18n.t('settings.chatgpt.logout'))}</button>
    </div>
    <p class="settings-status" data-provider="chatgpt" role="status"></p>
   </div>
  </div>`;
}

// The sign-in to Grok: as with ChatGPT, and while the user is at xAI's page, the code it shows to compare.
function grokRow() {
 const t = name => escapeHtml(I18n.t(`settings.grok.${name}`));
 return `
  <div class="settings-row">
   <div class="settings-text">
    <span class="settings-label">${t('label')} <span class="settings-beta">${t('beta')}</span></span>
    <p class="settings-hint">${t('hint')}</p>
   </div>
   <div class="settings-control settings-account" data-account="grok">
    <div class="settings-account-row">
     <span class="settings-account-who"></span>
     <button type="button" class="settings-button is-primary" data-action="login">${t('login')}</button>
     <button type="button" class="settings-button" data-action="cancel">${escapeHtml(I18n.t('settings.chatgpt.cancel'))}</button>
     <button type="button" class="settings-button" data-action="logout">${escapeHtml(I18n.t('settings.chatgpt.logout'))}</button>
    </div>
    <p class="settings-code" hidden>${t('code')} <b></b></p>
    <p class="settings-status" data-provider="grok" role="status"></p>
   </div>
  </div>`;
}

// GitHub Copilot connects through the user's installed official Copilot CLI (`copilot login`), or with an optional
// fine-grained GitHub personal access token carrying the Copilot Requests permission.
function copilotRows() {
 const t = name => escapeHtml(I18n.t(`settings.copilot.${name}`));
 return `
  <div class="settings-row">
   <div class="settings-text">
    <span class="settings-label">${t('label')}</span>
    <p class="settings-hint"><span>${t('hint')}</span> <a href="https://docs.github.com/copilot/how-tos/copilot-cli" target="_blank" rel="noopener noreferrer">github.com</a>.</p>
   </div>
   <div class="settings-control settings-account" data-account="copilot">
    <div class="settings-account-row">
     <span class="settings-account-who"></span>
     <button type="button" class="settings-button is-primary" data-action="login">${t('connect')}</button>
     <button type="button" class="settings-button" data-action="logout">${t('disconnect')}</button>
    </div>
    <p class="settings-status" data-provider="copilot" role="status"></p>
   </div>
  </div>
  <div class="settings-row">
   <div class="settings-text">
    <label class="settings-label" for="settings-key-copilot">${t('key')}</label>
    <p class="settings-hint"><span>${t('keyHint')}</span> <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">github.com</a>.</p>
   </div>
   <div class="settings-control">
    <div class="settings-key-box">
     <input id="settings-key-copilot" class="settings-key" data-provider="copilot" type="password" placeholder="${PLACEHOLDERS.copilot}" autocomplete="off" spellcheck="false">
     <button type="button" class="settings-key-eye" aria-label="${escapeHtml(I18n.t('settings.key.show'))}" aria-pressed="false">${Glyphs.eye}</button>
    </div>
   </div>
  </div>`;
}

const serviceName = service => service.name || I18n.t(service.label);

function mark(service, className = '') {
 const art = service.glyph ? Glyphs[service.glyph] : window.ProviderMarks?.[service.mark] || '';
 const tag = service.tag ? `<b class="provider-tag">${service.tag}</b>` : '';
 return `<span class="provider-mark${className}"${service.color ? ` style="--brand: ${service.color}"` : ''} aria-hidden="true">${art}${tag}</span>`;
}

// A service in the grid: its mark, its name, and under them what it takes, or, once connected, how many models it gives.
function customHost(address) {
 const raw = String(address || '').trim();
 if (!raw) return '';
 try { return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).host; }
 catch { return raw.replace(/^https?:\/\//i, '').split('/')[0]; }
}

function customCard(id, { draft = false, open = false } = {}) {
 return `
  <div class="custom-api-card${open ? ' is-open' : ''}${draft ? ' is-draft' : ''}" data-custom-card="${id}">
   <button type="button" class="custom-api-card-head" data-toggle-custom="${id}" aria-expanded="${String(open)}">
    <span class="custom-api-card-info">
     <span class="custom-api-card-name"></span>
     <span class="custom-api-card-host"></span>
    </span>
    <span class="custom-api-card-state"></span>
    ${CHEV}
   </button>
   <div class="custom-api-card-body"${open ? '' : ' hidden'}>
    ${customRows(id)}
   </div>
  </div>`;
}

function customHub() {
 const t = name => escapeHtml(I18n.t(`settings.custom.${name}`));
 return `
  <div class="custom-api-hub">
   <div class="custom-api-head" hidden>
    <span class="custom-api-head-title">${t('list')}</span>
    <span class="custom-api-count">0</span>
   </div>
   <div class="custom-api-list"></div>
   <button type="button" class="custom-api-add" data-add-custom>
    <span class="custom-api-add-plus" aria-hidden="true">+</span>
    <span class="custom-api-add-text">
     <span class="custom-api-add-title">${t('add')}</span>
     <span class="custom-api-add-sub">${t('addSub')}</span>
    </span>
   </button>
  </div>`;
}

function cell(service) {
 return `
  <button type="button" class="provider-cell" data-open="${service.id}">
   ${mark(service)}
   <span class="provider-cell-head">
    <span class="provider-cell-name">${escapeHtml(serviceName(service))}</span>
    <span class="provider-pro-badge" hidden>PRO</span>
   </span>
   <span class="provider-cell-sub"><span class="provider-cell-word">${escapeHtml(I18n.t(`settings.sub.${service.id}`))}</span><span class="provider-cell-count" hidden></span></span>
  </button>`;
}

// A service's own page: its mark grown large with its name and its state, and its fields under them.
function section(service, rows) {
 const id = service.id;
 return `
  <section class="provider" data-provider="${id}" aria-labelledby="provider-${id}" hidden>
   <header class="provider-hero">
    ${mark(service, ' is-big')}
    <div class="provider-hero-text">
     <div class="provider-title-row">
      <h3 class="provider-title" id="provider-${id}">${escapeHtml(serviceName(service))}</h3>
      <span class="provider-pro-badge" hidden>PRO</span>
     </div>
     <p class="provider-sub"><span>${escapeHtml(I18n.t(`settings.sub.${id}`))}</span> · <span class="provider-word"></span></p>
    </div>
   </header>
   ${rows}
  </section>`;
}

class Settings {
 constructor(dialog) {
  this.dialog = dialog;
  this.list = dialog.querySelector('.settings-providers');
  this.unsaved = new Set();
  this.draftCustom = '';
  this.editingCustom = '';
  this.customProviders = this.readCustomProviders();
  this.keys = this.readKeys();
  this.hand = this.readHand();
  this.account = { connected: false };
  this.grok = { connected: false };
  this.hfAccount = null;
  this.copilotEnabled = localStorage.getItem(STORAGE.copilot) === '1';
  this.copilot = { connected: this.copilotEnabled && !!window.openghost?.copilot, login: '' };
  this.catalog = this.readCatalog();
  this.models = [];
  this.efforts = EFFORTS.slice();
  localStorage.removeItem('deepseek.model');
  this.model = localStorage.getItem(STORAGE.model) || '';
  this.shown = this.model;
  this.read = 0;
  const effort = localStorage.getItem(STORAGE.effort);
  // Read the old application-wide value only to migrate existing chats. New chats use their model's default.
  this.legacyEffort = typeof effort === 'string' && effort ? effort : DEFAULT_EFFORT;
  this.effort = DEFAULT_EFFORT;
  const mode = localStorage.getItem(STORAGE.mode);
  this.mode = MODES.includes(mode) ? mode : DEFAULT_MODE;
  this.checks = {};
  this.checked = new Set();
  // Keys saved in an earlier session count as working until a check says otherwise.
  this.accepted = new Set(this.keyedProviders().filter(provider => this.has(provider)));
  this.build();
  this.pager();
  this.collect();
  dialog.addEventListener('dismiss', () => dialog.close());
  dialog.addEventListener('close', () => { this.conceal(); this.grounded?.(); this.grounded = null; if (!dialog.open) this.service('', true); });
  // Mid-transition of the theme a click lands on <html>, outside the dialog, and must not close it.
  dialog.addEventListener('cancel', event => {
   if (window.Theme?.moving) event.preventDefault();
  });
  // A provider that found out something about one of its models asks for its list to be read again.
  window.addEventListener('models-stale', event => { if (this.connected(event.detail)) this.refresh(event.detail).catch(() => {}); });
  // Until the accounts and the lists were asked once, no model only means that none is known yet (connect-card.js).
  this.settled = false;
  this.refreshAll().catch(() => {}).finally(() => { this.settled = true; this.tell(); });
 }

 // The sections on the left: one highlight glides to the chosen section, and its page rises into view.
 pager() {
  const dialog = this.dialog;
  this.tabs = [...dialog.querySelectorAll('.settings-tab')];
  this.panels = Object.fromEntries([...dialog.querySelectorAll('.settings-panel')].map(panel => [panel.dataset.page, panel]));
  this.glider = dialog.querySelector('.settings-glide');
  this.title = dialog.querySelector('.settings-page-title');
  this.scroller = dialog.querySelector('.settings-page');
  this.current = 'general';
  // As in the chat, the page fades into an edge while more of it lies scrolled out past that edge.
  const edges = () => {
   const page = this.scroller;
   dialog.classList.toggle('can-up', page.scrollTop > 1);
   dialog.classList.toggle('can-down', page.scrollTop + page.clientHeight < page.scrollHeight - 1);
  };
  this.scroller.addEventListener('scroll', edges, { passive: true });
  const sizes = new ResizeObserver(edges);
  sizes.observe(this.scroller);
  for (const panel of dialog.querySelectorAll('.settings-panel')) sizes.observe(panel);
  for (const tab of this.tabs) tab.addEventListener('click', () => this.page(tab.dataset.page));
  dialog.querySelector('.settings-tabs').addEventListener('keydown', event => {
   const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
   if (!step) return;
   event.preventDefault();
   const at = this.tabs.findIndex(tab => tab.dataset.page === this.current);
   const next = this.tabs[(at + step + this.tabs.length) % this.tabs.length];
   this.page(next.dataset.page);
   next.focus();
  });
 }

 page(name, instant = false) {
  const panel = this.panels[name];
  if (!panel) return;
  const moved = name !== this.current;
  this.current = name;
  for (const tab of this.tabs) {
   const on = tab.dataset.page === name;
   tab.setAttribute('aria-selected', String(on));
   tab.tabIndex = on ? 0 : -1;
  }
  this.glide(instant || !moved);
  if (!moved) return;
  for (const item of Object.values(this.panels)) item.hidden = item !== panel;
  this.title.textContent = I18n.t(`settings.${name}`);
  this.scroller.scrollTop = 0;
  if (instant || reducedMotion()) return;
  panel.animate([{ opacity: 0, transform: 'translateY(10px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], PAGE);
  this.title.animate([{ opacity: 0, transform: 'translateY(3px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { ...PAGE, duration: 320 });
 }

 glide(instant) {
  const tab = this.tabs.find(item => item.dataset.page === this.current);
  if (!tab || !this.dialog.open) return;
  const style = this.glider.style;
  if (instant) style.transition = 'none';
  style.transform = `translateY(${tab.offsetTop}px)`;
  style.height = `${tab.offsetHeight}px`;
  style.opacity = '1';
  if (!instant) return;
  void this.glider.offsetHeight;
  style.transition = '';
 }

 allProviders() {
  return [...ORDER, ...this.customProviders];
 }

 keyedProviders() {
  return [...Object.keys(KEYS), ...this.customProviders];
 }

 readCustomProviders() {
  let list = [];
  try {
   const saved = JSON.parse(localStorage.getItem(STORAGE.customProviders));
   if (Array.isArray(saved)) list = [...new Set(saved.filter(isCustom))];
  } catch {}
  const vault = window.openghost?.keys?.read?.() || {};
  const hasData = id => !!(
   localStorage.getItem(`${id}.address`)?.trim()
   || localStorage.getItem(`${id}.title`)?.trim()
   || localStorage.getItem(`${id}.models`)?.trim()
   || localStorage.getItem(`${id}.context`)?.trim()
   || vault[id]
   || localStorage.getItem(`${id}.apiKey`)
  );
  if (!list.includes('custom') && hasData('custom')) list.unshift('custom');
  for (const id of Object.keys(vault)) {
   if (isCustom(id) && !list.includes(id) && hasData(id)) list.push(id);
  }
  return list;
 }

 saveCustomProviders() {
  const saved = this.customProviders.filter(id => id !== this.draftCustom);
  try { localStorage.setItem(STORAGE.customProviders, JSON.stringify(saved)); } catch {}
 }

 readCatalog() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE.catalog)) || {}; } catch {}
  return { ...Object.fromEntries(this.allProviders().map(provider => [provider, []])), ...saved };
 }

 // What the user wrote by hand for each provider that takes it.
 readHand() {
  const read = name => name ? String(localStorage.getItem(name) || '').trim() : '';
  const entry = at => {
   // A window smaller than the agent needs is not taken (Providers.NEED): the settings say so under the field.
   const context = Math.round(Number(read(at.context).replace(/[\s,._]/g, ''))) || 0;
   return { title: read(at.title), names: [...new Set(read(at.models).split(',').map(name => name.trim()).filter(Boolean))], context: context >= Providers.NEED ? context : 0, address: read(at.address) };
  };
  const out = Object.fromEntries(Object.entries(HAND).map(([provider, at]) => [provider, entry(at)]));
  for (const id of new Set(['custom', ...this.customProviders])) out[id] = entry(handKeys(id));
  return out;
 }

 providerName(provider) {
  if (isCustom(provider)) return this.hand?.[provider]?.title || '';
  return '';
 }

 // The models of a server whose window is too small for the agent to work in, and so not in the model picker, said
 // under the address so the user learns why, and that a larger window written by hand brings them back.
 cramped(provider) {
  if (!isServed(provider)) return '';
  const small = (this.catalog[provider] || []).filter(model => model.context > 0 && model.context < Providers.NEED);
  if (!small.length) return '';
  return I18n.t('settings.window.small', { models: small.slice(0, 3).map(model => `${model.name} (${model.context.toLocaleString('en-US')})`).join(', '), need: Providers.NEED.toLocaleString('en-US') });
 }

 // Whether a provider has been given what it is reached by: its key, or for a service at an address, the address.
 has(provider) {
  return isCustom(provider) ? !!this.hand?.[provider]?.address : !!this.keys[provider];
 }

 // What goes to a provider's list of models besides its key.
 extra(provider) {
  if (isCustom(provider)) return { address: this.hand?.[provider]?.address || '' };
  if (HAND[provider]) return { names: this.hand[provider]?.names || [], address: this.hand[provider]?.address || '' };
  return undefined;
 }

 // A server's list with the user's own word laid over it: a name written by hand is a model even if the server did
 // not list it, and a window written by hand is the window of every model of that provider.
 byHand(provider, models) {
  const custom = isCustom(provider), hand = this.hand[provider] || { names: [], context: 0 }, listed = new Set(models.map(model => model.api));
  // A model named by hand is one nobody told anything about: a service's is offered the effort the OpenAI API takes,
  // "none" among it, as desktop/local.js offers it for a listed one; a local server's is left to think as it does.
  const think = custom ? { efforts: ['none', 'low', 'medium', 'high'], defaultEffort: 'medium', thinking: 'levels' } : { efforts: ['auto'], defaultEffort: 'auto', thinking: 'none' };
  const own = hand.names.filter(name => !listed.has(name)).map(name => ({ id: `${provider}:${name}`, provider, api: name, name, context: 0, output: 0, vision: true, tools: true, ...think }));
  // A window written by hand is held to the largest the model can take, where the server tells that.
  const fallback = custom ? CUSTOM_WINDOW : LOCAL.window;
  const sized = model => hand.context ? (model.limit ? Math.min(hand.context, model.limit) : hand.context) : model.context || (model.limit ? Math.min(model.limit, fallback) : fallback);
  return [...models, ...own].map(model => (model.media ? model : { ...model, context: sized(model) }));
 }

 saveCatalog() {
  try { localStorage.setItem(STORAGE.catalog, JSON.stringify(this.catalog)); } catch {}
 }

 // The keys live in the OS keychain through the main process. Ones an earlier version kept in localStorage are the newest word,
 // so they move into the keychain once and leave localStorage only after it has them. Outside the desktop app they stay where they were.
 readKeys() {
  const vault = window.openghost?.keys, keys = { ...(vault?.read() || {}) };
  const list = [...new Set([...this.keyedProviders(), 'custom'])];
  for (const provider of list) {
   const name = keyStorage(provider), old = localStorage.getItem(name);
   if (!vault) { keys[provider] = old || ''; continue; }
   if (!old) continue;
   keys[provider] = old;
   vault.write(provider, old).then(saved => { if (saved) localStorage.removeItem(name); }).catch(() => {});
  }
  return Object.fromEntries(list.map(provider => [provider, keys[provider] || '']));
 }

 // A key that could not be saved still works until the app closes; the line under its field says so rather than lose it quietly.
 saveKey(provider, key) {
  const vault = window.openghost?.keys;
  if (!vault) {
   const name = keyStorage(provider);
   if (key) localStorage.setItem(name, key);
   else localStorage.removeItem(name);
   return;
  }
  vault.write(provider, key).then(saved => {
   if (key !== this.keys[provider]) return;
   if (saved) this.unsaved.delete(provider);
   else throw new Error('not saved');
  }).catch(() => {
   if (key !== this.keys[provider]) return;
   this.unsaved.add(provider);
   this.setStatus(provider, I18n.t('settings.key.unsaved'), 'error');
  });
 }

 // The eye beside a key shows it for a moment's check; closing the settings hides every key again.
 reveal(provider, shown) {
  const input = this.inputs?.[provider], eye = input?.nextElementSibling;
  if (!eye) return;
  input.type = shown ? 'text' : 'password';
  input.parentElement.classList.toggle('is-revealed', shown);
  eye.setAttribute('aria-pressed', String(shown));
  eye.setAttribute('aria-label', I18n.t(shown ? 'settings.key.hide' : 'settings.key.show'));
 }

 conceal() {
  for (const provider of Object.keys(this.inputs || {})) this.reveal(provider, false);
 }

 connected(provider) {
  if (provider === 'chatgpt') return !!this.account.connected;
  if (provider === 'grok') return !!this.grok.connected && !this.grok.refused;
  if (provider === 'copilot') return !!this.copilot.connected || this.has('copilot');
  return this.has(provider);
 }

 // The badge turns green only once the provider has taken the key, so a mistyped key never looks connected.
 working(provider) {
  if (provider === 'copilot') return !!this.copilot.connected || (this.has('copilot') && this.accepted.has('copilot'));
  return this.connected(provider) && (provider === 'chatgpt' || provider === 'grok' || this.accepted.has(provider));
 }

 // The picker offers the models of every connected provider, as each provider lists them. No model is known to the app
 // by itself: with nothing connected there is none, and the picker leads to the settings instead.
 // A model whose window is too small for the agent to work in is not offered (Providers.NEED); one whose window nobody
 // told is.
 collect() {
  this.models = this.allProviders().filter(provider => this.connected(provider)).flatMap(provider => this.catalog[provider] || []).filter(model => !(model.context > 0 && model.context < Providers.NEED));
  this.paint();
 }

 // The models a person keeps at hand, in the order they were chosen. One whose service is not connected now is kept and
 // left out, so it is there again when the service is. Read anew each time: another window may have changed them.
 favoriteIds() {
  try { const list = JSON.parse(localStorage.getItem(STORAGE.favorites)); return Array.isArray(list) ? [...new Set(list.filter(id => typeof id === 'string'))] : []; } catch { return []; }
 }

 get favorites() {
  return this.favoriteIds().map(id => this.find(id)).filter(Boolean);
 }

 setFavorite(id, on) {
  const list = this.favoriteIds().filter(other => other !== id);
  if (on) list.push(id);
  try { localStorage.setItem(STORAGE.favorites, JSON.stringify(list)); } catch {}
 }

 find(id) {
  return this.models.find(item => item.id === id) || null;
 }

 // A chat keeps its own model; one that is no longer offered falls back to the model new chats get.
 // Chats started before this was fixed kept the provider's model name rather than the picker's id, so that name is looked up too.
 resolve(id, { allowMedia = true } = {}) {
  const pool = allowMedia ? this.models : this.models.filter(item => !item.media);
  const found = id && pool.find(item => item.id === id);
  if (found) return found.id;
  const named = id && pool.find(item => item.api === id);
  if (named) return named.id;
  const def = pool.find(item => item.id === this.model);
  if (def) return def.id;
  // Before the user has picked one, new chats get the first model the app's first provider lists, or the first non-media model.
  return (pool.find(item => item.provider === FIRST_PROVIDER) || pool.find(item => !item.media) || pool[0])?.id || '';
 }

 configFor(id, preferred = '') {
  const model = this.find(id);
  const provider = model?.provider || FIRST_PROVIDER;
  const efforts = model?.efforts?.length ? model.efforts : EFFORTS;
  const effort = efforts.includes(preferred) ? preferred : [model?.defaultEffort, DEFAULT_EFFORT].find(level => efforts.includes(level)) || efforts[efforts.length - 1];
  return {
   id: model?.id || id,
   provider,
   model: model?.api || id,
   name: model?.name || id,
   key: this.keys[provider] || '',
   address: (isCustom(provider) || provider === 'suno') ? this.hand?.[provider]?.address : undefined,
   // The window a model on a server of the user's works in: Ollama is asked for it with every request.
   window: isServed(provider) ? model?.context || (isCustom(provider) ? CUSTOM_WINDOW : LOCAL.window) : undefined,
   ready: !!model && this.connected(provider),
   effort,
   efforts,
   fast: model?.fast === true,
   // What a model's Ultra is sent as (desktop/openai.js).
   ultraEffort: model?.ultraEffort,
   fastBeta: model?.fastBeta || '',
   fastLookup: model?.fastLookup === true && typeof model.fast !== 'boolean',
   speed: 'standard',
   vision: model?.vision !== false,
   // The kinds of video the model takes as they are, where its service names it as one that does (providers.js).
   video: model?.video || null,
   // A model that calls no tools is talked to as a plain chat.
   tools: model?.tools !== false,
   thinking: model?.thinking,
   output: model?.output,
   route: model?.route,
   media: model?.media || null,
  };
 }

 get config() {
  return this.configFor(this.resolve(this.model));
 }

 windowOf(id) {
  return this.find(id)?.context || DEFAULT_CONTEXT;
 }

 // The effort steps follow the model of the chat on screen.
 show(id) {
  if (id === this.shown) return;
  this.shown = id;
  this.applyEfforts();
 }

 applyEfforts() {
  const model = this.find(this.shown);
  const efforts = model?.efforts?.length ? model.efforts : EFFORTS;
  const same = efforts.length === this.efforts.length && efforts.every((level, i) => level === this.efforts[i]);
  this.efforts = efforts.slice();
  if (!efforts.includes(this.effort)) {
   const fallback = [model?.defaultEffort, DEFAULT_EFFORT].find(level => efforts.includes(level));
   this.effort = fallback || efforts[Math.min(efforts.length - 1, 2)];
  }
  if (!same) this.onEfforts?.(this.efforts);
 }

 setModel(id) {
  if (id === this.model || !this.find(id)) return;
  this.model = id;
  localStorage.setItem(STORAGE.model, id);
 }

 // View-only compatibility for controls without a chat. A chat's slider writes through Chat.setEffort.
 setEffort(value) {
  this.effort = value;
 }

 setMode(value) {
  if (!MODES.includes(value)) return;
  this.mode = value;
  localStorage.setItem(STORAGE.mode, value);
 }

 changed() {
  this.collect();
  this.applyEfforts();
  this.onModels?.();
  this.tell();
 }

 // Those who show whether there is a model to write to.
 watch(heard) {
  (this.watchers ||= []).push(heard);
 }

 tell() {
  for (const heard of this.watchers || []) heard();
 }

 // For someone who has no model yet: straight to the services, or into the one they chose.
 connect(provider = '') {
  this.open();
  this.page('providers', true);
  if (provider) this.service(provider, true);
 }

 // What another window of the app has changed since this one read it: the keys, the sign-in, the providers' lists of
 // models, and the model and mode last chosen. Chat effort is kept in the library, not in these shared preferences.
 async reread() {
  this.draftCustom = '';
  this.customProviders = this.readCustomProviders();
  this.keys = this.readKeys();
  this.hand = this.readHand();
  for (const provider of this.keyedProviders()) {
   if (this.has(provider)) this.accepted.add(provider);
   else this.accepted.delete(provider);
  }
  this.catalog = this.readCatalog();
  this.copilotEnabled = localStorage.getItem(STORAGE.copilot) === '1';
  if (!this.copilotEnabled) this.copilot = { connected: false, login: '' };
  this.model = localStorage.getItem(STORAGE.model) || '';
  const mode = localStorage.getItem(STORAGE.mode);
  if (MODES.includes(mode)) this.mode = mode;
  this.syncCustomDom();
  this.changed();
  await Promise.all([this.syncAccount(), this.syncGrok(), this.syncCopilot()]);
 }

 async refreshAll() {
  this.read = Date.now();
  await Promise.all([this.syncAccount(), this.syncGrok(), this.syncCopilot()]);
  await Promise.all([
   ...this.keyedProviders().filter(provider => this.has(provider)).map(provider => this.checkKey(provider)),
   this.account.connected ? this.refresh('chatgpt').catch(() => {}) : null,
   this.grok.connected ? this.readGrok() : null,
   this.copilot.connected && !this.has('copilot') ? this.refresh('copilot').catch(() => {}) : null,
  ]);
 }

 // Reads the providers' lists again once they are no longer fresh, quietly: a model a provider has added since shows up
 // the next time the picker opens, with no restart. A list that can't be read now leaves the last one in place.
 freshen() {
  if (Date.now() - this.read < FRESH) return;
  this.read = Date.now();
  for (const provider of this.allProviders()) if (this.connected(provider)) this.refresh(provider).catch(() => {});
 }

 // A sign-in can lapse while the app runs, so the settings ask how it stands each time they open.
 async syncAccount() {
  const auth = window.openghost?.auth;
  if (!auth || this.account.waiting) return;
  const account = await auth.status().catch(() => null);
  if (account && !this.account.waiting) this.setAccount(account);
 }

 async syncGrok() {
  const api = window.openghost?.grok;
  if (!api || this.grok.waiting) return;
  const account = await api.status().catch(() => null);
  if (account && !this.grok.waiting) this.setGrok(account);
 }

 setGrok(account) {
  const was = this.grok.connected;
  this.grok = { connected: !!account?.connected, email: account?.email || '', refused: !!account?.connected && !!this.grok.refused };
  // A sign-in the user has given up needs no words.
  if (account?.error && account.code !== 'cancelled') {
   const said = `settings.grok.${account.code}`;
   this.setStatus('grok', account.code === 'network' ? I18n.t('error.connect', { provider: 'xAI' }) : I18n.has(said) ? I18n.t(said) : account.error, 'error');
  }
  if (this.grok.connected && !this.catalog.grok.length) this.readGrok();
  if (was !== this.grok.connected) this.changed();
  else this.paint();
 }

 async loginGrok() {
  const api = window.openghost?.grok;
  if (!api || this.grok.waiting) return;
  this.setStatus('grok', '');
  this.grok = { waiting: true, code: '' };
  this.paint();
  this.setGrok(await api.login());
 }

 // Signed in is not yet let in: whether the plan works here is known once its models have been asked for. One that xAI
 // turns down is not called connected, whatever the sign-in says.
 async readGrok() {
  const was = this.grok.refused;
  try {
   await this.refresh('grok');
   this.grok.refused = false;
   this.setStatus('grok', '');
  } catch (error) {
   if (error.status === 403) this.grok.refused = true;
   this.setStatus('grok', error.message, 'error');
  }
  if (was !== this.grok.refused) this.changed();
 }

 async logoutGrok() {
  const api = window.openghost?.grok;
  if (!api) return;
  this.setGrok(await api.logout());
  this.setStatus('grok', '');
 }

 // Only probes the Copilot CLI when the user explicitly connected Copilot, so startup stays fast for everyone else.
 async syncCopilot() {
  const api = window.openghost?.copilot;
  if (!api || this.copilot.waiting || !this.copilotEnabled || this.has('copilot')) return;
  const info = await api.status({ key: '' }).catch(() => null);
  if (!this.copilot.waiting) this.setCopilot(info);
 }

 copilotProblem(info) {
  if (info?.code === 'copilot_cli_missing') return I18n.t('error.copilot.cli');
  if (info?.code === 'copilot_not_logged_in') return I18n.t('error.copilot.login');
  return info?.message || I18n.t('error.copilot.login');
 }

 setCopilot(info, showError = false) {
  const was = this.copilot.connected;
  this.copilot = { connected: !!info?.connected, login: info?.login || '' };
  if (this.copilot.connected) {
   this.setStatus('copilot', '');
   if (!this.catalog.copilot.length) this.refresh('copilot').catch(() => {});
  } else if (showError || this.copilotEnabled) {
   this.setStatus('copilot', this.copilotProblem(info), 'error');
  }
  if (was !== this.copilot.connected) this.changed();
  else this.paint();
 }

 async connectCopilot() {
  const api = window.openghost?.copilot;
  if (!api || this.copilot.waiting) return;
  this.setStatus('copilot', '');
  this.copilot = { ...this.copilot, waiting: true };
  this.paint();
  const info = await api.status({ key: this.keys.copilot }).catch(err => ({ connected: false, message: err?.message || '' }));
  if (info?.connected) {
   this.copilotEnabled = true;
   localStorage.setItem(STORAGE.copilot, '1');
   this.setCopilot(info);
   try {
    await this.refresh('copilot');
    this.accepted.add('copilot');
   } catch (err) {
    this.setStatus('copilot', err.message, 'error');
   }
   this.paint();
  } else {
   this.setCopilot(info, true);
  }
 }

 async disconnectCopilot() {
  const api = window.openghost?.copilot;
  this.copilotEnabled = false;
  localStorage.removeItem(STORAGE.copilot);
  await api?.disconnect?.().catch(() => {});
  this.copilot = { connected: false, login: '' };
  this.setStatus('copilot', '');
  this.changed();
 }

 // Loads a provider's models into the catalog; the last request for a provider wins.
 async refresh(provider) {
  const token = (this.checks[provider] = (this.checks[provider] || 0) + 1);
  let models;
  try {
   models = await Providers.models(provider, this.keys[provider], this.extra(provider));
  } catch (error) {
   // A server that gives no list still serves the models the user named by hand. A key it does not take is another
   // matter: nothing would answer.
   if (!isServed(provider) || !this.hand[provider]?.names?.length || error.status === 401 || error.status === 403) throw error;
   models = [];
  }
  if (token !== this.checks[provider]) return false;
  this.catalog[provider] = isServed(provider) ? this.byHand(provider, models) : models;
  if (provider === 'huggingface' && this.keys.huggingface) {
   Providers.account('huggingface', this.keys.huggingface).then(info => {
    this.hfAccount = info || null;
    this.paint();
   }).catch(() => {});
  } else if (provider === 'huggingface') {
   this.hfAccount = null;
  }
  this.saveCatalog();
  this.changed();
  return true;
 }

 isEmptyCustom(id) {
  if (!isCustom(id)) return false;
  const h = this.hand?.[id];
  const hasHand = !!(h?.title || h?.address || h?.names?.length || h?.context || localStorage.getItem(`${id}.context`)?.trim());
  return !hasHand && !this.keys?.[id];
 }

 wireSection(root) {
  for (const input of root.querySelectorAll('.settings-key[data-provider]')) {
   const provider = input.dataset.provider;
   this.inputs[provider] = input;
   input.value = this.keys[provider] || '';
   input.addEventListener('input', () => this.onKeyInput(provider));
   input.nextElementSibling?.addEventListener('click', () => this.reveal(provider, input.type === 'password'));
  }
  for (const input of root.querySelectorAll('[data-hand]')) {
   const [provider, name] = input.dataset.hand.split('.'), at = handKeys(provider)[name];
   input.value = localStorage.getItem(at) || '';
   input.addEventListener('input', () => {
    const value = input.value.trim();
    if (value) localStorage.setItem(at, value);
    else localStorage.removeItem(at);
    this.hand = this.readHand();
    if (this.draftCustom === provider && !this.isEmptyCustom(provider)) this.commitCustom(provider);
    if (name === 'title') { this.paint(); this.onModels?.(); return; }
    if (this.has(provider) || name === 'address') this.onKeyInput(provider);
   });
   // A window written smaller than the agent needs is not taken: said once the field is left, not at every digit typed.
   if (name === 'context') input.addEventListener('change', () => {
    const typed = Math.round(Number(input.value.trim().replace(/[\s,._]/g, ''))) || 0;
    if (typed > 0 && typed < Providers.NEED) this.setStatus(provider, I18n.t('settings.window.least', { need: Providers.NEED.toLocaleString('en-US') }), 'error');
   });
  }
  for (const node of root.querySelectorAll('.settings-status')) {
   this.statuses[node.dataset.provider] = node;
  }
  for (const button of root.querySelectorAll('[data-remove-custom]')) {
   button.addEventListener('click', () => this.removeCustomProvider(button.dataset.removeCustom));
  }
 }

 customCardOf(id) {
  return this.customList?.querySelector(`.custom-api-card[data-custom-card="${id}"]`) || null;
 }

 toggleCustomCard(id, force = null) {
  const next = force === null ? (this.editingCustom === id ? '' : id) : (force ? id : (this.editingCustom === id ? '' : this.editingCustom));
  if (this.draftCustom && this.draftCustom !== next && this.isEmptyCustom(this.draftCustom)) {
   this.dropEmptyCustom(this.draftCustom);
  }
  this.editingCustom = next;
  if (!this.customList) return;
  for (const card of this.customList.querySelectorAll('.custom-api-card')) {
   const open = card.dataset.customCard === this.editingCustom;
   card.classList.toggle('is-open', open);
   const head = card.querySelector('.custom-api-card-head');
   const body = card.querySelector('.custom-api-card-body');
   if (head) head.setAttribute('aria-expanded', String(open));
   if (body) body.hidden = !open;
  }
 }

 mountCustomProvider(id, { draft = false, open = false } = {}) {
  if (!this.customList) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = customCard(id, { draft, open }).trim();
  const card = wrap.firstElementChild;
  const removeRow = card.querySelector(`[data-remove-row="${id}"]`);
  if (removeRow && draft) removeRow.hidden = true;
  this.customList.append(card);
  this.wireSection(card);
 }

 syncCustomDom() {
  if (!this.customList) return;
  const wanted = new Set(this.customProviders);
  if (this.editingCustom && !wanted.has(this.editingCustom)) this.editingCustom = '';
  for (const card of [...this.customList.querySelectorAll('.custom-api-card')]) {
   const id = card.dataset.customCard;
   if (!wanted.has(id)) {
    delete this.inputs?.[id];
    delete this.statuses?.[id];
    card.remove();
   }
  }
  for (const id of this.customProviders) {
   const existing = this.customCardOf(id);
   if (!existing) this.mountCustomProvider(id, { open: this.editingCustom === id });
   else if (!this.dialog.open) {
    if (this.inputs[id]) this.inputs[id].value = this.keys[id] || '';
    for (const input of existing.querySelectorAll('[data-hand]')) {
     const [, name] = input.dataset.hand.split('.');
     input.value = localStorage.getItem(handKeys(id)[name]) || '';
    }
   }
  }
 }

 commitCustom(id) {
  if (this.draftCustom !== id) return;
  this.draftCustom = '';
  const card = this.customCardOf(id);
  card?.classList.remove('is-draft');
  const removeRow = card?.querySelector(`[data-remove-row="${id}"]`);
  if (removeRow) removeRow.hidden = false;
  this.saveCustomProviders();
  this.paint();
 }

 addCustomProvider({ focus = true } = {}) {
  if (this.draftCustom && this.isEmptyCustom(this.draftCustom)) {
   this.toggleCustomCard(this.draftCustom, true);
   if (focus) this.customCardOf(this.draftCustom)?.querySelector('[data-hand$=".title"]')?.focus();
   return this.draftCustom;
  }
  let id = this.customProviders.includes('custom') ? '' : 'custom';
  if (!id) {
   const base = `custom-${Date.now().toString(36)}`;
   id = base;
   for (let n = 2; this.customProviders.includes(id); n++) id = `${base}-${n}`;
  }
  this.customProviders.push(id);
  this.draftCustom = id;
  this.keys[id] = '';
  this.hand[id] = { title: '', names: [], context: 0, address: '' };
  this.catalog[id] = [];
  this.mountCustomProvider(id, { draft: true, open: true });
  this.toggleCustomCard(id, true);
  this.paint();
  if (focus) {
   const card = this.customCardOf(id);
   card?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
   card?.querySelector('[data-hand$=".title"]')?.focus();
  }
  return id;
 }

 dropEmptyCustom(id) {
  clearTimeout(this.timer?.[id]);
  this.checks[id] = (this.checks[id] || 0) + 1;
  this.customProviders = this.customProviders.filter(item => item !== id);
  if (this.draftCustom === id) this.draftCustom = '';
  if (this.editingCustom === id) this.editingCustom = '';
  this.accepted.delete(id);
  this.checked.delete(id);
  this.unsaved.delete(id);
  delete this.catalog[id];
  delete this.inputs?.[id];
  delete this.statuses?.[id];
  if (id === 'custom') {
   this.keys.custom = '';
   this.hand.custom = { title: '', names: [], context: 0, address: '' };
  } else {
   delete this.keys[id];
   delete this.hand[id];
  }
  this.customCardOf(id)?.remove();
  this.saveCustomProviders();
  this.saveCatalog();
 }

 removeCustomProvider(id) {
  if (!isCustom(id)) return;
  clearTimeout(this.timer?.[id]);
  this.checks[id] = (this.checks[id] || 0) + 1;
  this.saveKey(id, '');
  for (const key of Object.values(handKeys(id))) localStorage.removeItem(key);
  localStorage.removeItem(keyStorage(id));
  this.customProviders = this.customProviders.filter(item => item !== id);
  if (this.draftCustom === id) this.draftCustom = '';
  if (this.editingCustom === id) this.editingCustom = '';
  this.accepted.delete(id);
  this.checked.delete(id);
  this.unsaved.delete(id);
  delete this.catalog[id];
  delete this.inputs?.[id];
  delete this.statuses?.[id];
  if (id === 'custom') {
   this.keys.custom = '';
   this.hand.custom = { title: '', names: [], context: 0, address: '' };
  } else {
   delete this.keys[id];
   delete this.hand[id];
  }
  this.saveCustomProviders();
  this.saveCatalog();
  this.customCardOf(id)?.remove();
  if (this.opened === 'custom' && !this.customProviders.length) this.addCustomProvider({ focus: false });
  this.changed();
 }

 build() {
  const rows = {
   openai: accountRow() + keyRow('openai') + handRow('openai', 'models', 'gpt-…'),
   anthropic: keyRow('anthropic') + handRow('anthropic', 'models', 'claude-…'),
   xai: grokRow() + keyRow('xai'),
   deepseek: keyRow('deepseek'),
   openrouter: keyRow('openrouter'),
   'opencode-go': keyRow('opencode-go'),
   opencode: keyRow('opencode'),
   copilot: copilotRows(),
   local: localRows(),
   custom: customHub(),
   huggingface: keyRow('huggingface') + handRow('huggingface', 'models', 'org/model-name'),
   fal: keyRow('fal') + handRow('fal', 'models', 'fal-ai/…'),
   replicate: keyRow('replicate') + handRow('replicate', 'models', 'owner/model'),
   gemini: keyRow('gemini'),
   elevenlabs: keyRow('elevenlabs'),
   suno: keyRow('suno') + handRow('suno', 'address', 'https://api.sunoapi.org'),
  };
  this.list.innerHTML = `
   <div class="provider-grid">${SERVICES.map(cell).join('')}</div>
   <button type="button" class="provider-back" hidden>${BACK}<span class="provider-back-word">${escapeHtml(I18n.t('settings.back'))}</span></button>
   ${SERVICES.map(service => section(service, rows[service.id])).join('')}`;
  this.grid = this.list.querySelector('.provider-grid');
  this.back = this.list.querySelector('.provider-back');
  this.customHead = this.list.querySelector('.custom-api-head');
  this.customCount = this.list.querySelector('.custom-api-count');
  this.customList = this.list.querySelector('.custom-api-list');
  this.customAddBtn = this.list.querySelector('[data-add-custom]');
  this.opened = '';
  this.grid.addEventListener('click', event => {
   const pick = event.target.closest('.provider-cell');
   if (pick) this.service(pick.dataset.open);
  });
  this.back.addEventListener('click', () => this.service(''));
  this.customList.addEventListener('click', event => {
   const toggle = event.target.closest('[data-toggle-custom]');
   if (toggle) this.toggleCustomCard(toggle.dataset.toggleCustom);
  });
  this.customAddBtn.addEventListener('click', () => this.addCustomProvider());
  this.inputs = {};
  this.statuses = {};
  this.wireSection(this.list);
  for (const id of this.customProviders) this.mountCustomProvider(id);
  for (const button of this.list.querySelectorAll('.settings-preset')) {
   button.addEventListener('click', () => { this.inputs.local.value = button.dataset.address; this.onKeyInput('local'); });
  }
  this.accountBox = this.list.querySelector('[data-account="chatgpt"]');
  this.accountBox.addEventListener('click', event => {
   const action = event.target.closest('[data-action]')?.dataset.action;
   if (action === 'login') this.login();
   else if (action === 'cancel') window.openghost?.auth?.cancel();
   else if (action === 'logout') this.logout();
  });
  if (!window.openghost?.auth) this.accountBox.closest('.settings-row').hidden = true;
  this.grokBox = this.list.querySelector('[data-account="grok"]');
  this.grokBox.addEventListener('click', event => {
   const action = event.target.closest('[data-action]')?.dataset.action;
   if (action === 'login') this.loginGrok();
   else if (action === 'cancel') window.openghost?.grok?.cancel();
   else if (action === 'logout') this.logoutGrok();
  });
  window.openghost?.grok?.onCode(code => { if (this.grok.waiting) { this.grok.code = code; this.paint(); } });
  if (!window.openghost?.grok) this.grokBox.closest('.settings-row').hidden = true;
  this.copilotBox = this.list.querySelector('[data-account="copilot"]');
  this.copilotBox.addEventListener('click', event => {
   const action = event.target.closest('[data-action]')?.dataset.action;
   if (action === 'login') this.connectCopilot();
   else if (action === 'logout') this.disconnectCopilot();
  });
  if (!window.openghost?.copilot) this.cellOf('copilot').hidden = true;
 }

 // A service opens in the page's place, and the way back leads to the grid. The mark flies between its cell and the
 // head of the service's page; what it leaves melts away behind it, and around it the new page comes in as a settings
 // page does. `instant`: no motion and no focus moved (the settings opened on a service, or closed).
 service(id, instant = false) {
  if (id === this.opened || (id && !this.sectionOf(id))) return;
  const was = this.opened;
  if (was === 'custom' && this.draftCustom && this.isEmptyCustom(this.draftCustom)) {
   this.dropEmptyCustom(this.draftCustom);
  }
  const markIn = (node, open) => node?.querySelector(open ? '.provider-hero .provider-mark' : '.provider-mark');
  const left = was ? this.sectionOf(was) : this.grid, from = was ? markIn(left, true) : markIn(this.cellOf(id), false);
  const moving = !instant && !reducedMotion() && !!from;
  const first = moving ? from.getBoundingClientRect() : null, place = moving ? left.getBoundingClientRect() : null;
  const copy = moving ? left.cloneNode(true) : null;
  this.opened = id;
  this.grid.hidden = !!id;
  this.back.hidden = !id;
  for (const node of this.list.querySelectorAll('.provider')) node.hidden = node.dataset.provider !== id;
  if (id === 'custom') {
   if (!this.customProviders.length) this.addCustomProvider({ focus: false });
   else this.paint();
  } else if (was === 'custom') {
   this.toggleCustomCard('', false);
   this.paint();
  }
  this.scroller.scrollTop = 0;
  if (instant) return;
  const home = this.cellOf(was);
  (id ? this.back : home)?.focus({ preventScroll: true });
  if (!moving) return;
  // What was there stays a moment where it stood, a picture with no life in it, and melts; its mark has flown.
  const host = this.list.getBoundingClientRect();
  copy.hidden = false;
  copy.inert = true;
  copy.classList.add('provider-ghost');
  for (const node of [copy, ...copy.querySelectorAll('[id]')]) node.removeAttribute('id');
  const ghostMark = markIn(was ? copy : copy.querySelector(`[data-open="${id}"]`), !!was);
  if (ghostMark) ghostMark.style.visibility = 'hidden';
  Object.assign(copy.style, { left: `${place.left - host.left}px`, top: `${place.top - host.top}px`, width: `${place.width}px` });
  this.list.append(copy);
  copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).finished.then(() => copy.remove(), () => copy.remove());
  const to = id ? markIn(this.sectionOf(id), true) : markIn(home, false);
  if (to) {
   const last = to.getBoundingClientRect();
   to.animate([
    { transform: `translate(${first.left - last.left}px, ${first.top - last.top}px) scale(${first.width / last.width})` },
    { transform: 'none' },
   ], FLIGHT);
  }
  const rise = (node, delay, distance = 10) => node.animate([{ opacity: 0, transform: `translateY(${distance}px)` }, { opacity: 1, transform: 'none' }], { ...PAGE, delay, fill: 'backwards' });
  if (id) {
   const page = this.sectionOf(id);
   // The name comes out from behind the mark once the mark has passed it.
   page.querySelector('.provider-hero-text').animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: FLIGHT.easing, delay: 190, fill: 'backwards' });
   page.querySelectorAll(':scope > .settings-row:not([hidden])').forEach((row, at) => rise(row, 130 + at * 35));
   this.back.animate([{ opacity: 0, transform: 'translateX(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: FLIGHT.easing, delay: 120, fill: 'backwards' });
  } else {
   [...this.grid.querySelectorAll('.provider-cell:not([hidden])')].forEach((node, at) => {
    if (node !== home) rise(node, 100 + at * 22, 8);
    else for (const part of node.querySelectorAll('.provider-cell-name, .provider-cell-sub')) part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out', delay: 160, fill: 'backwards' });
   });
  }
 }

 sectionOf(id) {
  return this.list.querySelector(`.provider[data-provider="${id}"]`);
 }

 cellOf(id) {
  return this.grid.querySelector(`.provider-cell[data-open="${id}"]`);
 }

 paint() {
  if (!this.list) return;
  const savedCustom = this.customProviders.filter(id => id !== this.draftCustom);
  for (const service of SERVICES) {
   const sources = service.id === 'custom' ? savedCustom : (service.sources || [service.id]);
   // OpenAI combines two sources; a model both offer counts once.
   const live = sources.filter(source => this.working(source));
   const on = live.length > 0;
   const count = service.id === 'custom'
    ? live.reduce((sum, source) => sum + (this.catalog[source] || []).length, 0)
    : new Set(live.flatMap(source => this.catalog[source] || []).map(model => model.api)).size;
   let word = on ? (count ? I18n.t('settings.models', { count }) : I18n.t('settings.connected')) : I18n.t('settings.off');
   if (service.id === 'custom' && live.length > 1) word = `${live.length} API · ${word}`;
   const cellNode = this.cellOf(service.id), sec = this.sectionOf(service.id);
   if (!cellNode || !sec) continue;
   const state = sec.querySelector('.provider-word');
   const wordEl = cellNode.querySelector('.provider-cell-word');
   const countEl = cellNode.querySelector('.provider-cell-count');
   cellNode.classList.toggle('is-on', on);
   if (on && count > 0) {
    wordEl.textContent = I18n.t('settings.models.word');
    if (countEl) { countEl.textContent = String(count); countEl.hidden = false; }
   } else if (on) {
    wordEl.textContent = I18n.t('settings.connected');
    if (countEl) { countEl.textContent = ''; countEl.hidden = true; }
   } else {
    wordEl.textContent = service.id === 'custom' && savedCustom.length ? `${savedCustom.length} API` : I18n.t(`settings.sub.${service.id}`);
    if (countEl) { countEl.textContent = ''; countEl.hidden = true; }
   }
   const isPro = service.id === 'huggingface' && on && this.hfAccount?.pro === true;
   const cellPro = cellNode.querySelector('.provider-pro-badge');
   const secPro = sec.querySelector('.provider-pro-badge');
   if (cellPro) cellPro.hidden = !isPro;
   if (secPro) secPro.hidden = !isPro;
   state.textContent = word;
   state.classList.toggle('is-on', on);
  }
  if (this.customHead && this.customCount) {
   this.customHead.hidden = savedCustom.length === 0;
   this.customCount.textContent = String(savedCustom.length);
  }
  if (this.customAddBtn) {
   this.customAddBtn.hidden = savedCustom.length === 0 && !!this.draftCustom;
  }
  for (const id of this.customProviders) {
   const card = this.customCardOf(id);
   if (!card) continue;
   const on = this.working(id);
   const count = (this.catalog[id] || []).length;
   const label = this.providerName(id) || I18n.t('settings.custom.short');
   const host = customHost(this.hand?.[id]?.address);
   const word = on
    ? (count ? I18n.t(count === 1 ? 'model.count.one' : 'model.count', { count }) : I18n.t('settings.connected'))
    : I18n.t('settings.off');
   card.classList.toggle('is-on', on);
   card.querySelector('.custom-api-card-name').textContent = label;
   const hostEl = card.querySelector('.custom-api-card-host');
   hostEl.textContent = host;
   hostEl.hidden = !host;
   card.querySelector('.custom-api-card-state').textContent = word;
  }
  const box = this.accountBox;
  if (box) {
   box.dataset.state = this.account.waiting ? 'waiting' : this.account.connected ? 'connected' : 'idle';
   const who = [this.account.email, this.account.plan && I18n.t('settings.chatgpt.plan', { plan: this.account.plan.charAt(0).toUpperCase() + this.account.plan.slice(1) })].filter(Boolean).join(' · ');
   box.querySelector('.settings-account-who').textContent = this.account.waiting ? I18n.t('settings.chatgpt.waiting') : who;
  }
  const gbox = this.grokBox;
  if (gbox) {
   gbox.dataset.state = this.grok.waiting ? 'waiting' : this.grok.connected ? 'connected' : 'idle';
   gbox.querySelector('.settings-account-who').textContent = this.grok.waiting ? I18n.t('settings.chatgpt.waiting') : this.grok.email || I18n.t('settings.connected');
   const code = gbox.querySelector('.settings-code');
   code.hidden = !this.grok.waiting || !this.grok.code;
   code.querySelector('b').textContent = this.grok.code || '';
  }
  const cbox = this.copilotBox;
  if (cbox) {
   cbox.dataset.state = this.copilot.waiting ? 'waiting' : this.copilot.connected ? 'connected' : 'idle';
   const who = this.copilot.login ? `@${this.copilot.login}` : I18n.t('settings.copilot.connected');
   cbox.querySelector('.settings-account-who').textContent = this.copilot.waiting ? I18n.t('settings.copilot.waiting') : who;
  }
 }

 setAccount(account) {
  const was = this.account.connected;
  this.account = { connected: !!account?.connected, email: account?.email || '', plan: account?.plan || '' };
  if (account?.error) this.setStatus('chatgpt', account.error, 'error');
  if (this.account.connected && !this.catalog.chatgpt.length) this.refresh('chatgpt').catch(() => {});
  if (was !== this.account.connected) this.changed();
  else this.paint();
 }

 async login() {
  const auth = window.openghost?.auth;
  if (!auth || this.account.waiting) return;
  this.setStatus('chatgpt', '');
  this.account = { ...this.account, waiting: true };
  this.paint();
  const account = await auth.login();
  this.setAccount(account);
  // The badge turning green and the account line say it all; a "signed in" line under them would only repeat it.
  if (account?.connected) await this.refresh('chatgpt').catch(() => {});
 }

 async logout() {
  const auth = window.openghost?.auth;
  if (!auth) return;
  this.setAccount(await auth.logout());
  this.setStatus('chatgpt', '');
 }

 open(reason = '', provider = '') {
  const opening = !this.dialog.open;
  if (opening) {
   this.dialog.showModal();
   // Over the sidebar of a window of glass it needs a ground under it to be frosted there too (glass-ground.js).
   this.grounded = window.GlassGround?.hold(this.dialog);
   this.dialog.focus();
   this.syncAccount();
   this.syncGrok();
   this.syncCopilot();
  }
  // A missing key opens straight on Providers; otherwise the settings always open on General.
  if (reason) this.page('providers', opening);
  else if (opening) this.page('general', true);
  if (reason) {
   const target = provider || FIRST_PROVIDER;
   this.service(target === 'chatgpt' ? 'openai' : target === 'grok' ? 'xai' : isCustom(target) ? 'custom' : target, true);
   if (isCustom(target)) this.toggleCustomCard(target, true);
   this.setStatus(target, reason, 'error');
   const field = target === 'chatgpt' ? this.accountBox.querySelector('[data-action="login"]')
    : target === 'grok' ? this.grokBox.querySelector(this.grok.connected ? '[data-action="logout"]' : '[data-action="login"]')
    : target === 'copilot' ? this.copilotBox?.querySelector('[data-action="login"]')
    : this.inputs[target];
   field?.scrollIntoView({ block: 'center' });
   field?.focus();
   return;
  }
  for (const provider of this.keyedProviders()) {
   if (this.has(provider) && !this.checked.has(provider)) this.checkKey(provider);
  }
 }

 onKeyInput(provider) {
  const key = this.inputs[provider].value.trim();
  this.keys[provider] = key;
  this.saveKey(provider, key);
  if (this.draftCustom === provider && !this.isEmptyCustom(provider)) this.commitCustom(provider);
  clearTimeout(this.timer?.[provider]);
  this.timer = { ...this.timer };
  this.checked.delete(provider);
  this.accepted.delete(provider);
  if (!this.has(provider)) {
   this.setStatus(provider, '');
   if (provider === 'copilot') {
    if (this.copilotEnabled) this.syncCopilot();
    else window.openghost?.copilot?.disconnect?.().catch(() => {});
   }
   this.changed();
   return;
  }
  this.paint();
  this.setStatus(provider, checking(provider));
  this.timer[provider] = setTimeout(() => this.checkKey(provider), CHECK_DELAY);
 }

 // A working key shows only in the badge; the line under the field is for the check in progress and for what went wrong.
 async checkKey(provider) {
  const key = this.keys[provider];
  this.setStatus(provider, checking(provider));
  try {
   const current = await this.refresh(provider);
   if (!current || key !== this.keys[provider]) return;
   this.accepted.add(provider);
   this.checked.add(provider);
   if (this.unsaved.has(provider)) this.setStatus(provider, I18n.t('settings.key.unsaved'), 'error');
   else {
    const small = this.cramped(provider);
    this.setStatus(provider, small, small ? 'error' : '');
   }
  } catch (error) {
   if (key !== this.keys[provider]) return;
   this.accepted.delete(provider);
   // A service that wants a key and was given none is not one that turned a key down.
   const keyless = isCustom(provider) && !key && error.status === 401;
   this.setStatus(provider, keyless ? I18n.t('settings.custom.needsKey') : error.message, 'error');
  }
  this.paint();
 }

 setStatus(provider, text, tone = '') {
  const node = this.statuses?.[provider];
  if (!node) return;
  node.textContent = text;
  node.dataset.tone = tone;
 }
}

window.Settings = Settings;
})();
