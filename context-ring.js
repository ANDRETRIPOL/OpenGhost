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
 const label = t('stats.context'), ofText = t('stats.of', { n: total }), fillText = t('stats.fill', { n });
 const headline = `${label} · ${used} ${ofText} · ${fillText}`;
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
  label,
  usedText: used,
  ofText,
  fillText,
  headline,
  tooltip,
  aria,
  states,
  lanes,
 };
}

window.ContextRing = { clamp, percent, tone, compact, exact, normalize, summary, thresholds: { warn: WARN, critical: CRITICAL } };

if (typeof HTMLElement !== 'function' || typeof customElements === 'undefined' || typeof IconButton !== 'function') return;

// A real spring sampled into a linear() easing, as the dock uses: how long one swing takes and how much it bounces.
function spring(response, bounce = 0) {
 const zeta = 1 - bounce, w = 2 * Math.PI / response, d = w * Math.sqrt(Math.max(0, 1 - zeta * zeta));
 const at = t => d ? 1 - Math.exp(-zeta * w * t) * (Math.cos(d * t) + zeta * w / d * Math.sin(d * t)) : 1 - Math.exp(-w * t) * (1 + w * t);
 const envelope = t => d ? Math.exp(-zeta * w * t) * Math.hypot(1, zeta * w / d) : Math.exp(-w * t) * (1 + w * t);
 let settle = 0.05;
 while (envelope(settle) > 0.002) settle += 0.01;
 const steps = 64;
 const points = Array.from({ length: steps + 1 }, (_, i) => i === steps ? 1 : +at(settle * i / steps).toFixed(4));
 return { easing: `linear(${points.join(', ')})`, duration: Math.round(settle * 1000) };
}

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
 .tip{position:absolute;left:-4px;bottom:calc(100% + 8px);z-index:30;display:flex;flex-direction:column;width:max-content;min-width:216px;max-width:min(288px,calc(100vw - 28px));padding:11px 13px 10px;border-radius:14px;background:var(--tip-bg,rgba(36,36,38,.82));box-shadow:inset 0 0 0 1px rgba(var(--fg-rgb,255,255,255),.09),inset 0 1px 0 rgba(255,255,255,.07),0 18px 40px rgba(0,0,0,calc(0.42 * var(--shadow,1)));-webkit-backdrop-filter:blur(24px) saturate(1.7);backdrop-filter:blur(24px) saturate(1.7);color:var(--fg-primary,rgba(255,255,255,.85));font-size:12px;line-height:1.45;text-align:left;white-space:normal;opacity:0;pointer-events:none;--tip-tone:var(--composer-accent-rgb,250,250,250)}
 .tip.is-open{opacity:1;pointer-events:auto}
 .tip::after{content:"";position:absolute;left:0;right:0;top:100%;height:10px}
 :host([data-tone="warn"]) .tip{--tip-tone:var(--warn-rgb,255,180,96)}
 :host([data-tone="critical"]) .tip{--tip-tone:var(--danger-rgb,255,115,105)}
 .tip-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
 .tip-label{flex:none;color:var(--fg-secondary,rgba(255,255,255,.55));font-size:11.5px;font-weight:600;letter-spacing:.01em}
 .tip-model{min-width:0;max-width:168px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fg-secondary,rgba(255,255,255,.55));font-size:11.5px;text-align:right}
 .tip-amount{display:flex;align-items:baseline;gap:5px;margin-top:1px;font-variant-numeric:tabular-nums}
 .tip-used{color:var(--fg-primary,rgba(255,255,255,.85));font-size:20px;font-weight:650;letter-spacing:-.02em;line-height:1.25}
 .tip-of{color:var(--fg-secondary,rgba(255,255,255,.55));font-size:12.5px}
 .tip-meter{position:relative;height:4px;margin-top:7px;overflow:hidden;border-radius:2px;background:rgba(var(--fg-rgb,255,255,255),.1)}
 .tip-meter i{display:block;height:100%;border-radius:inherit;background:rgb(var(--tip-tone));transform-origin:left center;transform:scaleX(var(--p,0))}
 .tip-fill{margin-top:5px;color:var(--fg-secondary,rgba(255,255,255,.55));font-size:11px;font-variant-numeric:tabular-nums}
 :host([data-tone="warn"]) .tip-fill{color:rgb(var(--warn-rgb,255,180,96))}
 :host([data-tone="critical"]) .tip-fill{color:rgb(var(--danger-rgb,255,115,105))}
 .tip-model[hidden],.tip-states[hidden],.tip-lanes[hidden]{display:none}
 .tip-states,.tip-lanes{display:flex;flex-direction:column;gap:2px;margin-top:7px;padding-top:7px;border-top:1px solid rgba(var(--fg-rgb,255,255,255),.09);color:var(--fg-secondary,rgba(255,255,255,.55));font-size:11.5px}
 .tip-state,.tip-lane{font-variant-numeric:tabular-nums}
 .tip-state.is-compacting{color:rgb(var(--warn-rgb,255,180,96))}
 @media(prefers-reduced-motion:reduce){.icon,.arc{transition:none}}`;

class ContextRingElement extends IconButton {
 constructor() {
  super(RING, {}, CSS);
  this.arc = this.shadowRoot.querySelector('.arc');
  this.tip = document.createElement('div');
  this.tip.className = 'tip';
  this.tip.id = 'context-ring-tip';
  this.tip.setAttribute('role', 'tooltip');
  this.tip.innerHTML = `
   <div class="tip-head tip-line"><span class="tip-label"></span><span class="tip-model"></span></div>
   <div class="tip-amount tip-line"><b class="tip-used"></b><span class="tip-of"></span></div>
   <div class="tip-meter" aria-hidden="true"><i></i></div>
   <div class="tip-fill tip-line"></div>
   <div class="tip-states tip-line"></div>
   <div class="tip-lanes tip-line"></div>`;
  const find = selector => this.tip.querySelector(selector);
  this.tipEls = {
   label: find('.tip-label'), model: find('.tip-model'), used: find('.tip-used'), of: find('.tip-of'),
   fill: find('.tip-fill'), meterFill: find('.tip-meter i'), states: find('.tip-states'), lanes: find('.tip-lanes'),
  };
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
 // The readout unfolds out of the ring the way the app's docks grow from their button: the card springs up from the
 // ring's middle, then its lines rise out of blur one after another and the meter fills. Closing is a quick settle back.
 show(open) {
  if (this.open === open) return;
  this.open = open;
  const tip = this.tip, reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  tip.getAnimations?.({ subtree: true }).forEach(animation => animation.cancel());
  if (open) {
   tip.classList.add('is-open');
   if (reduced) return;
   const box = tip.getBoundingClientRect(), button = this.button.getBoundingClientRect();
   if (!box.width || !box.height) return;
   const grow = spring(0.56, 0.1);
   tip.style.transformOrigin = `${(button.left + button.width / 2 - box.left).toFixed(1)}px ${(button.top + button.height / 2 - box.top).toFixed(1)}px`;
   tip.animate([
    { opacity: 0, transform: 'translateY(8px) scale(0.72)', filter: 'blur(6px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: grow.duration, easing: grow.easing, fill: 'backwards' });
   [...tip.querySelectorAll('.tip-line')].filter(el => !el.hidden).forEach((el, k) => el.animate([
    { opacity: 0, transform: 'translateY(6px)', filter: 'blur(4px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 360, delay: 90 + k * 45, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }));
   const p = Math.min(1, Math.max(0, Number(this.style.getPropertyValue('--p')) || 0));
   this.tipEls.meterFill.animate([{ transform: 'scaleX(0)' }, { transform: `scaleX(${p})` }],
    { duration: 540, delay: 110, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
   return;
  }
  if (reduced) {
   tip.classList.remove('is-open');
   tip.style.transformOrigin = '';
   return;
  }
  const leave = tip.animate([
   { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   { opacity: 0, transform: 'translateY(5px) scale(0.96)', filter: 'blur(3px)' },
  ], { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
  tip.classList.remove('is-open');
  leave.finished.then(() => {
   if (this.open) return;
   leave.cancel();
   tip.style.transformOrigin = '';
  }, () => {});
 }
 setInfo(info) {
  const I = window.I18n || {}, lang = I.lang || 'en';
  const view = info ? summary(info, I.t || (key => key), lang) : null;
  if (!view) {
   this.hidden = true;
   this.pinned = false;
   this.show(false);
   this.signature = '';
   return;
  }
  this.hidden = false;
  const sig = JSON.stringify([lang, view.used, view.window, view.limit, view.fill, view.model, view.economyOn, view.compacting, view.lanes]);
  if (sig === this.signature) return;
  this.signature = sig;
  this.dataset.tone = view.tone;
  this.style.setProperty('--p', view.fill.toFixed(4));
  this.arc.style.strokeDashoffset = String(100 - view.fill * 100);
  this.arc.style.opacity = view.fill > 0 ? '' : '0';
  this.button.setAttribute('aria-label', view.aria);
  this.button.removeAttribute('title');
  this.tipEls.label.textContent = view.label;
  this.tipEls.model.textContent = view.model;
  this.tipEls.model.hidden = !view.model;
  this.tipEls.used.textContent = view.usedText;
  this.tipEls.of.textContent = view.ofText;
  this.tipEls.fill.textContent = view.fillText;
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
