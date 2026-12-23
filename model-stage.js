(() => {
'use strict';

const OPEN = { veil: 380, flight: 460, rowStep: 28, modelStep: 32 };
const CLOSE = { veil: 280, flight: 380 };
const CHOSEN = { fade: 220 };
const EASE = {
 motion: 'cubic-bezier(0.32, 0.72, 0, 1)',
 out: 'cubic-bezier(0.22, 1, 0.36, 1)',
 spring: 'cubic-bezier(0.34, 1.48, 0.64, 1)',
};

function veil() {
 const style = getComputedStyle(document.documentElement);
 const filter = style.getPropertyValue('--stage-veil').trim(), color = style.getPropertyValue('--stage-veil-bg').trim();
 const rest = filter.replace(/blur\([^)]*\)/g, 'blur(0px)').replace(/(brightness|contrast|saturate)\([^)]*\)/g, '$1(1)');
 return [{ backdropFilter: rest, backgroundColor: 'transparent' }, { backdropFilter: filter, backgroundColor: color }];
}

const GROUPS = {
 chatgpt: 'ChatGPT', openai: 'OpenAI API', anthropic: 'Anthropic', deepseek: 'DeepSeek', openrouter: 'OpenRouter',
 'opencode-go': 'OpenCode Go', opencode: 'OpenCode', copilot: 'GitHub Copilot', local: 'Local', custom: 'Custom API',
 huggingface: 'Hugging Face', fal: 'fal.ai', replicate: 'Replicate', gemini: 'Google Gemini', elevenlabs: 'ElevenLabs', suno: 'Suno',
};

const BRAND_COLORS = {
 anthropic: '#D97757',
 deepseek: '#5786FE',
 openrouter: '#94A3B8',
 huggingface: '#FFD21E',
 fal: '#9B72FF',
 gemini: '#4285F4',
 suno: '#FF5C5C',
};

const FALLBACK_GLYPHS = {
 local: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3.5"/><path d="M8 10l3 2.5L8 15M13 15h3"/></svg>',
 custom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></svg>',
};

const ARROW_RIGHT = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 10h12M11 5.2 15.8 10 11 14.8"/></svg>';
const CHEVRON = '<svg class="model-chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>';
const STAR = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.1l1.78 3.6 3.97.58-2.88 2.8.68 3.95L8 11.17l-3.55 1.86.68-3.95-2.88-2.8 3.97-.58L8 2.1z"/></svg>';
const FAVORITES = 'favorites';

const COMPANY = { from: 16, settle: 360 };
const TYPING = 850;
const COMPACT_AT = 600;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const words = text => String(text ?? '').split(/(\s+)/).map(part => part.trim() ? `<span class="model-word">${escapeHtml(part)}</span>` : part).join('');
const quiet = animation => animation.finished.catch(() => {});

function slot(el) {
 const outer = document.createElement('div'), inner = document.createElement('div');
 outer.className = 'model-slot';
 inner.className = 'model-slot-inner';
 inner.append(el);
 outer.append(inner);
 return outer;
}

function size(tokens) {
 if (tokens < 950000) return `${Math.round(tokens / 1000)}K`;
 const m = tokens / 1e6, whole = Math.round(m);
 return `${Math.abs(m - whole) < 0.06 ? whole : m.toFixed(1)}M`;
}

function meta(model) {
 if (model.media) {
  const kindKey = model.media.kind === 'video' ? 'media.kind.video' : model.media.kind === 'audio' ? 'media.kind.audio' : 'media.kind.image';
  const extras = [];
  if (model.media.i2i) extras.push(I18n.t('media.meta.edit'));
  if (model.media.i2v) extras.push(I18n.t('media.meta.i2v'));
  return [I18n.t(kindKey), ...extras].filter(Boolean).join(' · ');
 }
 return [
  model.context ? I18n.t('model.context', { size: size(model.context) }) : '',
  I18n.t(model.vision === false ? 'model.text' : 'model.vision'),
  model.tools === false ? I18n.t('model.plain') : '',
 ].filter(Boolean).join(' · ');
}

const counted = count => I18n.t(count === 1 ? 'model.count.one' : 'model.count', { count });
const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
const grouped = models => models.length > COMPANY.from && models.every(model => model.group);

// Individual adaptive font scaling so long model names (e.g. "Qwen4-35b-бещцензуры-локально") stay crisp on one line.
function nameLenScale(name) {
 const n = [...String(name || '')].length;
 if (n <= 17) return 1;
 if (n <= 23) return 0.86;
 if (n <= 30) return 0.72;
 if (n <= 38) return 0.63;
 return 0.55;
}

function providerMarkHtml(provider) {
 if (provider === FAVORITES) return `<span class="model-prov-ico" aria-hidden="true">${STAR}</span>`;
 const marks = window.ProviderMarks || {};
 const key = provider === 'chatgpt' ? 'openai' : provider === 'opencode-go' ? 'opencode' : provider;
 const isCust = provider === 'custom' || String(provider || '').startsWith('custom:');
 const svg = marks[key] || (provider === 'local' ? FALLBACK_GLYPHS.local : isCust ? FALLBACK_GLYPHS.custom : FALLBACK_GLYPHS.custom);
 const color = BRAND_COLORS[provider] || '';
 const tag = provider === 'opencode-go' ? '<span class="model-prov-tag">Go</span>' : '';
 return `<span class="model-prov-ico"${color ? ` style="--brand:${color}"` : ''} aria-hidden="true">${svg}${tag}</span>`;
}

class ModelStage {
 constructor({ button, root, chat, settings, input }) {
  Object.assign(this, { button, root, chat, settings, input });
  this.state = 'closed';
  this.rows = [];
  this.groups = [];
  this.companies = new Map();
  this.providerList = [];
  this.providerRows = [];
  this.providerModels = new Map();
  this.activeProvider = '';
  this.activeColumn = 'models'; // 'providers' | 'models'
  this.compact = false;
  this.typed = { text: '', at: 0 };
  this.focused = null;
  this.marked = null;
  this.choice = null;
  this.flyer = null;
  this.carrier = null;
  this.carried = null;
  this.keyboard = false;
  this.pickMode = 'single'; // 'single' | 'add' | 'replace' | 'second'
  this.targetSlot = '';
  this.anchorEl = null;
  this.showAll = false;

  root.innerHTML = `
   <div class="model-veil"></div>
   <div class="model-picker-shell" role="group">
    <div class="model-prov-pane">
     <div class="model-prov-wheel" role="listbox">
      <span class="model-prov-arrow is-hidden" aria-hidden="true">${ARROW_RIGHT}</span>
     </div>
    </div>
    <div class="model-picker-sep" aria-hidden="true"></div>
    <div class="model-models-pane">
     <div class="model-list" role="listbox"></div>
    </div>
   </div>
   <div class="model-stage-dock" hidden></div>`;

  this.veil = root.querySelector('.model-veil');
  this.shell = root.querySelector('.model-picker-shell');
  this.provPane = root.querySelector('.model-prov-pane');
  this.provWheel = root.querySelector('.model-prov-wheel');
  this.provArrow = root.querySelector('.model-prov-arrow');
  this.sep = root.querySelector('.model-picker-sep');
  this.modelsPane = root.querySelector('.model-models-pane');
  this.list = root.querySelector('.model-list');
  this.dock = root.querySelector('.model-stage-dock');

  this.dock.addEventListener('pointerdown', event => event.stopPropagation());
  button.addEventListener('model-open', event => this.open(event.detail.keyboard));
  this.veil.addEventListener('pointerdown', () => this.cancel());
  this.shell.addEventListener('pointerdown', event => {
   if (!event.target.closest('.model-prov-row, .model-row, .model-confirm')) this.cancel();
  });

  // Providers column: clean straight list; clicking selects provider and slides arrow smoothly.
  this.provWheel.addEventListener('click', event => {
   const item = event.target.closest('.model-prov-row');
   if (!item || this.state !== 'open') return;
   this.activeColumn = 'providers';
   const provider = item.dataset.provider;
   if (provider) this.selectProvider(provider, { animate: true });
  });
  this.provWheel.addEventListener('wheel', event => {
   if (!this.compact) return;
   if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
    event.preventDefault();
    this.provWheel.scrollLeft += event.deltaY;
   }
  }, { passive: false });
  this.provWheel.addEventListener('scroll', () => this.syncScrollFades(), { passive: true });

  // Models column: clean straight list for active provider; selected model shifts right with left arrow.
  this.list.addEventListener('pointerover', event => {
   const row = event.target.closest('.model-row');
   if (!row || this.state !== 'open' || row === this.focused) return;
   this.activeColumn = 'models';
   this.focus(row);
  });
  this.list.addEventListener('click', event => {
   const effortBtn = event.target.closest('.model-row-effort');
   if (effortBtn && this.state === 'open') {
    event.stopPropagation();
    const row = effortBtn.closest('.model-row');
    if (row?.dataset.model) this.cyclePinEffort(row);
    return;
   }
   const pin = event.target.closest('.model-row-pin');
   if (pin && this.state === 'open') {
    event.stopPropagation();
    const row = pin.closest('.model-row');
    if (row?.dataset.model) this.togglePin(row);
    return;
   }
   const add = event.target.closest('.model-row-add');
   if (add && this.state === 'open') {
    event.stopPropagation();
    const row = add.closest('.model-row');
    if (row?.dataset.model) this.toggleMulti(row);
    return;
   }
   const more = event.target.closest('.model-row.is-more');
   if (more && this.state === 'open') {
    event.stopPropagation();
    this.expandAll();
    return;
   }
   const row = event.target.closest('.model-row');
   if (row && this.state === 'open') this.pick(row);
  });
  this.list.addEventListener('scroll', () => this.syncScrollFades(), { passive: true });

  root.addEventListener('keydown', event => this.onKey(event));
  window.addEventListener('resize', () => { if (this.state !== 'closed') this.place(); });
  const prior = settings.onModels;
  settings.onModels = () => { prior?.(); this.sync(); };
  this.sync();
 }

 name(id) {
  return this.settings.find(id)?.name || id;
 }

 providerLabel(provider) {
  if (provider === FAVORITES) return I18n.t('model.favorites');
  return this.settings.providerName?.(provider)
   || GROUPS[provider]
   || (window.Providers?.isCustom?.(provider) ? GROUPS.custom : provider);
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
   const found = this.chat.slotsOf?.().find(s => s.id === this.targetSlot);
   if (found) return found.model;
  }
  return this.chat.model;
 }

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
  if (this.state === 'closed') this.button.setName(name || I18n.t('model'));
  this.button.toggleAttribute('disabled', locked);
  this.button.title = locked ? I18n.t('model.locked') : (name || '');
  if (locked && (this.state === 'open' || this.state === 'confirm')) this.cancel();
 }

 modelRow(model, company = null, { pinnedSection = false, pinnedEffort = '' } = {}) {
  const name = model.name || model.id, info = meta(model);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = company ? 'model-row is-sub' : 'model-row';
  row.dataset.model = model.id;
  row.dataset.provider = model.provider;
  row.dataset.find = name.toLowerCase();
  if (company) row.dataset.of = company.key;
  if (pinnedSection) row.dataset.group = 'pinned';
  if (pinnedEffort) row.dataset.effort = pinnedEffort;
  row.style.setProperty('--name-scale', String(nameLenScale(name)));
  row.title = name;
  const multi = !model.media && this.canMulti() && this.pickMode !== 'replace' && this.pickMode !== 'second';
  const pickedIds = multi ? this.selectedModelIds() : null;
  const inMulti = !!(pickedIds && pickedIds.has(model.id));
  const isSelected = model.id === this.activeModelId();
  const selected = this.pickMode === 'add' ? inMulti : isSelected;
  row.classList.toggle('is-multi-picked', inMulti && (this.pickMode === 'add' || (this.chat.slotsOf?.().length || 0) >= 2));
  row.classList.toggle('is-selected', isSelected);
  row.setAttribute('role', 'option');
  row.setAttribute('aria-label', `${name}, ${info}${pinnedEffort ? `, ${pinnedEffort}` : ''}`);
  row.setAttribute('aria-selected', String(selected));
  const pinned = !!this.settings.isPinned?.(model.id);
  const pinLabel = I18n.t(pinned ? 'model.unpin' : 'model.pin');
  const pinBtn = `<span class="model-row-pin${pinned ? ' is-pinned' : ''}" role="button" tabindex="-1" title="${escapeHtml(pinLabel)}" aria-label="${escapeHtml(pinLabel)}" aria-pressed="${pinned}">${STAR}</span>`;
  const efforts = pinnedSection && !model.media ? (this.settings.configFor?.(model.id)?.efforts || []) : [];
  const effortName = pinnedEffort ? (I18n.has?.(`effort.${pinnedEffort}`) ? I18n.t(`effort.${pinnedEffort}`) : pinnedEffort) : '';
  const effortBtn = efforts.length > 1
   ? `<span class="model-row-effort${pinnedEffort ? ' is-set' : ''}" role="button" tabindex="-1" title="${escapeHtml(I18n.t('model.effort.cycle'))}" aria-label="${escapeHtml(I18n.t('model.effort.cycle'))}">${escapeHtml(effortName || I18n.t('model.effort.default'))}</span>`
   : '';
  const toggleBtn = multi
   ? `<span class="model-row-add${inMulti ? ' is-picked' : ''}" role="button" tabindex="-1" title="${escapeHtml(I18n.t(inMulti ? 'multi.remove' : 'multi.add.row'))}" aria-label="${escapeHtml(I18n.t(inMulti ? 'multi.remove' : 'multi.add.row'))}">${inMulti ? window.MultiChat.ICONS.check : window.MultiChat.ICONS.plus}</span>`
   : '';
  row.innerHTML = `<span class="model-text"><span class="model-head"><span class="model-name" aria-hidden="true">${escapeHtml(name)}</span>${effortBtn}${pinBtn}${toggleBtn}<span class="model-mark" aria-hidden="true"></span></span><span class="model-meta" aria-hidden="true">${escapeHtml(info)}</span></span>`;
  return row;
 }

 moreRow(total, provider = '') {
  const title = I18n.t('model.all'), count = counted(total);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'model-row is-more';
  row.dataset.more = 'all';
  if (provider) row.dataset.provider = provider;
  row.setAttribute('role', 'button');
  row.setAttribute('aria-expanded', 'false');
  row.setAttribute('aria-label', `${title}, ${count}`);
  row.innerHTML = `<span class="model-text"><span class="model-head"><span class="model-name" aria-hidden="true">${escapeHtml(title)}</span></span><span class="model-meta" aria-hidden="true">${escapeHtml(count)}${CHEVRON}</span></span><span class="model-mark" aria-hidden="true"></span>`;
  return row;
 }

 companyRow(company) {
  const count = counted(company.models.length);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'model-row is-company';
  row.dataset.company = company.key;
  row.dataset.provider = company.provider;
  row.dataset.find = company.name.toLowerCase();
  row.style.setProperty('--name-scale', String(nameLenScale(company.name)));
  row.setAttribute('role', 'button');
  row.setAttribute('aria-expanded', 'false');
  row.setAttribute('aria-label', `${company.name}, ${count}`);
  row.innerHTML = `<span class="model-text"><span class="model-head"><span class="model-name" aria-hidden="true">${escapeHtml(company.name)}</span><span class="model-mark" aria-hidden="true"></span></span><span class="model-meta" aria-hidden="true">${escapeHtml(count)}${CHEVRON}</span></span>`;
  return row;
 }

 providerRow(provider, count) {
  const label = this.providerLabel(provider);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'model-prov-row';
  row.dataset.provider = provider;
  row.classList.toggle('is-active', provider === this.activeProvider);
  row.setAttribute('role', 'option');
  row.setAttribute('aria-selected', String(provider === this.activeProvider));
  row.setAttribute('aria-label', `${label}, ${counted(count)}`);
  row.title = label;
  row.innerHTML = `${providerMarkHtml(provider)}<span class="model-prov-name">${escapeHtml(label)}</span>`;
  return row;
 }

 build({ preferredProvider = '' } = {}) {
  this.list.setAttribute('aria-label', I18n.t('model'));
  this.provWheel.setAttribute('aria-label', I18n.t('settings.providers'));
  const allowMedia = !!this.chat.isPlainChat?.() && this.pickMode === 'single';
  const models = this.settings.models.filter(model => allowMedia || !model.media);
  const pinned = this.settings.pinnedOf?.(models) || [];
  const providers = [...new Set(models.map(model => model.provider))];
  this.providerList = pinned.length ? [FAVORITES, ...providers] : providers;
  this.providerModels = new Map();
  for (const provider of providers) {
   this.providerModels.set(provider, models.filter(m => m.provider === provider));
  }
  if (pinned.length) this.providerModels.set(FAVORITES, pinned.map(item => item.model));
  const chosen = this.settings.find(this.activeModelId());
  this.activeProvider = this.providerModels.has(preferredProvider)
   ? preferredProvider
   : this.providerModels.has(FAVORITES)
    ? FAVORITES
    : (chosen && this.providerModels.has(chosen.provider))
     ? chosen.provider
     : (providers[0] || this.providerList[0] || '');

  this.providerRows = this.providerList.map(provider => this.providerRow(provider, this.providerModels.get(provider).length));
  this.provWheel.replaceChildren(this.provArrow, ...this.providerRows);
  this.renderModelsFor(this.activeProvider, { animate: false });
  this.syncDock();
 }

 renderModelsFor(provider, { animate = false, openKey = '' } = {}) {
  const own = this.providerModels.get(provider) || [];
  const chosen = this.settings.find(this.activeModelId());
  const slots = [];
  this.rows = [];
  this.groups = [];
  this.companies = new Map();
  const add = row => { this.rows.push(row); slots.push(slot(row)); };
  const favorites = provider === FAVORITES;
  const pinned = this.settings.pinnedOf?.(own) || [];
  const shortlist = pinned.length > 0 && (favorites || !this.showAll);

  if (pinned.length) {
   if (!favorites) {
    const label = document.createElement('div');
    label.className = 'model-group';
    label.dataset.group = 'pinned';
    label.textContent = I18n.t('model.favorites');
    this.groups.push(label);
    slots.push(slot(label));
   }
   for (const { model, effort } of pinned) add(this.modelRow(model, null, { pinnedSection: true, pinnedEffort: effort }));
  }
  if (shortlist) {
   if (!favorites && own.length > pinned.length) add(this.moreRow(own.length, provider));
  } else if (!grouped(own)) {
   for (const model of own) add(this.modelRow(model));
  } else {
   for (const name of [...new Set(own.map(model => model.group))].sort(byName)) {
    const company = { key: `${provider}/${name}`, provider, name, models: own.filter(model => model.group === name), open: false, rows: [], row: null };
    company.row = this.companyRow(company);
    this.companies.set(company.key, company);
    add(company.row);
    if (chosen?.provider !== provider || chosen.group !== name) {
     if (company.key === openKey) {
      company.open = true;
      company.row.setAttribute('aria-expanded', 'true');
      company.rows = company.models.map(model => this.modelRow(model, company));
      for (const row of company.rows) add(row);
     }
     continue;
    }
    company.open = true;
    company.row.setAttribute('aria-expanded', 'true');
    company.rows = company.models.map(model => this.modelRow(model, company));
    for (const row of company.rows) add(row);
   }
  }

  this.modelArrow = document.createElement('span');
  this.modelArrow.className = 'model-item-arrow is-hidden';
  this.modelArrow.setAttribute('aria-hidden', 'true');
  this.modelArrow.innerHTML = ARROW_RIGHT;

  this.ask = document.createElement('div');
  this.ask.className = 'model-confirm';
  this.ask.setAttribute('role', 'alertdialog');
  this.askSlot = slot(this.ask);
  this.askSlot.classList.add('is-folded');
  this.list.replaceChildren(this.modelArrow, ...slots, this.askSlot);
  this.list.scrollTop = 0;
  this.marked = null;

  const selectedRow = this.rows.find(row => row.dataset.model === this.activeModelId()) || null;
  const focusRow = selectedRow || this.current();
  if (selectedRow) this.mark(selectedRow);
  this.focus(focusRow);
  this.positionModelArrow(selectedRow, false);
  if (selectedRow) this.scrollIntoMiddle(this.list, selectedRow, false);
  this.syncScrollFades();

  if (animate && !reducedMotion()) {
   const visible = this.rows.slice(0, 14);
   visible.forEach((row, idx) => {
    row.animate([
     { opacity: 0, translate: '16px 0', filter: 'blur(5px)' },
     { opacity: getComputedStyle(row).opacity, translate: '0 0', filter: 'blur(0)' },
    ], { duration: 280, delay: Math.min(180, idx * 26), easing: EASE.out, fill: 'backwards' });
   });
   if (selectedRow && this.modelArrow && !this.modelArrow.classList.contains('is-hidden')) {
    this.modelArrow.animate([
     { opacity: 0, translate: '-10px 0' },
     { opacity: 1, translate: '0 0' },
    ], { duration: 260, delay: 40, easing: EASE.spring, fill: 'backwards' });
   }
  }
 }

 selectProvider(provider, { animate = true, openKey = '' } = {}) {
  if (!provider || !this.providerModels.has(provider)) return;
  const changed = this.activeProvider !== provider;
  this.activeProvider = provider;
  let activeRow = null;
  for (const row of this.providerRows) {
   const on = row.dataset.provider === provider;
   row.classList.toggle('is-active', on);
   row.setAttribute('aria-selected', String(on));
   if (on) activeRow = row;
  }
  this.positionProviderArrow(activeRow, animate);
  if (activeRow) this.scrollProviderIntoView(activeRow, animate);
  if (changed) this.renderModelsFor(provider, { animate, openKey });
 }

 positionProviderArrow(row, animate = true) {
  if (!this.provArrow) return;
  if (!row || this.compact) {
   if (!animate || reducedMotion()) this.provArrow.style.transition = 'none';
   this.provArrow.classList.add('is-hidden');
   if (!animate || reducedMotion()) { void this.provArrow.offsetTop; this.provArrow.style.transition = ''; }
   return;
  }
  const wasHidden = this.provArrow.classList.contains('is-hidden');
  const y = Math.round(row.offsetTop + row.offsetHeight / 2);
  if (!animate || wasHidden || reducedMotion()) this.provArrow.style.transition = 'none';
  this.provArrow.style.top = `${y}px`;
  if (!animate || wasHidden || reducedMotion()) { void this.provArrow.offsetTop; this.provArrow.style.transition = ''; }
  this.provArrow.classList.remove('is-hidden');
 }

 positionModelArrow(row, animate = true) {
  if (!this.modelArrow) return;
  if (!row || !row.isConnected) {
   if (!animate || reducedMotion()) this.modelArrow.style.transition = 'none';
   this.modelArrow.classList.add('is-hidden');
   if (!animate || reducedMotion()) { void this.modelArrow.offsetTop; this.modelArrow.style.transition = ''; }
   return;
  }
  const wasHidden = this.modelArrow.classList.contains('is-hidden');
  const slotEl = row.closest('.model-slot');
  const head = row.querySelector('.model-head');
  const padTop = parseFloat(getComputedStyle(row).paddingTop) || 0;
  const y = Math.round((slotEl ? slotEl.offsetTop : row.offsetTop) + (head ? padTop + head.offsetHeight / 2 : row.offsetHeight / 2));
  if (!animate || wasHidden || reducedMotion()) this.modelArrow.style.transition = 'none';
  this.modelArrow.style.top = `${y}px`;
  if (!animate || wasHidden || reducedMotion()) { void this.modelArrow.offsetTop; this.modelArrow.style.transition = ''; }
  this.modelArrow.classList.remove('is-hidden');
 }

 scrollProviderIntoView(row, smooth = false) {
  if (!row) return;
  if (this.compact) {
   const target = Math.max(0, row.offsetLeft + row.offsetWidth / 2 - this.provWheel.clientWidth / 2);
   this.provWheel.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' });
  } else {
   this.scrollIntoMiddle(this.provWheel, row, smooth);
  }
 }

 scrollIntoMiddle(container, row, smooth = false) {
  if (!container || !row) return;
  const anchor = row.closest?.('.model-slot') || row;
  const top = anchor.offsetTop, h = row.offsetHeight;
  const viewH = container.clientHeight;
  if (container.scrollHeight <= viewH + 2) return;
  if (top < container.scrollTop + 28 || top + h > container.scrollTop + viewH - 28) {
   const target = Math.max(0, top + h / 2 - viewH / 2);
   container.scrollTo({ top: target, behavior: smooth ? 'smooth' : 'auto' });
  }
 }

 syncScrollFades() {
  for (const el of [this.provWheel, this.list]) {
   if (!el) continue;
   if (el === this.provWheel && this.compact) {
    el.classList.toggle('can-up', el.scrollLeft > 4);
    el.classList.toggle('can-down', el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
   } else {
    el.classList.toggle('can-up', el.scrollTop > 4);
    el.classList.toggle('can-down', el.scrollTop + el.clientHeight < el.scrollHeight - 4);
   }
  }
 }

 place() {
  const room = this.room?.() || null;
  const appEl = document.querySelector('.app');
  const paneEl = this.button.closest('.main');
  const inSplit = !room && !!appEl?.classList.contains('has-split') && !!paneEl;
  const bounds = room
   ? { left: room.left, top: room.top, width: room.width, height: room.height }
   : paneEl
    ? paneEl.getBoundingClientRect()
    : { left: 0, top: 0, width: innerWidth, height: innerHeight };

  const dockH = this.dock && !this.dock.hidden ? (this.dock.offsetHeight || 52) + 18 : 0;
  if (this.dock && !this.dock.hidden) {
   const composer = this.button.closest('.composer')?.getBoundingClientRect();
   const dockBottom = room ? Math.max(12, innerHeight - room.bottom + 14) : 26;
   this.dock.style.bottom = `${Math.round(dockBottom)}px`;
   this.dock.style.left = `${Math.round(inSplit ? bounds.left + bounds.width / 2 : (composer ? composer.left + composer.width / 2 : innerWidth / 2))}px`;
  }

  const usableW = Math.max(260, bounds.width - (room ? 20 : 44));
  const usableH = Math.max(250, bounds.height - (room ? 74 : 96) - dockH);
  const compact = usableW < COMPACT_AT;
  this.compact = compact;
  this.shell.classList.toggle('is-compact', compact);
  this.shell.classList.toggle('is-split-pane', inSplit);

  // Larger, more confident proportions while still fitting cleanly inside Split View & Quick Chat.
  const shellW = compact ? Math.min(usableW, 540) : Math.min(usableW, 960);
  const shellH = Math.min(usableH, compact ? 490 : 560);
  const left = Math.round(bounds.left + (bounds.width - shellW) / 2);
  const top = Math.round(bounds.top + Math.max(room ? 38 : 44, (bounds.height - dockH - shellH) / 2));

  Object.assign(this.shell.style, {
   left: `${Math.max(8, left)}px`,
   top: `${Math.max(8, top)}px`,
   width: `${Math.round(shellW)}px`,
   height: `${Math.round(shellH)}px`,
  });

  const activeProvRow = this.providerRows.find(r => r.dataset.provider === this.activeProvider);
  this.positionProviderArrow(activeProvRow, false);
  const selModel = this.rows.find(r => r.classList.contains('is-selected')) || null;
  this.positionModelArrow(selModel, false);
  this.syncScrollFades();
 }

 // Smooth flight of the model name between the composer button and its row in the menu.
 flyName(text, fromRect, fromStyle, toRect, toStyle, { duration, hideEl = null, onDone = null } = {}) {
  this.dropCarrier();
  if (!fromRect || !toRect || !fromRect.width || !toRect.width || reducedMotion()) {
   onDone?.();
   return Promise.resolve();
  }
  const carrier = this.carrier = document.createElement('div');
  carrier.className = 'model-flight-copy';
  carrier.textContent = text;
  const bigSize = Math.max(fromStyle.size, toStyle.size);
  carrier.style.fontSize = `${bigSize}px`;
  carrier.style.fontWeight = String(Math.round(Math.max(fromStyle.weight, toStyle.weight)));
  carrier.style.color = toStyle.color;
  this.root.append(carrier);
  if (hideEl) {
   this.carried = hideEl;
   hideEl.style.visibility = 'hidden';
  }
  const s0 = fromStyle.size / bigSize;
  const s1 = toStyle.size / bigSize;
  const x0 = fromRect.left, y0 = fromRect.top + fromRect.height / 2;
  const x1 = toRect.left, y1 = toRect.top + toRect.height / 2;
  const midX = (x0 + x1) / 2 - (y1 - y0) * 0.14;
  const midY = (y0 + y1) / 2;
  const h = carrier.offsetHeight || bigSize;
  const frames = [
   { transform: `translate(${x0.toFixed(1)}px, ${(y0 - h / 2).toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.92, offset: 0 },
   { transform: `translate(${midX.toFixed(1)}px, ${(midY - h / 2).toFixed(1)}px) scale(${((s0 + s1) * 0.52).toFixed(4)})`, opacity: 1, offset: 0.48 },
   { transform: `translate(${x1.toFixed(1)}px, ${(y1 - h / 2).toFixed(1)}px) scale(${s1.toFixed(4)})`, opacity: 1, offset: 1 },
  ];
  const anim = carrier.animate(frames, { duration, easing: EASE.motion, fill: 'both' });
  return anim.finished.then(() => {
   if (this.carrier !== carrier) return;
   if (hideEl) hideEl.style.visibility = '';
   this.carried = null;
   onDone?.();
   const melt = carrier.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 70, easing: 'ease', fill: 'forwards' });
   return melt.finished.then(() => { carrier.remove(); if (this.carrier === carrier) this.carrier = null; }, () => {});
  }, () => {});
 }

 rowRectAndStyle(nameEl) {
  if (!nameEl) return null;
  const rect = nameEl.getBoundingClientRect();
  const cs = getComputedStyle(nameEl);
  const scale = nameEl.offsetWidth > 0 ? rect.width / nameEl.offsetWidth : 1;
  return { rect, style: { size: (parseFloat(cs.fontSize) || 30) * scale, weight: parseFloat(cs.fontWeight) || 700, color: cs.color } };
 }

 buttonRectAndStyle(rest = false) {
  const rect = this.button.labelRect?.();
  if (!rect || !rect.width) return null;
  const st = this.button.labelStyle?.(rest) || { size: 14, weight: 500, color: getComputedStyle(this.root).color };
  return { rect, style: st };
 }

 togglePin(row) {
  const id = row?.dataset.model;
  if (!id || !this.settings.togglePinned) return;
  const keep = this.activeProvider;
  this.settings.togglePinned(id);
  this.build({ preferredProvider: keep });
  const activeProvRow = this.providerRows.find(r => r.dataset.provider === this.activeProvider);
  if (activeProvRow) this.positionProviderArrow(activeProvRow, false);
 }

 cyclePinEffort(row) {
  const id = row?.dataset.model;
  if (!id || !this.settings.cyclePinnedEffort) return;
  this.settings.cyclePinnedEffort(id);
  this.renderModelsFor(this.activeProvider, { animate: false });
 }

 expandAll() {
  if (this.showAll) return;
  this.showAll = true;
  this.renderModelsFor(this.activeProvider, { animate: false });
  const firstRest = this.rows.find(row => row.dataset.group !== 'pinned');
  if (firstRest) this.scrollIntoMiddle(this.list, firstRest, !reducedMotion());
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
  const list = slots.length >= 2 ? slots : (this.chat.model ? [{ id: 's1', model: this.chat.model }] : []);
  const max = window.MultiChat?.MAX_MODELS || 4;
  const pills = list.map(s => {
   const info = this.settings.find(s.model);
   const name = info?.name || s.model;
   const canDrop = list.length > 1;
   return `<span class="model-dock-pill" data-slot="${escapeHtml(s.id)}" data-model="${escapeHtml(s.model)}"><span class="model-dock-mark">${window.MultiChat.providerMark(info?.provider || '')}</span><span class="model-dock-name">${escapeHtml(name)}</span>${canDrop ? `<button type="button" class="model-dock-drop" data-slot="${escapeHtml(s.id)}" aria-label="${escapeHtml(I18n.t('multi.remove'))}">${window.MultiChat.ICONS.close}</button>` : ''}</span>`;
  }).join('');
  this.dock.innerHTML = `<div class="model-dock-inner glass-lens"><div class="model-dock-head"><span class="model-dock-count">${escapeHtml(I18n.t('multi.stage.count', { count: list.length, max }))}</span><div class="model-dock-pills">${pills}</div></div><button type="button" class="model-dock-done">${escapeHtml(I18n.t('note.done'))}</button></div>`;
  this.dock.querySelectorAll('.model-dock-drop').forEach(btn => {
   btn.addEventListener('click', () => {
    this.chat.removeModelSlot?.(btn.dataset.slot);
    this.syncMultiRows();
    this.syncDock();
    this.place();
   });
  });
  this.dock.querySelector('.model-dock-done')?.addEventListener('click', () => this.close());
 }

 toggleMulti(row) {
  const id = row?.dataset.model;
  if (!id || !this.canMulti()) return;
  const changed = this.chat.toggleModelInMulti?.(id, row.dataset.effort || '');
  if (!changed) return;
  if (this.pickMode === 'single' && (this.chat.slotsOf?.().length || 0) >= 2) this.pickMode = 'add';
  this.syncMultiRows();
  this.syncDock();
  this.place();
  const badge = row.querySelector('.model-row-add');
  if (badge && !reducedMotion()) {
   badge.animate([{ transform: 'scale(0.72)' }, { transform: 'scale(1.18)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 280, easing: EASE.spring });
  }
 }

 openAdd(anchorEl = null) {
  if (!this.canMulti()) return;
  this.pickMode = 'add';
  this.targetSlot = '';
  this.anchorEl = anchorEl;
  this.open(false, { keepMode: true });
 }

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

 mark(row) {
  if (this.marked && this.marked !== row) this.marked.querySelector('.model-mark')?.replaceChildren();
  this.marked = row;
  const holder = row?.querySelector?.('.model-mark');
  if (!holder) return null;
  if (!holder.firstElementChild) holder.innerHTML = ModelGlyph.glyph({ alive: true });
  return holder.firstElementChild;
 }

 dropFlyer() {
  this.flyer?.remove();
  this.flyer = null;
 }

 dropCarrier() {
  this.carrier?.remove();
  this.carrier = null;
  if (this.carried) this.carried.style.visibility = '';
  this.carried = null;
 }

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
  void this.list.offsetHeight;
  for (const box of slots) box.classList.remove('is-shut');
  const sel = this.rows.find(r => r.classList.contains('is-selected'));
  setTimeout(() => { this.positionModelArrow(sel, true); this.syncScrollFades(); }, 180);
 }

 collapse(company) {
  if (!company.open || this.state !== 'open') return;
  company.open = false;
  company.row.setAttribute('aria-expanded', 'false');
  const rows = company.rows;
  company.rows = [];
  this.rows = this.rows.filter(row => !rows.includes(row));
  if (rows.includes(this.focused)) this.focus(company.row);
  const slots = rows.map(row => row.closest('.model-slot'));
  for (const box of slots) { box.inert = true; box.classList.add('is-shut'); }
  const drop = () => {
   for (const box of slots) box.remove();
   this.positionModelArrow(this.rows.find(r => r.classList.contains('is-selected')), true);
   this.syncScrollFades();
  };
  if (reducedMotion()) drop();
  else setTimeout(drop, COMPANY.settle);
 }

 toggle(row) {
  const company = this.companies.get(row.dataset.company);
  if (!company) return;
  if (company.open) this.collapse(company);
  else this.expand(company);
 }

 focus(row) {
  if (!row || row === this.focused) return;
  this.focused?.classList.remove('is-focus');
  this.focused = row;
  row.classList.add('is-focus');
 }

 open(keyboard = false, { keepMode = false } = {}) {
  if (this.state !== 'closed' || this.chat.busy) return;
  if (!keepMode) { this.pickMode = 'single'; this.targetSlot = ''; this.anchorEl = null; }
  if (!this.settings.models.length) { this.settings.open(I18n.t('settings.key.needed')); return; }
  this.settings.freshen();
  this.state = 'open';
  this.showAll = false;
  this.activeColumn = 'models';
  this.root.style.pointerEvents = '';
  this.shell.classList.remove('is-confirming');
  this.keyboard = keyboard;
  this.typed = { text: '', at: 0 };

  const btnFrom = this.pickMode === 'single' ? this.buttonRectAndStyle(false) : null;
  this.shell.classList.add('is-placing');
  this.build();
  this.root.showPopover();
  document.documentElement.classList.add('is-staging');
  this.place();
  this.button.setAttribute('expanded', '');

  const activeProvRow = this.providerRows.find(r => r.dataset.provider === this.activeProvider);
  if (activeProvRow) {
   this.scrollProviderIntoView(activeProvRow, false);
   this.positionProviderArrow(activeProvRow, false);
  }
  const selectedRow = this.rows.find(r => r.classList.contains('is-selected')) || null;
  const focusRow = selectedRow || this.current();
  if (selectedRow) {
   this.scrollIntoMiddle(this.list, selectedRow, false);
   this.positionModelArrow(selectedRow, false);
  }
  this.focus(focusRow);
  focusRow?.focus({ preventScroll: true });

  // Flush final non-transitioned layout so flight target rects & arrows are 100% exact before animations begin.
  void this.shell.offsetHeight;
  const canFly = !!(btnFrom && selectedRow && !selectedRow.dataset.company && !this.chat.isMulti?.());
  const flyTo = canFly ? this.rowRectAndStyle(selectedRow.querySelector('.model-name')) : null;
  this.shell.classList.remove('is-placing');

  if (reducedMotion()) return;

  // Motion choreography on open: veil + hairline reveal + staggered providers + staggered models + name flight from composer!
  this.veil.animate(veil(), { duration: OPEN.veil, easing: EASE.motion, fill: 'backwards' });
  this.sep?.animate([
   { opacity: 0, transform: 'scaleY(0.15)' },
   { opacity: 1, transform: 'scaleY(1)' },
  ], { duration: 420, delay: 40, easing: EASE.out, fill: 'backwards' });

  this.providerRows.slice(0, 14).forEach((row, idx) => {
   row.animate([
    { opacity: 0, translate: '-10px 10px', filter: 'blur(5px)' },
    { opacity: getComputedStyle(row).opacity, translate: '0 0', filter: 'blur(0)' },
   ], { duration: 360, delay: 30 + idx * OPEN.rowStep, easing: EASE.out, fill: 'backwards' });
  });
  if (this.provArrow && !this.provArrow.classList.contains('is-hidden')) {
   this.provArrow.animate([
    { opacity: 0, translate: '-14px 0', scale: '0.72' },
    { opacity: 1, translate: '0 0', scale: '1' },
   ], { duration: 400, delay: 110, easing: EASE.spring, fill: 'backwards' });
  }

  this.rows.slice(0, 14).forEach((row, idx) => {
   if (canFly && flyTo && row === selectedRow) {
    row.querySelector('.model-meta')?.animate([
     { opacity: 0, translate: '0 8px', filter: 'blur(4px)' },
     { opacity: 1, translate: '0 0', filter: 'blur(0)' },
    ], { duration: 360, delay: 180, easing: EASE.out, fill: 'backwards' });
    return;
   }
   row.animate([
    { opacity: 0, translate: '0 14px', filter: 'blur(6px)' },
    { opacity: getComputedStyle(row).opacity, translate: '0 0', filter: 'blur(0)' },
   ], { duration: 380, delay: 45 + idx * OPEN.modelStep, easing: EASE.out, fill: 'backwards' });
  });

  if (this.modelArrow && !this.modelArrow.classList.contains('is-hidden')) {
   this.modelArrow.animate([
    { opacity: 0, translate: '-14px 0', scale: '0.72' },
    { opacity: 1, translate: '0 0', scale: '1' },
   ], { duration: 400, delay: canFly ? 220 : 120, easing: EASE.spring, fill: 'backwards' });
  }

  if (canFly && flyTo) {
   const nameEl = selectedRow.querySelector('.model-name');
   this.button.fadeName(false, 0);
   this.flyName(this.name(selectedRow.dataset.model), btnFrom.rect, btnFrom.style, flyTo.rect, flyTo.style, {
    duration: OPEN.flight,
    hideEl: nameEl,
   });
  }

  if (this.dock && !this.dock.hidden) {
   this.dock.animate([
    { opacity: 0, transform: 'translateY(12px) scale(0.96)', filter: 'blur(5px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 320, delay: 70, easing: EASE.out, fill: 'backwards' });
  }
 }

 pick(row) {
  if (row.dataset.more === 'all') { this.expandAll(); return; }
  if (row.dataset.company) { this.toggle(row); return; }
  const id = row.dataset.model;
  const effort = row.dataset.effort || '';
  if (!id) return;
  if (this.pickMode === 'add') {
   this.toggleMulti(row);
   return;
  }
  if (this.pickMode === 'replace' && this.targetSlot) {
   this.chat.replaceModelSlot?.(this.targetSlot, id, effort);
   this.close();
   return;
  }
  if (this.pickMode === 'second') {
   const done = this.secondPick;
   this.secondPick = null;
   this.close();
   done?.(id, effort);
   return;
  }
  if (id === this.chat.model) {
   if (effort) this.chat.setEffort?.(effort);
   this.close(row);
   return;
  }
  if (this.chat.hasHistory()) { this.confirm(row); return; }

  // Highlight the newly chosen model, slide the arrow to it, then gracefully fly its name home to the composer!
  for (const item of this.rows) {
   const on = item === row;
   item.classList.toggle('is-selected', on);
   if (item.dataset.model) item.setAttribute('aria-selected', String(on));
  }
  this.mark(row);
  this.positionModelArrow(row, true);
  this.chat.setModel(id);
  if (effort) this.chat.setEffort?.(effort);

  if (reducedMotion()) {
   this.close(row);
   return;
  }
  this.state = 'hop';
  setTimeout(() => {
   if (this.state !== 'hop') return;
   this.state = 'open';
   this.close(row);
  }, 190);
 }

 confirm(row) {
  this.state = 'confirm';
  this.choice = row;
  this.focus(row);
  this.dropFlyer();
  this.dropCarrier?.();
  this.shell?.classList?.add('is-confirming');
  const others = [...this.rows.filter(other => other !== row), ...(this.groups || [])].map(el => el.closest('.model-slot')).filter(Boolean);
  for (const box of others) box.classList.add('is-going');
  for (const item of this.rows) item.classList?.toggle('is-selected', item === row);
  this.mark(row);
  this.positionModelArrow?.(row, true);
  const from = this.name(this.chat.model), to = this.name(row.dataset.model);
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

 chosen(row, others) {
  if (this.state !== 'confirm' || this.choice !== row) return;
  for (const box of others) box.classList.add('is-gone');
  this.askSlot.classList.remove('is-folded');
  this.positionModelArrow?.(row, false);
  this.ask.querySelector('[data-answer="ok"]')?.focus({ preventScroll: true });
  if (reducedMotion()) return;
  this.ask.animate([
   { opacity: 0, transform: 'translateY(8px)', filter: 'blur(5px)' },
   { opacity: 1, transform: 'none', filter: 'blur(0)' },
  ], { duration: 340, easing: EASE.out, fill: 'backwards' });
 }

 accept() {
  if (this.state !== 'confirm') return;
  const id = this.choice.dataset.model, effort = this.choice.dataset.effort || '';
  this.accepting = true;
  this.close(this.choice);
  this.chat.switchModel(id, effort);
 }

 cancel() {
  if (this.state === 'open' || this.state === 'confirm') this.close();
 }

 close(homeRow = null) {
  if (this.state !== 'open' && this.state !== 'confirm') return;
  clearTimeout(this.going);
  const wasConfirm = this.state === 'confirm';
  this.state = 'closing';
  this.root.style.pointerEvents = 'none';
  this.button.removeAttribute('expanded');
  document.documentElement.classList.remove('is-staging');
  if (reducedMotion()) { this.finish(); return; }

  const chosenRow = homeRow || (wasConfirm ? (this.accepting ? this.choice : null) : this.rows.find(r => r.classList.contains('is-selected')));
  const canFlyBack = !!(this.pickMode === 'single' && !this.chat.isMulti?.() && chosenRow && !chosenRow.dataset.company);
  const waits = [
   quiet(this.veil.animate(veil().reverse(), { duration: CLOSE.veil, delay: 40, easing: EASE.motion, fill: 'both' })),
  ];

  // Fly chosen model's name gracefully back into the composer button while the menu dissolves!
  if (canFlyBack) {
   const nameEl = chosenRow.querySelector('.model-name');
   const from = this.rowRectAndStyle(nameEl);
   const text = this.name(chosenRow.dataset.model);
   this.button.setName(text);
   this.button.fadeName(false, 0);
   const to = this.buttonRectAndStyle(true);
   if (from && to) {
    waits.push(this.flyName(text, from.rect, from.style, to.rect, to.style, {
     duration: CLOSE.flight,
     hideEl: nameEl,
     onDone: () => this.button.fadeName(true, 0),
    }));
   } else {
    this.button.fadeName(true, 180);
   }
  } else {
   this.button.fadeName(true, 180);
  }

  waits.push(quiet(this.shell.animate([
   { opacity: 1, transform: 'none', filter: 'blur(0)' },
   { opacity: 0, transform: 'translateY(-6px) scale(0.985)', filter: 'blur(5px)' },
  ], { duration: 220, easing: 'ease-in', fill: 'forwards' })));

  if (this.dock && !this.dock.hidden) {
   waits.push(quiet(this.dock.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 180, fill: 'forwards' })));
  }
  Promise.all(waits).then(() => this.finish());
 }

 finish() {
  if (this.state !== 'closing') return;
  this.state = 'closed';
  this.root.style.pointerEvents = '';
  document.documentElement.classList.remove('is-staging');
  this.shell.classList.remove('is-confirming');
  this.accepting = false;
  this.dropFlyer();
  this.dropCarrier();
  this.sync();
  this.button.away(false);
  const active = document.activeElement, moved = !!active && active !== document.body && !this.root.contains(active);
  for (const animation of this.root.getAnimations({ subtree: true })) animation.cancel();
  this.root.hidePopover();
  this.focused = null;
  this.marked = null;
  this.choice = null;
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

  if (this.type(event)) return;

  if (event.key === 'ArrowLeft') {
   event.preventDefault();
   if (this.compact) {
    this.stepProvider(-1);
   } else {
    this.activeColumn = 'providers';
    const cur = this.providerRows.find(r => r.dataset.provider === this.activeProvider);
    cur?.focus({ preventScroll: true });
   }
   return;
  }
  if (event.key === 'ArrowRight') {
   event.preventDefault();
   if (this.compact) {
    this.stepProvider(1);
   } else {
    this.activeColumn = 'models';
    (this.focused || this.rows[0])?.focus({ preventScroll: true });
   }
   return;
  }

  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
   event.preventDefault();
   const dir = event.key === 'ArrowUp' ? -1 : 1;
   if (this.activeColumn === 'providers' && !this.compact) {
    this.stepProvider(dir);
   } else {
    const idx = Math.max(0, this.rows.indexOf(this.focused));
    const next = this.rows[(idx + dir + this.rows.length) % this.rows.length];
    if (next) {
     this.focus(next);
     this.scrollIntoMiddle(this.list, next, !reducedMotion());
     next.focus({ preventScroll: true });
    }
   }
   return;
  }

  if (event.key === 'Enter') {
   const target = this.focused || this.current();
   if (target && this.activeColumn === 'models') {
    event.preventDefault();
    this.pick(target);
   }
  }
 }

 stepProvider(dir) {
  if (this.providerList.length <= 1) return;
  const idx = this.providerList.indexOf(this.activeProvider);
  const nextIdx = (idx + dir + this.providerList.length) % this.providerList.length;
  const nextProv = this.providerList[nextIdx];
  this.selectProvider(nextProv, { animate: true });
  this.providerRows[nextIdx]?.focus({ preventScroll: true });
 }

 type(event) {
  const key = event.key;
  if (key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return false;
  const now = performance.now(), going = now - this.typed.at < TYPING && this.typed.text;
  if (key === ' ' && !going) return false;
  event.preventDefault();
  const text = this.typed.text = (going ? this.typed.text : '') + key.toLowerCase();
  this.typed.at = now;
  const localHit = this.rows.find(item => item.dataset.find?.includes(text));
  if (localHit) {
   this.activeColumn = 'models';
   this.focus(localHit);
   this.scrollIntoMiddle(this.list, localHit, !reducedMotion());
   localHit.focus({ preventScroll: true });
   return true;
  }
  if (!this.showAll && this.rows.some(item => item.dataset.more === 'all')) {
   const allowMedia = !!this.chat.isPlainChat?.() && this.pickMode === 'single';
   const pool = this.settings.models.filter(model => allowMedia || !model.media);
   if (pool.some(model => (model.name || model.id).toLowerCase().startsWith(text) || (model.group || '').toLowerCase().startsWith(text))) {
    this.showAll = true;
    this.renderModelsFor(this.activeProvider, { animate: false });
    const hit = this.rows.find(item => item.dataset.find?.startsWith(text));
    if (hit) {
     this.activeColumn = 'models';
     this.focus(hit);
     this.scrollIntoMiddle(this.list, hit, !reducedMotion());
     hit.focus({ preventScroll: true });
     return true;
    }
   }
  }
  for (const [provider, models] of this.providerModels.entries()) {
   if (provider === FAVORITES) continue;
   const hit = models.find(m => (m.name || m.id).toLowerCase().includes(text));
   if (!hit) continue;
   const openKey = `${provider}/${hit.group}`;
   this.showAll = true;
   if (this.activeProvider !== provider) this.selectProvider(provider, { animate: true, openKey });
   else this.renderModelsFor(provider, { animate: false, openKey });
   const row = this.rows.find(r => r.dataset.model === hit.id);
   if (row) {
    this.activeColumn = 'models';
    this.focus(row);
    this.scrollIntoMiddle(this.list, row, !reducedMotion());
    row.focus({ preventScroll: true });
   }
   return true;
  }
  return true;
 }
}

window.ModelStage = ModelStage;
})();
