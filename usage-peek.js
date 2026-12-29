(() => {
'use strict';

// Usage at a glance. The button at the foot of the sidebar shows the numbers of the service the chat on screen works with
// (usage-button.js, given them here) and calls a small panel that stands right over it, inside the sidebar: a pane of glass made after the glass of a folder opened on an iPhone (its measures are in styles.css),
// clear enough for what is behind the window to colour it. It comes and goes as the search and the settings do.
//
// The glass has no blur of its own. The window is clear under the sidebar, and a blur laid over a clear window lays the
// window's own tint on a second time, so the glass went dull and let little through. What is behind the app is blurred
// by the system already; all the page draws under the pane is the list of chats, and that steps back instead: it fades
// out as it nears the pane and is out of sight under it for as long as the pane is there.
//
// It is the quick look: today's tokens with the week's days beside them, then each service with its mark and what matters
// most about it: the ChatGPT plan and its limits, OpenCode Go's own limits, each on a small gauge, the balance on a
// DeepSeek account, what an OpenRouter key has left or has spent, and today's tokens where an account tells nothing.
// The rest is on the whole page, which the line at the foot opens.
//
// What the providers say takes a moment to come, so nothing here waits on it. The panel opens with what they said last
// (kept on this computer), every row already in its place; where nothing is known yet, quiet bars hold the place of the
// words. The answer is then written into the same rows: the words come up, the gauges run to their marks, and a row
// there was no room for opens its own. Pointing at the button asks ahead of the press.
// The services as they stand here. The first four have accounts that tell something: a plan and limits, a balance, what a
// key has left. The others show the tokens counted in the app, and only once there are any.
const TELLS = ['chatgpt', 'opencode-go', 'deepseek', 'openrouter'];
const ORDER = [...TELLS, 'anthropic', 'openai', 'grok', 'xai', 'opencode', 'copilot', 'local'];
// The colour of each, the same as on the page of usage in the settings.
const TONES = window.UsageTones || {};
const DAYS = 7;
// Beside the chat's own service the button shows this many others.
const OTHERS = 3;
// The accounts are asked after an answer has come, not at every one, and now and then while the window is looked at.
const AFTER = 4000, SELDOM = 45000, EVERY = 300000;
const PLANS = {
 free: 'Free', go: 'Go', plus: 'Plus', prolite: 'Pro 5x', pro: 'Pro 20x', team: 'Team', business: 'Business',
 self_serve_business_usage_based: 'Business', enterprise: 'Enterprise', enterprise_cbp_usage_based: 'Enterprise', edu: 'Edu',
};
const KEEP = 'openghost.usage.peek';
// The providers are asked again every minute while the panel is open, and not twice within a few seconds.
const REFRESH = 60000;
const FRESH = 15000;
const HOUR = 3600, DAY = 86400;
// OpenCode Go's usage endpoint names its meters: rolling (5 hours), weekly and monthly (a billing cycle).
const GO_WINDOWS = [['rolling', 5 * HOUR], ['weekly', 7 * DAY], ['monthly', 30 * DAY]];
// No more limits than this are listed here; the page in the settings has them all. While the first answer is on its
// way, this many rows hold the limits' place.
const LIMITS = 4;
const WAITING = 2;
// The panel is as wide as the row it stands over, within these, so the two read as one; over the row of a very wide
// sidebar its few words would stand far apart. It keeps this far from the window's edges and above the row, and
// what it holds keeps in from its sides by a share of its width.
const WIDTH = 220, WIDEST = 320;
const PAD = { share: 0.065, least: 16, most: 20 };
const EDGE = 8;
const LIFT = 6;
// It grows out of its button: the pane lies on the button at first, no larger than it, and rises to its place while its
// top runs up. The marks of the services leave the button and fly each to its own row, by an arc; the rows come up from
// the lowest, the numbers run to what they are, the gauges to their marks, and the days of the week rise last, one after
// another. It goes back into the button by the same way, quicker. Only transforms, opacity and the pane's outline move.
// The pace is of a spring that comes to rest without going past its place: past it and back, the last frames twitched.
const spring = pull => {
 const at = t => 1 - (1 + pull * t) * Math.exp(-pull * t);
 return `linear(${Array.from({ length: 41 }, (_, k) => (at(k / 40) / at(1)).toFixed(4)).join(', ')})`;
};
const OPEN = { duration: 720, easing: spring(9) };
const CLOSE = { duration: 230, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' };
const FADE = { duration: 133, easing: 'ease-out' };
const ROW = { duration: 460, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)', fill: 'backwards', first: 50, step: 36 };
const FLIGHT = { duration: 560, step: 46, x: 'cubic-bezier(0.3, 0, 0.15, 1)', y: 'cubic-bezier(0.5, -0.12, 0.2, 1)' };
const ROLL = 760;
// The days come up from under their line whole: drawn taller frame by frame, their parts jumped from pixel to pixel.
const DAY_UP = { duration: 640, easing: 'cubic-bezier(0.16, 0.84, 0.3, 1)', fill: 'backwards', first: 230, step: 46 };
// The outline cuts the pane's shade off, so the shade comes once the pane is in its place.
const SHADE = { duration: 320, easing: 'ease-out' };
// A moment after the pane sets out the gauges run to their marks; all of it has come to rest by the end of the entrance.
const FILL = 130, ENTRANCE = 1500;
// A row that comes or goes after the panel is open makes or gives up its own room.
const ROOM = { duration: 460, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' };
const WORDS = { duration: 380, easing: 'ease-out' };
// A limit's gauge: the dial of the button's own, three quarters of a circle, drawn as far as the limit is used.
const DIAL = 'M7.34 20.66A9 9 0 1 1 20.66 20.66';
const GAUGE = `<svg class="peek-gauge" viewBox="0 0 28 28" fill="none" aria-hidden="true"><path class="peek-gauge-track" d="${DIAL}" pathLength="1"/><path class="peek-gauge-mark" d="${DIAL}" pathLength="1"/></svg>`;
const CROSS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
const CHEVRON = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const money = (value, currency) => new Intl.NumberFormat(I18n.lang, { style: 'currency', currency }).format(value);
const compact = n => new Intl.NumberFormat(I18n.lang, { notation: 'compact', maximumFractionDigits: n < 1000 ? 0 : n < 1e5 || n >= 1e6 && n < 1e8 ? 1 : 0 }).format(n);
const isCustom = provider => !!window.Providers?.isCustom?.(provider);
const nameOf = provider => isCustom(provider) ? Providers.customName(provider) : I18n.t(`usage.name.${provider}`);
const toneOf = provider => TONES[provider] || TONES.custom || 'neutral';
const GLOBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3.5 12h17M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3Z"/></svg>';
const SCREEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="12.5" rx="2.5"/><path d="M9 20.5h6"/></svg>';
const MARKS = { chatgpt: 'openai', grok: 'xai', 'opencode-go': 'opencode' };
const logoOf = provider => window.ProviderMarks?.[MARKS[provider] || provider] || (provider === 'local' ? SCREEN : GLOBE);
// How long is left, in the shortest words of the app's language: "2 h 14 min", "3 d".
function leftText(at) {
 const minutes = Math.max(1, Math.round((at - Date.now()) / 60000));
 const time = minutes < 60 ? { minutes } : minutes < 24 * 60 ? { hours: Math.floor(minutes / 60), ...(minutes % 60 ? { minutes: minutes % 60 } : {}) } : { days: Math.round(minutes / 1440) };
 return new Intl.DurationFormat(I18n.lang, { style: 'narrow' }).format(time).replace(/, /g, ' ');
}
const element = (tag, className, html = '') => Object.assign(document.createElement(tag), { className, innerHTML: html });

// A limit's window named by how long it runs: 5 hours, week, month.
function windowName(seconds) {
 if (seconds >= 27 * DAY && seconds <= 32 * DAY) return I18n.t('usage.window.month');
 if (seconds === 7 * DAY) return I18n.t('usage.window.week');
 if (seconds === DAY) return I18n.t('usage.window.day');
 if (seconds > DAY && seconds % DAY === 0) return I18n.t('usage.window.days', { n: seconds / DAY });
 if (seconds >= HOUR && seconds % HOUR === 0) return I18n.t('usage.window.hours', { n: seconds / HOUR });
 return I18n.t('usage.window.minutes', { n: Math.max(1, Math.round(seconds / 60)) });
}

// When a limit starts over: in minutes or hours while it is close, then the day and the time.
function resetText(at) {
 if (!at) return '';
 const left = at - Date.now();
 if (left < 60000) return I18n.t('usage.reset.soon');
 const minutes = Math.round(left / 60000);
 if (minutes < 60) return I18n.t('usage.reset.minutes', { m: minutes });
 if (minutes < 24 * 60) return I18n.t('usage.reset.hours', { h: Math.floor(minutes / 60), m: minutes % 60 });
 const near = left < 6 * DAY * 1000;
 const when = new Intl.DateTimeFormat(I18n.lang, near ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(at);
 return I18n.t('usage.reset.at', { when });
}

// OpenCode Go's usage as its usage endpoint gives it: rolling (5 hours), weekly and monthly, each with how much of
// it is used, as a share of 100, and when it starts over, an ISO instant. A status other than ok or rate-limited, or
// a share that is no number, is no answer at all.
function parseGoUsage(body) {
 const usage = body?.usage;
 if (!usage || typeof usage !== 'object') return null;
 const windows = [];
 for (const [key, seconds] of GO_WINDOWS) {
  const raw = usage[key];
  if (!raw || typeof raw !== 'object' || !['ok', 'rate-limited'].includes(raw.status)) return null;
  if (typeof raw.percent !== 'number' || !Number.isFinite(raw.percent)) return null;
  const resets = Date.parse(raw.resetsAt);
  windows.push({ seconds, used: raw.status === 'rate-limited' ? 100 : Math.max(0, Math.min(100, raw.percent)), resets: Number.isFinite(resets) ? resets : 0 });
 }
 return { windows };
}

// What was read from the providers the last time, on this computer or in this sitting: 'asking' while they are asked,
// 'failed' once an answer did not come.
function kept() {
 let saved = {};
 try { saved = JSON.parse(localStorage.getItem(KEEP)) || {}; } catch {}
 const part = data => ({ data: data || null, asking: false, failed: false });
 return { limits: part(saved.limits), grok: part(saved.grok), go: part(saved.go), balance: part(Array.isArray(saved.balance) ? saved.balance : null), credits: part(saved.credits) };
}

class UsagePeek {
 constructor({ button, settings }) {
  Object.assign(this, { button, settings }, kept());
  this.state = 'closed';
  this.leaving = null;
  this.timer = 0;
  this.asked = 0;
  const t = key => escapeHtml(I18n.t(key));
  const root = this.root = element('div', 'usage-peek glass-lens');
  root.setAttribute('popover', 'manual');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', I18n.t('settings.usage'));
  root.innerHTML = `
   <header class="peek-top">
    <span class="peek-title" aria-hidden="true">${t('settings.usage')}</span>
    <button type="button" class="peek-close" aria-label="${t('usage.peek.close')}">${CROSS}</button>
   </header>
   <div class="peek-body">
    <div class="peek-day"><span class="peek-day-say"><b></b><span>${t('usage.today')}</span></span><span class="peek-week" aria-hidden="true"></span></div>
    <div class="peek-list"></div>
    <p class="peek-note is-alone" hidden>${t('usage.peek.empty')}</p>
    <div class="peek-foot"><button type="button" class="peek-all"><span>${t('usage.peek.all')}</span>${CHEVRON}</button></div>
   </div>`;
  document.body.append(root);
  const $ = selector => root.querySelector(selector);
  this.cross = $('.peek-close');
  this.list = $('.peek-list');
  this.day = $('.peek-day');
  this.hint = $('.peek-note.is-alone');
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');

  button.addEventListener('usage-open', event => this.toggle(!!event.detail?.keyboard));
  // The pointer over the button is a press about to come: the providers are asked now, and their answer is there sooner.
  // The rows are made then as well, so the pane has only to move.
  button.addEventListener('pointerenter', () => { this.refresh(); if (this.state === 'closed') this.paint(true); });
  this.cross.addEventListener('click', event => this.close({ focusButton: event.detail === 0 }));
  $('.peek-all').addEventListener('click', () => {
   this.close({ instant: true });
   settings.open();
   settings.page('usage');
  });
  document.addEventListener('keydown', event => {
   if (event.key !== 'Escape' || event.defaultPrevented || this.state !== 'open') return;
   event.preventDefault();
   this.close({ focusButton: true });
  });
  root.addEventListener('focusout', event => {
   if (this.state === 'open' && event.relatedTarget instanceof Node && !root.contains(event.relatedTarget) && !button.contains(event.relatedTarget)) this.close();
  });
  // A press anywhere else puts the panel away.
  document.addEventListener('pointerdown', event => {
   if (this.state !== 'open') return;
   const path = event.composedPath();
   if (!path.includes(root) && !path.includes(button)) this.close();
  }, true);
  window.addEventListener('resize', () => this.close({ instant: true }));
  // A row that comes after the pane is open makes it taller: the list steps back as far as the pane now reaches.
  new ResizeObserver(() => { if (this.state === 'open') this.cut(); }).observe(root);

  // The button keeps up by itself: with every answer counted, with the chat on screen (follow), and with the clock.
  this.provider = '';
  let wait = 0;
  Usage.onChange(() => {
   this.sum();
   this.repaint();
   clearTimeout(wait);
   wait = setTimeout(() => { if (Date.now() - this.asked > SELDOM) this.refresh(true); }, AFTER);
  });
  Usage.ready.then(() => this.sum());
  setTimeout(() => this.refresh(), AFTER);
  setInterval(() => {
   if (document.hidden) return;
   if (Date.now() - this.asked > EVERY) this.refresh(true);
   this.sum();
  }, REFRESH);
  this.sum();
 }

 // The chat on screen works with this service: its numbers are the ones on the button.
 follow(provider) {
  if (provider) this.provider = provider;
  this.sum();
 }

 // The services worth a place: connected, and with something to tell.
 services() {
  const week = Usage.totals(DAYS), own = [...ORDER, ...(this.settings.customProviders || [])];
  for (const provider of Object.keys(week)) if (!own.includes(provider) && isCustom(provider)) own.push(provider);
  return own.filter(provider => this.connected(provider) && (TELLS.includes(provider) || (provider === 'grok' && this.grok.data) || week[provider]?.tokens));
 }

 // The limit that will run out first, of those that have not started over since they were read.
 nearest(provider) {
  const windows = (provider === 'chatgpt' ? this.limits : provider === 'grok' ? this.grok : provider === 'opencode-go' ? this.go : null)?.data?.windows || [];
  return windows.filter(span => !span.resets || span.resets > Date.now()).sort((a, b) => b.used - a.used || a.seconds - b.seconds)[0] || null;
 }

 // One service in the fewest words: how much of its limit is used and when it starts over, or its money, or its tokens.
 glance(provider) {
  const base = { provider, logo: logoOf(provider), tone: toneOf(provider), used: null }, name = nameOf(provider), span = this.nearest(provider);
  if (span) {
   const used = Math.round(span.used), about = span.resets ? leftText(span.resets) : windowName(span.seconds);
   return { ...base, used: span.used, value: `${used}%`, about, label: `${name}: ${windowName(span.seconds)}, ${used}%. ${resetText(span.resets)}`.trim() };
  }
  const fact = ['deepseek', 'openrouter'].includes(provider) ? this.fact(provider, true) : {};
  if (fact.value && fact.value !== '—' && fact.label) return { ...base, value: fact.value, about: fact.label, label: `${name}: ${fact.label} ${fact.value}` };
  const tokens = Usage.totals(1)[provider]?.tokens || 0, today = I18n.t('usage.today');
  return { ...base, value: compact(tokens), about: today, label: `${name}: ${today.toLowerCase()} ${I18n.t('usage.tokens', { n: compact(tokens) })}` };
 }

 // What the button says. Written only when something in it is new.
 sum() {
  const services = this.services(), first = services.includes(this.provider) || (this.provider && this.connected(this.provider)) ? this.provider : services[0];
  const plain = { provider: '', logo: '', used: null, value: I18n.t('settings.usage'), about: '', label: I18n.t('settings.usage'), others: [] };
  const state = first ? { ...this.glance(first), others: services.filter(provider => provider !== first).slice(0, OTHERS).map(provider => { const { logo, tone, used } = this.glance(provider); return { provider, logo, tone, used }; }) } : plain;
  const key = JSON.stringify([state.provider, state.used, state.value, state.about, state.label, state.others.map(({ provider, used }) => [provider, used])]);
  if (key === this.said) return;
  this.said = key;
  this.button.show(state);
 }

 toggle(keyboard = false) {
  if (this.state === 'open') this.close({ focusButton: keyboard });
  else this.open();
 }

 open() {
  if (this.state === 'closing') this.finish();
  if (this.state === 'open') return;
  this.state = 'open';
  // Over a living wallpaper (sidebar-scene.js) the pane is of glass of the picture's own tone, as the sidebar is.
  if (document.documentElement.dataset.scene) this.root.dataset.theme = document.documentElement.dataset.tone || 'dark';
  else delete this.root.dataset.theme;
  // Asked first: what is not known yet is then drawn as on its way.
  this.refresh();
  const still = reducedMotion();
  this.paint(!still);
  this.root.showPopover();
  this.place();
  this.under(true);
  this.button.setAttribute('aria-expanded', 'true');
  this.button.setAttribute('active', '');
  this.cross.focus({ preventScroll: true });
  if (still) this.root.animate([{ opacity: 0 }, { opacity: 1 }], FADE);
  else this.enter();
  this.timer = setInterval(() => this.refresh(true), REFRESH);
 }

 // The pane as it lies on its button: how far down, and what of it is seen there.
 folded() {
  const pane = { bottom: innerHeight - parseFloat(this.root.style.bottom), left: parseFloat(this.root.style.left), width: this.root.offsetWidth, height: this.root.offsetHeight };
  const strip = this.button.getBoundingClientRect();
  const sides = [Math.max(0, pane.height - strip.height), Math.max(0, pane.left + pane.width - strip.right), 0, Math.max(0, strip.left - pane.left)];
  return { transform: `translateY(${Math.round(strip.bottom - pane.bottom)}px)`, clipPath: `inset(${sides.map(side => `${Math.round(side)}px`).join(' ')} round ${Math.round(strip.height / 2)}px)` };
 }

 enter() {
  const root = this.root, look = getComputedStyle(root), open = { transform: 'translateY(0)', clipPath: `inset(0px round ${look.borderTopLeftRadius})` }, shade = look.boxShadow;
  // Where the marks stand and where they are to land is read before anything moves.
  const marks = [...this.button.querySelectorAll('.usage-ring')].filter(ring => ring.offsetParent).map(ring => ({ ring, from: ring.querySelector('.usage-ring-logo svg'), to: this.list.querySelector(`[data-provider="${CSS.escape(ring.dataset.provider || '')}"] .peek-logo`) }))
   .filter(mark => mark.from && mark.to).map(mark => ({ ...mark, a: mark.from.getBoundingClientRect(), b: mark.to.getBoundingClientRect() })), edge = root.getBoundingClientRect();
  root.classList.add('is-entering');
  root.animate([this.folded(), open], OPEN);
  root.animate([{ boxShadow: shade.replace(/rgba?\([^)]*\)(?=[^,]*36px)/, 'rgba(0, 0, 0, 0)') }, { boxShadow: shade }], { ...SHADE, delay: OPEN.duration, fill: 'backwards' });
  root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
  const rows = [...this.list.querySelectorAll('.peek-provider')], rising = [root.querySelector('.peek-top'), this.day, ...rows, this.hint, root.querySelector('.peek-foot')].filter(el => el && !el.hidden).reverse();
  rising.forEach((el, k) => {
   el.style.setProperty('--wait', `${ROW.first + k * ROW.step}ms`);
   el.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { ...ROW, delay: ROW.first + k * ROW.step });
  });
  this.day.querySelectorAll('.peek-bar u').forEach((el, k) => el.animate([{ transform: 'translateY(102%)' }, { transform: 'none' }], { ...DAY_UP, delay: DAY_UP.first + k * DAY_UP.step }));
  // A mark whose row is out of the pane's sight, in a low window, does not set out.
  marks.filter(({ b }) => b.bottom < edge.bottom && b.top > edge.top).forEach((mark, k) => this.fly(mark, k * FLIGHT.step));
  this.entering = true;
  setTimeout(() => { this.repaint(); this.entering = false; }, FILL);
  clearTimeout(this.settled);
  this.settled = setTimeout(() => root.classList.remove('is-entering'), ENTRANCE);
 }

 // One mark on its way from the button to its row: a copy over everything, sideways and upwards each by its own pace, so
 // the way is an arc. The row's own waits for it; the button's grows back where it left.
 fly({ ring, from, to, a, b }, delay) {
  const x = element('span', 'usage-fly'), y = element('span', ''), timing = { duration: FLIGHT.duration, delay, fill: 'both' };
  x.setAttribute('popover', 'manual');
  y.append(from.cloneNode(true));
  x.append(y);
  Object.assign(x.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px`, color: getComputedStyle(to).color });
  document.body.append(x);
  x.showPopover();
  const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2;
  to.style.visibility = 'hidden';
  from.animate([{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: delay + 160, easing: 'cubic-bezier(0.34, 1.5, 0.64, 1)', fill: 'backwards' });
  x.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { ...timing, easing: FLIGHT.x });
  y.animate([{ transform: `translateY(${dy}px) scale(${(a.width / b.width).toFixed(3)})` }, { transform: `translateY(${(dy * 0.4).toFixed(1)}px) scale(1.35)`, offset: 0.5 }, { transform: 'none' }], { ...timing, easing: FLIGHT.y }).finished.then(done, done);
  (this.flying ||= new Set()).add(done);
  const flying = this.flying;
  function done() {
   if (!flying.delete(done)) return;
   to.style.visibility = '';
   x.remove();
  }
 }

 // A number runs to what it is while the panel comes in; at any other time it is simply written.
 count(el, to, say) {
  if (el.__to === to && el.__run) return;
  cancelAnimationFrame(el.__run);
  el.__run = 0;
  el.__to = to;
  if (!this.entering) { el.textContent = say(to); return; }
  const start = performance.now() + (parseFloat(getComputedStyle(el).getPropertyValue('--wait')) || 0) / 2;
  const step = now => {
   const t = Math.min(1, Math.max(0, (now - start) / ROLL));
   el.textContent = say(Math.round(to * (1 - (1 - t) ** 4)));
   el.__run = t < 1 && this.state === 'open' ? requestAnimationFrame(step) : 0;
   if (!el.__run) el.textContent = say(to);
  };
  el.__run = requestAnimationFrame(step);
 }

 // The list of chats under the pane steps back while the pane is there, and comes back as the pane goes.
 under(on) {
  const list = this.listed = document.querySelector('.chats');
  if (!list) return;
  if (!on) { list.classList.remove('is-under-peek'); return; }
  this.cut();
  list.classList.add('is-peeked');
  // A frame later, so that it fades out, not vanishes.
  requestAnimationFrame(() => { if (this.state === 'open') list.classList.add('is-under-peek'); });
 }

 // How far down the list is seen: to the pane's top, where the pane stands at rest (on its way in it is drawn a
 // little out of its place).
 cut() {
  const list = this.listed, root = this.root;
  if (list) list.style.setProperty('--peek-cut', `${Math.round(innerHeight - parseFloat(root.style.bottom) - root.offsetHeight - list.getBoundingClientRect().top)}px`);
 }

 // The panel stands in the sidebar over the row its button is in, from its left end, and never reaches above the list
 // of chats: what stands over the list has nothing to step back.
 place() {
  const row = this.button.parentElement.getBoundingClientRect(), style = this.root.style, above = document.querySelector('.chats')?.getBoundingClientRect().top || 0;
  const width = Math.round(Math.min(Math.max(WIDTH, Math.min(WIDEST, row.width)), innerWidth - 2 * EDGE));
  style.width = `${width}px`;
  style.setProperty('--peek-pad', `${Math.round(Math.max(PAD.least, Math.min(PAD.most, width * PAD.share)))}px`);
  style.left = `${Math.round(Math.max(EDGE, Math.min(row.left, innerWidth - width - EDGE)))}px`;
  style.bottom = `${Math.round(innerHeight - row.top + LIFT)}px`;
  style.setProperty('--peek-room', `${Math.round(row.top - LIFT - Math.max(EDGE, above))}px`);
 }

 connected(provider) {
  return provider === 'chatgpt' ? !!this.settings.account.connected : this.settings.connected(provider);
 }

 // Asks the providers, unless they were asked a moment ago.
 refresh(again = false) {
  const now = Date.now();
  if (!again && now - this.asked < FRESH) return;
  this.asked = now;
  this.ask('limits', this.settings.account.connected && window.openghost?.auth?.limits, async () => (await window.openghost.auth.limits())?.limits);
  // xAI may keep what is left of a Grok plan to itself: then the row tells of today's tokens, as any other does.
  this.ask('grok', this.settings.grok?.connected && window.openghost?.grok?.limits, async () => { const { limits } = await window.openghost.grok.limits() || {}; return limits?.windows?.length ? limits : null; });
  this.ask('go', this.settings.keys['opencode-go'], async () => parseGoUsage(await Providers.account('opencode-go', this.settings.keys['opencode-go'])));
  this.ask('balance', this.settings.keys.deepseek, async () => { const list = await DeepSeek.balance(this.settings.keys.deepseek); return list?.length ? list : null; });
  this.ask('credits', this.settings.keys.openrouter, () => Providers.account('openrouter', this.settings.keys.openrouter));
 }

 // One question to a provider. What it said before stays on screen while it is asked, and stays if no answer comes.
 async ask(name, can, read) {
  const part = this[name];
  if (!can || part.asking) return;
  part.asking = true;
  part.failed = false;
  const data = await read().catch(() => null);
  part.asking = false;
  part.failed = !data;
  if (data) part.data = data;
  try { localStorage.setItem(KEEP, JSON.stringify({ limits: this.limits.data, grok: this.grok.data, go: this.go.data, balance: this.balance.data, credits: this.credits.data })); } catch {}
  this.sum();
  this.repaint();
 }

 repaint() {
  if (this.state === 'open') this.paint();
 }

 // What stands at the right of a provider's name: a quiet word and a value. `waiting`: its account is being asked for
 // the first time; a dash, when it told nothing.
 fact(provider, on) {
  const plain = { label: '', value: '—' };
  if (!on) return { label: I18n.t('usage.off'), value: '' };
  if (provider === 'chatgpt') {
   const plan = this.limits.data?.plan;
   if (plan) return { label: '', value: PLANS[plan] || plan.charAt(0).toUpperCase() + plan.slice(1) };
   return this.limits.asking ? { waiting: true } : plain;
  }
  if (provider === 'grok' && this.grok.data) return { label: '', value: this.grok.data.plan || '' };
  if (provider === 'deepseek') {
   if (this.balance.data) return { label: I18n.t('usage.balance'), value: this.balance.data.map(item => money(item.total, item.currency)).join(' · ') };
   return this.balance.asking ? { waiting: true } : plain;
  }
  if (provider === 'openrouter') {
   const { free = false, left = null, spent = null } = this.credits.data || {};
   if (free) return { label: '', value: I18n.t('usage.freeTier') };
   if (left !== null) return { label: I18n.t('usage.peek.left'), value: money(left, 'USD') };
   if (spent) return { label: I18n.t('usage.spent'), value: money(spent, 'USD') };
   return this.credits.asking && !this.credits.data ? { waiting: true } : plain;
  }
  if (provider === 'opencode-go') return { label: '', value: '' };
  return { label: I18n.t('usage.today'), value: compact(Usage.totals(1)[provider]?.tokens || 0) };
 }

 // Everything the panel says, written into the rows that are there. `opening`: the panel is about to come in; nothing
 // moves yet, and the gauges start empty.
 paint(opening = false) {
  // Every service with something to tell has its row from the start: no answer of an account adds or takes one.
  const providers = this.services();
  this.paintDay(opening);
  const have = new Map([...this.list.children].map(el => [el.dataset.provider, el]));
  providers.forEach((provider, k) => {
   const section = have.get(provider) || this.section(provider);
   have.delete(provider);
   if (this.list.children[k] !== section) this.list.insertBefore(section, this.list.children[k] || null);
   this.paintProvider(section, provider, opening);
  });
  for (const gone of have.values()) gone.remove();
  this.hint.hidden = providers.length > 0;
 }

 // Today's tokens, and the last seven days as columns, each split between the services in their colours.
 paintDay(opening) {
  const days = Usage.daily(DAYS), sums = days.map(day => Object.values(day.providers).reduce((sum, n) => sum + n, 0)), most = Math.max(...sums), box = this.day.querySelector('.peek-week');
  this.day.hidden = !most;
  if (!most) return;
  this.count(this.day.querySelector('b'), opening ? 0 : sums.at(-1), compact);
  const names = new Intl.DateTimeFormat(I18n.lang, { weekday: 'narrow' });
  days.forEach((day, k) => {
   const [y, m, d] = day.day.split('-').map(Number), el = box.children[k] || box.appendChild(element('span', 'peek-bar', '<span><u></u></span><em></em>'));
   el.classList.toggle('is-today', k === days.length - 1);
   el.classList.toggle('is-none', !sums[k]);
   el.style.setProperty('--h', sums[k] ? Math.max(0.08, sums[k] / most) : 0);
   el.firstChild.firstChild.innerHTML = Object.entries(day.providers).sort((a, b) => b[1] - a[1]).map(([provider, n]) => `<i class="t-${toneOf(provider)}" style="flex-grow:${n}"></i>`).join('');
   el.lastChild.textContent = names.format(new Date(y, m - 1, d));
   el.title = I18n.t('usage.tokens', { n: compact(sums[k]) });
  });
 }

 section(provider) {
  const section = element('section', 'peek-provider', `
   <header class="peek-head">
    <span class="peek-logo" aria-hidden="true">${logoOf(provider)}</span>
    <span class="peek-name">${escapeHtml(nameOf(provider))}</span>
    <span class="peek-fact"><span class="peek-fact-label"></span><b class="peek-fact-value"></b></span>
   </header>
   ${['chatgpt', 'grok', 'opencode-go'].includes(provider) ? '<div class="peek-limits"><p class="peek-note" hidden></p></div>' : ''}`);
  section.dataset.provider = provider;
  section.classList.add(`t-${toneOf(provider)}`);
  return section;
 }

 paintProvider(section, provider, opening) {
  const on = this.connected(provider), fact = this.fact(provider, on), $ = selector => section.querySelector(selector);
  const box = $('.peek-fact'), label = $('.peek-fact-label'), value = $('.peek-fact-value'), was = box.classList.contains('is-waiting');
  section.classList.toggle('is-off', !on);
  box.classList.toggle('is-waiting', !!fact.waiting);
  label.textContent = fact.label || '';
  value.textContent = fact.value || '';
  // The words the bar was holding the place of come up out of it.
  if (was && !fact.waiting && !opening && !reducedMotion()) for (const el of [label, value]) el.animate([{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0px)' }], WORDS);
  const limits = $('.peek-limits');
  if (limits) this.paintLimits(limits, on, opening, provider);
 }

 // The ChatGPT limits, the plan's own first and then those some models have; under them a line for the credits, or for
 // what went wrong. While the first answer is on its way, quiet rows hold their place. A window that has started over
 // since it was read is unknown again until the answer comes. OpenCode Go's three meters are drawn the same way.
 paintLimits(box, on, opening, provider = 'chatgpt') {
  const go = provider === 'opencode-go', part = go ? this.go : provider === 'grok' ? this.grok : this.limits;
  const { data, asking, failed } = part, now = Date.now(), note = box.querySelector('.peek-note');
  let rows = [], words = '';
  if (!on) rows = [];
  else if (data) {
   rows = go
    ? data.windows.map(span => ({ span, name: windowName(span.seconds) }))
    : [
     ...data.windows.map(span => ({ span, name: windowName(span.seconds) })),
     ...(data.models || []).flatMap(model => model.windows.map(span => ({ span, name: `${model.name} · ${windowName(span.seconds)}` }))),
    ];
   rows = rows.slice(0, LIMITS).map(row => ({ ...row, waiting: asking && !!row.span.resets && row.span.resets <= now }));
   if (!go) words = data.credits ? (data.credits.unlimited ? I18n.t('usage.credits.unlimited') : I18n.t('usage.credits', { n: data.credits.balance })) : rows.length ? '' : I18n.t('usage.limits.none');
  } else if (provider === 'grok') rows = [];
  else if (asking) rows = Array.from({ length: WAITING }, () => ({ waiting: true }));
  else if (failed) words = I18n.t(go ? 'usage.opencode.error' : 'usage.limits.error');
  const have = [...box.querySelectorAll('.peek-limit:not(.is-leaving)')];
  rows.forEach((row, k) => {
   let el = have[k];
   if (!el) {
    el = element('div', 'peek-limit is-waiting', `${GAUGE}<span class="peek-limit-name"></span><span class="peek-limit-used"></span><span class="peek-limit-reset"></span>`);
    box.insertBefore(el, note);
    if (!opening) this.room(el, true);
   }
   this.paintLimit(el, row, opening);
  });
  for (const el of have.slice(rows.length)) {
   if (opening) el.remove();
   else { el.classList.add('is-leaving'); this.room(el, false).then(() => el.remove()); }
  }
  if (words) note.textContent = words;
  if (!!words === !note.hidden) return;
  if (words) { note.hidden = false; if (!opening) this.room(note, true); }
  else if (opening) note.hidden = true;
  else this.room(note, false).then(() => { note.hidden = true; });
 }

 paintLimit(el, { span, name, waiting }, opening) {
  const $ = selector => el.querySelector(selector);
  el.classList.toggle('is-waiting', !!waiting);
  if (waiting) {
   el.classList.remove('is-high', 'is-full');
   el.style.setProperty('--used', 0);
   return;
  }
  const used = Math.round(span.used), reset = resetText(span.resets);
  el.classList.toggle('is-full', used >= 100);
  el.classList.toggle('is-high', used >= 80 && used < 100);
  $('.peek-limit-name').textContent = name;
  $('.peek-limit-name').title = name;
  this.count($('.peek-limit-used'), opening ? 0 : used, n => `${n}%`);
  // Used up, the share itself says so: the line under it has room only for when it starts over.
  $('.peek-limit-reset').title = reset;
  $('.peek-limit-reset').textContent = reset || (used >= 100 ? I18n.t('usage.reached') : '');
  // The gauge runs to its mark from where it stands: from empty as the panel opens, from the old mark after that.
  el.style.setProperty('--used', opening ? 0 : Math.min(1, Math.max(0, span.used / 100)));
 }

 // A row's own room, opened or given up in one move.
 room(el, open) {
  if (reducedMotion() || this.state !== 'open') return Promise.resolve();
  const style = getComputedStyle(el), frames = [{ height: '0px', marginTop: '0px', opacity: 0 }, { height: `${el.offsetHeight}px`, marginTop: style.marginTop, opacity: 1 }];
  el.style.overflow = 'clip';
  const done = () => { el.style.overflow = ''; };
  return el.animate(open ? frames : frames.reverse(), { ...ROOM, fill: open ? 'none' : 'forwards' }).finished.then(done, done);
 }

 close({ instant = false, focusButton = false } = {}) {
  if (this.state !== 'open') return;
  this.state = 'closing';
  clearInterval(this.timer);
  this.button.setAttribute('aria-expanded', 'false');
  this.button.removeAttribute('active');
  this.under(false);
  if (instant || !this.root.matches(':popover-open')) { this.finish(focusButton); return; }
  this.root.classList.add('is-closing');
  for (const done of [...this.flying || []]) done();
  if (!reducedMotion()) {
   // Its words go first, so they never stand over the names of the chats that come back.
   for (const el of this.root.children) el.animate({ opacity: 0 }, { duration: 80, easing: 'ease-out', fill: 'forwards' });
   this.root.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], CLOSE);
  }
  const gone = this.leaving = this.root.animate(reducedMotion() ? { opacity: 0 } : [{ transform: 'translateY(0)', clipPath: `inset(0px round ${getComputedStyle(this.root).borderTopLeftRadius})` }, this.folded()], CLOSE);
  const done = () => { if (this.leaving === gone) this.finish(focusButton); };
  gone.finished.then(done, done);
 }

 finish(focusButton = false) {
  this.state = 'closed';
  this.leaving = null;
  clearInterval(this.timer);
  for (const done of [...this.flying || []]) done();
  clearTimeout(this.settled);
  this.root.classList.remove('is-entering');
  for (const animation of this.root.getAnimations({ subtree: true })) animation.cancel();
  this.button.removeAttribute('active');
  this.listed?.classList.remove('is-peeked', 'is-under-peek');
  if (this.root.matches(':popover-open')) this.root.hidePopover();
  this.root.classList.remove('is-closing');
  if (focusButton) this.button.focus({ preventScroll: true });
 }
}

UsagePeek.parseGoUsage = parseGoUsage;
window.UsagePeek = UsagePeek;
})();
