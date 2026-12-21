(() => {
'use strict';

// The composer's context ring: a small meter beside the economy button that fills as the chat's context fills its
// model's window. Hovering, focusing or tapping it shows how much is used, of what window, the model, and when economy
// or a summary is at work; a multi-model chat lists each lane. It only reads what the chat already counts (Chat.fill,
// conv.tokens, slotContextInfo), so showing it asks no provider for anything.

const WARN = 0.75;
const CRITICAL = 0.9;

const clamp = (value, lo = 0, hi = 1) => {
 const n = Number(value);
 return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};
const count = value => Math.max(0, Math.round(Number(value) || 0));
const percent = fill => Math.round(clamp(fill) * 100);
const tone = fill => {
 const f = clamp(fill);
 return f >= CRITICAL ? 'critical' : f >= WARN ? 'warn' : 'neutral';
};
// 116000 -> "116K", 873000 -> "873K", 1240000 -> "1.2M": the same short counts as the multi-model chips.
const compact = value => {
 const n = count(value);
 if (n >= 950000) {
  const millions = n / 1e6, whole = Math.round(millions);
  return `${Math.abs(millions - whole) < 0.06 ? whole : millions.toFixed(1)}M`;
 }
 if (n >= 1000) return `${Math.round(n / 1000)}K`;
 return String(n);
};
const exact = (value, lang = 'en') => {
 const n = count(value);
 try { return new Intl.NumberFormat(lang || 'en').format(n); }
 catch { return String(n); }
};

// The info Chat.contextInfo gives, cleaned for drawing: counts kept whole and non-negative, fill clamped to 0..1,
// missing values left at zero, and in a multi-model chat the fullest lane leads while every lane stays listed.
function normalize(info) {
 if (!info || typeof info !== 'object') return null;
 const lanes = (Array.isArray(info.lanes) ? info.lanes : [])
  .filter(lane => lane && typeof lane === 'object')
  .map(lane => {
   const used = count(lane.used), capacity = count(lane.window);
   const fill = lane.fill != null ? clamp(lane.fill) : capacity ? clamp(used / capacity) : 0;
   return {
    model: String(lane.model || '').trim(),
    used,
    limit: count(lane.limit),
    window: capacity,
    fill,
    economyOn: !!lane.economyOn,
    compacting: !!lane.compacting,
   };
  });
 const top = lanes.length ? lanes.reduce((best, lane) => lane.fill > best.fill ? lane : best, lanes[0]) : null;
 const used = count(top ? top.used : info.used), capacity = count(top ? top.window : info.window);
 const fill = top ? top.fill : info.fill != null ? clamp(info.fill) : capacity ? clamp(used / capacity) : 0;
 return {
  used,
  limit: count(top ? top.limit : info.limit),
  window: capacity,
  fill,
  model: String((top ? top.model : info.model) || '').trim(),
  economyOn: top ? top.economyOn : !!info.economyOn,
  compacting: lanes.some(lane => lane.compacting) || !!info.compacting,
  lanes,
 };
}

// The words the ring and its tooltip show, from the app's own reusable stats strings plus the few context.ring keys.
function summary(info, t, lang = 'en') {
 const data = normalize(info);
 if (!data) return null;
 t = typeof t === 'function' ? t : key => key;
 const n = percent(data.fill), used = compact(data.used), total = compact(data.window);
 const headline = `${t('stats.context')} · ${used} ${t('stats.of', { n: total })} · ${t('stats.fill', { n })}`;
 const exactUsed = exact(data.used, lang), exactWindow = exact(data.window, lang);
 const tooltip = t('context.ring.tooltip', { used: exactUsed, window: exactWindow });
 const aria = data.model
  ? t('context.ring.aria', { n, used: exactUsed, window: exactWindow, model: data.model })
  : `${t('stats.context')} · ${t('stats.fill', { n })} · ${tooltip}`;
 const states = [];
 if (data.compacting) states.push(t('context.ring.compacting'));
 if (data.economyOn) states.push(t('context.ring.economy', { n: compact(data.limit || data.window) }));
 const lanes = data.lanes.length >= 2
  ? data.lanes.map(lane => t('context.ring.split', { model: lane.model || '—', used: compact(lane.used), window: compact(lane.window), n: percent(lane.fill) }))
  : [];
 return {
  used: data.used,
  limit: data.limit,
  window: data.window,
  fill: data.fill,
  model: data.model,
  economyOn: data.economyOn,
  compacting: data.compacting,
  percent: n,
  tone: tone(data.fill),
  headline,
  tooltip,
  aria,
  states,
  lanes,
 };
}

window.ContextRing = { clamp, percent, tone, compact, exact, normalize, summary, thresholds: { warn: WARN, critical: CRITICAL } };

if (typeof HTMLElement !== 'function' || typeof customElements === 'undefined' || typeof IconButton !== 'function') return;

const RING = `
 <svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
  <g class="glyph">
   <circle class="track" cx="10" cy="10" r="7.4" stroke-width="2.2"/>
   <circle class="arc" cx="10" cy="10" r="7.4" stroke-width="2.2" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" transform="rotate(-90 10 10)"/>
  </g>
 </svg>`;

const CSS = `
 :host{position:relative;display:inline-block;width:var(--icon-button-size,32px);height:var(--icon-button-size,32px);vertical-align:middle;-webkit-app-region:no-drag}
 :host([hidden]){display:none}
 button{border-radius:var(--icon-button-radius,50%)}
 .icon{width:var(--context-ring-size,18px);height:var(--context-ring-size,18px);overflow:visible;opacity:1;color:rgb(var(--icon-rgb,var(--composer-fg-rgb,161,161,161)));transition:color .2s ease,opacity .2s ease}
 .arc{stroke:currentColor;transition:stroke-dashoffset .45s cubic-bezier(.22,1,.36,1)}
 .track{stroke:currentColor;opacity:.22}
 button:hover .icon,button:focus-visible .icon{opacity:1}
 :host(:not([data-tone="warn"]):not([data-tone="critical"])) button:hover .icon,
 :host(:not([data-tone="warn"]):not([data-tone="critical"])) button:focus-visible .icon{color:rgb(var(--icon-hover-rgb,var(--composer-accent-rgb,250,250,250)))}
 :host([data-tone="warn"]) .icon{color:rgb(var(--warn-rgb,255,180,96))}
 :host([data-tone="critical"]) .icon{color:rgb(var(--danger-rgb,255,115,105))}
 :host(:is([data-tone="warn"],[data-tone="critical"])) button:hover .icon,
 :host(:is([data-tone="warn"],[data-tone="critical"])) button:focus-visible .icon{filter:brightness(1.15)}
 .tip{position:absolute;left:-4px;bottom:calc(100% + 8px);z-index:30;display:flex;flex-direction:column;gap:3px;width:max-content;max-width:min(280px,calc(100vw - 28px));padding:9px 11px;border-radius:11px;background:var(--tip-bg,rgba(36,36,38,.82));box-shadow:inset 0 0 0 1px rgba(var(--fg-rgb,255,255,255),.08),0 14px 34px rgba(0,0,0,calc(0.45 * var(--shadow,1)));-webkit-backdrop-filter:blur(18px) saturate(1.6);backdrop-filter:blur(18px) saturate(1.6);color:var(--fg-primary,rgba(255,255,255,.85));font-size:12px;line-height:1.45;text-align:left;white-space:normal;opacity:0;transform:translateY(3px);pointer-events:none;transition:opacity .14s ease,transform .14s ease}
 .tip.is-open{opacity:1;transform:none;pointer-events:auto}
 .tip::after{content:"";position:absolute;left:0;right:0;top:100%;height:10px}
 .tip-headline{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
 .tip-model{color:var(--fg-secondary,rgba(255,255,255,.55));font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .tip-model[hidden],.tip-states[hidden],.tip-lanes[hidden]{display:none}
 .tip-states,.tip-lanes{display:flex;flex-direction:column;gap:2px;margin-top:3px;padding-top:5px;border-top:1px solid rgba(var(--fg-rgb,255,255,255),.1);color:var(--fg-secondary,rgba(255,255,255,.55));font-size:11.5px}
 .tip-state,.tip-lane{font-variant-numeric:tabular-nums}
 .tip-state.is-compacting{color:rgb(var(--warn-rgb,255,180,96))}
 @media(prefers-reduced-motion:reduce){.icon,.arc,.tip{transition:none}}`;

class ContextRingElement extends IconButton {
 constructor() {
  super(RING, {}, CSS);
  this.arc = this.shadowRoot.querySelector('.arc');
  this.tip = document.createElement('div');
  this.tip.className = 'tip';
  this.tip.id = 'context-ring-tip';
  this.tip.setAttribute('role', 'tooltip');
  this.tipEls = {};
  for (const [cls, key] of [['tip-headline', 'headline'], ['tip-model', 'model'], ['tip-states', 'states'], ['tip-lanes', 'lanes']]) {
   const el = document.createElement('div');
   el.className = cls;
   this.tip.append(el);
   this.tipEls[key] = el;
  }
  this.shadowRoot.append(this.tip);
  this.open = false;
  this.pinned = false;
  this.hovering = false;
  this.signature = '';
  this.button.setAttribute('aria-describedby', this.tip.id);
  // Hover and keyboard focus only peek the readout; a click or tap holds it open until the next press, Escape or a
  // press elsewhere.
  this.addEventListener('pointerenter', e => {
   if (e.pointerType === 'touch') return;
   this.hovering = true;
   this.show(true);
  });
  this.addEventListener('pointerleave', () => {
   this.hovering = false;
   if (!this.pinned && !this.button.matches(':focus-visible')) this.show(false);
  });
  this.button.addEventListener('focus', () => this.show(true));
  this.button.addEventListener('blur', () => {
   this.pinned = false;
   this.show(false);
  });
 }
 connectedCallback() {
  super.connectedCallback();
  if (this.docs) return;
  this.docs = true;
  this.onDown = e => {
   if (!this.open || !this.pinned) return;
   if ((e.composedPath?.() || []).includes(this)) return;
   this.pinned = false;
   this.show(false);
  };
  this.onKey = e => {
   if (e.key !== 'Escape' || !this.open) return;
   this.pinned = false;
   this.show(false);
  };
  document.addEventListener('pointerdown', this.onDown, true);
  document.addEventListener('keydown', this.onKey);
 }
 disconnectedCallback() {
  super.disconnectedCallback();
  if (!this.docs) return;
  this.docs = false;
  document.removeEventListener('pointerdown', this.onDown, true);
  document.removeEventListener('keydown', this.onKey);
 }
 defaultLabel() { return window.I18n?.t ? window.I18n.t('stats.context') : 'Context'; }
 sync(info) {
  this.button.setAttribute('aria-describedby', this.tip.id);
  if (!arguments.length) return;
  this.setInfo(info);
 }
 activate() {
  this.pinned = !this.pinned;
  this.show(this.pinned);
 }
 show(open) {
  if (this.open === open) return;
  this.open = open;
  this.tip.classList.toggle('is-open', open);
 }
 setInfo(info) {
  const I = window.I18n || {};
  const view = info ? summary(info, I.t || (key => key), I.lang || 'en') : null;
  if (!view) {
   this.hidden = true;
   this.pinned = false;
   this.show(false);
   this.signature = '';
   return;
  }
  this.hidden = false;
  const sig = JSON.stringify([view.used, view.window, view.limit, view.fill, view.model, view.economyOn, view.compacting, view.lanes]);
  if (sig === this.signature) return;
  this.signature = sig;
  this.dataset.tone = view.tone;
  this.style.setProperty('--p', view.fill.toFixed(4));
  this.arc.style.strokeDashoffset = String(100 - view.fill * 100);
  this.arc.style.opacity = view.fill > 0 ? '' : '0';
  this.button.setAttribute('aria-label', view.aria);
  this.button.setAttribute('title', view.tooltip);
  this.tipEls.headline.textContent = view.headline;
  this.tipEls.model.textContent = view.model;
  this.tipEls.model.hidden = !view.model;
  this.tipEls.states.replaceChildren(...view.states.map((text, k) => {
   const el = document.createElement('div');
   el.className = 'tip-state' + (view.compacting && k === 0 ? ' is-compacting' : '');
   el.textContent = text;
   return el;
  }));
  this.tipEls.states.hidden = !view.states.length;
  this.tipEls.lanes.replaceChildren(...view.lanes.map(text => {
   const el = document.createElement('div');
   el.className = 'tip-lane';
   el.textContent = text;
   return el;
  }));
  this.tipEls.lanes.hidden = !view.lanes.length;
 }
}
if (!customElements.get('context-ring')) customElements.define('context-ring', ContextRingElement);
})();
