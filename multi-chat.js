(() => {
'use strict';

// Multi-model responses in Chat mode (2..4 models answering the same prompt in parallel, each with its own
// effort/speed, context window accounting, prompt cache seam, and independent auto-compaction).
// Ghost mode and Quick Chat stay completely untouched.

const MAX_MODELS = 4;
const PILL_SPRING = [440, 30];
// Same smooth follow-bottom spring and release threshold as the main chat thread (chat.js).
const FOLLOW_DISTANCE = 48;
const USER_SCROLL_TIME = 700;
const FOLLOW_SPRING = [130, 23];
// How a card grows with what is written in it: after it, and not by jumps of a line or of a whole drawing.
const GROW_SPRING = [120, 22];
const BOTTOM_SHOW = 84;
const JUMP = { base: 360, perPixel: 0.05, max: 780 };
const EASE = {
 motion: 'cubic-bezier(0.32, 0.72, 0, 1)',
 out: 'cubic-bezier(0.22, 1, 0.36, 1)',
 spring: 'cubic-bezier(0.34, 1.46, 0.64, 1)',
};
const STACK = '<span class="thread-compact-stack" aria-hidden="true"><i></i><i></i><i></i></span>';

// Crisp monochrome icons (zero unicode glyph substitutes).
const ICONS = {
 compare: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="7" height="13" rx="2"/><rect x="11.5" y="3.5" width="6" height="6.5" rx="1.8"/><path d="M14.5 13v4M12.5 15h4"/></svg>',
 plus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M8 3.25v9.5M3.25 8h9.5"/></svg>',
 close: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
 check: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.4 6.6 11.5 12.8 4.8"/></svg>',
 stop: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1.8"/></svg>',
 retry: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.35-3.42"/><path d="M13 3.2v2.9h-2.9"/></svg>',
 expand: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.25 2.75h4v4M6.75 13.25h-4v-4M13.25 2.75 9 7M2.75 13.25 7 9"/></svg>',
 grid: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3" width="4.7" height="10" rx="1.4"/><rect x="8.8" y="3" width="4.7" height="10" rx="1.4"/></svg>',
 solo: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h8.5"/><path d="M8.8 4.5 12.3 8l-3.5 3.5"/></svg>',
 local: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="2.2"/><path d="M8.5 19.5h7M12 16v3.5"/></svg>',
 custom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M4.5 12h15M12 4a12 12 0 0 1 0 16M12 4a12 12 0 0 0 0 16"/></svg>',
 bolt: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9.2 1.8 3.6 9h4.1l-.9 5.2L12.4 7H8.3l.9-5.2Z"/></svg>',
 // Two strands running into one: answers made into one.
 fuse: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="fuse-left" d="M3.4 2.2v1.6c0 2.4 4.6 3.1 4.6 5.6"/><path class="fuse-right" d="M12.6 2.2v1.6c0 2.4-4.6 3.1-4.6 5.6"/><path class="fuse-stem" d="M8 9.4v4.4M5.9 11.7 8 13.8l2.1-2.1"/></svg>',
};

// The slot of the answer «Собрать» makes out of the others: it is no model's lane.
const FUSE = 'fuse';

// The compare sign: two answer cards, one behind the other, a plus on the front one. The back card is cut where the
// front one stands by a mask that moves with the front card, so the two can fan out under the pointer (multi-chat.css)
// and be dealt apart on a press.
let signs = 0;
function compareSign() {
 const id = `multi-sign-${++signs}`;
 return `<svg class="compare-sign" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
  + `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="-6" y="-6" width="32" height="32"><rect x="-6" y="-6" width="32" height="32" fill="#fff"/>`
  + `<rect class="compare-front" x="6.8" y="5.2" width="11.8" height="14.8" rx="3.6" fill="#000" stroke="none"/></mask></defs>`
  + `<g mask="url(#${id})"><rect class="compare-back" x="2.9" y="1.6" width="8.6" height="11.6" rx="2.2"/></g>`
  + `<g class="compare-front"><rect x="8.4" y="6.8" width="8.6" height="11.6" rx="2.2"/><path class="compare-plus" d="M12.7 10.5v4.2M10.6 12.6h4.2"/></g></svg>`;
}

// A press deals the cards apart and lets them spring back, the plus turning a quarter as they go.
function dealSign(button) {
 if (reducedMotion()) return;
 const back = button.querySelector('.compare-back'), fronts = button.querySelectorAll('.compare-front'), plus = button.querySelector('.compare-plus');
 // Only the middle is given: the cards start from and come back to wherever the pointer has them, fanned or at rest.
 const timing = { duration: 620, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' };
 back?.animate([{ transform: 'translate(-1.6px, -0.6px) rotate(-24deg)', offset: 0.3 }], timing);
 fronts.forEach(front => front.animate([{ transform: 'translate(0.8px, 0) rotate(11deg) scale(1.06)', offset: 0.3 }], timing));
 plus?.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }], { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
const esc = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const t = (key, vars) => window.I18n?.t ? window.I18n.t(key, vars) : key;

function stepSpring(state, goal, [k, c], dt) {
 const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
 for (let i = 0; i < steps; i++) {
  state[1] += ((goal - state[0]) * k - state[1] * c) * h;
  state[0] += state[1] * h;
 }
 if (Math.abs(goal - state[0]) < 0.04 && Math.abs(state[1]) < 0.12) {
  state[0] = goal;
  state[1] = 0;
  return false;
 }
 return true;
}

function makeSlotId(existing = []) {
 const used = new Set(existing.map(item => item?.id).filter(Boolean));
 for (let k = 1; k < 1000; k++) {
  const id = `s${k}`;
  if (!used.has(id)) return id;
 }
 return `s${Date.now().toString(36)}`;
}

function providerMark(provider) {
 const marks = window.ProviderMarks || {};
 if (provider === 'chatgpt') return marks.openai || ICONS.custom;
 if (provider === 'grok') return marks.xai || ICONS.custom;
 if (provider === 'opencode-go') return marks.opencode || ICONS.custom;
 if (marks[provider]) return marks[provider];
 if (provider === 'local') return ICONS.local;
 return ICONS.custom;
}

// Whose model it is, as the service that offers it says: the company it stands under in a list of many companies, the
// author in an id of the form author/model, else the service itself. No model is known here by its name.
const COMPANY = { chatgpt: 'openai', grok: 'xai' };
const plainKey = text => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function makerOf(model) {
 if (model?.group) return plainKey(model.group);
 const api = String(model?.api || ''), at = api.indexOf('/');
 return at > 0 ? plainKey(api.slice(0, at)) : COMPANY[model?.provider] || String(model?.provider || '');
}
// The company's mark where the app has one, else the mark of the service.
const MARK_OF = { google: 'gemini' };
const modelMark = model => window.ProviderMarks?.[MARK_OF[makerOf(model)] || makerOf(model)] || providerMark(model?.provider);

function shortTokens(n) {
 const num = Math.max(0, Math.round(Number(n) || 0));
 if (num >= 950000) {
  const m = num / 1e6, whole = Math.round(m);
  return `${Math.abs(m - whole) < 0.06 ? whole : m.toFixed(1)}M`;
 }
 if (num >= 1000) return `${Math.round(num / 1000)}K`;
 return String(num);
}

function formatElapsed(ms) {
 const secs = Math.max(0.1, (Number(ms) || 0) / 1000);
 if (secs < 10) return `${secs.toFixed(1)}s`;
 if (secs < 60) return `${Math.round(secs)}s`;
 const m = Math.floor(secs / 60), s = Math.round(secs % 60);
 return s ? `${m}m ${s}s` : `${m}m`;
}

function effortName(level) {
 if (!level) return '';
 if (window.EffortStage?.nameOf) return window.EffortStage.nameOf(level);
 return level.charAt(0).toUpperCase() + level.slice(1);
}

// Normalizes a chat's raw slot array against live settings (preserving ids, resolving models/efforts/speeds).
function normalizeSlots(raw, settings) {
 if (!Array.isArray(raw) || raw.length < 2) return [];
 const out = [];
 const used = new Set();
 for (const item of raw.slice(0, MAX_MODELS)) {
  if (!item || typeof item !== 'object') continue;
  const resolved = settings?.resolve ? settings.resolve(item.model) : (item.model || '');
  if (!resolved) continue;
  const cfg = settings?.configFor ? settings.configFor(resolved, item.effort || '') : { id: resolved, effort: item.effort || '', fast: false };
  let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
  if (!id || used.has(id)) id = makeSlotId([...out, ...[...used].map(x => ({ id: x }))]);
  used.add(id);
  out.push({
   id,
   model: cfg.id || resolved,
   effort: cfg.effort || '',
   speed: cfg.fast && item.speed === 'fast' ? 'fast' : 'standard',
  });
 }
 return out.length >= 2 ? out : [];
}

// Picks the representative response of a multi-model entry (user-picked consensus, else first non-empty response).
function pickedResponse(entry) {
 const list = Array.isArray(entry?.responses) ? entry.responses : [];
 if (!list.length) return null;
 if (entry.picked) {
  const chosen = list.find(resp => resp.slot === entry.picked && (resp.content?.trim() || resp.steps?.length));
  if (chosen) return chosen;
 }
 return list.find(resp => resp.content?.trim()) || list.find(resp => resp.steps?.length) || list[0] || null;
}

// Extracts the chronological conversation entries belonging to a single model lane:
// - Starts at the latest `compact` entry targeting this slot (or shared across all slots)
// - Keeps all shared `user` messages and legacy single-model `assistant` messages
// - For each `multi` entry, selects the user-picked consensus reply if set, otherwise this slot's own reply
//   (or falls back to the first non-empty reply if this slot was added after that turn).
function laneEntries(messages, slotId, { includeCompact = true } = {}) {
 const list = Array.isArray(messages) ? messages : [];
 let start = -1;
 for (let k = list.length - 1; k >= 0; k--) {
  const item = list[k];
  if (item?.role === 'compact' && (!item.slot || item.slot === slotId)) { start = k; break; }
 }
 const out = [];
 const from = start >= 0 ? (includeCompact ? start : start + 1) : 0;
 for (let k = from; k < list.length; k++) {
  const item = list[k];
  if (!item) continue;
  if (item.role === 'compact') {
   if (k === start) out.push(item);
   continue;
  }
  if (item.role === 'user' || item.role === 'assistant') {
   out.push(item);
   continue;
  }
  if (item.role === 'multi') {
   const responses = Array.isArray(item.responses) ? item.responses : [];
   let chosen = null;
   if (item.picked) chosen = responses.find(resp => resp.slot === item.picked && (resp.steps?.length || resp.content?.trim()));
   if (!chosen) chosen = responses.find(resp => resp.slot === slotId && (resp.steps?.length || resp.content?.trim()));
   if (!chosen) chosen = responses.find(resp => resp.steps?.length || resp.content?.trim());
   if (chosen) {
    out.push({
     role: 'assistant',
     content: chosen.content || '',
     steps: Array.isArray(chosen.steps) ? chosen.steps : [],
     turn: item.turn,
     model: chosen.model,
     at: chosen.at ?? item.at,
    });
   }
  }
 }
 return out;
}

// Breakpoint width (px) below which a multi-turn automatically switches from side-by-side grid to Focus Tab Deck.
function narrowBreakpoint(count) {
 if (count >= 4) return 760;
 if (count === 3) return 960;
 return 700;
}

// ---- Floating Liquid Glass Roster Rail above the Chat-mode Composer -----------------------------------------------

class MultiRoster {
 constructor({ composer, chat, settings, modelStage, effortSlider }) {
  Object.assign(this, { composer, chat, settings, modelStage, effortSlider });
  this.chips = new Map();
  this.visible = false;
  this.leaveTimer = 0;

  // 1. Subtle "Compare models" icon button tucked beside the model name in single-model Chat mode.
  const actions = composer.querySelector('.composer-actions');
  const modelBtn = composer.querySelector('.composer-model');
  const trigger = this.trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'composer-multi-add';
  trigger.innerHTML = `${compareSign()}<span class="composer-multi-word">${esc(t('multi.add.short'))}</span>`;
  trigger.setAttribute('aria-label', t('multi.add'));
  trigger.title = t('multi.add.hint');
  if (actions && modelBtn) actions.insertBefore(trigger, modelBtn);
  else actions?.prepend(trigger);
  trigger.addEventListener('click', () => {
   if (this.chat.busy || !this.chat.isPlainChat()) return;
   dealSign(trigger);
   this.modelStage?.openAdd?.(trigger);
  });

  // 2. Floating glass roster rail positioned cleanly above .composer when 2+ models are active.
  const root = this.root = document.createElement('div');
  root.className = 'multi-roster';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', t('multi.roster'));
  root.hidden = true;
  root.innerHTML = '<div class="multi-roster-track"></div>';
  this.track = root.querySelector('.multi-roster-track');
  composer.prepend(root);

  this.addBtn = document.createElement('button');
  this.addBtn.type = 'button';
  this.addBtn.className = 'multi-chip-add';
  this.addBtn.innerHTML = ICONS.plus;
  this.addBtn.setAttribute('aria-label', t('multi.add'));
  this.addBtn.title = t('multi.add.more');
  this.addBtn.addEventListener('click', () => {
   if (this.chat.busy) return;
   this.modelStage?.openAdd?.(this.addBtn);
  });

  // Subtle inline status line when a finished multi-model turn is waiting for the user to choose the winner.
  const prompt = this.prompt = document.createElement('div');
  prompt.className = 'multi-pick-banner';
  prompt.hidden = true;
  prompt.innerHTML = `<span class="multi-pick-banner-dot" aria-hidden="true"></span><span class="multi-pick-banner-text"></span>`;
  root.prepend(prompt);

  this.sync();
 }

 isAllowed() {
  return !window.openghost?.quick && !!this.chat.isPlainChat?.() && !this.chat.active?.locked;
 }

 nudgePick() {
  const conv = this.chat.active;
  const entry = this.chat.pendingMulti?.(conv);
  if (!entry) return;
  // The line asking for a choice comes only when a message is sent before one: the Choose buttons say it the rest of
  // the time, and the stack over the composer stays one tray.
  this.asked = true;
  clearTimeout(this.askedTimer);
  this.askedTimer = setTimeout(() => { this.asked = false; this.sync(); }, 4200);
  this.sync();
  const el = this.chat.nodes?.get?.(entry);
  if (el?.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  if (!reducedMotion()) {
   if (this.prompt && !this.prompt.hidden) {
    this.prompt.animate([
     { transform: 'translateX(0)' },
     { transform: 'translateX(-4px)', offset: 0.25 },
     { transform: 'translateX(4px)', offset: 0.55 },
     { transform: 'translateX(-2px)', offset: 0.8 },
     { transform: 'none' },
    ], { duration: 340, easing: EASE.out });
   }
   el?.querySelectorAll('.multi-pick').forEach(btn => {
    btn.animate([
     { transform: 'scale(1)' },
     { transform: 'scale(1.07)', offset: 0.4 },
     { transform: 'scale(1)' },
    ], { duration: 420, easing: EASE.spring });
   });
  }
 }

 sync() {
  const allowed = this.isAllowed();
  const slots = allowed ? (this.chat.slotsOf?.() || []) : [];
  const pending = allowed ? !!this.chat.pendingMulti?.(this.chat.active) : false;
  const multi = slots.length >= 2;
  const locked = !!this.chat.busy;

  this.trigger.hidden = !allowed || multi || (this.settings.models?.length || 0) < 2;
  this.trigger.disabled = locked;
  this.trigger.setAttribute('aria-label', t('multi.add'));
  this.trigger.title = locked ? t('model.locked') : t('multi.add.hint');

  this.composer.classList.toggle('has-multi', multi);
  // Compare with… under the last reply is for a one-model chat that is free (multi-chat.css).
  const main = this.composer.closest('.main');
  main?.classList.toggle('is-multi-chat', multi);
  main?.classList.toggle('is-chat-busy', locked);
  this.composer.classList.toggle('needs-multi-pick', pending && !locked);
  this.root.classList.toggle('is-busy', locked);
  if (!pending) this.asked = false;
  this.prompt.hidden = !(pending && !locked && this.asked);
  if (!this.prompt.hidden) {
   this.prompt.querySelector('.multi-pick-banner-text').textContent = t('multi.choose.banner');
  }

  if (!multi && !pending) {
   this.hide();
   return;
  }
  this.track.hidden = !multi;
  if (multi) this.render(slots, locked);
  else {
   this.chips.clear();
   this.track.replaceChildren();
  }
  this.show();
 }

 show() {
  clearTimeout(this.leaveTimer);
  this.leaveTimer = 0;
  if (this.visible && !this.root.hidden) {
   this.composer.__updateSpace?.();
   return;
  }
  this.visible = true;
  this.root.hidden = false;
  this.root.classList.remove('is-leaving');
  this.composer.__updateSpace?.();
  if (reducedMotion()) return;
  for (const a of this.root.getAnimations()) a.cancel();
  this.root.animate([
   { opacity: 0, transform: 'translateY(10px) scale(0.97)', filter: 'blur(5px)' },
   { opacity: 1, transform: 'none', filter: 'blur(0px)' },
  ], { duration: 360, easing: EASE.out });
 }

 hide() {
  if (!this.visible && this.root.hidden) return;
  this.visible = false;
  if (reducedMotion() || !this.root.isConnected || !this.root.offsetHeight) {
   this.root.hidden = true;
   this.chips.clear();
   this.track.replaceChildren();
   this.composer.__updateSpace?.();
   return;
  }
  this.root.classList.add('is-leaving');
  for (const a of this.root.getAnimations()) a.cancel();
  const anim = this.root.animate([
   { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   { opacity: 0, transform: 'translateY(8px) scale(0.97)', filter: 'blur(4px)' },
  ], { duration: 200, easing: 'ease-in', fill: 'forwards' });
  clearTimeout(this.leaveTimer);
  const done = () => {
   if (this.visible) return;
   this.root.hidden = true;
   this.root.classList.remove('is-leaving');
   for (const a of this.root.getAnimations()) a.cancel();
   this.chips.clear();
   this.track.replaceChildren();
   this.composer.__updateSpace?.();
  };
  anim.finished.then(done, done);
  this.leaveTimer = setTimeout(done, 260);
 }

 render(slots, locked) {
  const conv = this.chat.active;
  // The same models in the same order, as free or as busy as they were: only what is said on them may have changed. The
  // row is asked for at every step of a turn, and taking it apart and measuring it each time cost a frame or two.
  const key = `${locked} ${slots.map(slot => `${slot.id} ${slot.model}`).join()}`;
  if (key === this.rowKey && this.visible && slots.every(slot => this.chips.get(slot.id)?.el.isConnected)) {
   for (const slot of slots) this.updateChip(this.chips.get(slot.id), slot, conv, locked);
   return;
  }
  this.rowKey = key;
  const want = new Set(slots.map(s => s.id));
  const before = new Map();
  if (!reducedMotion() && this.visible && !this.root.hidden) {
   for (const [id, item] of this.chips) {
    if (item.el.isConnected) before.set(id, item.el.getBoundingClientRect());
   }
   if (this.addBtn.isConnected) before.set('__add', this.addBtn.getBoundingClientRect());
  }

  for (const [id, item] of [...this.chips]) {
   if (!want.has(id)) {
    item.el.remove();
    this.chips.delete(id);
   }
  }

  const ordered = [];
  const created = [];
  for (const slot of slots) {
   let item = this.chips.get(slot.id);
   if (!item) {
    item = this.buildChip(slot.id);
    this.chips.set(slot.id, item);
    created.push(item.el);
   }
   this.updateChip(item, slot, conv, locked);
   ordered.push(item.el);
  }
  if (slots.length < MAX_MODELS) {
   this.addBtn.disabled = locked;
   this.addBtn.hidden = locked;
   ordered.push(this.addBtn);
  }
  this.track.replaceChildren(...ordered);
  this.composer.__updateSpace?.();

  if (reducedMotion()) return;
  for (let i = 0; i < created.length; i++) {
   created[i].animate([
    { opacity: 0, transform: 'translateY(8px) scale(0.9)', filter: 'blur(4px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 320, delay: i * 38, easing: EASE.spring, fill: 'backwards' });
  }
  if (before.size) {
   for (const [id, item] of this.chips) {
    const prev = before.get(id);
    if (!prev) continue;
    const next = item.el.getBoundingClientRect();
    const dx = prev.left - next.left, dy = prev.top - next.top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
     item.el.animate([
      { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
      { transform: 'none' },
     ], { duration: 300, easing: EASE.motion });
    }
   }
   const prevAdd = before.get('__add');
   if (prevAdd && prevAdd.width > 0 && prevAdd.height > 0 && this.addBtn.isConnected && !this.addBtn.hidden) {
    const nextAdd = this.addBtn.getBoundingClientRect();
    const dx = prevAdd.left - nextAdd.left, dy = prevAdd.top - nextAdd.top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
     this.addBtn.animate([
      { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
      { transform: 'none' },
     ], { duration: 300, easing: EASE.motion });
    }
   }
  }
 }

 buildChip(slotId) {
  const el = document.createElement('div');
  el.className = 'multi-chip';
  el.dataset.slot = slotId;

  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'multi-chip-pick';
  const mark = document.createElement('span');
  mark.className = 'multi-chip-mark';
  const name = document.createElement('span');
  name.className = 'multi-chip-name';
  const dot = document.createElement('span');
  dot.className = 'multi-chip-dot';
  dot.setAttribute('aria-hidden', 'true');
  pick.append(mark, name, dot);

  const effort = document.createElement('effort-button');
  effort.className = 'multi-chip-effort';

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'multi-chip-remove';
  remove.innerHTML = ICONS.close;
  remove.setAttribute('aria-label', t('multi.remove'));
  remove.title = t('multi.remove');

  const meter = document.createElement('span');
  meter.className = 'multi-chip-meter';
  meter.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('i');
  meter.append(fill);

  el.append(pick, effort, remove, meter);

  pick.addEventListener('click', () => {
   if (this.chat.busy) return;
   this.modelStage?.openReplace?.(slotId, pick);
  });

  effort.addEventListener('effort-toggle', event => {
   event.stopPropagation();
   if (this.chat.busy) return;
   const slot = this.chat.slotsOf?.().find(s => s.id === slotId);
   if (!slot) return;
   const cfg = this.chat.slotConfig(this.chat.active, slot);
   this.effortSlider?.openFor?.({
    button: effort,
    slotId,
    config: cfg,
    getConfig: () => {
     const latest = this.chat.slotsOf?.().find(s => s.id === slotId);
     return latest ? this.chat.slotConfig(this.chat.active, latest) : cfg;
    },
    onEffort: value => this.chat.setSlotEffort(slotId, value),
    onSpeed: value => this.chat.setSlotSpeed(slotId, value),
   });
  });

  remove.addEventListener('click', event => {
   event.stopPropagation();
   if (this.chat.busy) return;
   this.chat.removeModelSlot(slotId);
  });

  return { el, pick, mark, name, dot, effort, remove, meter, fill, lastModel: '', lastProvider: '' };
 }

 updateChip(item, slot, conv, locked) {
  const cfg = this.chat.slotConfig(conv, slot);
  const info = this.chat.slotContextInfo?.(conv, slot) || { used: 0, limit: 0, window: 0, fill: 0, compacting: false };
  const lane = conv?.turn?.lanes?.get?.(slot.id) || null;

  const model = this.settings.find?.(cfg.id) || cfg, maker = `${cfg.provider} ${makerOf(model)}`;
  if (item.lastProvider !== maker) {
   item.lastProvider = maker;
   item.mark.innerHTML = modelMark(model);
  }
  const displayName = cfg.name || slot.model;
  // The mark already says whose model it is: over the composer the company's word in front of the name is left off
  // (DeepSeek-V4.1-Flash reads V4.1-Flash beside the whale), so four models fit one line. The full name is the tip.
  const brand = String(cfg.provider || '').replace(/[^a-z]/gi, '');
  // «Google: Gemini 3.5 Pro», as OpenRouter has it, says the maker in the same way.
  const short = (brand ? displayName.replace(new RegExp(`^${brand}[\\s_-]+(?=\\S)`, 'i'), '') : displayName).replace(/^[\w .&-]{2,20}: (?=\S)/, '');
  if (item.name.textContent !== short) item.name.textContent = short;
  item.el.dataset.provider = cfg.provider;

  // Live activity state while streaming / compacting / done / error.
  const state = lane ? lane.state : '';
  item.el.dataset.state = state;
  item.el.classList.toggle('is-unready', !cfg.ready);

  // Per-slot effort button sync.
  const efforts = cfg.efforts || [];
  const showEffort = efforts.length >= 2 || cfg.fast === true;
  item.effort.hidden = !showEffort;
  if (showEffort) {
   item.effort.setCount(Math.max(1, efforts.length));
   const idx = Math.max(0, efforts.indexOf(cfg.effort));
   item.effort.setLevel(idx, item.lastModel !== cfg.id);
   item.effort.setAttribute('data-speed', cfg.speed === 'fast' ? 'fast' : 'standard');
   const eName = effortName(cfg.effort);
   item.effort.setAttribute('label', t(cfg.speed === 'fast' ? 'effort.current.fast' : 'effort.current', { name: eName }));
   item.effort.toggleAttribute('disabled', locked);
  }
  item.lastModel = cfg.id;

  item.pick.disabled = locked;
  item.remove.disabled = locked;
  item.remove.hidden = locked;

  // Per-slot context meter hairline & rich tooltip.
  const ratio = Math.min(1, Math.max(0, info.fill || 0));
  // The ring comes once the context is filling up for real: a sliver of it would read as a speck on the mark.
  item.meter.hidden = !info.compacting && (Math.min(1, Math.max(0, info.fill || 0)) < 0.1);
  item.fill.style.setProperty('--p', ratio.toFixed(4));
  item.meter.style.setProperty('--multi-fill', ratio.toFixed(4));
  item.el.classList.toggle('is-warn', ratio >= 0.72 && ratio < 0.88);
  item.el.classList.toggle('is-hot', ratio >= 0.88);
  item.el.classList.toggle('is-compacting', !!info.compacting || state === 'compacting');

  const parts = [displayName];
  if (showEffort) parts.push(`${effortName(cfg.effort)}${cfg.speed === 'fast' ? ` · ${t('effort.fast.short')}` : ''}`);
  if (info.window) {
   const pct = Math.round(ratio * 100);
   const cap = info.economyOn ? `${shortTokens(info.used)} / ${shortTokens(info.limit)} (${t('multi.context.of', { window: shortTokens(info.window) })})` : `${shortTokens(info.used)} / ${shortTokens(info.window)}`;
   parts.push(`${cap} · ${pct}%`);
  }
  if (!cfg.ready) parts.push(t('multi.unready'));
  item.pick.title = parts.join(' · ');
 }
}

// ---- Multi-Model Turn View inside .thread-list (Adaptive Grid + Spring Tab Deck + Focus FLIP) ---------------------

// Kept passages are painted with the CSS Custom Highlight API: the cards' words stay as they are, untouched.
const keeping = new Set();
let keptMarks = null;
function paintKept() {
 // highlight.js has the name Highlight for its code colours; the browser's own is kept as MarkHighlight.
 const Mark = window.MarkHighlight || (typeof window.Highlight === 'function' ? window.Highlight : null);
 if (!Mark || !CSS.highlights) return;
 if (!keptMarks) { keptMarks = new Mark(); CSS.highlights.set('multi-keep', keptMarks); }
 keptMarks.clear();
 for (const view of keeping) for (const item of view.kept) keptMarks.add(item.range);
}

class MultiTurnView {
 constructor({ entry, conv, chat, live = false }) {
  this.entry = entry;
  this.conv = conv;
  this.chat = chat;
  this.live = live;
  this.cards = new Map();
  this.tabs = new Map();
  this.focusedSlot = entry.responses[0]?.slot || '';
  this.userFocused = false;
  this.narrow = false;
  this.pillX = [0, 0];
  this.pillW = [0, 0];
  this.pillPlaced = false;
  this.pillRaf = 0;
  this.pillLast = 0;
  // Passages marked in the cards for «Собрать из выделенного»: { slot, text, range }.
  this.kept = [];
  // A fuse cut short by the app closing left a card of nothing: the answers it was made from are still all here.
  if (!live) entry.responses = entry.responses.filter(r => r.slot !== FUSE || (r.status === 'done' && r.content?.trim()));

  const el = this.el = document.createElement('div');
  el.className = 'message is-assistant multi-turn';
  el.__entry = entry;
  el.__multiView = this;
  window.MessageDates?.mark(el, entry.at);

  // Deck switcher bar (shown automatically on narrow panes OR when user clicks Focus/Expand on a card).
  const deck = this.deck = document.createElement('div');
  deck.className = 'multi-deck-bar';
  deck.innerHTML = '<div class="multi-deck-tabs" role="tablist"><span class="multi-deck-pill" aria-hidden="true"></span></div><button type="button" class="multi-deck-grid" aria-label="" title=""></button>';
  this.tabsEl = deck.querySelector('.multi-deck-tabs');
  this.pillEl = deck.querySelector('.multi-deck-pill');
  this.gridBtn = deck.querySelector('.multi-deck-grid');
  this.gridBtn.innerHTML = ICONS.grid;
  this.gridBtn.setAttribute('aria-label', t('multi.view.grid'));
  this.gridBtn.title = t('multi.view.grid');
  this.gridBtn.addEventListener('click', () => this.toggleFocus(''));
  this.tabsEl.addEventListener('keydown', event => {
   if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
   const order = this.entry.responses.map(r => r.slot);
   if (order.length < 2) return;
   event.preventDefault();
   const idx = Math.max(0, order.indexOf(this.focusedSlot));
   const next = event.key === 'Home' ? 0 : event.key === 'End' ? order.length - 1 : (idx + (event.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length;
   const slotId = order[next];
   this.selectTab(slotId, true);
   this.tabs.get(slotId)?.focus({ preventScroll: true });
  });

  const grid = this.grid = document.createElement('div');
  grid.className = 'multi-grid';

  // «Собрать»: under the answers, one way to have the best of all of them.
  const fuse = this.fuseEl = document.createElement('div');
  fuse.className = 'multi-fuse';
  fuse.hidden = true;
  // The clear button hangs beside the pill, out of the layout, so the pill itself stands in the middle.
  fuse.innerHTML = `<span class="multi-fuse-group"><button type="button" class="multi-fuse-btn"><span class="multi-fuse-icon">${ICONS.fuse}</span><span class="multi-fuse-label"></span><span class="multi-fuse-count" hidden></span></button>`
   + `<button type="button" class="multi-fuse-clear" hidden>${ICONS.close}</button></span>`;
  this.fuseBtn = fuse.querySelector('.multi-fuse-btn');
  this.fuseLabel = fuse.querySelector('.multi-fuse-label');
  this.fuseCount = fuse.querySelector('.multi-fuse-count');
  this.fuseClear = fuse.querySelector('.multi-fuse-clear');
  this.fuseClear.setAttribute('aria-label', t('multi.collect.clear'));
  this.fuseClear.title = t('multi.collect.clear');
  this.fuseBtn.addEventListener('click', () => {
   if (this.fuseBtn.disabled) return;
   this.fuseBtn.classList.remove('is-pressed');
   void this.fuseBtn.offsetWidth;
   this.fuseBtn.classList.add('is-pressed');
   this.chat.fuseSlots?.(this.conv, this.entry, this.kept.map(item => item.text));
  });
  this.fuseClear.addEventListener('click', () => this.clearKept());
  // A press on a kept passage lets it go again.
  grid.addEventListener('click', event => this.dropKeptAt(event));
  el.append(deck, grid, fuse);

  this.scrollRo = new ResizeObserver(entries => {
   for (const item of entries) {
    const view = item.target.__cardView;
    if (!view) continue;
    this.touch();
   }
  });
  for (const resp of entry.responses) this.mountCard(resp, live && resp.slot !== FUSE);
  this.syncCount();
  this.syncPicked();
  this.syncLayoutMode(true);
  this.syncFuse();

  this.ro = new ResizeObserver(() => this.syncLayoutMode(false));
  const observeTarget = () => {
   const target = this.el.closest?.('.thread') || this.conv?.list?.parentElement || this.el;
   if (target && target !== this._observed) {
    this.ro.disconnect();
    this._observed = target;
    this.ro.observe(target);
   }
  };
  observeTarget();
  requestAnimationFrame(() => { observeTarget(); this.syncLayoutMode(true); });

  if (live && !reducedMotion()) this.animateEnter();
 }

 mountCard(resp, live) {
  const cfg = this.chat.settings?.find?.(resp.model);
  const provider = cfg?.provider || String(resp.model || '').split(':')[0] || 'custom';
  const modelName = cfg?.name || resp.name || String(resp.model || '').split(':').pop() || resp.model;

  // Deck tab button
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'multi-deck-tab';
  tab.setAttribute('role', 'tab');
  tab.dataset.slot = resp.slot;
  tab.innerHTML = resp.slot === FUSE
   ? `<span class="multi-deck-mark is-fuse">${ICONS.fuse}</span><span class="multi-deck-name">${esc(t('multi.fused'))}</span><span class="multi-deck-dot" aria-hidden="true"></span>`
   : `<span class="multi-deck-mark">${providerMark(provider)}</span><span class="multi-deck-name">${esc(modelName)}</span><span class="multi-deck-dot" aria-hidden="true"></span>`;
  tab.addEventListener('click', () => this.selectTab(resp.slot, true));
  this.tabsEl.append(tab);
  this.tabs.set(resp.slot, tab);

  // Card
  const card = document.createElement('article');
  const fused = resp.slot === FUSE;
  card.className = `multi-card${live ? ' is-streaming' : ''}${fused ? ' is-fuse' : ''}`;
  // Cards keep the same dark Liquid Glass surface in both themes, matching live og-block widgets.
  // The one made of them is no card at all: it is written straight into the chat, where it is to stay.
  if (!fused) card.dataset.theme = 'dark';
  card.dataset.slot = resp.slot;
  card.dataset.provider = provider;
  card.__response = resp;
  card.__entry = this.entry;

  const effortChip = resp.effort && resp.effort !== 'none'
   ? `<span class="multi-card-effort">${esc(effortName(resp.effort))}${resp.speed === 'fast' ? `<span class="multi-card-fast" title="${esc(t('effort.fast.short'))}">${ICONS.bolt}</span>` : ''}</span>`
   : (resp.speed === 'fast' ? `<span class="multi-card-effort"><span class="multi-card-fast">${ICONS.bolt}</span></span>` : '');

  card.innerHTML = `
   <div class="multi-card-glass" aria-hidden="true"></div>
   <header class="multi-card-head">
    <div class="multi-card-bar">
     <div class="multi-card-id">
      ${fused
       ? `${this.fromMarks()}<span class="multi-card-name">${esc(t('multi.fused'))}</span><span class="multi-card-effort">${esc(modelName)}</span>`
       : `<span class="multi-card-mark">${providerMark(provider)}</span><span class="multi-card-name">${esc(modelName)}</span>${effortChip}`}
     </div>
     <div class="multi-card-head-actions">
      <send-button class="multi-stop" hidden></send-button>
      <button type="button" class="multi-btn multi-expand" aria-label="${esc(t('multi.view.focus'))}" title="${esc(t('multi.view.focus'))}">${ICONS.expand}</button>
     </div>
    </div>
   </header>
   <div class="multi-card-scroll">
    <div class="multi-card-compact" hidden>${STACK}<span class="multi-card-compact-text"></span></div>
    <div class="message-status multi-card-status"${live ? '' : ' hidden'}><ghost-thinking></ghost-thinking><span class="agent-line"></span></div>
    <div class="multi-card-body"><div class="message-content markdown"></div></div>
    <div class="multi-card-extra"></div>
   </div>
   <scroll-button class="multi-card-bottom"></scroll-button>
   <footer class="multi-card-foot">
    <div class="multi-card-foot-left">
     <div class="multi-card-tools">
      <button type="button" class="md-copy multi-copy" aria-label="${esc(t('message.copy'))}" title="${esc(t('message.copy'))}">${window.Markdown?.COPY_ICON || ''}</button>
      <button type="button" class="md-copy multi-retry" aria-label="${esc(t('chat.retry'))}" title="${esc(t('chat.retry'))}">${ICONS.retry}</button>
      ${this.chat.forkable ? `<button type="button" class="md-copy multi-fork" aria-label="${esc(t('multi.fork'))}" title="${esc(t('multi.fork'))}">${window.Glyphs?.fork || ''}</button>` : ''}
      <button type="button" class="md-copy multi-solo" aria-label="${esc(t('multi.solo'))}" title="${esc(t('multi.solo'))}">${ICONS.solo}</button>
     </div>
     <div class="multi-card-meta"></div>
    </div>
    <button type="button" class="multi-btn multi-pick" aria-pressed="false" title="${esc(t('multi.pick.hint'))}"><span class="multi-pick-icon" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none"><circle class="multi-pick-ring" cx="8" cy="8" r="6"/><circle class="multi-pick-fill" cx="8" cy="8" r="6.7"/><path class="multi-pick-tick" pathLength="1" d="M5.1 8.2L7.1 10.2L11 6.1"/></svg></span><span class="multi-pick-label">${esc(t('multi.pick'))}</span></button>
   </footer>`;

  const scroll = card.querySelector('.multi-card-scroll');
  const bottomBtn = card.querySelector('.multi-card-bottom');
  const body = card.querySelector('.multi-card-body');
  const content = card.querySelector('.message-content');
  const status = card.querySelector('.multi-card-status');
  const compactEl = card.querySelector('.multi-card-compact');
  const compactText = card.querySelector('.multi-card-compact-text');
  const extra = card.querySelector('.multi-card-extra');
  const meta = card.querySelector('.multi-card-meta');
  const stopBtn = card.querySelector('.multi-stop');
  const pickBtn = card.querySelector('.multi-pick');
  const expandBtn = card.querySelector('.multi-expand');
  const copyBtn = card.querySelector('.multi-copy');
  const retryBtn = card.querySelector('.multi-retry');
  const forkBtn = card.querySelector('.multi-fork');
  const soloBtn = card.querySelector('.multi-solo');

  let view = null;
  const onChange = () => {
   this.chat.viewOf(this.conv)?.followBottom();
   this.touch();
  };
  const stream = live ? new StreamView(content, { onChange }) : null;

  view = {
   el: card,
   resp,
   slot: resp.slot,
   scroll,
   bottomBtn,
   body,
   content,
   status,
   compactEl,
   compactText,
   extra,
   meta,
   stopBtn,
   pickBtn,
   expandBtn,
   copyBtn,
   retryBtn,
   forkBtn,
   soloBtn,
   stream,
   tab,
   onChange,
   scrollRaf: 0,
   follow: !!live,
   lastTop: 0,
   userScrollUntil: 0,
   userScrollHold: false,
   followFrame: 0,
   followLast: 0,
   followPos: 0,
   followVel: 0,
   followMoving: false,
   jumpFrame: 0,
  };
  if (scroll) {
   scroll.__cardView = view;
   const markCardScroll = (ms = USER_SCROLL_TIME) => {
    view.userScrollUntil = Math.max(view.userScrollUntil, performance.now() + ms);
   };
   scroll.addEventListener('scroll', () => this.onCardScroll(view), { passive: true });
   scroll.addEventListener('wheel', event => {
    if (event.defaultPrevented || event.deltaY >= 0) return;
    markCardScroll();
    if (scroll.scrollTop > 0 && (view.follow || view.followFrame || view.jumpFrame)) {
     view.follow = false;
     this.stopCardMotion(view);
     this.syncCardScroll(view);
    }
   }, { passive: true });
   let touchY = null;
   scroll.addEventListener('touchstart', event => {
    view.userScrollHold = true;
    touchY = event.touches?.[0]?.clientY ?? null;
    markCardScroll();
   }, { passive: true });
   scroll.addEventListener('touchmove', event => {
    markCardScroll();
    const y = event.touches?.[0]?.clientY;
    if (touchY !== null && typeof y === 'number' && y > touchY + 4 && view.follow && scroll.scrollTop > 0) {
     this.stopCardMotion(view);
    }
   }, { passive: true });
   const endTouch = () => { view.userScrollHold = false; touchY = null; markCardScroll(); };
   scroll.addEventListener('touchend', endTouch, { passive: true });
   scroll.addEventListener('touchcancel', endTouch, { passive: true });
   const holdCardPointer = (ms = 900) => {
    view.userScrollHold = true;
    markCardScroll(ms);
    const release = () => {
     view.userScrollHold = false;
     markCardScroll(ms);
     window.removeEventListener('pointerup', release);
     window.removeEventListener('pointercancel', release);
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
   };
   scroll.addEventListener('pointerdown', event => {
    const box = scroll.getBoundingClientRect?.();
    const onNativeBar = box && event.clientX >= box.left + scroll.clientWidth;
    if (event.button === 1 || onNativeBar) {
     holdCardPointer(900);
     if (view.follow) this.stopCardMotion(view);
     return;
    }
    const onMove = () => {
     window.removeEventListener('pointermove', onMove);
     window.removeEventListener('pointerup', clean);
     window.removeEventListener('pointercancel', clean);
     holdCardPointer(USER_SCROLL_TIME);
    };
    const clean = () => {
     window.removeEventListener('pointermove', onMove);
     window.removeEventListener('pointerup', clean);
     window.removeEventListener('pointercancel', clean);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', clean);
    window.addEventListener('pointercancel', clean);
   }, { passive: true });
   scroll.addEventListener('keydown', event => {
    if (event.defaultPrevented) return;
    if (!['PageUp', 'ArrowUp', 'Home', ' '].includes(event.key)) return;
    if (event.key === ' ' && !event.shiftKey) return;
    markCardScroll();
    if (view.follow && scroll.scrollTop > 0) this.stopCardMotion(view);
   }, { passive: true });
   this.scrollRo?.observe?.(scroll);
  }
  bottomBtn?.addEventListener('scroll-bottom', () => this.scrollCardToBottom(view));
  if (body) {
   body.__cardView = view;
   this.scrollRo?.observe?.(body);
  }
  this.cards.set(resp.slot, view);
  if (fused) {
   const badge = MultiTurnView.modelBadge({ ...resp, modelName: resp.name, chosen: true, fused: true }, this.chat.settings);
   if (badge) { view.badge = badge; scroll.prepend(badge); }
  }
  this.grid.append(card);

  // Wire card actions
  // The composer's own red End, so stopping one answer looks and feels like stopping the chat.
  stopBtn.addEventListener('composer-stop', () => this.chat.stopSlot?.(this.conv, resp.slot));
  pickBtn.addEventListener('click', () => this.chat.pickSlot?.(this.conv, this.entry, resp.slot));
  expandBtn.addEventListener('click', () => this.toggleFocus(this.userFocused && this.focusedSlot === resp.slot ? '' : resp.slot));
  card.querySelector('.multi-card-head').addEventListener('dblclick', e => {
   if (e.target.closest('button')) return;
   this.toggleFocus(this.userFocused && this.focusedSlot === resp.slot ? '' : resp.slot);
  });
  // Soft internal glass sheen following the pointer across the card.
  card.addEventListener('pointermove', e => {
   if (reducedMotion()) return;
   const r = card.getBoundingClientRect();
   card.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(1)}px`);
   card.style.setProperty('--my', `${(e.clientY - r.top).toFixed(1)}px`);
  }, { passive: true });
  copyBtn.addEventListener('click', async () => {
   const text = resp.content || '';
   if (!text.trim()) return;
   try { await navigator.clipboard.writeText(text); } catch { return; }
   copyBtn.classList.add('is-copied');
   copyBtn.setAttribute('aria-label', t('code.copied'));
   clearTimeout(copyBtn._copiedTimer);
   copyBtn._copiedTimer = setTimeout(() => {
    copyBtn.classList.remove('is-copied');
    copyBtn.setAttribute('aria-label', t('message.copy'));
   }, 1500);
  });
  retryBtn.addEventListener('click', () => this.chat.retrySlot?.(this.conv, this.entry, resp.slot));
  forkBtn?.addEventListener('click', () => this.chat.forkSlot?.(this.conv, this.entry, resp.slot));
  soloBtn.addEventListener('click', () => this.chat.continueWithSlot?.(this.conv, this.entry, resp.slot));

  // Initial state if restored from disk
  if (!live) {
   if (resp.content?.trim()) StreamView.render(content, resp.content);
   this.syncCardState(resp.slot);
  } else {
   this.setCardLive(resp.slot, true);
  }
  this.queueScrollSync(view);
  return view;
 }

 stopCardMotion(view) {
  if (!view) return;
  cancelAnimationFrame(view.followFrame);
  cancelAnimationFrame(view.jumpFrame);
  view.followFrame = 0;
  view.jumpFrame = 0;
  view.followMoving = false;
 }

 cardUserScrolling(view) {
  return Boolean(view?.userScrollHold) || performance.now() < (view?.userScrollUntil || 0);
 }

 cardAutoFollowing(view) {
  return Boolean(view?.follow && (view.el?.classList?.contains('is-streaming') || view.followMoving || view.followFrame || view.jumpFrame));
 }

 onCardScroll(view) {
  const sc = view?.scroll;
  if (!sc) return;
  const top = sc.scrollTop, distance = sc.scrollHeight - top - sc.clientHeight;
  if (distance <= FOLLOW_DISTANCE) view.follow = true;
  else if (top < view.lastTop - 1 && (!this.cardAutoFollowing(view) || this.cardUserScrolling(view))) {
   view.follow = false;
   this.stopCardMotion(view);
  }
  view.lastTop = top;
  this.syncCardScroll(view);
  if (view.follow && view.el?.classList?.contains('is-streaming') && distance > 1 && !this.cardUserScrolling(view)) this.followCardBottom(view);
 }

 followCardBottom(view) {
  if (view?.scroll && view.follow && !view.jumpFrame) this.touch();
 }

 scrollCardToBottom(view) {
  const sc = view?.scroll;
  if (!sc) return;
  const start = sc.scrollTop;
  view.follow = true;
  view.userScrollUntil = 0;
  view.userScrollHold = false;
  this.stopCardMotion(view);
  this.syncCardScroll(view);
  const gap = sc.scrollHeight - sc.clientHeight - start;
  if (reducedMotion() || gap < 2) {
   sc.scrollTop = sc.scrollHeight;
   view.lastTop = sc.scrollTop;
   view.followPos = sc.scrollTop;
   this.syncCardScroll(view);
   return;
  }
  const duration = Math.min(JUMP.max, JUMP.base + gap * JUMP.perPixel), begin = performance.now();
  const step = now => {
   view.jumpFrame = 0;
   if (!view.follow || !sc.isConnected) return;
   const p = Math.min(1, Math.max(0, (now - begin) / duration)), max = Math.max(0, sc.scrollHeight - sc.clientHeight);
   sc.scrollTop = start + (max - start) * (1 - (1 - p) ** 4);
   view.lastTop = sc.scrollTop;
   this.syncCardScroll(view);
   if (p < 1) { view.jumpFrame = requestAnimationFrame(step); return; }
   view.followPos = sc.scrollTop;
   this.followCardBottom(view);
  };
  view.jumpFrame = requestAnimationFrame(step);
 }

 syncCardScroll(view) {
  const sc = view?.scroll;
  if (!sc) return;
  const more = sc.scrollHeight - sc.clientHeight;
  this.markScroll(view, more, more - sc.scrollTop, sc.scrollTop);
 }

 // The soft edges of a card that holds more than it shows, and the way back to its end.
 markScroll(view, more, distance, top) {
  const sc = view.scroll, overflow = more > 2;
  sc.classList.toggle('is-scrollable', overflow);
  sc.classList.toggle('fade-top', overflow && top > 4);
  sc.classList.toggle('fade-bottom', overflow && distance > 4);
  view.bottomBtn?.classList.toggle('is-shown', view.el.classList.contains('is-streaming') && !view.follow && distance > BOTTOM_SHOW);
 }

 queueScrollSync() {
  this.touch();
 }

 // ---- One pass a frame. It is the first thing in the frame, so the cards are measured as they stand from the frame before,
 // which costs nothing, and only then is anything set. Measured after every line written, the page laid itself out a dozen
 // times a frame, and with two models writing it kept to a third of its frames.
 //
 // In it the cards grow softly: while a turn is written, each row of them has a height of its own that goes after the
 // tallest of what is in it; without that every new line, and every drawing whole at once, threw the cards and the chat
 // about. Once all is written and still, the cards are left to themselves again. And in it each card goes after the end
 // of its own words.

 touch() {
  this.passing ||= requestAnimationFrame(now => this.pass(now));
 }

 rows() {
  const list = [...this.cards.values()].filter(view => view.slot !== FUSE), wide = list.length === 3 ? 3 : 2;
  if (this.isDeckMode()) return [list.filter(view => view.slot === this.focusedSlot)];
  const rows = [];
  for (let k = 0; k < list.length; k += wide) rows.push(list.slice(k, k + wide));
  return rows;
 }

 // How a card stands: `inner`, the height of what is in it; `tall`, the height it would have by itself.
 measure(view) {
  const { el, scroll } = view, card = el.offsetHeight;
  if (!card || !scroll) return null;
  const key = `${window.innerHeight} ${this.el.className}`;
  if (view.lookKey !== key) { view.lookKey = key; view.most = parseFloat(getComputedStyle(el).maxHeight) || Infinity; view.under = parseFloat(getComputedStyle(scroll).paddingBottom) || 0; }
  let inner = 0;
  for (const part of scroll.children) if (part.offsetHeight) inner = Math.max(inner, part.offsetTop + part.offsetHeight);
  inner += view.under;
  return { card, inner, room: scroll.clientHeight, top: scroll.scrollTop, tall: Math.min(view.most, card - scroll.offsetHeight + inner) };
 }

 pass(now) {
  this.passing = 0;
  if (!this.el.isConnected) { this.passedAt = 0; return; }
  const still = reducedMotion(), dt = Math.min(0.034, Math.max(0.001, (now - (this.passedAt || now - 16)) / 1000)), steps = Math.max(1, Math.ceil(dt / 0.006)), h = dt / steps;
  this.passedAt = now;
  const spring = (state, goal, [k, c]) => { for (let i = 0; i < steps; i++) { state.v += ((goal - state.p) * k - state.v * c) * h; state.p += state.v * h; } };
  const writing = [...this.cards.values()].some(view => view.slot !== FUSE && view.el.classList.contains('is-streaming'));
  const growing = !still && (writing || this.heights) && !this.el.matches('.is-fusing, .is-folding, .is-resolving');
  const seen = new Map();
  for (const view of this.cards.values()) if (view.slot !== FUSE) { const size = this.measure(view); if (size) seen.set(view, size); }
  let moving = false, settled = true;
  if (growing) {
   this.heights ||= [];
   this.rows().forEach((row, n) => {
    row = row.filter(view => seen.has(view));
    if (!row.length) return;
    const goal = Math.max(...row.map(view => seen.get(view).tall)), state = this.heights[n] ||= { p: Math.min(goal, Math.max(...row.map(view => seen.get(view).card))), v: 0 };
    spring(state, goal, GROW_SPRING);
    if (Math.abs(goal - state.p) < 0.4 && Math.abs(state.v) < 6) { state.p = goal; state.v = 0; } else { moving = true; settled = false; }
    for (const view of row) { const size = seen.get(view); size.height = state.p; size.last = size.room + goal - size.card; }
   });
  }
  for (const [view, size] of seen) {
   const { scroll } = view, last = size.last ?? size.room, max = Math.max(0, size.inner - last), live = view.el.classList.contains('is-streaming');
   let top = size.top;
   if (view.follow && !view.jumpFrame && (live || view.followMoving) && !this.cardUserScrolling(view)) {
    if (still) top = max;
    else {
     if (!view.followMoving || Math.abs(size.top - view.followPos) > 1.5) { view.followPos = size.top; view.followVel = 0; }
     const state = { p: view.followPos, v: view.followVel };
     spring(state, max, FOLLOW_SPRING);
     if (state.p >= max) { state.p = max; state.v = Math.min(0, state.v); }
     view.followMoving = !(max - state.p < 0.5 && Math.abs(state.v) < 4);
     if (!view.followMoving) { state.p = max; state.v = 0; }
     moving ||= view.followMoving;
     view.followPos = top = state.p; view.followVel = state.v;
    }
   }
   if (size.height && Math.abs(size.height - size.card) > 0.01) view.el.style.height = `${size.height.toFixed(2)}px`;
   if (Math.abs(top - size.top) > 0.05) { scroll.scrollTop = top; view.lastTop = view.followPos = scroll.scrollTop; }
   this.markScroll(view, size.inner - last, max - top, top);
  }
  if (growing) this.chat.viewOf(this.conv)?.followBottom();
  if (moving) this.touch();
  else { this.passedAt = 0; if (growing && !writing && settled) this.ungrow(); }
 }

 ungrow() {
  this.heights = null;
  for (const view of this.cards.values()) if (view.slot !== FUSE) view.el.style.height = '';
 }

 animateEnter() {
  const list = [...this.cards.values()];
  list.forEach((view, i) => {
   view.el.animate([
    { opacity: 0, transform: 'translateY(16px) scale(0.975)', filter: 'blur(4px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 520, delay: i * 70, easing: EASE.out, fill: 'backwards' });
  });
 }

 // The End pill grows from its right edge; give its host the pill's full width so it pushes the name, never covers it.
 showStop(button) {
  button.configure?.({ busy: true, empty: true });
  requestAnimationFrame(() => { if (button.long) button.style.width = `${button.long}px`; });
 }

 setCardLive(slotId, running) {
  const view = this.cards.get(slotId);
  if (!view) return;
  view.el.classList.toggle('is-streaming', running);
  view.stopBtn.hidden = !running;
  if (running) this.showStop(view.stopBtn);
  view.pickBtn.disabled = running;
  view.pickBtn.hidden = running;
  view.retryBtn.hidden = running || slotId === FUSE;
  if (view.forkBtn && slotId === FUSE) view.forkBtn.hidden = true;
  if (slotId === FUSE) view.soloBtn.hidden = true;
  this.syncFuse();
  view.tab.dataset.state = running ? 'streaming' : (view.resp.status || 'done');
  if (running) {
   view.follow = true;
   this.stopCardMotion(view);
   view.lastTop = view.scroll?.scrollTop || 0;
   view.extra.replaceChildren();
   view.status.hidden = false;
   view.status.classList.remove('is-gone');
   // An answer asked for again waits with a ghost once more, not with the last line of the work before (agent-line.js).
   if (!view.status.querySelector('ghost-thinking') || view.status.classList.contains('is-told')) {
    view.status.classList.remove('is-told');
    view.status.style.animation = '';
    view.status.innerHTML = '<ghost-thinking></ghost-thinking><span class="agent-line"></span>';
   }
  }
 }

 resetForRetry(slotId) {
  const view = this.cards.get(slotId);
  if (!view) return null;
  this.dropKept(item => item.slot === slotId);
  view.content.replaceChildren();
  view.extra.replaceChildren();
  view.meta.replaceChildren();
  view.compactEl.hidden = true;
  if (view.scroll) view.scroll.scrollTop = 0;
  view.follow = true;
  view.lastTop = 0;
  view.followPos = 0;
  this.stopCardMotion(view);
  view.stream = new StreamView(view.content, { onChange: view.onChange });
  this.setCardLive(slotId, true);
  this.queueScrollSync(view);
  return view;
 }

 setCompacting(slotId, active, count = 0, ok = true) {
  const view = this.cards.get(slotId);
  if (!view) return;
  if (active) {
   view.compactEl.hidden = false;
   view.compactEl.classList.add('is-live');
   view.compactEl.classList.remove('is-failed');
   view.compactText.textContent = t('compact.running');
   view.tab.dataset.state = 'compacting';
  } else {
   view.compactEl.classList.remove('is-live');
   view.compactEl.classList.toggle('is-failed', !ok);
   if (!ok) {
    view.compactText.textContent = t('compact.failed');
   } else if (count > 0) {
    view.compactEl.hidden = false;
    view.compactText.textContent = t('multi.compacted', { count });
   } else {
    view.compactEl.hidden = true;
   }
  }
 }

 dismissCardGhost(slotId) {
  const view = this.cards.get(slotId);
  if (!view) return;
  if (slotId === FUSE) { this.speakFused(view); return; }
  const status = view.status;
  if (!status || status.hidden || status.classList.contains('is-gone')) return;
  status.classList.add('is-gone');
  if (reducedMotion()) { status.hidden = true; return; }
  const h = status.offsetHeight;
  if (!h) { status.hidden = true; return; }
  status.style.overflow = 'hidden';
  status.animate([
   { height: `${h}px`, opacity: 1 },
   { height: '0px', opacity: 0, marginBottom: '0px' },
  ], { duration: 220, easing: EASE.motion }).finished.catch(() => {}).then(() => {
   status.hidden = true;
   status.style.overflow = '';
   this.touch();
  });
 }

 syncCardState(slotId) {
  const view = this.cards.get(slotId);
  if (!view) return;
  const resp = view.resp;
  view.el.classList.remove('is-streaming');
  view.stopBtn.hidden = true;
  view.retryBtn.hidden = slotId === FUSE;
  if (view.forkBtn) view.forkBtn.hidden = slotId === FUSE;
  view.soloBtn.hidden = slotId === FUSE;
  view.status.hidden = true;
  view.el.classList.toggle('is-error', resp.status === 'error');
  view.tab.dataset.state = resp.status || 'done';

  if (resp.compacted > 0) {
   view.compactEl.hidden = false;
   view.compactEl.classList.remove('is-live', 'is-failed');
   view.compactText.textContent = t('multi.compacted', { count: resp.compacted });
  } else {
   view.compactEl.hidden = true;
  }

  view.extra.replaceChildren();
  if (resp.status === 'error' && resp.error) {
   const kind = window.Providers?.trouble({ status: resp.errorStatus, code: resp.errorCode }) || 'other', actions = [];
   if (kind === 'key') {
    actions.push({ label: t('settings'), onClick: () => {
     const provider = this.chat.settings?.find?.(resp.model)?.provider || String(resp.model || '').split(':')[0];
     this.chat.settings?.open?.(resp.error, provider);
    } });
   }
   actions.push({ label: t('chat.retry'), again: true, main: true, onClick: () => this.chat.retrySlot?.(this.conv, this.entry, resp.slot) });
   view.extra.append(NoticeLine.stopped({ text: resp.error, kind, actions }));
  } else if (resp.status === 'stopped') {
   const note = document.createElement('div');
   note.className = 'message-note';
   note.textContent = t('chat.stopped');
   view.extra.append(note);
  } else if (resp.finish === 'length' || resp.finish === 'content_filter') {
   const note = document.createElement('div');
   note.className = 'message-note';
   note.textContent = t(`finish.${resp.finish}`);
   view.extra.append(note);
  } else if (!resp.content?.trim() && resp.status === 'done') {
   const note = document.createElement('div');
   note.className = 'message-note';
   note.textContent = t('chat.empty');
   view.extra.append(note);
  }

  // Real metadata: elapsed latency & token count (no fabricated numbers).
  const pieces = [];
  if (resp.doneAt && resp.at && resp.doneAt > resp.at) pieces.push(formatElapsed(resp.doneAt - resp.at));
  if (resp.usage?.output > 0) pieces.push(`${shortTokens(resp.usage.output)} ${t('multi.tok')}`);
  view.meta.textContent = pieces.join(' · ');
  const hasText = !!resp.content?.trim();
  view.copyBtn.disabled = !hasText;
  view.pickBtn.hidden = !hasText;
  view.pickBtn.disabled = !hasText;
  this.syncFuse();
  this.touch();
  this.queueScrollSync(view);
  if (view.follow) this.followCardBottom(view);
 }

 // The pick, in three beats: the chosen button fills and its tick is drawn; the other answers go; the chosen card glides
 // to the middle of the column and lets its frame go, so that what is left there is its words, where the reply will
 // stand. Resolves with the place of its words, for the reply to take over from.
 animateResolve(chosenSlotId) {
  const chosen = this.cards.get(chosenSlotId);
  if (chosen) {
   chosen.el.classList.add('is-picked');
   chosen.pickBtn.classList.add('is-picked');
   chosen.pickBtn.querySelector('.multi-pick-label').textContent = t('multi.picked');
  }
  this.clearKept();
  if (reducedMotion() || !this.el.isConnected || !chosen) { this.fuseEl.hidden = true; return Promise.resolve(null); }
  // The one made of all the others is already where it is to stay.
  if (chosenSlotId === FUSE) return Promise.resolve(null);
  this.el.classList.add('is-resolving');
  const anims = [];
  if (!this.fuseEl.hidden) {
   anims.push(this.fuseEl.animate([
    { opacity: 1, transform: 'none' },
    { opacity: 0, transform: 'translateY(6px) scale(0.96)', filter: 'blur(4px)' },
   ], { duration: 200, delay: 120, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}));
  }
  const deck = this.isDeckMode();
  if (deck && this.deck.isConnected) {
   anims.push(this.deck.animate([
    { opacity: 1, transform: 'none' },
    { opacity: 0, transform: 'translateY(-6px)', filter: 'blur(3px)' },
   ], { duration: 200, delay: 260, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}));
  }
  for (const [slotId, view] of this.cards) {
   if (slotId === chosenSlotId) continue;
   anims.push(view.el.animate([
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
    { opacity: 0, transform: 'scale(0.96) translateY(8px)', filter: 'blur(8px)' },
   ], { duration: 260, delay: 150, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}));
  }
  const card = chosen.el.getBoundingClientRect(), turn = this.el.getBoundingClientRect();
  const dx = deck ? 0 : Math.round(turn.left + turn.width / 2 - (card.left + card.width / 2));
  anims.push(chosen.el.animate([
   { transform: 'none' },
   { transform: `translateX(${dx}px)` },
  ], { duration: 380, delay: 300, easing: EASE.motion, fill: 'forwards' }).finished.catch(() => {}));
  // Dissolve the Liquid Glass shell (3-zone tint, specular rim and blur) cleanly around the chosen words.
  const glass = chosen.el.querySelector('.multi-card-glass');
  if (glass) {
   anims.push(glass.animate([
    { opacity: 1 },
    { opacity: 0 },
   ], { duration: 360, delay: 300, easing: EASE.motion, fill: 'forwards' }).finished.catch(() => {}));
  }
  if (document.documentElement.dataset.theme === 'light' && chosen.content) {
   anims.push(chosen.content.animate([
    { color: 'rgba(255, 255, 255, 0.89)' },
    { color: 'rgba(20, 24, 32, 0.88)' },
   ], { duration: 320, delay: 320, easing: EASE.motion, fill: 'forwards' }).finished.catch(() => {}));
  }
  const chrome = [chosen.el.querySelector('.multi-card-head'), chosen.el.querySelector('.multi-card-foot')].filter(Boolean);
  for (const part of chrome) {
   anims.push(part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 520, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}));
  }
  return Promise.all(anims).then(() => {
   if (!chosen.content.isConnected) return null;
   const r = chosen.content.getBoundingClientRect();
   const s = chosen.scroll?.getBoundingClientRect();
   return s && chosen.scroll.scrollTop > 1 ? { left: r.left, top: s.top, width: r.width, height: s.height } : r;
  });
 }

 // The order of colours the card's headings were drawn in while it streamed, for the reply that takes its place.
 tonesOf(slotId) {
  return this.cards.get(slotId)?.stream?.tones || null;
 }

 // ---- Cards coming and going after the turn: a second opinion, the fused answer ----

 answerCount() {
  return this.entry.responses.filter(r => r.slot !== FUSE).length;
 }

 syncCount() {
  this.el.dataset.count = String(Math.max(1, this.answerCount()));
 }

 addCard(resp, live = true) {
  const view = this.mountCard(resp, live);
  this.syncCount();
  this.syncLayoutMode(true);
  return view;
 }

 removeCard(slotId) {
  const view = this.cards.get(slotId);
  if (!view) return;
  this.cards.delete(slotId);
  this.tabs.delete(slotId);
  cancelAnimationFrame(view.scrollRaf);
  view.scrollRaf = 0;
  this.stopCardMotion(view);
  if (view.scroll) this.scrollRo?.unobserve?.(view.scroll);
  if (view.body) this.scrollRo?.unobserve?.(view.body);
  this.dropKept(item => item.slot === slotId);
  view.tab.remove();
  if (this.focusedSlot === slotId) this.focusedSlot = this.entry.responses[0]?.slot || '';
  const gone = () => { view.el.remove(); this.syncCount(); this.syncLayoutMode(true); };
  if (reducedMotion() || !view.el.isConnected) { gone(); return; }
  view.el.style.pointerEvents = 'none';
  view.el.animate([
   { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   { opacity: 0, transform: 'translateY(6px) scale(0.98)', filter: 'blur(6px)' },
  ], { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.then(gone, gone);
 }

 // A second opinion asked of a one-model reply: the reply's words glide from where they stood into the first card,
 // whose frame comes up round them, and the second card slides in beside it.
 animateSecond(fromRect, newSlot) {
  if (reducedMotion() || !this.el.isConnected) return;
  const old = [...this.cards.values()].find(view => view.slot !== newSlot);
  const fresh = this.cards.get(newSlot);
  if (old) {
   const glass = old.el.querySelector('.multi-card-glass');
   glass?.animate([
    { opacity: 0 },
    { opacity: 1 },
   ], { duration: 420, delay: 60, easing: EASE.out, fill: 'backwards' });
   if (document.documentElement.dataset.theme === 'light' && old.content) {
    old.content.animate([
     { color: 'rgba(20, 24, 32, 0.88)' },
     { color: 'rgba(255, 255, 255, 0.89)' },
    ], { duration: 360, delay: 60, easing: EASE.out, fill: 'backwards' });
   }
   const to = old.content.getBoundingClientRect();
   if (fromRect && to.width) {
    const dx = fromRect.left - to.left, dy = fromRect.top - to.top;
    old.content.animate([
     { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` },
     { transform: 'none' },
    ], { duration: 460, easing: EASE.motion });
   }
   for (const part of [old.el.querySelector('.multi-card-head'), old.el.querySelector('.multi-card-foot')]) {
    part?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 220, easing: 'ease-out', fill: 'backwards' });
   }
  }
  fresh?.el.animate([
   { opacity: 0, transform: 'translateX(56px) scale(0.97)', filter: 'blur(6px)' },
   { opacity: 1, transform: 'none', filter: 'blur(0px)' },
  ], { duration: 480, delay: 140, easing: EASE.out, fill: 'backwards' });
 }

 // The fused card's head: the marks of the answers it is made of, overlapping, in place of a mark of its own.
 fromMarks() {
  const from = this.entry.responses.filter(r => r.slot !== FUSE);
  if (!from.length) return `<span class="multi-card-mark is-fuse">${ICONS.fuse}</span>`;
  return `<span class="multi-card-from">${from.map(r => {
   const cfg = this.chat.settings?.find?.(r.model);
   const provider = cfg?.provider || String(r.model || '').split(':')[0] || 'custom';
   const name = cfg?.name || r.name || String(r.model || '').split(':').pop() || r.model;
   return `<span class="multi-card-mark" data-from="${esc(r.slot)}" title="${esc(name)}">${providerMark(provider)}</span>`;
  }).join('')}</span>`;
 }

 // While the answers are made into one, their words come loose and draw together (gather.js) where the one answer is to
 // stand, and the cards they leave fold away; a fuse that comes to nothing opens them again where they stood.
 setFusing(on) {
  clearTimeout(this.foldTimer);
  const view = this.cards.get(FUSE);
  if (on && view) {
   const thread = this.el.closest('.thread'), from = [...this.cards.values()].filter(v => v.slot !== FUSE && v.el.offsetHeight);
   this.fitFused();
   if (thread && window.Gather?.able()) {
    const marks = from.map(v => v.el.querySelector('.multi-card-mark')).filter(Boolean).map(mark => ({ html: mark.innerHTML, rect: mark.getBoundingClientRect() }));
    this.gather = new Gather({ thread, stage: view.status, cards: from.map(v => v.content), marks, front: () => this.frontOf(view) });
   }
   // From the height they grew to, the cards close in one motion with everything else.
   for (const v of from) v.el.style.height = `${v.el.offsetHeight}px`;
   void this.el.offsetHeight;
  }
  this.el.classList.add('is-folding');
  if (on) {
   this.el.classList.add('is-fusing');
   if (this.isDeckMode()) this.selectTab(FUSE, false);
   for (const v of this.cards.values()) v.el.style.height = '';
   if (view) { view.el.classList.add('is-gathering'); view.el.classList.toggle('is-bare', !this.gather); }
  } else {
   this.gather?.scatter();
   this.gather = null;
   this.el.classList.remove('is-fusing');
   if (this.focusedSlot === FUSE) this.focusedSlot = this.entry.responses[0]?.slot || '';
  }
  this.heights = null;
  this.foldTimer = setTimeout(() => this.el.classList.remove('is-folding'), 900);
  this.syncFuse();
 }

 // As wide as a reply in this chat, whatever the cards took.
 fitFused() {
  const view = this.cards.get(FUSE), list = this.conv?.list;
  if (!view || !list?.clientWidth) return;
  const look = getComputedStyle(list);
  view.el.style.width = `${list.clientWidth - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight)}px`;
 }

 // Its first words: the ghost goes into them, and the room it had closes as they fill it.
 speakFused(view) {
  if (!view.el.classList.contains('is-gathering')) return;
  view.el.classList.remove('is-gathering');
  view.el.classList.add('is-speaking');
  view.status.classList.add('is-gone');
  this.gather?.speak();
 }

 // Where the words of the one answer are being written now.
 frontOf(view) {
  const last = view.stream?.alive.at(-1)?.el;
  if (last?.isConnected) { const box = last.getBoundingClientRect(); return { x: box.right, y: box.top + box.height / 2 }; }
  const block = view.content.lastElementChild;
  if (!block) return null;
  const box = block.getBoundingClientRect();
  return { x: box.left + Math.min(box.width, 40), y: box.bottom - 10 };
 }

 // A fuse that came to nothing: the answers unfold and the button says so, once.
 fuseFailed(message) {
  this.fuseBtn.title = message || t('multi.fuse.failed');
  this.fuseBtn.classList.add('is-failed');
  clearTimeout(this.failTimer);
  this.failTimer = setTimeout(() => { this.fuseBtn.classList.remove('is-failed'); this.syncFuse(); }, 2600);
  this.syncFuse();
  if (!reducedMotion()) {
   this.fuseBtn.animate([
    { transform: 'translateX(0)' }, { transform: 'translateX(-4px)', offset: 0.25 },
    { transform: 'translateX(4px)', offset: 0.55 }, { transform: 'translateX(-2px)', offset: 0.8 }, { transform: 'none' },
   ], { duration: 340, easing: EASE.out });
  }
 }

 canFuse() {
  const answers = this.entry.responses.filter(r => r.slot !== FUSE);
  const ready = answers.filter(r => r.content?.trim() && r.status !== 'streaming');
  const streaming = [...this.cards.values()].some(view => view.el.classList.contains('is-streaming'));
  return !!this.chat.fuseSlots && ready.length >= 2 && !streaming && !this.entry.responses.some(r => r.slot === FUSE)
   && !this.entry.picked && !this.entry.__resolving && !this.conv?.locked && !this.conv?.turn && !this.el.classList.contains('is-resolving');
 }

 syncFuse() {
  if (!this.fuseEl) return;
  const show = this.canFuse();
  const count = this.kept.length;
  const failed = this.fuseBtn.classList.contains('is-failed');
  this.fuseLabel.textContent = failed ? t('multi.fuse.failed') : t(count ? 'multi.fuse.kept' : 'multi.fuse');
  this.fuseCount.hidden = !count || failed;
  this.fuseCount.textContent = String(count);
  this.fuseClear.hidden = !count;
  if (!failed) this.fuseBtn.title = t(count ? 'multi.fuse.kept.hint' : 'multi.fuse.hint');
  this.fuseEl.classList.toggle('has-kept', !!count);
  if (show === !this.fuseEl.hidden || (!show && this.fuseGoing)) return;
  // Pressed, the button goes with the cards over it, its room closing as theirs does.
  if (!show && this.el.classList.contains('is-fusing') && !reducedMotion()) {
   const gap = parseFloat(getComputedStyle(this.el).rowGap) || 0;
   this.fuseEl.style.overflow = 'hidden';
   this.fuseGoing = this.fuseEl.animate([{ height: `${this.fuseEl.offsetHeight}px`, opacity: 1 }, { opacity: 0, offset: 0.4 }, { height: '0px', marginTop: `${-gap}px`, paddingTop: '0px', paddingBottom: '0px', opacity: 0 }], { duration: 520, easing: EASE.motion });
   this.fuseGoing.finished.catch(() => {}).then(() => { this.fuseGoing = null; this.fuseEl.style.overflow = ''; if (!this.canFuse()) this.fuseEl.hidden = true; });
   return;
  }
  this.fuseGoing?.cancel();
  this.fuseEl.hidden = !show;
  if (show && this.el.isConnected && !reducedMotion()) {
   this.fuseEl.animate([
    { opacity: 0, transform: 'translateY(8px) scale(0.96)', filter: 'blur(4px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 380, delay: 80, easing: EASE.out, fill: 'backwards' });
  }
 }

 // ---- «Собрать из выделенного»: passages kept from the cards ----

 canKeep(box) {
  return !!box?.closest?.('.multi-card:not(.is-fuse)') && this.cards.has(box.closest('.multi-card').dataset.slot) && this.canFuse();
 }

 keep(text, range) {
  const words = String(text || '').trim();
  const node = range?.startContainer;
  const card = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('.multi-card');
  const slot = card?.dataset.slot;
  if (!words || !slot || slot === FUSE || !this.cards.has(slot)) return false;
  if (this.kept.some(item => item.text === words)) return false;
  this.kept.push({ slot, text: words, range });
  keeping.add(this);
  paintKept();
  this.syncFuse();
  this.flyKept(words, range);
  if (!reducedMotion()) {
   this.fuseCount.animate([{ transform: 'scale(0.6)' }, { transform: 'scale(1.2)', offset: 0.5 }, { transform: 'none' }], { duration: 360, delay: 380, easing: EASE.spring });
  }
  return true;
 }

 // The kept words fly as a small slip into the button that will use them.
 flyKept(words, range) {
  if (reducedMotion() || this.fuseEl.hidden) return;
  const from = range.getBoundingClientRect(), to = this.fuseBtn.getBoundingClientRect();
  if (!from.width || !to.width || to.top > innerHeight || to.bottom < 0) return;
  const slip = document.createElement('div');
  slip.className = 'multi-keep-slip';
  slip.textContent = words.length > 42 ? `${words.slice(0, 40).trim()}…` : words;
  document.body.append(slip);
  const w = slip.offsetWidth, h = slip.offsetHeight;
  const x0 = Math.max(8, Math.min(innerWidth - w - 8, from.left + Math.min(from.width, 320) / 2 - w / 2)), y0 = from.top - h / 2 + Math.min(from.height, 24) / 2;
  const x1 = to.left + to.width / 2 - w / 2, y1 = to.top + to.height / 2 - h / 2;
  slip.animate([
   { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 0 },
   { transform: `translate(${x0}px, ${y0 - 6}px) scale(1)`, opacity: 1, offset: 0.18 },
   { transform: `translate(${x1}px, ${y1}px) scale(0.3)`, opacity: 0.2 },
  ], { duration: 620, easing: EASE.motion, fill: 'forwards' }).finished.finally(() => slip.remove());
 }

 dropKept(test) {
  const before = this.kept.length;
  this.kept = this.kept.filter(item => !test(item));
  if (this.kept.length === before) return;
  if (!this.kept.length) keeping.delete(this);
  paintKept();
  this.syncFuse();
 }

 clearKept() {
  this.dropKept(() => true);
 }

 dropKeptAt(event) {
  if (!this.kept.length || event.target.closest('button, a')) return;
  const selection = document.getSelection();
  if (selection && !selection.isCollapsed) return;
  const x = event.clientX, y = event.clientY;
  const hit = this.kept.find(item => [...item.range.getClientRects()].some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom));
  if (hit) this.dropKept(item => item === hit);
 }

 // Builds a quiet inline attribution label shown on a chosen assistant reply (e.g. provider mark + model name + effort).
 static modelBadge(entry, settings) {
  if (!entry?.chosen || !entry.model) return null;
  const info = settings?.find?.(entry.model);
  const provider = info?.provider || String(entry.model).split(':')[0] || 'custom';
  const name = info?.name || entry.modelName || String(entry.model).split(':').pop() || entry.model;
  const tag = document.createElement('div');
  tag.className = 'message-model-tag';
  const effortText = entry.effort && entry.effort !== 'none' ? effortName(entry.effort) : '';
  tag.innerHTML = `<span class="message-model-mark">${providerMark(provider)}</span><span class="message-model-name">${esc(name)}</span>${effortText ? `<span class="message-model-effort">${esc(effortText)}</span>` : ''}${entry.speed === 'fast' ? `<span class="message-model-fast" title="${esc(t('effort.fast.short'))}">${ICONS.bolt}</span>` : ''}${entry.fused ? `<span class="message-model-fused">${ICONS.fuse}${esc(t('multi.fused'))}</span>` : ''}`;
  return tag;
 }

 syncPicked() {
  const picked = this.entry.picked || '';
  this.el.classList.toggle('has-picked', !!picked);
  for (const [slotId, view] of this.cards) {
   const on = slotId === picked;
   view.el.classList.toggle('is-picked', on);
   view.tab.classList.toggle('is-picked', on);
   view.pickBtn.setAttribute('aria-pressed', String(on));
   view.pickBtn.classList.toggle('is-picked', on);
   view.pickBtn.querySelector('.multi-pick-label').textContent = t(on ? 'multi.picked' : 'multi.pick');
   view.pickBtn.title = t(on ? 'multi.picked.hint' : 'multi.pick.hint');
  }
 }

 isDeckMode() {
  return this.narrow || this.userFocused;
 }

 syncLayoutMode(instant = false) {
  const thread = this.el.closest?.('.thread') || this.conv?.list?.parentElement;
  const avail = thread?.clientWidth ? Math.max(0, thread.clientWidth - 48) : (this.el.clientWidth || 0);
  const nextNarrow = avail > 0 && avail < narrowBreakpoint(this.answerCount());
  const changed = nextNarrow !== this.narrow;
  this.narrow = nextNarrow;
  const deck = this.isDeckMode();
  if (changed) this.heights = null;
  this.fitFused();
  this.el.classList.toggle('is-deck', deck);
  this.el.classList.toggle('is-narrow', this.narrow);
  this.gridBtn.hidden = this.narrow || !this.userFocused;

  if (!this.cards.has(this.focusedSlot)) {
   this.focusedSlot = this.entry.picked || this.entry.responses[0]?.slot || '';
  }
  for (const [slotId, view] of this.cards) {
   const active = slotId === this.focusedSlot;
   view.el.classList.toggle('is-active-tab', active);
   view.tab.classList.toggle('is-active', active);
   view.tab.setAttribute('aria-selected', String(active));
   view.tab.tabIndex = active ? 0 : -1;
   view.expandBtn.hidden = this.narrow;
   view.expandBtn.setAttribute('aria-label', t(this.userFocused ? 'multi.view.grid' : 'multi.view.focus'));
   view.expandBtn.title = t(this.userFocused ? 'multi.view.grid' : 'multi.view.focus');
   view.expandBtn.innerHTML = this.userFocused ? ICONS.grid : ICONS.expand;
   this.queueScrollSync(view);
   if (view.follow && view.el.classList.contains('is-streaming')) requestAnimationFrame(() => this.followCardBottom(view));
  }
  if (deck) {
   if (instant || changed || !this.pillPlaced) requestAnimationFrame(() => this.snapPill());
   else this.wakePill();
  }
 }

 toggleFocus(slotId) {
  const prevDeck = this.isDeckMode();
  const nextFocus = !!slotId;
  const targetSlot = slotId || this.focusedSlot;
  const targetCard = this.cards.get(targetSlot)?.el || null;
  const before = !reducedMotion() && targetCard?.isConnected ? targetCard.getBoundingClientRect() : null;

  this.userFocused = nextFocus;
  if (slotId) this.focusedSlot = slotId;
  this.syncLayoutMode(true);

  if (!before || !targetCard?.isConnected || prevDeck === this.isDeckMode()) return;
  const after = targetCard.getBoundingClientRect();
  const dx = before.left - after.left, dy = before.top - after.top;
  const sx = before.width && after.width ? before.width / after.width : 1;
  const sy = before.height && after.height ? before.height / after.height : 1;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || Math.abs(sx - 1) > 0.01) {
   targetCard.style.transformOrigin = 'top left';
   const anim = targetCard.animate([
    { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${Math.max(0.6, Math.min(1.6, sy)).toFixed(4)})` },
    { transform: 'none' },
   ], { duration: 380, easing: EASE.motion });
   anim.finished.then(() => { targetCard.style.transformOrigin = ''; }, () => { targetCard.style.transformOrigin = ''; });
  }
 }

 selectTab(slotId, animate = true) {
  if (!this.cards.has(slotId) || slotId === this.focusedSlot) return;
  const order = this.entry.responses.map(r => r.slot);
  const dir = order.indexOf(slotId) >= order.indexOf(this.focusedSlot) ? 1 : -1;
  this.focusedSlot = slotId;
  for (const [id, view] of this.cards) {
   const active = id === slotId;
   view.el.classList.toggle('is-active-tab', active);
   view.tab.classList.toggle('is-active', active);
   view.tab.setAttribute('aria-selected', String(active));
   view.tab.tabIndex = active ? 0 : -1;
  }
  this.wakePill();
  const activeView = this.cards.get(slotId);
  this.queueScrollSync(activeView);
  if (activeView?.follow && activeView.el.classList.contains('is-streaming')) {
   requestAnimationFrame(() => this.followCardBottom(activeView));
  }
  if (animate && !reducedMotion()) {
   const card = this.cards.get(slotId)?.el;
   if (card) {
    for (const a of card.getAnimations()) a.cancel();
    card.animate([
     { opacity: 0.35, transform: `translateX(${dir * 16}px)`, filter: 'blur(2.5px)' },
     { opacity: 1, transform: 'none', filter: 'blur(0px)' },
    ], { duration: 280, easing: EASE.out });
   }
  }
 }

 pillBox() {
  const tab = this.tabs.get(this.focusedSlot);
  if (!tab || !tab.offsetWidth) return null;
  return { x: tab.offsetLeft, w: tab.offsetWidth };
 }

 snapPill() {
  const box = this.pillBox();
  if (!box) return;
  cancelAnimationFrame(this.pillRaf);
  this.pillRaf = 0;
  this.pillX = [box.x, 0];
  this.pillW = [box.w, 0];
  this.pillPlaced = true;
  this.paintPill();
 }

 paintPill() {
  this.pillEl.style.width = `${Math.max(0, this.pillW[0]).toFixed(2)}px`;
  this.pillEl.style.transform = `translate3d(${this.pillX[0].toFixed(2)}px, 0, 0)`;
 }

 wakePill() {
  if (!this.pillPlaced || reducedMotion()) { this.snapPill(); return; }
  if (this.pillRaf) return;
  this.pillLast = performance.now();
  const step = now => {
   this.pillRaf = 0;
   const box = this.pillBox();
   if (!box || !this.el.isConnected) return;
   const dt = Math.min(0.05, Math.max(0.001, (now - this.pillLast) / 1000));
   this.pillLast = now;
   let moving = false;
   moving = stepSpring(this.pillX, box.x, PILL_SPRING, dt) || moving;
   moving = stepSpring(this.pillW, box.w, PILL_SPRING, dt) || moving;
   this.paintPill();
   if (moving) this.pillRaf = requestAnimationFrame(step);
  };
  this.pillRaf = requestAnimationFrame(step);
 }

 dispose() {
  clearTimeout(this.failTimer);
  cancelAnimationFrame(this.passing);
  this.passing = 0;
  this.heights = null;
  this.gather?.done();
  this.gather = null;
  this.clearKept();
  this.ro?.disconnect?.();
  this.scrollRo?.disconnect?.();
  for (const view of this.cards.values()) {
   cancelAnimationFrame(view.scrollRaf);
   view.scrollRaf = 0;
   this.stopCardMotion(view);
  }
  cancelAnimationFrame(this.pillRaf);
  this.pillRaf = 0;
 }
}

window.MultiChat = {
 MAX_MODELS,
 FUSE,
 ICONS,
 compareSign,
 dealSign,
 makeSlotId,
 providerMark,
 makerOf,
 modelMark,
 shortTokens,
 formatElapsed,
 effortName,
 normalizeSlots,
 pickedResponse,
 laneEntries,
 narrowBreakpoint,
 MultiRoster,
 MultiTurnView,
};
})();
