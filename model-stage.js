(() => {
'use strict';

// still: how long rows coming up under a pointer that has not moved leave the focus with the chat's model.
const OPEN = { veil: 460, flight: 640, lift: 40, delay: 90, row: 90, letters: 560, stagger: 26, spread: 420, meta: 180, still: 900 };
const CLOSE = { veil: 380, veilDelay: 60, flight: 540, letters: 240, stagger: 12 };
// How the glyph comes up by the chat's model as its name flies in: from this share of the name's way, softly.
const GREET = { at: 0.55, duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
// The share of a name's way over which it and the button's own name cross-fade, and how many points its way is drawn by.
// `swap`: how far along its way the copy set as the row's name comes up (from the first to the second) and the one set
// as the button's goes from under it (from the second to the third).
const CARRY = { steps: 36, melt: 180, swap: [0.15, 0.5, 0.85] };
const HOP = { duration: 420, spin: 90 };
const WAVE = { duration: 560, stagger: 22, spread: 300 };
const TWIRL = { duration: 760, turn: 180, swell: 1.2 };
// A model that needs the chat compacted first: the others go where they stand (`fade`), then the chosen one glides to its
// new place (`glide`) and the question comes up under it.
const CHOSEN = { fade: 240, glide: 560, longest: 820 };
const EASE = {
 motion: 'cubic-bezier(0.32, 0.72, 0, 1)',
 out: 'cubic-bezier(0.22, 1, 0.36, 1)',
 flight: 'cubic-bezier(0.5, 0, 0.18, 1)',
 spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
 wave: 'cubic-bezier(0.33, 1, 0.68, 1)',
};
// The veil takes the theme's look (--stage-veil), the one a selection in the chat takes: dimmer over the dark theme,
// washed out over the light one.
function veil() {
 const style = getComputedStyle(document.documentElement);
 const filter = style.getPropertyValue('--stage-veil').trim(), color = style.getPropertyValue('--stage-veil-bg').trim();
 const rest = filter.replace(/blur\([^)]*\)/g, 'blur(0px)').replace(/(brightness|contrast|saturate)\([^)]*\)/g, '$1(1)');
 return [{ backdropFilter: rest, backgroundColor: 'transparent' }, { backdropFilter: filter, backgroundColor: color }];
}
const ARC = { steps: 16, bend: -0.32, spin: -70 };
// A timing curve as a function. A name's way takes its easing into its points and runs at an even pace, so that its
// fade keeps time with the button's own name, which fades on the clock.
function bezier(x1, y1, x2, y2) {
 const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
 return x => {
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (at(x1, x2, t) < x) lo = t; else hi = t; }
  return at(y1, y2, t);
 };
}
const CURVES = { flight: bezier(0.5, 0, 0.18, 1), motion: bezier(0.32, 0.72, 0, 1) };
const GAP = 26;
const MARK = 30;
// Room the list keeps: above it for the title bar, and inside it for the glow, the ripple and the drum's sideways drift.
const ROOM = { top: 52, right: 68, bottom: 10 };
// A composer counts as standing high with this much of the window below it; the list over it keeps this off the edge.
const LIFTED = { below: 140, margin: 24 };
// The least a list is scaled to when its names are too long for a small window.
const FIT = 0.62;
// Many models turn the list into a drum: rows away from its middle drift right, tilt and shrink a little.
const DRUM = { reach: 320, shift: 34, tilt: 3.2, shrink: 0.07 };
// The provider wheel on the left forms a second concentric arc matching the model drum's curve and tilt.
const PROVIDER_DRUM = { reach: 130, shift: 52, tilt: 6.0, shrink: 0.08 };
const PROVIDER_GAP = 24;
const PROVIDER_MARKS = {
 chatgpt: { mark: 'openai' },
 openai: { mark: 'openai' },
 anthropic: { mark: 'anthropic', color: '#D97757' },
 deepseek: { mark: 'deepseek', color: '#5786FE' },
 openrouter: { mark: 'openrouter', color: '#94A3B8' },
 'opencode-go': { mark: 'opencode' },
 opencode: { mark: 'opencode' },
 copilot: { mark: 'copilot' },
 local: { glyph: 'terminal' },
 custom: { glyph: 'globe' },
};
const PLUS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const GROUPS = { chatgpt: 'ChatGPT', openai: 'OpenAI API', anthropic: 'Anthropic', deepseek: 'DeepSeek', openrouter: 'OpenRouter', 'opencode-go': 'OpenCode Go', opencode: 'OpenCode', copilot: 'GitHub Copilot', local: 'Local', custom: 'Custom API' };
// A provider with many models of many companies shows the companies, and a company opens into its models on a press:
// from how many models on, how its models come out (the nearest first, a step apart, only as many as can be seen), and
// how long the list takes to settle after a company opens or shuts.
const COMPANY = { from: 12, step: 34, letters: 420, shown: 14, settle: 640 };
// Letters typed while the list is open find a company or a model by the start of its name; this long after the last
// letter the next one starts a new word.
const TYPING = 800;
const CHEVRON = '<svg class="model-chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const letters = text => [...text].map(char => `<span class="model-letter">${escapeHtml(char)}</span>`).join('');
const words = text => text.split(/(\s+)/).map(part => part.trim() ? `<span class="model-word">${escapeHtml(part)}</span>` : part).join('');
const center = rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.width });
const quiet = animation => animation.finished.catch(() => {});

function slot(el) {
 const outer = document.createElement('div'), inner = document.createElement('div');
 outer.className = 'model-slot';
 inner.className = 'model-slot-inner';
 inner.append(el);
 outer.append(inner);
 return outer;
}
// Long names keep the same overall rhythm: their letters simply follow each other closer.
const stagger = (count, step, spread) => Math.min(step, spread / Math.max(1, count));

// Windows are told the way providers tell them: 272K, 200K, 1M.
function size(tokens) {
 if (tokens < 950000) return `${Math.round(tokens / 1000)}K`;
 const m = tokens / 1e6, whole = Math.round(m);
 return `${Math.abs(m - whole) < 0.06 ? whole : m.toFixed(1)}M`;
}

function meta(model) {
 return [
  model.context ? I18n.t('model.context', { size: size(model.context) }) : '',
  I18n.t(model.vision === false ? 'model.text' : 'model.vision'),
  model.tools === false ? I18n.t('model.plain') : '',
 ].filter(Boolean).join(' · ');
}

const counted = count => I18n.t(count === 1 ? 'model.count.one' : 'model.count', { count });
const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
// Whether a provider's models are shown by company: each says which company made it, and there are many.
const grouped = models => models.length > COMPANY.from && models.every(model => model.group);

function providerIcon(provider) {
 const info = PROVIDER_MARKS[provider];
 const art = info?.glyph ? window.Glyphs?.[info.glyph] || '' : info?.mark ? window.ProviderMarks?.[info.mark] || '' : '';
 const brand = info?.color ? ` style="--brand: ${info.color}"` : '';
 return `<span class="provider-wheel-mark"${brand} aria-hidden="true">${art}</span>`;
}

// The glyph travels on a curve, bent to one side like the ghost's flights, growing or shrinking on the way.
function arc(el, from, to, { duration, delay = 0, spin = ARC.spin, bend = ARC.bend, easing = EASE.flight }) {
 const box = el.offsetWidth, dx = to.x - from.x, dy = to.y - from.y;
 const c = { x: (from.x + to.x) / 2 - dy * bend, y: (from.y + to.y) / 2 + dx * bend };
 const frames = [];
 for (let i = 0; i <= ARC.steps; i++) {
  const t = i / ARC.steps, u = 1 - t;
  const x = u * u * from.x + 2 * u * t * c.x + t * t * to.x, y = u * u * from.y + 2 * u * t * c.y + t * t * to.y;
  const scale = (from.size + (to.size - from.size) * t) / box;
  frames.push({ offset: t, transform: `translate(${x - box / 2}px, ${y - box / 2}px) rotate(${spin * u}deg) scale(${scale})` });
 }
 return el.animate(frames, { duration, delay, easing, fill: 'both' });
}

class ModelStage {
 constructor({ button, root, chat, settings, input }) {
  Object.assign(this, { button, root, chat, settings, input });
  this.state = 'closed';
  this.rows = [];
  this.groups = [];
  this.providerRows = [];
  this.selectedProvider = '';
  this.providerFocused = null;
  this.providerFrame = 0;
  this.providerScrolled = false;
  this.lockedProvRight = null;
  this.lockedProvBottom = null;
  this.lockedProvHeight = null;
  this.lockedProvPadY = null;
  this.companies = new Map();
  this.typed = { text: '', at: 0 };
  this.settling = 0;
  this.frame = 0;
  this.pointer = null;
  this.steered = 0;
  this.focused = null;
  this.marked = null;
  this.choice = null;
  this.flyer = null;
  this.keyboard = false;
  this.pickMode = 'single'; // 'single' | 'add' | 'replace' | 'second'
  this.targetSlot = '';
  this.anchorEl = null;
  root.innerHTML = '<div class="model-veil"></div><div class="model-list" role="listbox"></div><div class="provider-list" role="listbox"></div><div class="model-stage-dock" hidden></div>';
  this.veil = root.querySelector('.model-veil');
  this.list = root.querySelector('.model-list');
  this.providerList = root.querySelector('.provider-list');
  this.dock = root.querySelector('.model-stage-dock');
  this.dock.addEventListener('pointerdown', event => event.stopPropagation());
  button.addEventListener('model-open', event => this.open(event.detail.keyboard));
  this.veil.addEventListener('pointerdown', () => this.cancel());
  this.providerList.addEventListener('pointerover', event => {
   const row = event.target.closest('.provider-row');
   if (!row || this.state !== 'open' || row === this.providerFocused) return;
   if (performance.now() < this.steered && (!this.pointer || (event.clientX === this.pointer.x && event.clientY === this.pointer.y))) return;
   this.focusProvider(row, true);
  });
  this.providerList.addEventListener('pointerleave', () => {
   if (this.state === 'open') this.focusProvider(this.activeProviderRow(), false);
  });
  this.providerList.addEventListener('focusin', event => {
   const row = event.target.closest('.provider-row');
   if (row && this.state === 'open') this.focusProvider(row, true);
  });
  this.providerList.addEventListener('click', event => {
   const row = event.target.closest('.provider-row');
   if (!row || this.state !== 'open') return;
   if (row.dataset.action === 'add-provider') {
    this.openAddProvider();
    return;
   }
   if (row.dataset.providerPick) this.selectProvider(row.dataset.providerPick);
  });
  this.providerList.addEventListener('pointerdown', event => {
   if (!event.target.closest('.provider-row')) this.cancel();
  });
  this.providerList.addEventListener('scroll', () => this.scheduleProviderBend(true), { passive: true });
  this.list.addEventListener('pointerover', event => {
   const row = event.target.closest('.model-row');
   if (!row || this.state !== 'open' || row === this.focused) return;
   // Rows that travel under a pointer at rest, as when a company opens or shuts, do not take the focus from the keyboard;
   // nor do rows that come up under it as the list opens over the composer, until the pointer moves.
   if (performance.now() < this.steered && (!this.pointer || (event.clientX === this.pointer.x && event.clientY === this.pointer.y))) return;
   this.focus(row, true);
   row.focus({ preventScroll: true });
  });
  this.list.addEventListener('pointerleave', () => {
   if (this.state === 'open') this.rest(this.current());
  });
  this.list.addEventListener('focusin', event => {
   const row = event.target.closest('.model-row');
   if (row && this.state === 'open') this.focus(row, true);
  });
  this.list.addEventListener('click', event => {
   const add = event.target.closest('.model-row-add');
   if (add && this.state === 'open') {
    event.stopPropagation();
    const row = add.closest('.model-row');
    if (row?.dataset.model) this.toggleMulti(row);
    return;
   }
   const row = event.target.closest('.model-row');
   if (row && this.state === 'open') this.pick(row);
  });
  // A press on the list between the models closes it, the same as a press on the veil.
  this.list.addEventListener('pointerdown', event => {
   if (!event.target.closest('.model-row, .model-confirm')) this.cancel();
  });
  this.list.addEventListener('scroll', () => this.scheduleBend(true), { passive: true });
  root.addEventListener('pointermove', event => { this.pointer = { x: event.clientX, y: event.clientY }; });
  root.addEventListener('keydown', event => this.onKey(event));
  window.addEventListener('resize', () => { if (this.state !== 'closed') { this.lockedProvRight = null; this.lockedProvBottom = null; this.lockedProvHeight = null; this.lockedProvPadY = null; this.place(); } });
  const prior = settings.onModels;
  settings.onModels = () => { prior?.(); this.sync(); };
  this.sync();
 }

 name(id) {
  return this.settings.find(id)?.name || id;
 }

 canMulti() {
  return !window.openghost?.quick && !!this.chat.isPlainChat?.() && !!window.MultiChat && (this.settings.models?.length || 0) >= 2;
 }

 selectedModelIds() {
  const slots = this.chat.slotsOf?.() || [];
  if (slots.length >= 2) return new Set(slots.map(s => s.model));
  const cur = this.chat.model;
  return cur ? new Set([cur]) : new Set();
 }

 activeModelId() {
  if (this.pickMode === 'second' && this.secondFrom) return this.secondFrom;
  if (this.pickMode === 'replace' && this.targetSlot) {
   const slot = this.chat.slotsOf?.().find(s => s.id === this.targetSlot);
   if (slot) return slot.model;
  }
  return this.chat.model;
 }

 // The row of the chat's model; while its company is shut, the company's row stands for it.
 current() {
  const target = this.activeModelId();
  const own = this.rows.find(row => row.dataset.model === target);
  if (own) return own;
  const model = this.settings.find(target), company = model && this.companies.get(`${model.provider}/${model.group}`);
  return company?.row || this.rows.find(row => row.dataset.model) || this.rows[0] || null;
 }

 sync() {
  const locked = this.chat.busy, name = this.name(this.chat.model);
  this.button.setAttribute('label', name ? I18n.t('model.current', { name }) : I18n.t('model.none'));
  // While the menu is out the button's name waits for the one that flies home into it (close).
  if (this.state === 'closed') this.button.setName(name || I18n.t('model'));
  this.button.toggleAttribute('disabled', locked);
  this.button.title = locked ? I18n.t('model.locked') : '';
  if (locked && (this.state === 'open' || this.state === 'confirm')) this.cancel();
 }

 modelRow(model, company = null) {
  const name = model.name || model.id, info = meta(model);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = company ? 'model-row is-sub' : 'model-row';
  row.dataset.model = model.id;
  row.dataset.provider = model.provider;
  row.dataset.find = name.toLowerCase();
  if (company) row.dataset.of = company.key;
  const multi = this.canMulti() && this.pickMode !== 'replace' && this.pickMode !== 'second';
  const pickedIds = multi ? this.selectedModelIds() : null;
  const inMulti = !!(pickedIds && pickedIds.has(model.id));
  const selected = this.pickMode === 'add' ? inMulti : model.id === this.activeModelId();
  row.classList.toggle('is-multi-picked', inMulti && (this.pickMode === 'add' || (this.chat.slotsOf?.().length || 0) >= 2));
  row.setAttribute('role', 'option');
  row.setAttribute('aria-label', `${name}, ${info}`);
  row.setAttribute('aria-selected', String(selected));
  const toggleBtn = multi
   ? `<span class="model-row-add${inMulti ? ' is-picked' : ''}" role="button" tabindex="-1" title="${escapeHtml(I18n.t(inMulti ? 'multi.remove' : 'multi.add.row'))}" aria-label="${escapeHtml(I18n.t(inMulti ? 'multi.remove' : 'multi.add.row'))}">${inMulti ? window.MultiChat.ICONS.check : window.MultiChat.ICONS.plus}</span>`
   : '';
  row.innerHTML = `<span class="model-text" aria-hidden="true"><span class="model-name">${letters(name)}</span><span class="model-meta">${escapeHtml(info)}</span></span>${toggleBtn}<span class="model-mark" aria-hidden="true"></span>`;
  return row;
 }

 // A company's own row: its name in the models' type, how many models it has, and a small arrow that turns as it opens.
 companyRow(company) {
  const count = counted(company.models.length);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'model-row is-company';
  row.dataset.company = company.key;
  row.dataset.provider = company.provider;
  row.dataset.find = company.name.toLowerCase();
  row.setAttribute('role', 'button');
  row.setAttribute('aria-expanded', 'false');
  row.setAttribute('aria-label', `${company.name}, ${count}`);
  row.innerHTML = `<span class="model-text" aria-hidden="true"><span class="model-name">${letters(company.name)}</span><span class="model-meta">${escapeHtml(count)}${CHEVRON}</span></span><span class="model-mark" aria-hidden="true"></span>`;
  return row;
 }

 // Models of the selected provider (or all models when only one provider is connected). A provider with models of
 // many companies shows the companies by name; only the company of the chat's model starts open.
 connectedProviders() {
  const present = [...new Set((this.settings.models || []).map(model => model.provider))];
  return this.settings.orderedProviders ? this.settings.orderedProviders(present) : present;
 }

 providerAddRow() {
  const name = I18n.t('model.provider.add');
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'provider-row is-add';
  row.dataset.action = 'add-provider';
  row.setAttribute('role', 'option');
  row.setAttribute('aria-label', name);
  row.innerHTML = `<span class="provider-text" aria-hidden="true"><span class="provider-name">${letters(name)}</span></span><span class="provider-wheel-mark is-add" aria-hidden="true">${PLUS_ICON}</span>`;
  return row;
 }

 providerRow(provider, count) {
  const name = GROUPS[provider] || provider, info = counted(count);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'provider-row';
  row.dataset.providerPick = provider;
  row.setAttribute('role', 'option');
  row.setAttribute('aria-label', `${name}, ${info}`);
  const active = provider === this.selectedProvider;
  row.classList.toggle('is-active', active);
  row.setAttribute('aria-selected', String(active));
  row.innerHTML = `<span class="provider-text" aria-hidden="true"><span class="provider-name">${letters(name)}</span><span class="provider-meta">${escapeHtml(info)}</span></span>${providerIcon(provider)}`;
  return row;
 }

 activeProviderRow() {
  return this.providerRows.find(row => row.dataset.providerPick === this.selectedProvider) || null;
 }

 buildProviders() {
  if (!this.providerList) return;
  const providers = this.connectedProviders();
  this.providerList.setAttribute('aria-label', I18n.t('settings.providers'));
  this.providerList.classList.remove('is-going');
  const slots = [];
  this.providerRows = [];
  const add = row => {
   this.providerRows.push(row);
   const outer = document.createElement('div'), inner = document.createElement('div');
   outer.className = 'provider-slot';
   inner.className = 'provider-slot-inner';
   inner.append(row);
   outer.append(inner);
   slots.push(outer);
  };
  add(this.providerAddRow());
  if (providers.length > 1) {
   const models = this.settings.models || [];
   for (const provider of providers) {
    const count = models.filter(item => item.provider === provider).length;
    add(this.providerRow(provider, count));
   }
  }
  this.providerList.classList.toggle('is-solo', providers.length <= 1);
  this.providerList.replaceChildren(...slots);
  this.providerList.scrollTop = 0;
  this.providerFocused = null;
 }

 build() {
  this.list.setAttribute('aria-label', I18n.t('model'));
  const all = this.settings.models || [];
  const connected = this.connectedProviders();
  const scoped = this.selectedProvider && connected.includes(this.selectedProvider);
  const providers = scoped ? [this.selectedProvider] : connected;
  const models = scoped ? all.filter(model => model.provider === this.selectedProvider) : all;
  const chosen = this.settings.find(this.activeModelId());
  const slots = [];
  this.rows = [];
  this.groups = [];
  this.companies = new Map();
  const add = row => { this.rows.push(row); slots.push(slot(row)); };
  for (const provider of providers) {
   const own = models.filter(item => item.provider === provider);
   if (providers.length > 1) {
    const label = document.createElement('div');
    label.className = 'model-group';
    label.dataset.provider = provider;
    label.textContent = GROUPS[provider] || provider;
    this.groups.push(label);
    slots.push(slot(label));
   }
   if (!grouped(own)) {
    for (const model of own) add(this.modelRow(model));
    continue;
   }
   for (const name of [...new Set(own.map(model => model.group))].sort(byName)) {
    const company = { key: `${provider}/${name}`, provider, name, models: own.filter(model => model.group === name), open: false, rows: [], row: null };
    company.row = this.companyRow(company);
    this.companies.set(company.key, company);
    add(company.row);
    if (chosen?.provider !== provider || chosen.group !== name) continue;
    company.open = true;
    company.row.setAttribute('aria-expanded', 'true');
    company.rows = company.models.map(model => this.modelRow(model, company));
    for (const row of company.rows) add(row);
   }
  }
  this.ask = document.createElement('div');
  this.ask.className = 'model-confirm';
  this.ask.setAttribute('role', 'alertdialog');
  this.askSlot = slot(this.ask);
  this.askSlot.classList.add('is-folded');
  this.list.replaceChildren(...slots, this.askSlot);
  this.list.scrollTop = 0;
  this.marked = null;
  this.syncDock();
 }

 syncMultiRows() {
  const slots = this.chat.slotsOf?.() || [];
  const multi = slots.length >= 2;
  const full = slots.length >= (window.MultiChat?.MAX_MODELS || 4);
  const pickedIds = this.selectedModelIds();
  for (const row of this.rows) {
   const id = row.dataset.model;
   if (!id) continue;
   const on = pickedIds.has(id);
   row.classList.toggle('is-multi-picked', on && (this.pickMode === 'add' || multi));
   const add = row.querySelector('.model-row-add');
   if (add) {
    add.classList.toggle('is-picked', on);
    add.classList.toggle('is-cap', !on && full);
    add.innerHTML = on ? window.MultiChat.ICONS.check : window.MultiChat.ICONS.plus;
    const label = I18n.t(on ? 'multi.remove' : full ? 'multi.limit' : 'multi.add.row', { max: window.MultiChat?.MAX_MODELS || 4 });
    add.title = label;
    add.setAttribute('aria-label', label);
   }
   if (this.pickMode === 'add') row.setAttribute('aria-selected', String(on));
  }
 }

 syncDock() {
  if (!this.dock) return;
  const show = this.canMulti() && (this.pickMode === 'add' || (this.pickMode === 'single' && (this.chat.slotsOf?.().length || 0) >= 2));
  this.root.classList.toggle('is-multi-stage', show);
  this.dock.hidden = !show;
  if (!show) { this.dock.replaceChildren(); return; }
  const slots = this.chat.slotsOf?.() || [];
  const list = slots.length >= 2
   ? slots
   : (this.chat.model ? [{ id: 's1', model: this.chat.model }] : []);
  const max = window.MultiChat?.MAX_MODELS || 4;
  // What the lineup was, so that it grows into the new one instead of being swapped for it.
  const before = this.dock.querySelector('.model-dock-inner')?.getBoundingClientRect().width || 0;
  const had = new Set([...this.dock.querySelectorAll('.model-dock-pill')].map(pill => pill.dataset.model));
  const pills = list.map(slot => {
   const info = this.settings.find(slot.model);
   const name = info?.name || slot.model;
   const canDrop = list.length > 1;
   return `<span class="model-dock-pill" data-slot="${escapeHtml(slot.id)}" data-model="${escapeHtml(slot.model)}"><span class="model-dock-mark">${window.MultiChat.providerMark(info?.provider || '')}</span><span class="model-dock-name">${escapeHtml(name)}</span>${canDrop ? `<button type="button" class="model-dock-drop" data-slot="${escapeHtml(slot.id)}" aria-label="${escapeHtml(I18n.t('multi.remove'))}">${window.MultiChat.ICONS.close}</button>` : ''}</span>`;
  }).join('');
  this.dock.innerHTML = `<div class="model-dock-inner glass-lens"><div class="model-dock-head"><span class="model-dock-count">${escapeHtml(I18n.t('multi.stage.count', { count: list.length, max }))}</span><div class="model-dock-pills">${pills}</div></div><button type="button" class="model-dock-done">${escapeHtml(I18n.t('note.done'))}</button></div>`;
  this.dock.querySelectorAll('.model-dock-drop').forEach(btn => {
   btn.addEventListener('click', () => {
    this.glide(() => {
     this.chat.removeModelSlot?.(btn.dataset.slot);
     this.syncMultiRows();
     this.syncDock();
     this.place();
    });
   });
  });
  this.dock.querySelector('.model-dock-done')?.addEventListener('click', () => this.close());
  if (!before || reducedMotion() || this.state !== 'open') return;
  const inner = this.dock.querySelector('.model-dock-inner'), after = inner.getBoundingClientRect().width;
  if (Math.abs(after - before) > 0.5) {
   inner.animate([{ width: `${before}px`, overflow: 'hidden' }, { width: `${after}px`, overflow: 'hidden' }], { duration: 420, easing: EASE.motion });
  }
  for (const pill of this.dock.querySelectorAll('.model-dock-pill')) {
   if (had.has(pill.dataset.model)) continue;
   pill.animate([
    { opacity: 0, transform: 'scale(0.82)', filter: 'blur(4px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 380, delay: 60, easing: EASE.out, fill: 'backwards' });
  }
 }

 // Whatever a change moves (the list, as the models over the composer come or go; the lineup at the foot) glides to its
 // new place rather than jumping there.
 glide(change) {
  const list = this.list.getBoundingClientRect(), dock = this.dock.hidden ? null : this.dock.getBoundingClientRect();
  change();
  if (reducedMotion() || this.state !== 'open') return;
  const nextList = this.list.getBoundingClientRect(), dx = list.right - nextList.right, dy = list.bottom - nextList.bottom;
  if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
   this.list.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 460, easing: EASE.motion });
  }
  if (dock && !this.dock.hidden) {
   const lift = dock.bottom - this.dock.getBoundingClientRect().bottom;
   if (Math.abs(lift) > 0.5) this.dock.animate([{ transform: `translateY(${lift}px)` }, { transform: 'none' }], { duration: 460, easing: EASE.motion });
  }
 }

 toggleMulti(row) {
  const id = row?.dataset.model;
  if (!id || !this.canMulti()) return;
  const changed = this.chat.toggleModelInMulti?.(id);
  if (!changed) return;
  if (this.pickMode === 'single' && (this.chat.slotsOf?.().length || 0) >= 2) this.pickMode = 'add';
  this.glide(() => {
   this.syncMultiRows();
   this.syncDock();
   this.place();
  });
  const badge = row.querySelector('.model-row-add');
  if (badge && !reducedMotion()) {
   badge.animate([{ transform: 'scale(0.7)' }, { transform: 'scale(1.18)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 300, easing: EASE.spring });
  }
 }

 openAdd(anchorEl = null) {
  if (!this.canMulti()) return;
  this.pickMode = 'add';
  this.targetSlot = '';
  this.anchorEl = anchorEl;
  this.open(false, { keepMode: true });
 }

 // Compare with…: the model picked writes a second answer beside the last reply (chat.secondOpinion). The glyph
 // stands by the reply's own model; picking that one again asks it for another take.
 openSecond(anchorEl, onPick, fromModel) {
  if (window.openghost?.quick || !this.chat.isPlainChat?.() || !window.MultiChat) return;
  this.pickMode = 'second';
  this.targetSlot = '';
  this.anchorEl = anchorEl;
  this.secondPick = onPick;
  this.secondFrom = fromModel || '';
  this.open(false, { keepMode: true });
  if (this.state === 'closed') { this.pickMode = 'single'; this.secondPick = null; this.secondFrom = ''; }
 }

 openReplace(slotId, anchorEl = null) {
  if (!this.canMulti() || !slotId) return;
  this.pickMode = 'replace';
  this.targetSlot = slotId;
  this.anchorEl = anchorEl;
  this.open(false, { keepMode: true });
 }

 // The one glyph stands next to the chosen model: moving it moves the choice.
 mark(row, away = false) {
  if (this.marked && this.marked !== row) this.marked.querySelector('.model-mark').replaceChildren();
  this.marked = row;
  const holder = row.querySelector('.model-mark');
  if (!holder.firstElementChild) holder.innerHTML = ModelGlyph.glyph({ alive: true });
  const svg = holder.firstElementChild;
  holder.classList.toggle('is-away', away);
  // While a copy is in flight the glyph waits at the start of its orbit, where the copy's small star comes to rest.
  if (away) {
   svg.pauseAnimations();
   svg.setCurrentTime(0);
  } else svg.unpauseAnimations();
  return svg;
 }

 // The glyph comes to stand by another row without a flight: by a company's row when the company shuts over the chat's
 // model, by the model's own row when it opens again.
 settleMark(row) {
  this.dropFlyer();
  const svg = this.mark(row);
  if (!reducedMotion()) svg.animate([{ opacity: 0, transform: 'scale(0.2) rotate(-120deg)' }, { opacity: 1, transform: 'none' }], { duration: 620, easing: EASE.spring });
 }

 // Rows that can be seen now, or are about to be: only they are worth moving letter by letter.
 near(row) {
  const list = this.list, top = row.offsetTop - list.scrollTop;
  return top > -120 && top < list.clientHeight + 120;
 }

 // While a company opens or shuts the rows under it travel: the drum follows them until they stand, and the focus
 // stays where it was put.
 settle() {
  const until = performance.now() + COMPANY.settle;
  this.steered = until + 200;
  if (this.settling) { this.settling = until; return; }
  this.settling = until;
  const step = () => {
   if (this.state === 'closed' || performance.now() > this.settling) { this.settling = 0; if (this.state !== 'closed') this.bend(); return; }
   this.bend();
   requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
 }

 // A company opens: its models come out under it, the nearest first.
 expand(company) {
  if (company.open || this.state !== 'open') return;
  company.open = true;
  company.row.setAttribute('aria-expanded', 'true');
  const rows = company.rows = company.models.map(model => this.modelRow(model, company));
  this.rows.splice(this.rows.indexOf(company.row) + 1, 0, ...rows);
  const slots = rows.map(row => {
   const box = slot(row);
   box.classList.add('is-shut');
   return box;
  });
  company.row.closest('.model-slot').after(...slots);
  const own = rows.find(row => row.dataset.model === this.chat.model);
  if (own && this.marked === company.row) this.settleMark(own);
  if (reducedMotion()) {
   for (const box of slots) box.classList.remove('is-shut');
   this.bend();
   return;
  }
  // The shut state is on screen before the rows are let out, so they have somewhere to come from.
  void this.list.offsetHeight;
  for (const box of slots) box.classList.remove('is-shut');
  rows.slice(0, COMPANY.shown).forEach((row, k) => {
   const base = k * COMPANY.step, chars = row.querySelectorAll('.model-letter'), step = stagger(chars.length, OPEN.stagger / 2, 180);
   chars.forEach((letter, n) => letter.animate(
    [{ opacity: 0, transform: 'translateY(-0.4em)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
    { duration: COMPANY.letters, delay: base + n * step, easing: EASE.out, fill: 'backwards' },
   ));
   row.querySelector('.model-meta').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: base + 140, easing: EASE.out, fill: 'backwards' });
  });
  this.settle();
 }

 // A company shuts: its models fold away under its name, and the glyph of a chosen model among them moves to the name.
 collapse(company) {
  if (!company.open || this.state !== 'open') return;
  company.open = false;
  company.row.setAttribute('aria-expanded', 'false');
  const rows = company.rows;
  company.rows = [];
  this.rows = this.rows.filter(row => !rows.includes(row));
  if (rows.includes(this.marked)) this.settleMark(company.row);
  if (rows.includes(this.focused)) this.rest(company.row);
  const slots = rows.map(row => row.closest('.model-slot'));
  for (const box of slots) {
   box.inert = true;
   box.classList.add('is-shut');
  }
  const drop = () => { for (const box of slots) box.remove(); };
  if (reducedMotion()) drop();
  else setTimeout(drop, COMPANY.settle);
  this.settle();
 }

 toggle(row) {
  const company = this.companies.get(row.dataset.company);
  if (!company) return;
  if (company.open) this.collapse(company);
  else this.expand(company);
 }

 // The glyph column stands right above the button; the list grows up from the composer and scrolls once it reaches the top.
 place() {
  const anchor = (this.anchorEl?.isConnected && this.anchorEl.getBoundingClientRect().width > 0) ? this.anchorEl : this.button;
  const b = anchor.getBoundingClientRect();
  const composerEl = this.button.closest('.composer');
  const composer = composerEl.getBoundingClientRect();
  // The list keeps to where it opened: the compare sign it stood over goes away once a second model is in, and the
  // list then jumped to the composer's edge.
  if (b.width > 0) this.anchorX = b.left + b.width / 2;
  const rosterEl = composerEl.querySelector('.multi-roster');
  const rosterH = rosterEl && !rosterEl.hidden && rosterEl.offsetHeight > 0 ? rosterEl.offsetHeight + 10 : 0;
  const lifted = innerHeight - composer.bottom > LIFTED.below;
  const dockH = this.dock && !this.dock.hidden ? (this.dock.offsetHeight || 52) + 14 : 0;
  if (this.dock && !this.dock.hidden) {
   const dockBottom = lifted ? 26 : Math.max(12, innerHeight - composer.top + rosterH + 10);
   this.dock.style.bottom = `${Math.round(dockBottom)}px`;
   this.dock.style.left = `${Math.round(composer.left + composer.width / 2)}px`;
  }
  let bottom = lifted && dockH ? 26 + dockH + 12 : innerHeight - composer.top + rosterH + dockH + GAP;
  // In a small window of its own (the quick chat) the stage has a box to keep to, `room`: the list stands against the
  // box's right edge and is no taller and no wider than the box.
  const room = this.room?.() || null;
  let most = Math.max(room ? 120 : 180, innerHeight - bottom - ROOM.top + ROOM.bottom - (room ? room.top : 0));
  // A composer standing high, as an empty chat holds it in the middle of the window and taller still with files in it,
  // leaves too little room above it for the list, which was then a few names squeezed at the top of the window. The
  // list then stands in the middle of the window over the composer, as tall as it needs, while the window has room.
  const need = this.list.scrollHeight;
  if (!room && need > most && lifted) {
   const minBottom = dockH ? 26 + dockH + 12 : LIFTED.margin;
   const height = Math.min(need, Math.max(160, innerHeight - ROOM.top - minBottom));
   bottom = Math.round(ROOM.bottom + Math.max(minBottom, (innerHeight - ROOM.top - height) / 2));
   most = height;
  }
  let desiredRight = room
   ? Math.max(0, innerWidth - room.right)
   : this.anchorX != null
    ? Math.max(0, innerWidth - this.anchorX - MARK / 2 - ROOM.right)
    : Math.max(0, innerWidth - composer.right + 8);
  desiredRight = Math.min(Math.max(0, desiredRight), Math.max(0, innerWidth - 260));
  Object.assign(this.list.style, {
   right: `${desiredRight}px`,
   bottom: `${bottom - ROOM.bottom}px`,
   maxHeight: `${most}px`,
   maxWidth: room ? `${room.width}px` : `${Math.max(240, innerWidth - 16)}px`,
  });
  if (room) this.fit(room.width);
  else if (innerWidth < 640) this.fit(innerWidth - 16);
  else this.list.style.removeProperty('--model-fit');
  this.bend();
  if (this.providerList && this.providerRows.length) this.placeProviders({ room, bottom, most, desiredRight });
 }

 placeProviders({ room, bottom, most, desiredRight }) {
  const pList = this.providerList;
  const listStyle = getComputedStyle(this.list);
  const padRight = parseFloat(listStyle.paddingRight) || 68;
  const widestModel = Math.max(0, ...this.rows.map(row => row.offsetWidth));
  const listRight = innerWidth - desiredRight;
  let modelContentLeft = listRight - padRight - widestModel;
  const gap = room ? 12 : PROVIDER_GAP;
  const leftBound = room ? room.left + 8 : 16;
  const minWidth = room ? 150 : 380;
  if (!room && modelContentLeft - gap - leftBound < minWidth && desiredRight > 12) {
   const shift = Math.min(desiredRight - 12, minWidth - (modelContentLeft - gap - leftBound));
   desiredRight -= shift;
   this.list.style.right = `${desiredRight}px`;
   modelContentLeft += shift;
  }
  const availLeft = Math.max(120, modelContentLeft - gap - leftBound);
  const provMaxW = Math.min(room ? 220 : 640, availLeft);
  const computedRight = Math.max(0, Math.round(innerWidth - (modelContentLeft - gap)));
  // Keep the provider wheel steady under the pointer while switching providers; only push it further left if a wider model list needs room.
  const provRight = this.lockedProvRight != null ? Math.max(this.lockedProvRight, computedRight) : computedRight;
  this.lockedProvRight = provRight;
  pList.style.removeProperty('--provider-fit');
  Object.assign(pList.style, {
   right: `${provRight}px`,
   maxHeight: `${most}px`,
   maxWidth: `${Math.round(provMaxW)}px`,
  });
  const pStyle = getComputedStyle(pList);
  const pRoom = provMaxW - (parseFloat(pStyle.paddingLeft) || 0) - (parseFloat(pStyle.paddingRight) || 0);
  const widestProv = Math.max(0, ...this.providerRows.map(row => row.offsetWidth));
  if (widestProv > pRoom && pRoom > 0) {
   pList.style.setProperty('--provider-fit', Math.max(FIT, pRoom / widestProv).toFixed(3));
  }
  const listRect = this.list.getBoundingClientRect();
  const baseBottom = bottom - ROOM.bottom;
  const listMidFromBottom = innerHeight - (listRect.top + listRect.height / 2);
  if (this.providerRows.length > 1) {
   const avgRow = this.providerRows.reduce((s, r) => s + r.offsetHeight, 0) / this.providerRows.length || 86;
   const computedH = Math.round(Math.min(most, Math.max(listRect.height, avgRow * 4)));
   const viewportH = this.lockedProvHeight != null ? Math.min(this.lockedProvHeight, most) : computedH;
   const padY = this.lockedProvPadY != null ? this.lockedProvPadY : Math.max(20, Math.round(viewportH / 2 - avgRow / 2));
   this.lockedProvHeight = viewportH;
   this.lockedProvPadY = padY;
   pList.style.height = `${viewportH}px`;
   pList.style.paddingTop = `${padY}px`;
   pList.style.paddingBottom = `${padY}px`;
   const centeredBottom = Math.round(listMidFromBottom - viewportH / 2);
   const maxBottom = Math.max(baseBottom, innerHeight - ROOM.top - viewportH);
   const computedBottom = Math.max(baseBottom, Math.min(centeredBottom, maxBottom));
   const provBottom = this.lockedProvBottom != null ? Math.min(this.lockedProvBottom, maxBottom) : computedBottom;
   this.lockedProvBottom = provBottom;
   pList.style.bottom = `${provBottom}px`;
  } else {
   pList.style.height = '';
   pList.style.paddingTop = '';
   pList.style.paddingBottom = '';
   const provH = Math.min(pList.scrollHeight, most);
   const centeredBottom = Math.round(listMidFromBottom - provH / 2);
   const maxBottom = Math.max(baseBottom, innerHeight - ROOM.top - provH);
   const computedBottom = Math.max(baseBottom, Math.min(centeredBottom, maxBottom));
   const provBottom = this.lockedProvBottom != null ? Math.min(this.lockedProvBottom, maxBottom) : computedBottom;
   this.lockedProvBottom = provBottom;
   pList.style.bottom = `${provBottom}px`;
  }
  this.bendProviders();
 }

 middleProvider(row, smooth = false) {
  if (!row || !this.providerList) return;
  const list = this.providerList;
  const top = Math.max(0, row.offsetTop + row.offsetHeight / 2 - list.clientHeight / 2);
  if (smooth && !reducedMotion()) list.scrollTo({ top, behavior: 'smooth' });
  else list.scrollTop = top;
  this.bendProviders();
 }

 scheduleProviderBend(scrolled = false) {
  this.providerScrolled ||= scrolled;
  if (this.providerFrame) return;
  this.providerFrame = requestAnimationFrame(() => {
   this.providerFrame = 0;
   this.bendProviders();
   if (this.providerScrolled) this.followProviders();
   this.providerScrolled = false;
  });
 }

 followProviders() {
  if (this.state !== 'open' || performance.now() < this.steered || !this.providerRows.length) return;
  const hit = this.pointer && document.elementFromPoint(this.pointer.x, this.pointer.y)?.closest('.provider-row');
  let row = hit && this.providerRows.includes(hit) ? hit : null;
  if (!row) {
   const list = this.providerList, mid = list.scrollTop + list.clientHeight / 2;
   row = this.providerRows.reduce((best, item) => Math.abs(item.offsetTop + item.offsetHeight / 2 - mid) < Math.abs(best.offsetTop + best.offsetHeight / 2 - mid) ? item : best, this.providerRows[0]);
  }
  if (!row || row === this.providerFocused) return;
  this.focusProvider(row, false);
 }

 bendProviders() {
  const list = this.providerList;
  if (!list) return;
  const scrollable = list.scrollHeight > list.clientHeight + 2;
  list.classList.toggle('is-scrollable', scrollable);
  list.classList.toggle('can-up', list.scrollTop > 2);
  list.classList.toggle('can-down', list.scrollTop + list.clientHeight < list.scrollHeight - 2);
  if (reducedMotion()) return;
  const pivot = !scrollable ? (this.activeProviderRow() || this.providerRows[0]) : null;
  const mid = pivot ? (pivot.offsetTop + pivot.offsetHeight / 2) : (list.scrollTop + list.clientHeight / 2);
  const avgRow = this.providerRows.length ? this.providerRows.reduce((s, r) => s + r.offsetHeight, 0) / this.providerRows.length : 86;
  const reach = Math.max(PROVIDER_DRUM.reach, avgRow * 1.65);
  for (const el of this.providerRows) {
   const d = Math.max(-1.25, Math.min(1.25, (el.offsetTop + el.offsetHeight / 2 - mid) / reach));
   el.style.translate = `${(PROVIDER_DRUM.shift * d * d).toFixed(1)}px 0`;
   el.style.rotate = `${(-PROVIDER_DRUM.tilt * d).toFixed(2)}deg`;
   el.style.scale = (1 - PROVIDER_DRUM.shrink * Math.abs(d)).toFixed(3);
  }
 }

 focusProvider(row, wave) {
  if (row === this.providerFocused) return;
  this.providerFocused?.classList.remove('is-focus');
  this.providerFocused = row || null;
  if (!row) return;
  row.classList.add('is-focus');
  if (wave && !reducedMotion()) this.wave(row);
 }

 openAddProvider() {
  if (this.state !== 'open') return;
  this.close();
  if (this.settings.openProviders) this.settings.openProviders();
  else {
   this.settings.open();
   this.settings.page?.('providers', true);
  }
 }

 selectProvider(provider) {
  if (this.state !== 'open' || !provider) return;
  if (provider === this.selectedProvider) {
   const row = this.activeProviderRow();
   if (row && !reducedMotion()) this.wave(row);
   return;
  }
  this.selectedProvider = provider;
  for (const row of this.providerRows) {
   if (!row.dataset.providerPick) continue;
   const on = row.dataset.providerPick === provider;
   row.classList.toggle('is-active', on);
   row.setAttribute('aria-selected', String(on));
  }
  this.dropFlyer();
  this.dropCarrier();
  this.build();
  this.place();
  const current = this.current();
  this.middle(current);
  this.rest(current);
  const activeProv = this.activeProviderRow();
  if (activeProv) this.middleProvider(activeProv, true);
  this.bendProviders();
  const targetId = this.activeModelId();
  const activeModel = this.settings.find(targetId);
  const hasCurrent = !!current && (
   current.dataset.model === targetId ||
   (!!current.dataset.company && !!activeModel && `${activeModel.provider}/${activeModel.group}` === current.dataset.company)
  );
  if (hasCurrent) {
   const svg = this.mark(current);
   if (!reducedMotion()) svg.animate([{ opacity: 0, transform: 'scale(0.4) rotate(-60deg)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE.spring });
  }
  if (!reducedMotion()) this.animateModelsIn(false);
 }

 animateModelsIn(skipCarried) {
  const current = this.current();
  const seen = this.rows.filter(row => this.near(row)), count = seen.length, pace = Math.min(OPEN.row, 480 / Math.max(1, count));
  this.groups.forEach(label => {
   const first = seen.findIndex(row => row.dataset.provider === label.dataset.provider);
   if (first >= 0) label.animate([{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 420, delay: OPEN.delay + (count - 1 - first) * pace, easing: EASE.out, fill: 'backwards' });
  });
  seen.forEach((row, r) => {
   const base = (skipCarried ? OPEN.delay : 20) + (count - 1 - r) * pace;
   const chars = skipCarried && row === current && !row.dataset.company && this.pickMode === 'single' && this.button.labelRect().width > 0 ? [] : row.querySelectorAll('.model-letter');
   const step = stagger(chars.length, OPEN.stagger, OPEN.spread);
   chars.forEach((letter, k) => letter.animate(
    [{ opacity: 0, transform: 'translateY(0.5em)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
    { duration: OPEN.letters, delay: base + k * step, easing: EASE.out, fill: 'backwards' },
   ));
   row.querySelector('.model-meta').animate(
    [{ opacity: 0, transform: 'translateY(6px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
    { duration: 480, delay: base + OPEN.meta, easing: EASE.out, fill: 'backwards' },
   );
   row.querySelector('.model-row-add')?.animate(
    [{ opacity: 0, transform: 'scale(0.6)', filter: 'blur(4px)', offset: 0 }],
    { duration: 420, delay: base + OPEN.meta, easing: EASE.out, fill: 'backwards' },
   );
  });
 }

 animateProvidersIn() {
  const rows = this.providerRows, count = rows.length, pace = Math.min(OPEN.row, 360 / Math.max(1, count));
  rows.forEach((row, r) => {
   const base = OPEN.delay + 40 + (count - 1 - r) * pace;
   const chars = row.querySelectorAll('.model-letter');
   const step = stagger(chars.length, OPEN.stagger, 260);
   chars.forEach((letter, k) => letter.animate(
    [{ opacity: 0, transform: 'translateY(0.45em)', filter: 'blur(7px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
    { duration: OPEN.letters, delay: base + k * step, easing: EASE.out, fill: 'backwards' },
   ));
   row.querySelector('.provider-wheel-mark')?.animate(
    [{ opacity: 0, transform: 'scale(0.55)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
    { duration: 440, delay: base + 60, easing: EASE.out, fill: 'backwards' },
   );
   row.querySelector('.provider-meta')?.animate(
    [{ opacity: 0, transform: 'translateY(5px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
    { duration: 440, delay: base + OPEN.meta, easing: EASE.out, fill: 'backwards' },
   );
  });
 }

 // Names too long for the box are set smaller, all by the same measure, so the list stays one column.
 fit(width) {
  const list = this.list, style = getComputedStyle(list);
  list.style.removeProperty('--model-fit');
  const room = width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const widest = Math.max(0, ...this.rows.map(row => row.offsetWidth));
  if (widest > room) list.style.setProperty('--model-fit', Math.max(FIT, room / widest).toFixed(3));
 }

 // Scrolls so the row sits in the middle of the list, where the drum is flat.
 middle(row) {
  if (!row) return;
  const list = this.list;
  list.scrollTop = Math.max(0, row.offsetTop + row.offsetHeight / 2 - list.clientHeight / 2);
  this.bend();
 }

 scheduleBend(scrolled = false) {
  this.scrolled ||= scrolled;
  if (this.frame) return;
  this.frame = requestAnimationFrame(() => {
   this.frame = 0;
   this.bend();
   if (this.scrolled) this.follow();
   this.scrolled = false;
  });
 }

 // While the list scrolls, focus stays with the row under the pointer, or with the one in the middle of the drum.
 follow() {
  if (this.state !== 'open' || performance.now() < this.steered) return;
  const hit = this.pointer && document.elementFromPoint(this.pointer.x, this.pointer.y)?.closest('.model-row');
  let row = hit && this.rows.includes(hit) ? hit : null;
  if (!row) {
   const list = this.list, mid = list.scrollTop + list.clientHeight / 2;
   row = this.rows.reduce((best, item) => Math.abs(item.offsetTop + item.offsetHeight / 2 - mid) < Math.abs(best.offsetTop + best.offsetHeight / 2 - mid) ? item : best, this.rows[0]);
  }
  if (!row || row === this.focused) return;
  this.focus(row, false);
  row.focus({ preventScroll: true });
 }

 // Layout positions, not the drawn ones, drive the drum, so rows never chase their own transforms.
 bend() {
  const list = this.list;
  list.classList.toggle('can-up', list.scrollTop > 2);
  list.classList.toggle('can-down', list.scrollTop + list.clientHeight < list.scrollHeight - 2);
  if (reducedMotion()) return;
  const mid = list.scrollTop + list.clientHeight / 2;
  for (const el of [...this.rows, ...this.groups]) {
   const d = Math.max(-1.3, Math.min(1.3, (el.offsetTop + el.offsetHeight / 2 - mid) / DRUM.reach));
   el.style.translate = `${(DRUM.shift * d * d).toFixed(1)}px 0`;
   el.style.rotate = `${(-DRUM.tilt * d).toFixed(2)}deg`;
   el.style.scale = (1 - DRUM.shrink * Math.abs(d)).toFixed(3);
  }
 }

 open(keyboard = false, { keepMode = false } = {}) {
  if (this.state !== 'closed' || this.chat.busy) return;
  if (!keepMode) { this.pickMode = 'single'; this.targetSlot = ''; this.anchorEl = null; }
  this.anchorX = null;
  this.lockedProvRight = null;
  this.lockedProvBottom = null;
  this.lockedProvHeight = null;
  this.lockedProvPadY = null;
  // With no provider connected there is no model to pick: the way to one is through the settings.
  if (!this.settings.models.length) { this.settings.open(I18n.t('settings.key.needed')); return; }
  this.settings.freshen();
  this.state = 'open';
  this.root.style.pointerEvents = '';
  this.keyboard = keyboard;
  this.pointer = null;
  this.steered = performance.now() + OPEN.still;
  const connected = this.connectedProviders();
  const activeModel = this.settings.find(this.activeModelId());
  this.selectedProvider = (activeModel && connected.includes(activeModel.provider)) ? activeModel.provider : (connected[0] || '');
  this.buildProviders();
  this.build();
  this.root.showPopover();
  // In a window of glass the page takes an opaque ground meanwhile, for the veil to soften all of it (styles.css).
  document.documentElement.classList.add('is-staging');
  this.place();
  this.button.setAttribute('expanded', '');
  const current = this.current();
  this.typed = { text: '', at: 0 };
  this.middle(current);
  this.rest(current);
  const activeProv = this.activeProviderRow();
  if (activeProv) {
   this.middleProvider(activeProv);
   this.focusProvider(activeProv, false);
  }
  if (!current) return;
  if (reducedMotion()) { this.mark(current); return; }
  this.veil.animate(veil(), { duration: OPEN.veil, easing: EASE.motion, fill: 'both' });
  this.animateModelsIn(true);
  this.animateProvidersIn();
  if (this.dock && !this.dock.hidden) {
   this.dock.animate([
    { opacity: 0, transform: 'translateY(12px) scale(0.96)', filter: 'blur(5px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 360, delay: 80, easing: EASE.out, fill: 'backwards' });
  }
  this.launch(current);
 }

 // The name of the chat's model lifts out of the button and flies up into its row, growing into it; the glyph comes
 // up beside it as it lands. A company standing for the model (its company is shut) has no name of the model to take:
 // the glyph only comes up by the company.
 launch(row) {
  this.mark(row, true);
  // The glyph comes up out of nothing as the name nears its row, so the two arrive together and nothing is added after.
  const greet = () => {
   if (this.marked !== row || this.state === 'closed') return;
   const svg = this.mark(row);
   if (!reducedMotion()) svg.animate([{ opacity: 0, transform: 'scale(0.5) rotate(-40deg)' }, { opacity: 1, transform: 'none' }], GREET);
  };
  if (row.dataset.company || this.pickMode !== 'single' || !this.button.labelRect().width) {
   if (this.pickMode === 'single' && this.button.labelRect().width) this.button.fadeName(false, 200);
   setTimeout(greet, OPEN.flight / 2);
   return;
  }
  // The copy stands over the button's name, set as it is, and the name under it goes at once: the copy sets out from it.
  this.button.fadeName(false, 0);
  // The row has just taken the focus and grows to it from a little smaller: the name is taken to where the row will
  // stand, not to where it stands now, or it landed and the row went on growing under it, and the name jumped aside.
  void getComputedStyle(row).transform;
  for (const animation of row.getAnimations()) animation.finish();
  const name = row.querySelector('.model-name');
  this.carry(this.name(row.dataset.model), this.buttonEnd(), this.rowEnd(name), { duration: OPEN.flight, delay: OPEN.lift, curve: CURVES.flight }, name);
  setTimeout(greet, OPEN.lift + OPEN.flight * GREET.at);
 }

 // The two ends of a name's way: the name in the button, at its size and colour (the colour it rests in, on the way
 // home), and a model's name in its row.
 buttonEnd(home = false) {
  const rect = this.button.labelRect(), style = this.button.labelStyle(home);
  return { x: rect.left, y: rect.top + rect.height / 2, size: style.size, width: rect.width, color: style.color, weight: style.weight, spacing: style.spacing, turn: 0 };
 }

 // A row away from the drum's middle is drawn a little turned and smaller. A copy taken to the name's box landed
 // straight and too large and then gave way to the turned, smaller name: the name jumped as it landed. The name's two
 // ends are found where they are drawn, so the copy takes the row's turn and size on its way.
 rowEnd(name) {
  const style = getComputedStyle(name), was = name.style.position;
  name.style.position = 'relative';
  const [start, end] = [0, 100].map(left => {
   const pin = name.appendChild(document.createElement('i'));
   pin.style.cssText = `position: absolute; left: ${left}%; top: 50%; width: 0; height: 0`;
   const at = pin.getBoundingClientRect();
   pin.remove();
   return { x: at.left, y: at.top };
  });
  name.style.position = was;
  // Its width as laid out, to the fraction: a whole pixel off at this size was a letter a quarter pixel apart.
  const scale = Math.hypot(end.x - start.x, end.y - start.y) / (parseFloat(style.width) || name.offsetWidth || 1);
  const size = parseFloat(style.fontSize);
  return { x: start.x, y: start.y, size: size * scale, width: Math.hypot(end.x - start.x, end.y - start.y), color: style.color, weight: parseFloat(style.fontWeight), spacing: (parseFloat(style.letterSpacing) || 0) / size, turn: Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI };
 }

 // A name on its way between the button and a row, on the curve the glyph used to fly. It is set in the list's large
 // type the whole way and scaled about its left end from one size to the other, so it is crisp at the large end; its
 // colour goes from the one to the other, and at the button's end it cross-fades with the button's own name.
 // `hidden`: the row's own name, out of sight while the carried one stands in for it. Resolves true once landed, false
 // if let go of on the way.
 carry(text, from, to, { duration, delay = 0, curve }, hidden, show = null) {
  this.dropCarrier();
  const carrier = this.carrier = document.createElement('div');
  carrier.className = 'model-carrier';
  // Two copies fly as one: one set as the button's name is, one as the row's, and the one gives way to the other on
  // the way. A single copy that changed its weight and colour as it flew was drawn once, as it set out, and kept that
  // look the whole way: it landed thin and grey and turned bold at once. Each copy is set letter by letter, as the
  // row's name is, so each letter lands on its own.
  const face = (end, row) => `<span class="model-name${row ? ' is-row' : ''}" style="font-weight: ${end.weight}; letter-spacing: ${end.spacing}em; color: ${end.color}">${letters(text)}</span>`;
  const rowAtEnd = to.size > from.size;
  carrier.innerHTML = face(from, !rowAtEnd) + face(to, rowAtEnd);
  this.root.append(carrier);
  this.carried = hidden;
  hidden.style.visibility = 'hidden';
  const [first, last] = carrier.children;
  const big = parseFloat(getComputedStyle(first).fontSize), h = carrier.offsetHeight;
  // Their widths as set, to the fraction: each is drawn a little wider or narrower along the way, so that both are
  // as wide as the name is between its two ends, and each is its own width where it lands.
  const wide = el => parseFloat(getComputedStyle(el).width) || el.offsetWidth || 1, firstWide = wide(first), lastWide = wide(last);
  const dx = to.x - from.x, dy = to.y - from.y, c = { x: (from.x + to.x) / 2 - dy * ARC.bend, y: (from.y + to.y) / 2 + dx * ARC.bend };
  const out = to.size > from.size, frames = [], firstFrames = [], lastFrames = [];
  const ramp = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  for (let i = 0; i <= CARRY.steps; i++) {
   // `time` runs even, `t` is how far along the way the name is by then.
   const time = i / CARRY.steps, t = curve(time), u = 1 - t;
   const x = u * u * from.x + 2 * u * t * c.x + t * t * to.x, y = u * u * from.y + 2 * u * t * c.y + t * t * to.y;
   const scale = (from.size + (to.size - from.size) * t) / big, turn = from.turn + (to.turn - from.turn) * t;
   frames.push({ offset: time, transform: `translate(${x.toFixed(2)}px, ${(y - h / 2).toFixed(2)}px) rotate(${turn.toFixed(3)}deg) scale(${scale.toFixed(5)})` });
   const width = (from.width + (to.width - from.width) * t) / scale;
   // The one it lands as comes up over the other, which then goes from under it: never a moment with both half there.
   firstFrames.push({ offset: time, transform: `scaleX(${(width / firstWide).toFixed(5)})`, opacity: 1 - ramp(t, CARRY.swap[1], CARRY.swap[2]) });
   lastFrames.push({ offset: time, transform: `scaleX(${(width / lastWide).toFixed(5)})`, opacity: ramp(t, CARRY.swap[0], CARRY.swap[1]) });
  }
  const timing = { duration, delay, easing: 'linear', fill: 'both' };
  const animation = carrier.animate(frames, timing);
  first.animate(firstFrames, timing);
  last.animate(lastFrames, timing);
  return animation.finished.then(() => {
   if (this.carrier !== carrier) return false;
   // Landed. The copy is drawn on a layer of its own, and on a screen of 125% or 150% its edges fall on the pixels a
   // little otherwise than the name it lands on: put in its place at once, the name still stepped. The name shows under
   // it and the copy melts off it instead: the row's name, or the button's (`show`). The row's name it left on the way
   // home stays away: the list goes with it.
   if (out) hidden.style.visibility = '';
   else show?.();
   this.carried = null;
   // The row's own glow is there now: the copy's would double it while it melts.
   carrier.classList.add('is-landed');
   const gone = () => { carrier.remove(); if (this.carrier === carrier) this.carrier = null; return true; };
   return carrier.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CARRY.melt, easing: 'ease', fill: 'forwards' }).finished.then(gone, gone);
  }, () => false);
 }

 dropCarrier() {
  this.carrier?.remove();
  this.carrier = null;
  if (this.carried) this.carried.style.visibility = '';
  this.carried = null;
 }

 // A short hop from one model to another before the stage closes, so the choice is seen being made.
 hop(row) {
  const from = this.flyer?.isConnected ? this.flyer.querySelector('svg') : this.marked?.querySelector('.model-mark svg');
  if (!from) {
   const svg = this.mark(row);
   return quiet(svg.animate([{ opacity: 0, transform: 'scale(0.3) rotate(-90deg)' }, { opacity: 1, transform: 'none' }], { duration: HOP.duration, easing: EASE.spring }));
  }
  const start = center(from.getBoundingClientRect()), turn = ModelGlyph.turnOf(from);
  const mark = this.mark(row, true), timing = { duration: HOP.duration, easing: EASE.motion };
  const flyer = this.makeFlyer(mark.getBoundingClientRect().width, turn, timing);
  return quiet(arc(flyer, start, center(mark.getBoundingClientRect()), { ...timing, spin: -HOP.spin, bend: 0.5 })).then(() => {
   if (this.flyer !== flyer) return;
   this.dropFlyer();
   this.mark(row);
  });
 }

 // A still copy of the glyph that travels between places; its small star swings round to where the glyph it lands in has it.
 makeFlyer(box, turn = 0, timing = null) {
  this.flyer?.remove();
  const flyer = this.flyer = document.createElement('div');
  flyer.className = 'model-flyer';
  flyer.style.width = flyer.style.height = `${box}px`;
  flyer.innerHTML = ModelGlyph.glyph({ turn });
  this.root.append(flyer);
  const rest = Math.round(turn / 360) * 360;
  if (timing && rest !== turn) flyer.querySelector('.orbit').animate([{ transform: `rotate(${turn}deg)` }, { transform: `rotate(${rest}deg)` }], { ...timing, fill: 'both' });
  return flyer;
 }

 dropFlyer() {
  this.flyer?.remove();
  this.flyer = null;
 }

 // Focus comes back to a row without the ripple, which is kept for rows the user reaches for.
 rest(row) {
  if (!row) return;
  this.focus(row, false);
  row.focus({ preventScroll: true });
 }

 focus(row, wave) {
  if (!row || row === this.focused) return;
  this.focused?.classList.remove('is-focus');
  this.focused = row;
  row.classList.add('is-focus');
  if (wave && !reducedMotion()) this.wave(row);
 }

 // Focus moves like a lens: the name in focus sharpens and its letters ripple; the glyph turns when its own model is reached.
 // The letters ripple by their place, not by a transform: a transform lifts each onto a layer of its own while it
 // moves, and on a screen of 125% or 150% a letter dropped back from its layer was drawn a hair apart and twitched.
 wave(row) {
  const chars = row.querySelectorAll('.model-letter'), step = stagger(chars.length, WAVE.stagger, WAVE.spread);
  chars.forEach((letter, k) => letter.animate(
   [{ top: '0em' }, { top: '-0.14em', offset: 0.38 }, { top: '0em' }],
   { duration: WAVE.duration, delay: k * step, easing: EASE.wave, composite: 'add' },
  ));
  const mark = row === this.marked && row.querySelector('.model-mark:not(.is-away) svg');
  if (mark) this.twirl(mark);
 }

 // The glyph greets its own model with a half turn about the big star, and ends where it can stay:
 // the big star stops on a quarter, which looks just as it began, and the small star keeps the turn and circles on from there.
 twirl(svg) {
  const big = svg.querySelector('.big'), orbit = svg.querySelector('.orbit'), timing = { duration: TWIRL.duration, easing: EASE.motion };
  const pose = el => {
   const m = new DOMMatrix(getComputedStyle(el).transform);
   return { turn: Math.atan2(m.b, m.a) * 180 / Math.PI, scale: Math.hypot(m.a, m.b) };
  };
  const frames = (from, to) => [
   { transform: `rotate(${from.turn}deg) scale(${from.scale})` },
   { transform: `rotate(${(from.turn + to) / 2}deg) scale(${TWIRL.swell})`, offset: 0.45 },
   { transform: `rotate(${to}deg) scale(1)` },
  ];
  // A twirl still under way hands over from wherever it has got to.
  const bigFrom = pose(big), orbitFrom = pose(orbit), orbitTo = orbitFrom.turn + TWIRL.turn;
  for (const animation of [...big.getAnimations(), ...orbit.getAnimations()]) animation.cancel();
  big.animate(frames(bigFrom, Math.round((bigFrom.turn + TWIRL.turn) / 90) * 90), timing);
  orbit.style.transform = `rotate(${orbitTo}deg)`;
  orbit.animate(frames(orbitFrom, orbitTo), timing);
 }

 pick(row) {
  if (row.dataset.company) { this.toggle(row); return; }
  const id = row.dataset.model;
  if (this.pickMode === 'add') {
   this.toggleMulti(row);
   return;
  }
  if (this.pickMode === 'replace' && this.targetSlot) {
   this.chat.replaceModelSlot?.(this.targetSlot, id);
   this.close();
   return;
  }
  if (this.pickMode === 'second') {
   const done = this.secondPick;
   this.secondPick = null;
   this.close();
   done?.(id);
   return;
  }
  if (id === this.chat.model) { this.close(); return; }
  if (this.chat.hasHistory()) { this.confirm(row); return; }
  this.state = 'hop';
  this.chat.setModel(id);
  for (const item of this.rows) if (item.dataset.model) item.setAttribute('aria-selected', String(item === row));
  if (reducedMotion()) { this.mark(row); this.state = 'open'; this.close(); return; }
  this.hop(row).then(() => {
   this.state = 'open';
   this.close();
  });
 }

 // The others go where they stand first, with nothing moving: carried along while their rows folded, the chosen name
 // jerked on its way to its place. Once they are gone it glides there in one move.
 confirm(row) {
  this.state = 'confirm';
  this.choice = row;
  this.focus(row, false);
  this.dropFlyer();
  this.dropCarrier();
  const others = [...this.rows.filter(other => other !== row), ...this.groups].map(el => el.closest('.model-slot'));
  for (const box of others) box.classList.add('is-going');
  this.providerList?.classList.add('is-going');
  this.mark(row);
  const from = this.name(this.chat.model), to = this.name(row.dataset.model);
  // Who will write the summary: the model the chat moves to, or the one it is on (chat.summarizerFor).
  const self = this.chat.summarizerFor(row.dataset.model) === row.dataset.model;
  this.ask.innerHTML = `
   <p class="model-confirm-title" id="model-confirm-title">${words(I18n.t('model.confirm.title', { name: to }))}</p>
   <p class="model-confirm-text">${escapeHtml(I18n.t(self ? 'model.confirm.self' : 'model.confirm.text', { from, to }))}</p>
   <div class="model-confirm-actions">
    <button type="button" class="approval-button is-deny" data-answer="cancel">${escapeHtml(I18n.t('model.confirm.cancel'))}</button>
    <button type="button" class="approval-button is-allow" data-answer="ok">${escapeHtml(I18n.t('model.confirm.ok'))}</button>
   </div>`;
  this.ask.setAttribute('aria-labelledby', 'model-confirm-title');
  this.ask.querySelector('[data-answer="cancel"]').addEventListener('click', () => this.cancel());
  this.ask.querySelector('[data-answer="ok"]').addEventListener('click', () => this.accept());
  clearTimeout(this.going);
  this.going = setTimeout(() => this.chosen(row, others), reducedMotion() ? 0 : CHOSEN.fade);
 }

 // Where a row stands in the list's own layout, on screen: its drawn place less the drum's turn and the glide.
 laid(row) {
  return row.offsetTop - this.list.scrollTop + this.list.getBoundingClientRect().top;
 }

 // The others gone, the list takes its new shape at once, out of sight of any move; the chosen row is drawn from where
 // it stood to where it now stands, the drum's tilt with it, and the question comes up under it.
 chosen(row, others) {
  if (this.state !== 'confirm' || this.choice !== row) return;
  // Where the row is seen before the list takes its new shape: its drawn middle, the drum's own shift in it.
  const list = this.list, seen = row.getBoundingClientRect(), was = { translate: row.style.translate, rotate: row.style.rotate, scale: row.style.scale };
  list.classList.add('is-instant');
  for (const box of others) box.classList.add('is-gone');
  this.askSlot.classList.remove('is-folded');
  void list.offsetHeight;
  this.bend();
  const now = row.getBoundingClientRect(), shift = (seen.top + seen.height / 2) - (now.top + now.height / 2);
  requestAnimationFrame(() => list.classList.remove('is-instant'));
  this.ask.querySelector('[data-answer="ok"]').focus({ preventScroll: true });
  if (reducedMotion()) return;
  // The row glides from where it was seen to where it now stands: measured as drawn, the drum's own shift and turn in
  // both. (Measured from the layout alone, a row from far down the drum began its way out of sight below, and the menu
  // seemed to drop it and bring it back.) The way goes into `translate`, which comes before the drum's turn and shrink.
  const parts = value => String(value || '0px 0px').split(/\s+/).map(part => parseFloat(part) || 0);
  const [x0, y0] = parts(was.translate), [x1, y1] = parts(row.style.translate);
  // A row from far down the list has a long way: it takes a little longer, and the question rides with it, so it never
  // stands in its place while the row is still on the way to it.
  const glide = Math.round(Math.min(CHOSEN.glide + Math.abs(shift) * 0.6, CHOSEN.longest));
  row.animate([
   { translate: `${x0}px ${(y1 + shift).toFixed(1)}px`, rotate: was.rotate || '0deg', scale: was.scale || '1' },
   { translate: `${x1}px ${y1}px`, rotate: row.style.rotate || '0deg', scale: row.style.scale || '1' },
  ], { duration: glide, easing: EASE.motion });
  this.askSlot.animate([{ translate: `0 ${shift.toFixed(1)}px` }, { translate: '0 0' }], { duration: glide, easing: EASE.motion });
  const mark = row.querySelector('.model-mark svg');
  mark?.animate([{ opacity: 0, transform: 'scale(0.2) rotate(-120deg)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: 120, easing: EASE.spring, fill: 'backwards' });
  this.ask.querySelectorAll('.model-word').forEach((word, k) => word.animate(
   [{ opacity: 0, transform: 'translateY(0.4em)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
   { duration: 480, delay: 120 + k * 40, easing: EASE.out, fill: 'backwards' },
  ));
  this.ask.querySelector('.model-confirm-text').animate(
   [{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }],
   { duration: 520, delay: 260, easing: EASE.out, fill: 'backwards' },
  );
  this.ask.querySelectorAll('.approval-button').forEach((button, k) => button.animate(
   [{ opacity: 0, transform: 'translateY(8px) scale(0.92)' }, { opacity: 1, transform: 'none' }],
   { duration: 520, delay: 360 + k * 70, easing: EASE.spring, fill: 'backwards' },
  ));
 }

 accept() {
  if (this.state !== 'confirm') return;
  const id = this.choice.dataset.model;
  this.accepting = true;
  this.close();
  this.chat.switchModel(id);
 }

 cancel() {
  if (this.state === 'open' || this.state === 'confirm') this.close();
 }

 // Everything dissolves and the glyph flies home from wherever it stands.
 close() {
  if (this.state !== 'open' && this.state !== 'confirm') return;
  const wasConfirm = this.state === 'confirm';
  clearTimeout(this.going);
  this.state = 'closing';
  // Going away it takes no more presses: the name flies home over a page that is the user's again, and a press on the
  // effort, the field or the list was lost on the veil for the second the flight takes.
  this.root.style.pointerEvents = 'none';
  this.button.removeAttribute('expanded');
  document.documentElement.classList.remove('is-staging');
  if (reducedMotion()) { this.finish(); return; }
  const waits = [];
  // The name that goes home into the button: the model chosen (or kept); none when a model waiting to be confirmed is
  // refused, or when the user is previewing another provider and cancels.
  const expected = this.accepting ? this.choice?.dataset.model : this.activeModelId();
  const home = wasConfirm ? (this.accepting ? this.choice : null) : (this.rows.find(row => row.dataset.model === expected) || null);
  const canCarry = this.pickMode === 'single' && !this.chat.isMulti?.() && this.button.labelRect().width > 0;
  const carried = canCarry && home && !home.dataset.company ? home : null;
  for (const item of this.rows.filter(row => this.near(row))) {
   const glyphs = item === carried ? [] : [...item.querySelectorAll('.model-letter')].reverse(), step = stagger(glyphs.length, CLOSE.stagger, 160);
   glyphs.forEach((letter, k) => letter.animate(
    [{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateY(-0.3em)', filter: 'blur(6px)' }],
    { duration: CLOSE.letters, delay: k * step, easing: 'ease-in', fill: 'forwards' },
   ));
   item.querySelector('.model-meta').animate([{ opacity: 0, filter: 'blur(4px)' }], { duration: 200, fill: 'forwards' });
   item.querySelector('.model-row-add')?.animate([{ opacity: 0, transform: 'scale(0.7)', filter: 'blur(3px)' }], { duration: 140, easing: 'ease-out', fill: 'forwards' });
  }
  for (const item of this.providerRows) {
   const glyphs = [...item.querySelectorAll('.model-letter')].reverse(), step = stagger(glyphs.length, CLOSE.stagger, 140);
   glyphs.forEach((letter, k) => letter.animate(
    [{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateY(-0.3em)', filter: 'blur(6px)' }],
    { duration: CLOSE.letters, delay: k * step, easing: 'ease-in', fill: 'forwards' },
   ));
   item.querySelector('.provider-wheel-mark')?.animate([{ opacity: 0, transform: 'scale(0.6)', filter: 'blur(3px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
   item.querySelector('.provider-meta')?.animate([{ opacity: 0, filter: 'blur(4px)' }], { duration: 180, fill: 'forwards' });
  }
  for (const label of this.groups) label.animate([{ opacity: 0, filter: 'blur(4px)' }], { duration: 200, fill: 'forwards' });
  this.ask.animate([{ opacity: 0, filter: 'blur(6px)', transform: 'translateY(-4px)' }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
  if (this.dock && !this.dock.hidden) {
   this.dock.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px)', filter: 'blur(4px)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
  }
  waits.push(quiet(this.veil.animate(veil().reverse(), { duration: CLOSE.veil, delay: CLOSE.veilDelay, easing: EASE.motion, fill: 'both' })));
  // The glyph stays by its row and goes with the list; the chosen name flies home into the button, which takes it.
  this.marked?.querySelector('.model-mark svg')?.animate([{ opacity: 0, transform: 'scale(0.4)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
  this.dropFlyer();
  if (carried) {
   const name = carried.querySelector('.model-name'), text = this.name(carried.dataset.model);
   this.button.setName(text);
   waits.push(this.carry(text, this.rowEnd(name), this.buttonEnd(true), { duration: CLOSE.flight, curve: CURVES.motion }, name, () => this.button.fadeName(true, 0)).then(() => this.land()));
  } else {
   this.button.fadeName(true, 220, CLOSE.veilDelay);
   this.land();
  }
  Promise.all(waits).then(() => this.finish());
 }

 // The name is back in the button, which has been fading its own in as the copy came.
 land() {
  this.dropCarrier();
 }

 finish() {
  if (this.state !== 'closing') return;
  this.state = 'closed';
  this.root.style.pointerEvents = '';
  document.documentElement.classList.remove('is-staging');
  this.accepting = false;
  this.dropFlyer();
  this.dropCarrier();
  this.sync();
  this.button.away(false);
  // Where the keyboard went meanwhile (the effort, the field) stays: the menu takes it home only from itself or nowhere.
  const active = document.activeElement, moved = !!active && active !== document.body && !this.root.contains(active);
  for (const animation of this.root.getAnimations({ subtree: true })) animation.cancel();
  this.root.hidePopover();
  this.focused = null;
  this.marked = null;
  this.choice = null;
  this.providerFocused = null;
  this.selectedProvider = '';
  this.providerRows = [];
  this.providerScrolled = false;
  this.lockedProvRight = null;
  this.lockedProvBottom = null;
  this.lockedProvHeight = null;
  this.lockedProvPadY = null;
  if (this.providerList) {
   this.providerList.style.height = '';
   this.providerList.style.paddingTop = '';
   this.providerList.style.paddingBottom = '';
  }
  this.providerList?.classList.remove('is-going', 'is-solo', 'is-scrollable');
  this.providerList?.replaceChildren();
  this.pickMode = 'single';
  this.targetSlot = '';
  this.anchorEl = null;
  this.secondPick = null;
  this.secondFrom = '';
  this.root.classList.remove('is-multi-stage');
  if (this.dock) { this.dock.hidden = true; this.dock.replaceChildren(); }
  if (moved && active.isConnected) return;
  if (this.keyboard) this.button.focus({ preventScroll: true });
  else this.input?.focus({ preventScroll: true });
 }

 onKey(event) {
  if (event.key === 'Escape') {
   event.preventDefault();
   this.cancel();
   return;
  }
  if (this.state === 'confirm') {
   if (event.key !== 'Tab' && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
   event.preventDefault();
   const buttons = [...this.ask.querySelectorAll('.approval-button')];
   buttons[(buttons.indexOf(document.activeElement) + 1) % buttons.length]?.focus();
   return;
  }
  if (this.state !== 'open') return;
  const inProviders = !!this.providerList?.contains(document.activeElement);
  if (inProviders && this.providerRows.length) {
   if (event.key === 'ArrowRight') {
    event.preventDefault();
    this.reach(this.focused || this.current());
    return;
   }
   const k = this.providerRows.indexOf(document.activeElement);
   const step = { ArrowUp: -1, ArrowDown: 1, Tab: event.shiftKey ? -1 : 1 }[event.key];
   const to = step ? (k + step + this.providerRows.length) % this.providerRows.length : { Home: 0, End: this.providerRows.length - 1 }[event.key];
   if (to === undefined) return;
   event.preventDefault();
   const next = this.providerRows[to];
   this.steered = performance.now() + 700;
   next.focus({ preventScroll: true });
   next.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
   return;
  }
  const focused = this.focused, own = this.companies.get(focused?.dataset.company), parent = this.companies.get(focused?.dataset.of);
  if (event.key === 'ArrowRight' && own && !own.open) { event.preventDefault(); this.expand(own); return; }
  if (event.key === 'ArrowLeft' && (own?.open || parent)) { event.preventDefault(); this.collapse(own?.open ? own : parent); return; }
  if (event.key === 'ArrowLeft' && this.providerRows.length) {
   event.preventDefault();
   const target = this.activeProviderRow() || this.providerRows[0];
   this.steered = performance.now() + 700;
   target.focus({ preventScroll: true });
   return;
  }
  if (this.type(event)) return;
  const k = this.rows.indexOf(this.focused);
  const step = { ArrowUp: -1, ArrowDown: 1, Tab: event.shiftKey ? -1 : 1 }[event.key];
  const to = step ? (k + step + this.rows.length) % this.rows.length : { Home: 0, End: this.rows.length - 1 }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  this.reach(this.rows[to]);
 }

 // The keyboard goes to a row and the row comes into view.
 reach(row, block = 'nearest') {
  if (!row) return;
  this.steered = performance.now() + 700;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block, behavior: reducedMotion() ? 'auto' : 'smooth' });
 }

 // Letters typed find a row by the start of its name: the rows that can be seen first, from the one after the row in
 // focus on, then the models of the companies still shut, whose company then opens.
 type(event) {
  const key = event.key;
  if (key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return false;
  const now = performance.now(), going = now - this.typed.at < TYPING && this.typed.text;
  // A space is a press on the row until a word is under way.
  if (key === ' ' && !going) return false;
  event.preventDefault();
  const text = this.typed.text = (going ? this.typed.text : '') + key.toLowerCase();
  this.typed.at = now;
  const from = this.rows.indexOf(this.focused), order = [...this.rows.slice(from + (going ? 0 : 1)), ...this.rows.slice(0, from + (going ? 0 : 1))];
  const row = order.find(item => item.dataset.find?.startsWith(text));
  if (row) { this.reach(row, 'center'); return true; }
  for (const company of this.companies.values()) {
   if (company.open) continue;
   const model = company.models.find(item => (item.name || item.id).toLowerCase().startsWith(text));
   if (!model) continue;
   this.expand(company);
   this.reach(company.rows.find(item => item.dataset.model === model.id), 'center');
   return true;
  }
  return true;
 }
}

window.ModelStage = ModelStage;
})();
