(() => {
'use strict';

// Settings → General: the user's standing instructions and the files OpenGhost keeps at hand in every chat.
// Everything saves as it changes; UserContext passes it to the model.
const ROW = { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
// A row folded shut: its padding goes too, or the height could not reach zero.
const FOLDED = { height: '0px', paddingTop: '0px', paddingBottom: '0px' };
const STATUS_TIME = 6000;
const CHARS_PER_TOKEN = 3.2;
const PLUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>';
const CROSS = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>';
const ARROWS = '<svg class="lang-arrows" viewBox="0 0 10 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 5.2L5 2.4l2.8 2.8M2.2 8.8L5 11.6l2.8-2.8"/></svg>';
const CHECK = '<svg class="lang-check" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 6.3l2.3 2.3 4.6-4.9"/></svg>';
const PROVIDER_TITLES = {
 deepseek: 'DeepSeek', openai: 'OpenAI', chatgpt: 'ChatGPT', anthropic: 'Anthropic', openrouter: 'OpenRouter',
 'opencode-go': 'OpenCode Go', opencode: 'OpenCode', copilot: 'GitHub Copilot', local: 'Local', custom: 'Custom API',
 gemini: 'Google Gemini',
};

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const splitPattern = pattern => String(pattern || '').split(',').map(part => part.trim()).filter(Boolean);
const sourceBadge = from => {
 if (typeof from === 'string') return { text: from.trim(), title: from.trim() };
 if (from && typeof from === 'object') {
  const text = String(from.label || from.kind || '').trim();
  const title = String(from.file || text).trim();
  return { text, title };
 }
 return { text: '', title: '' };
};
const hasFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');
const tokens = chars => {
 const count = Math.max(1, Math.round(chars / CHARS_PER_TOKEN));
 return count < 1000 ? String(count) : `${(count / 1000).toFixed(count < 10000 ? 1 : 0).replace(/\.0$/, '')}k`;
};

// The quick chat's settings: whether it is on, the keys that call it, and whether the app starts with the computer.
// The keys are set by pressing them: the field listens until a combination comes, and Escape leaves it as it was.
const QUICK_KEYS = { Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
const QUICK_NAMES = { Control: 'Ctrl', Command: '⌘', Super: 'Win', Up: '↑', Down: '↓', Left: '←', Right: '→' };

class QuickSettings {
 constructor(root) {
  this.root = root;
  this.bridge = window.openghost?.quickChat;
  if (!this.bridge) return;
  this.mac = window.openghost.platform === 'darwin';
  this.toggle = root.querySelector('.quick-switch');
  this.keys = root.querySelector('.quick-keys');
  this.startup = root.querySelector('.quick-startup');
  this.startupToggle = root.querySelector('.quick-startup-switch');
  this.status = root.querySelector('.quick-status');
  this.state = null;
  this.recording = false;
  this.toggle.addEventListener('click', () => this.set({ on: !this.state.on }));
  this.startupToggle.addEventListener('click', () => this.set({ startup: !this.state.startup }));
  this.keys.addEventListener('click', () => this.record(!this.recording));
  this.keys.addEventListener('blur', () => this.record(false));
  this.keys.addEventListener('keydown', event => this.onKey(event));
  // Where the quick chat is not to be had, the block stays out of sight.
  this.bridge.get().then(state => {
   if (!state) return;
   root.hidden = false;
   this.paint(state);
  }).catch(() => {});
 }

 async set(changes) {
  const state = await this.bridge.set({ ...this.state, ...changes });
  if (state) this.paint(state);
 }

 record(on) {
  if (this.recording === on || !this.state?.on) return;
  this.recording = on;
  this.paint(this.state);
 }

 onKey(event) {
  if (!this.recording) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Escape') { this.record(false); return; }
  const code = event.code;
  const key = /^Key[A-Z]$/.test(code) ? code.slice(3) : /^Digit\d$/.test(code) ? code.slice(5) : /^F\d{1,2}$/.test(code) ? code : QUICK_KEYS[code];
  // A modifier alone is the start of a combination, not one.
  if (!key) return;
  const mods = [event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && (this.mac ? 'Command' : 'Super')].filter(Boolean);
  if (!mods.length && !/^F\d+$/.test(key)) return;
  this.recording = false;
  this.set({ shortcut: [...mods, key].join('+') });
 }

 words(shortcut) {
  return shortcut.split('+').map(part => part === 'Alt' && this.mac ? '⌥' : part === 'Super' && window.openghost.platform === 'linux' ? 'Super' : QUICK_NAMES[part] || part);
 }

 paint(state) {
  this.state = state;
  this.root.classList.toggle('is-off', !state.on);
  this.toggle.setAttribute('aria-checked', String(state.on));
  this.startup.hidden = !state.canStart;
  this.startupToggle.setAttribute('aria-checked', String(!!state.startup));
  this.keys.disabled = !state.on;
  this.keys.classList.toggle('is-recording', this.recording);
  this.keys.replaceChildren(...(this.recording ? [I18n.t('settings.quick.press')] : this.words(state.shortcut).map(word => Object.assign(document.createElement('kbd'), { textContent: word }))));
  const refused = state.refused || (state.failed && state.on ? state.shortcut : '');
  this.status.textContent = refused ? I18n.t('settings.quick.refused', { keys: this.words(refused).join(' + ') }) : '';
 }
}

// Whether the computer is kept awake while routines are on (desktop/awake.js), and whether a laptop's closed lid counts
// too. On a Mac the lid takes the administrator's password, so there it is the user's own choice and starts off.
class AwakeSettings {
 constructor(root) {
  this.root = root;
  this.bridge = window.openghost?.routines?.awake;
  if (!this.bridge) return;
  this.toggle = root.querySelector('.awake-switch');
  this.lid = root.querySelector('.awake-lid-switch');
  this.lidRow = root.querySelector('.awake-lid');
  this.toggle.addEventListener('click', () => this.set({ on: !this.state.on }));
  this.lid.addEventListener('click', () => this.set({ lid: !this.state.lid }));
  this.bridge.get().then(state => {
   if (!state) return;
   root.hidden = false;
   root.querySelector('.awake-lid-hint').textContent = I18n.t(`settings.awake.lid.${state.platform === 'darwin' ? 'mac' : state.platform === 'win32' ? 'windows' : 'linux'}`);
   this.paint(state);
  }).catch(() => {});
 }

 async set(changes) {
  const state = await this.bridge.set({ ...this.state, ...changes });
  if (state) this.paint(state);
 }

 paint(state) {
  this.state = state;
  this.root.classList.toggle('is-off', !state.on);
  this.toggle.setAttribute('aria-checked', String(state.on));
  this.lid.setAttribute('aria-checked', String(state.on && state.lid));
  this.lid.disabled = !state.on;
  this.lidRow.classList.toggle('is-off', !state.on);
 }
}

class GeneralSettings {
 constructor({ root, context, settings = null }) {
  this.root = root;
  this.context = context;
  this.settings = settings;
  this.rows = new Map();
  this.wrapperRows = new Map();
  this.depth = 0;
  this.statusTimer = 0;
  const t = key => escapeHtml(I18n.t(key));
  root.innerHTML = `
   <p class="settings-lead">${t('settings.general.lead')}</p>
   <section class="general-block general-language"></section>
   <section class="general-block">
    <div class="general-head">
     <label class="settings-label" for="settings-instructions">${t('settings.instructions')}</label>
     <span class="general-count" aria-hidden="true"></span>
    </div>
    <p class="settings-hint">${t('settings.instructions.hint')}</p>
    <div class="general-field"><textarea id="settings-instructions" class="general-input" rows="4" maxlength="${context.limits.instructions}" spellcheck="true" placeholder="${t('settings.instructions.placeholder')}"></textarea></div>
   </section>
   <section class="general-block general-wrappers">
    <div class="general-head">
     <span class="settings-label" id="settings-wrappers-label">${t('settings.wrappers')}</span>
    </div>
    <p class="settings-hint">${t('settings.wrappers.hint')}</p>
    <ul class="wrapper-list" aria-labelledby="settings-wrappers-label"></ul>
    <button type="button" class="general-drop wrapper-add">${PLUS}<span>${t('settings.wrappers.add')}</span></button>
   </section>
   <section class="general-block general-files-block">
    <div class="general-head"><span class="settings-label" id="settings-files-label">${t('settings.files')}</span></div>
    <p class="settings-hint">${t('settings.files.hint')}</p>
    <ul class="general-files" aria-labelledby="settings-files-label"></ul>
    <button type="button" class="general-drop">${PLUS}<span>${t('settings.files.drop')}</span></button>
    <p class="settings-status general-status" role="status"></p>
    <input class="general-picker" type="file" multiple hidden>
   </section>
   <section class="general-block general-quick" hidden>
    <div class="general-head quick-head">
     <span class="settings-label" id="settings-quick-label">${t('settings.quick')}</span>
     <button type="button" class="memory-switch quick-switch" role="switch" aria-labelledby="settings-quick-label"><span class="memory-switch-knob"></span></button>
    </div>
    <p class="settings-hint">${t('settings.quick.hint')}</p>
    <div class="quick-row"><span class="quick-row-label" id="settings-quick-keys">${t('settings.quick.keys')}</span><button type="button" class="quick-keys" aria-labelledby="settings-quick-keys"></button></div>
    <div class="quick-row quick-startup" hidden><span class="quick-row-label" id="settings-quick-startup">${t('settings.quick.startup')}</span><button type="button" class="memory-switch quick-startup-switch" role="switch" aria-labelledby="settings-quick-startup"><span class="memory-switch-knob"></span></button></div>
    <p class="settings-status quick-status" role="status"></p>
   </section>
   <section class="general-block general-awake" hidden>
    <div class="general-head quick-head">
     <span class="settings-label" id="settings-awake-label">${t('settings.awake')}</span>
     <button type="button" class="memory-switch awake-switch" role="switch" aria-labelledby="settings-awake-label"><span class="memory-switch-knob"></span></button>
    </div>
    <p class="settings-hint">${t('settings.awake.hint')}</p>
    <div class="quick-row awake-lid"><span class="quick-row-label" id="settings-awake-lid">${t('settings.awake.lid')}</span><button type="button" class="memory-switch awake-lid-switch" role="switch" aria-labelledby="settings-awake-lid"><span class="memory-switch-knob"></span></button></div>
    <p class="settings-hint awake-lid-hint"></p>
   </section>
   <section class="general-block general-access" hidden>
    <div class="general-head">
     <span class="settings-label">${t('settings.access')}</span>
     <span class="general-access-state" role="status"></span>
    </div>
    <p class="settings-hint">${t('settings.access.hint')}</p>
    <div class="general-access-actions">
     <button type="button" class="settings-button general-access-open">${t('settings.access.open')}</button>
     <button type="button" class="settings-button general-access-restart">${t('settings.access.restart')}</button>
    </div>
    <p class="settings-hint general-access-note">${t('settings.access.restart.hint')}</p>
   </section>`;
  new LanguageSettings(root.querySelector('.general-language'));
  this.quick = new QuickSettings(root.querySelector('.general-quick'));
  this.awake = new AwakeSettings(root.querySelector('.general-awake'));
  // A Mac asks the user itself before the app first opens some folders. The block is there only on a Mac.
  this.access = root.querySelector('.general-access');
  root.querySelector('.general-access-open').addEventListener('click', () => window.openghost?.access?.open());
  root.querySelector('.general-access-restart').addEventListener('click', () => window.openghost?.access?.restart());
  window.addEventListener('focus', () => this.paintAccess());
  this.paintAccess();
  this.input = root.querySelector('.general-input');
  this.count = root.querySelector('.general-count');
  this.list = root.querySelector('.general-files');
  this.block = root.querySelector('.general-files-block');
  this.status = root.querySelector('.general-status');
  this.picker = root.querySelector('.general-picker');
  this.wrapperList = root.querySelector('.wrapper-list');
  this.wrapperAdd = root.querySelector('.wrapper-add');
  this.wrapperMenu = document.createElement('div');
  this.wrapperMenu.className = 'lang-menu wrapper-menu';
  this.wrapperMenu.setAttribute('popover', '');
  this.wrapperMenu.setAttribute('role', 'dialog');
  (settings?.dialog || root).append(this.wrapperMenu);
  this.wrapperMenuState = null;
  this.wrapperMenuShut = 0;
  this.wrapperMenu.addEventListener('toggle', event => {
   if (event.newState === 'closed') {
    this.wrapperMenuState?.button?.classList.remove('is-open');
    this.wrapperMenuState?.button?.setAttribute('aria-expanded', 'false');
    this.wrapperMenuState = null;
    this.wrapperMenuShut = performance.now();
   }
  });
  if (settings?.dialog) {
   settings.dialog.addEventListener('cancel', event => {
    if (this.wrapperMenu.matches(':popover-open') || performance.now() - this.wrapperMenuShut < 200) event.preventDefault();
   });
  }
  this.wrapperMenu.addEventListener('click', event => {
   const opt = event.target.closest('.lang-option');
   if (!opt || !this.wrapperMenuState) return;
   const { kind, id } = this.wrapperMenuState;
   if (kind === 'model') {
    const item = context.findWrapper(id);
    const val = String(opt.dataset.value || '').trim();
    if (!item || !val) return;
    const parts = splitPattern(item.pattern);
    const low = val.toLowerCase();
    const at = parts.findIndex(part => part.toLowerCase() === low);
    if (at >= 0) parts.splice(at, 1);
    else parts.push(val);
    context.updateWrapper(id, { pattern: parts.join(', ') }, { immediate: true });
    const search = this.wrapperMenu.querySelector('.wrapper-menu-search');
    if (opt.classList.contains('is-custom') && search) search.value = '';
    this.paintModelMenu(id, search?.value || '');
   } else if (kind === 'skill') {
    const skill = opt.dataset.skill;
    const item = context.findWrapper(id);
    if (!item || !skill) return;
    if (item.skills.includes(skill)) context.removeWrapperSkill(id, skill);
    else context.addWrapperSkill(id, skill);
    this.paintSkillMenu(id, this.wrapperMenu.querySelector('.wrapper-menu-search')?.value || '');
   }
  });
  this.wrapperMenu.addEventListener('input', event => {
   if (!event.target.matches('.wrapper-menu-search') || !this.wrapperMenuState) return;
   const { kind, id } = this.wrapperMenuState;
   if (kind === 'model') this.paintModelMenu(id, event.target.value);
   else if (kind === 'skill') this.paintSkillMenu(id, event.target.value);
  });
  this.wrapperMenu.addEventListener('keydown', event => {
   if (!this.wrapperMenuState) return;
   const opts = [...this.wrapperMenu.querySelectorAll('.lang-option')];
   if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!opts.length) return;
    event.preventDefault();
    const cur = opts.indexOf(document.activeElement);
    const next = cur < 0 ? (event.key === 'ArrowDown' ? 0 : opts.length - 1) : (cur + (event.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
    opts[next].focus({ preventScroll: true });
   } else if (event.key === 'Enter' && event.target.matches('.wrapper-menu-search') && opts.length) {
    event.preventDefault();
    opts[0].click();
   } else if (event.key === 'Escape') {
    const btn = this.wrapperMenuState.button;
    event.preventDefault();
    this.wrapperMenu.hidePopover();
    btn?.focus({ preventScroll: true });
   }
  });
  // The field grows with the text and the box around it follows on a spring, like the composer.
  new SmoothHeight(root.querySelector('.general-field'), this.input);
  this.input.addEventListener('input', () => {
   context.setInstructions(this.input.value);
   this.paintCount();
  });
  this.block.querySelector('.general-drop').addEventListener('click', () => this.picker.click());
  this.picker.addEventListener('change', () => {
   this.add(this.picker.files);
   this.picker.value = '';
  });
  this.list.addEventListener('click', event => {
   const button = event.target.closest('.general-file-remove');
   if (button) this.remove(button.closest('.general-file').dataset.id);
  });
  this.block.addEventListener('dragenter', event => this.onDrag(event, 1));
  this.block.addEventListener('dragleave', event => this.onDrag(event, -1));
  this.block.addEventListener('dragover', event => {
   if (!hasFiles(event)) return;
   event.preventDefault();
   event.dataTransfer.dropEffect = 'copy';
  });
  this.block.addEventListener('drop', event => {
   if (!hasFiles(event)) return;
   event.preventDefault();
   this.depth = 0;
   this.block.classList.remove('is-dropping');
   this.add(event.dataTransfer.files);
  });
  this.wrapperAdd.addEventListener('click', () => {
   const added = context.addWrapper();
   if (!added) return;
   const btn = this.wrapperRows.get(added.id)?.querySelector('.wrapper-model-btn');
   if (btn) this.openModelMenu(added.id, btn);
  });
  this.wrapperList.addEventListener('click', event => {
   const card = event.target.closest('.wrapper-card');
   if (!card) return;
   const id = card.dataset.id;
   if (event.target.closest('.wrapper-remove')) { context.removeWrapper(id); return; }
   if (event.target.closest('.wrapper-switch')) {
    const item = context.findWrapper(id);
    if (item) context.updateWrapper(id, { on: item.on === false }, { immediate: true });
    return;
   }
   const modelBtn = event.target.closest('.wrapper-model-btn');
   if (modelBtn) { this.openModelMenu(id, modelBtn); return; }
   const skillAdd = event.target.closest('.wrapper-skill-add');
   if (skillAdd) { this.openSkillMenu(id, skillAdd); return; }
   const chipRemove = event.target.closest('.wrapper-skill-remove');
   if (chipRemove) context.removeWrapperSkill(id, chipRemove.dataset.skill);
  });
  this.wrapperList.addEventListener('input', event => {
   const card = event.target.closest('.wrapper-card');
   if (!card) return;
   if (event.target.matches('.wrapper-instructions')) {
    context.updateWrapper(card.dataset.id, { instructions: event.target.value });
   } else if (event.target.matches('.wrapper-name')) {
    context.updateWrapper(card.dataset.id, { name: event.target.value });
   }
  });
  window.Skills?.watch?.(() => this.renderWrappers(false));
  if (settings?.dialog) {
   settings.dialog.addEventListener('focusin', () => { if (!root.hidden) this.renderWrappers(false); });
  }
  context.onChange(() => { this.render(); this.renderWrappers(); });
  context.ready.then(() => {
   this.input.value = context.instructions;
   this.paintCount();
   this.render(false);
   this.renderWrappers(false);
  });
 }

 onDrag(event, step) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  this.depth = Math.max(0, this.depth + step);
  this.block.classList.toggle('is-dropping', this.depth > 0);
 }

 // The count shows only near the limit, where it matters.
 paintCount() {
  const length = this.input.value.length, max = this.context.limits.instructions;
  this.count.textContent = length > max * 0.85 ? `${length.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}` : '';
 }

 async add(files) {
  if (!files?.length) return;
  this.say('');
  const skipped = await this.context.add(files);
  if (!skipped.length) return;
  const first = skipped[0];
  const text = first.reason === 'count'
   ? I18n.t('settings.files.count', { count: this.context.limits.files })
   : I18n.t(`settings.files.${first.reason}`, { name: first.name });
  this.say(text, 'error');
 }

 remove(id) {
  this.say('');
  this.context.remove(id);
 }

 say(text, tone = '') {
  clearTimeout(this.statusTimer);
  this.status.textContent = text;
  this.status.dataset.tone = tone;
  if (text) this.statusTimer = setTimeout(() => this.say(''), STATUS_TIME);
 }

 meta(file) {
  const info = FileKinds.describe(file.name);
  const parts = [info.name, FileKinds.formatSize(file.size)];
  if (file.kind === 'text') parts.push(I18n.t('settings.files.tokens', { count: tokens(file.chars) }));
  else if (file.kind === 'image' && file.width) parts.push(`${file.width}×${file.height}`);
  else if (file.kind === 'none') parts.push(I18n.t('settings.files.path'));
  return parts.join(' · ');
 }

 row(file) {
  const el = document.createElement('li');
  el.className = 'general-file';
  el.dataset.id = file.id;
  const url = file.kind === 'image' ? this.context.payloads.get(file.id)?.url : '';
  const art = url ? `<img class="general-file-thumb" src="${url}" alt="">` : FileKinds.icon(FileKinds.describe(file.name));
  el.innerHTML = `
   ${art}
   <span class="general-file-text">
    <span class="general-file-name"></span>
    <span class="general-file-meta"></span>
   </span>
   <button type="button" class="general-file-remove">${CROSS}</button>`;
  el.querySelector('.general-file-name').textContent = file.name;
  el.querySelector('.general-file-name').title = file.path || file.name;
  el.querySelector('.general-file-meta').textContent = this.meta(file);
  el.querySelector('.general-file-remove').setAttribute('aria-label', I18n.t('settings.files.remove', { name: file.name }));
  return el;
 }

 // New files slide open into the list and removed ones fold away; the rest stay put.
 // Whether macOS already lets OpenGhost into every folder; asked anew whenever the window comes back, since the user
 // changes it in the system's own settings.
 async paintAccess() {
  const state = await window.openghost?.access?.state().catch(() => null);
  this.access.hidden = !state;
  if (!state) return;
  this.access.classList.toggle('is-given', state.full);
  this.access.querySelector('.general-access-state').textContent = I18n.t(state.full ? 'settings.access.on' : 'settings.access.off');
 }

 render(animate = true) {
  const files = this.context.files, keep = new Set(files.map(file => file.id));
  const motion = animate && !reducedMotion();
  for (const [id, el] of this.rows) {
   if (keep.has(id)) continue;
   this.rows.delete(id);
   if (!motion) { el.remove(); continue; }
   el.style.pointerEvents = 'none';
   el.animate([{ height: `${el.offsetHeight}px`, opacity: 1, filter: 'blur(0)' }, { ...FOLDED, opacity: 0, filter: 'blur(4px)', marginTop: '-6px' }], { ...ROW, duration: 320, fill: 'forwards' })
    .finished.then(() => el.remove(), () => el.remove());
  }
  let before = null;
  for (const file of [...files].reverse()) {
   let el = this.rows.get(file.id);
   if (!el) {
    el = this.row(file);
    this.rows.set(file.id, el);
    this.list.insertBefore(el, before);
    if (motion) el.animate([{ ...FOLDED, opacity: 0, transform: 'translateY(-6px)', filter: 'blur(4px)' }, { height: `${el.offsetHeight}px`, opacity: 1, transform: 'none', filter: 'blur(0)' }], ROW);
   } else if (el.nextElementSibling !== before) {
    this.list.insertBefore(el, before);
   }
   before = el;
  }
 }

 providerTitle(provider) {
  return this.settings?.providerName?.(provider) || PROVIDER_TITLES[provider] || provider;
 }

 connectedModels() {
  return (this.settings?.models || []).filter(model => model && !model.media);
 }

 wrapperLabel(pattern) {
  const parts = splitPattern(pattern);
  if (!parts.length) return { text: I18n.t('settings.wrappers.choose'), empty: true };
  const models = this.connectedModels();
  const labels = [];
  for (const part of parts) {
   const low = part.toLowerCase();
   const exact = models.find(m => m.id.toLowerCase() === low);
   let text = part;
   if (exact) {
    text = exact.name || exact.id;
   } else {
    const provMatch = part.match(/^([a-z0-9_-]+)(?::\*)?$/i);
    if (provMatch) {
     const p = provMatch[1].toLowerCase();
     if (PROVIDER_TITLES[p] || models.some(m => m.provider === p)) {
      const title = this.providerTitle(p);
      text = parts.length === 1 ? I18n.t('settings.wrappers.allOf', { provider: title }) : title;
     }
    }
   }
   if (!labels.includes(text)) labels.push(text);
  }
  return { text: labels.join(', '), empty: false };
 }

 placeWrapperMenu(button) {
  const menu = this.wrapperMenu;
  const host = (this.settings?.scroller || this.root.closest('.settings-page') || this.root).getBoundingClientRect();
  const edge = (this.settings?.dialog || this.root).getBoundingClientRect();
  const at = button.getBoundingClientRect();
  menu.style.maxWidth = `${Math.min(340, Math.floor(host.width - 16))}px`;
  menu.showPopover();
  const w = menu.offsetWidth, h = menu.offsetHeight;
  const left = Math.max(host.left + 8, Math.min(at.left, host.right - 8 - w));
  const below = at.bottom + 6;
  const top = below + h <= edge.bottom - 8 ? below : Math.max(edge.top + 8, at.top - 6 - h);
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
 }

 openModelMenu(id, button) {
  if (this.wrapperMenu.matches?.(':popover-open') && this.wrapperMenuState?.kind === 'model' && this.wrapperMenuState?.id === id) {
   this.wrapperMenu.hidePopover();
   return;
  }
  if (this.wrapperMenu.matches?.(':popover-open')) this.wrapperMenu.hidePopover();
  this.wrapperMenuState = { kind: 'model', id, button };
  this.wrapperMenu.innerHTML = `
   <div class="wrapper-menu-top"><input type="text" class="wrapper-menu-search" spellcheck="false" autocomplete="off" placeholder="${escapeHtml(I18n.t('settings.wrappers.searchModel'))}" aria-label="${escapeHtml(I18n.t('settings.wrappers.searchModel'))}"></div>
   <div class="wrapper-menu-list" role="listbox" aria-multiselectable="true"></div>`;
  this.paintModelMenu(id, '');
  button.classList.add('is-open');
  button.setAttribute('aria-expanded', 'true');
  this.placeWrapperMenu(button);
  this.wrapperMenu.querySelector('.wrapper-menu-search')?.focus({ preventScroll: true });
 }

 paintModelMenu(id, query) {
  const list = this.wrapperMenu.querySelector('.wrapper-menu-list');
  if (!list) return;
  const selected = splitPattern(this.context.findWrapper(id)?.pattern || '');
  const selectedSet = new Set(selected.map(part => part.toLowerCase()));
  const q = String(query || '').trim().toLowerCase();
  const models = this.connectedModels();
  const groups = new Map();
  for (const model of models) {
   const p = model.provider || 'other';
   if (!groups.has(p)) groups.set(p, []);
   groups.get(p).push(model);
  }
  const html = [];
  const seen = new Set();
  let exactMatch = false;
  for (const [provider, items] of groups) {
   const title = this.providerTitle(provider);
   const allVal = `${provider}:*`;
   const allValLow = allVal.toLowerCase();
   const allLabel = I18n.t('settings.wrappers.allOf', { provider: title });
   const rows = [];
   if (!q || allLabel.toLowerCase().includes(q) || allValLow.includes(q) || title.toLowerCase().includes(q)) {
    seen.add(allValLow);
    if (q === allValLow) exactMatch = true;
    rows.push(`<button type="button" class="lang-option" role="option" data-value="${escapeHtml(allVal)}" aria-selected="${selectedSet.has(allValLow)}"><span class="lang-name">${escapeHtml(allLabel)}</span>${CHECK}</button>`);
   }
   for (const model of items) {
    const low = model.id.toLowerCase();
    const label = model.name || model.id;
    if (q && !label.toLowerCase().includes(q) && !low.includes(q) && !title.toLowerCase().includes(q)) continue;
    seen.add(low);
    if (q === low) exactMatch = true;
    rows.push(`<button type="button" class="lang-option" role="option" data-value="${escapeHtml(model.id)}" aria-selected="${selectedSet.has(low)}"><span class="lang-name">${escapeHtml(label)}</span>${CHECK}</button>`);
   }
   if (rows.length) {
    html.push(`<div class="wrapper-menu-head">${escapeHtml(title)}</div>`, ...rows);
   }
  }
  for (const part of selected) {
   const low = part.toLowerCase();
   if (seen.has(low) || (q && !low.includes(q))) continue;
   seen.add(low);
   if (q === low) exactMatch = true;
   html.push(`<button type="button" class="lang-option is-custom" role="option" data-value="${escapeHtml(part)}" aria-selected="true"><span class="lang-name">${escapeHtml(part)}</span>${CHECK}</button>`);
  }
  const rawQuery = String(query || '').trim();
  if (rawQuery && !exactMatch && !seen.has(q)) {
   html.push(`<button type="button" class="lang-option is-custom" role="option" data-value="${escapeHtml(rawQuery)}" aria-selected="${selectedSet.has(q)}"><span class="lang-name">${escapeHtml(I18n.t('settings.wrappers.usePattern', { pattern: rawQuery }))}</span>${CHECK}</button>`);
  }
  if (!html.length) {
   html.push(`<p class="wrapper-menu-empty">${escapeHtml(I18n.t('settings.wrappers.noModels'))}</p>`);
  }
  list.innerHTML = html.join('');
 }

 openSkillMenu(id, button) {
  this.wrapperMenuState = { kind: 'skill', id, button };
  this.wrapperMenu.innerHTML = `
   <div class="wrapper-menu-top"><input type="text" class="wrapper-menu-search" spellcheck="false" autocomplete="off" placeholder="${escapeHtml(I18n.t('settings.wrappers.skill.search'))}" aria-label="${escapeHtml(I18n.t('settings.wrappers.skill.search'))}"></div>
   <div class="wrapper-menu-list" role="listbox" aria-multiselectable="true"></div>`;
  this.paintSkillMenu(id, '');
  button.classList.add('is-open');
  button.setAttribute('aria-expanded', 'true');
  this.placeWrapperMenu(button);
  this.wrapperMenu.querySelector('.wrapper-menu-search')?.focus({ preventScroll: true });
 }

 paintSkillMenu(id, query) {
  const list = this.wrapperMenu.querySelector('.wrapper-menu-list');
  if (!list) return;
  const attached = new Set(this.context.findWrapper(id)?.skills || []);
  const q = String(query || '').trim().toLowerCase();
  const skills = [...(window.Skills?.items || [])].sort((a, b) => a.name.localeCompare(b.name));
  const html = [];
  let exactMatch = false;
  for (const s of skills) {
   if (q && !s.name.toLowerCase().includes(q) && !String(s.description || '').toLowerCase().includes(q)) continue;
   if (q === s.name.toLowerCase()) exactMatch = true;
   html.push(`<button type="button" class="lang-option wrapper-skill-opt" role="option" data-skill="${escapeHtml(s.name)}" aria-selected="${attached.has(s.name)}"><span class="wrapper-skill-opt-text"><span class="lang-name">${escapeHtml(s.name)}</span>${s.description ? `<span class="wrapper-skill-desc">${escapeHtml(s.description)}</span>` : ''}</span>${CHECK}</button>`);
  }
  const cleanSlug = this.context.normalizeSkill?.(query) || '';
  if (cleanSlug && !exactMatch) {
   html.push(`<button type="button" class="lang-option is-custom" role="option" data-skill="${escapeHtml(cleanSlug)}" aria-selected="${attached.has(cleanSlug)}"><span class="lang-name">${escapeHtml(I18n.t('settings.wrappers.skill.use', { name: cleanSlug }))}</span>${CHECK}</button>`);
  }
  if (!html.length) {
   html.push(`<p class="wrapper-menu-empty">${escapeHtml(I18n.t('settings.wrappers.skill.empty'))}</p>`);
  }
  list.innerHTML = html.join('');
 }

 wrapperRow(item) {
  const el = document.createElement('li');
  el.className = 'wrapper-card';
  el.dataset.id = item.id;
  const t = key => escapeHtml(I18n.t(key));
  el.innerHTML = `
   <div class="wrapper-head">
    <button type="button" class="lang-button wrapper-model-btn" aria-haspopup="listbox" aria-expanded="false"><span class="wrapper-model-label"></span>${ARROWS}</button>
    <div class="wrapper-head-actions">
     <span class="wrapper-source" hidden></span>
     <button type="button" class="memory-switch wrapper-switch" role="switch" aria-label="${t('settings.wrappers.toggle')}"><span class="memory-switch-knob"></span></button>
     <button type="button" class="wrapper-remove" aria-label="${t('settings.wrappers.remove')}">${CROSS}</button>
    </div>
   </div>
   <input type="text" class="wrapper-name" maxlength="${this.context.limits.wrapperName}" spellcheck="false" placeholder="${t('settings.wrappers.name.placeholder')}" aria-label="${t('settings.wrappers.name')}">
   <div class="wrapper-skills-row">
    <div class="wrapper-skills"></div>
    <button type="button" class="wrapper-skill-add" aria-haspopup="listbox" aria-expanded="false">${PLUS}<span>${t('settings.wrappers.skill.add')}</span></button>
   </div>
   <div class="general-field wrapper-field"><textarea class="general-input wrapper-instructions" rows="2" maxlength="${this.context.limits.wrapperInstructions}" spellcheck="true" placeholder="${t('settings.wrappers.instructions.placeholder')}" aria-label="${t('settings.wrappers.instructions')}"></textarea></div>`;
  return el;
 }

 paintWrapper(el, item) {
  const off = item.on === false;
  el.classList.toggle('is-off', off);
  const sw = el.querySelector('.wrapper-switch');
  if (sw) sw.setAttribute('aria-checked', String(!off));
  const modelBtn = el.querySelector('.wrapper-model-btn');
  const modelLabel = el.querySelector('.wrapper-model-label');
  if (modelBtn && modelLabel) {
   const info = this.wrapperLabel(item.pattern);
   modelLabel.textContent = info.text;
   modelBtn.classList.toggle('is-empty', info.empty);
   modelBtn.title = String(item.pattern || '').trim();
  }
  const source = el.querySelector('.wrapper-source');
  if (source) {
   const badge = sourceBadge(item.from);
   source.hidden = !badge.text;
   source.textContent = badge.text;
   source.title = badge.title;
  }
  const nameInput = el.querySelector('.wrapper-name');
  if (nameInput && nameInput !== document.activeElement && nameInput.value !== (item.name || '')) {
   nameInput.value = item.name || '';
  }
  const inst = el.querySelector('.wrapper-instructions');
  if (inst && inst !== document.activeElement && inst.value !== item.instructions) inst.value = item.instructions;
  const skillsBox = el.querySelector('.wrapper-skills');
  const known = new Set((window.Skills?.items || []).map(s => s.name));
  const hasCatalog = known.size > 0;
  const icon = window.Glyphs?.skill ? `<span class="wrapper-skill-icon" aria-hidden="true">${window.Glyphs.skill}</span>` : '';
  if (skillsBox) {
   skillsBox.innerHTML = (item.skills || []).map(name => {
    const missing = hasCatalog && !known.has(name);
    const title = missing ? escapeHtml(I18n.t('settings.wrappers.skill.missing')) : '';
    return `<span class="wrapper-skill-chip${missing ? ' is-missing' : ''}"${title ? ` title="${title}"` : ''}>${icon}<span>${escapeHtml(name)}</span><button type="button" class="wrapper-skill-remove" data-skill="${escapeHtml(name)}" aria-label="${escapeHtml(I18n.t('settings.wrappers.skill.remove', { name }))}">${CROSS}</button></span>`;
   }).join('');
  }
  const skillAdd = el.querySelector('.wrapper-skill-add');
  if (skillAdd) skillAdd.hidden = (item.skills || []).length >= this.context.limits.wrapperSkills;
 }

 renderWrappers(animate = true) {
  if (!this.wrapperList) return;
  const items = this.context.wrappers || [], keep = new Set(items.map(item => item.id));
  const motion = animate && !reducedMotion();
  this.wrapperAdd.disabled = items.length >= this.context.limits.wrappers;
  for (const [id, el] of this.wrapperRows) {
   if (keep.has(id)) continue;
   this.wrapperRows.delete(id);
   if (!motion) { el.remove(); continue; }
   el.style.pointerEvents = 'none';
   el.animate([{ height: `${el.offsetHeight}px`, opacity: 1, filter: 'blur(0)' }, { ...FOLDED, opacity: 0, filter: 'blur(4px)', marginTop: '-8px' }], { ...ROW, duration: 320, fill: 'forwards' })
    .finished.then(() => el.remove(), () => el.remove());
  }
  let before = null;
  for (const item of [...items].reverse()) {
   let el = this.wrapperRows.get(item.id);
   const fresh = !el;
   if (fresh) {
    el = this.wrapperRow(item);
    this.wrapperRows.set(item.id, el);
    this.wrapperList.insertBefore(el, before);
   } else if (el.nextElementSibling !== before) {
    this.wrapperList.insertBefore(el, before);
   }
   this.paintWrapper(el, item);
   if (fresh && motion) el.animate([{ ...FOLDED, opacity: 0, transform: 'translateY(-6px)', filter: 'blur(4px)' }, { height: `${el.offsetHeight}px`, opacity: 1, transform: 'none', filter: 'blur(0)' }], ROW);
   before = el;
  }
 }
}

window.GeneralSettings = GeneralSettings;
})();
