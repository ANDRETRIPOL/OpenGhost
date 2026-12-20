(() => {
'use strict';

const PARTITION = 'persist:browser';
const STORE = 'openghost.browser';
const SPLIT_STORE = 'openghost.browser.split';
const ACCOUNTS = 'openghost.browser.accounts';
const PANELS = new Set();
const LISTENERS = new Set();
const KEY_LINE = [];
let keyHolding = null;
const TABS_MAX = 12;
// How long a new tab may take to start its page; longer than the agent waits for any page to load.
const READY_WAIT = 45000;
// `hidden`: 1280px stage viewport + 2×6px .browser-stage margins (matches desktop SHOT.max for crisp 1:1 captures).
const WIDTH = { share: 0.44, min: 360, chat: 400, hidden: 1292 };
const HIDE_WIDE_FALLBACK = 660;

// Widest unclipped width the hidden browser panel can take inside the current window: always uses the full window
// up to `WIDTH.hidden` (1280px viewport), never overhangs the window edge (which Chromium clips in capturePage),
// and never shrinks narrower than the user's own visible panel width on ultrawide displays.
function hiddenWidth(viewportWidth, gap = 8, visibleWidth = 0) {
 const g = Number.isFinite(Number(gap)) ? Number(gap) : 8;
 const avail = Math.max(WIDTH.min, Math.round((Number(viewportWidth) || 0) - g * 2));
 const visible = Math.max(0, Math.round(Number(visibleWidth) || 0));
 return Math.min(avail, Math.max(visible, WIDTH.hidden));
}
// A page made for a wider screen than the panel is shown whole, zoomed out until its width fits, as far as `min`. A page
// wider by no more than `slack` (a scrollbar under an element of 100vw) is left as it is: zooming would not cure it.
const FIT = { min: 0.3, slack: 32, settle: 150, late: 1200, again: 700, resize: 250, tries: 6 };
// The agent's pointer: fades `idle` ms after its last move while the agent works, `rest` ms after the agent is done;
// a move longer than `long` px runs up to `past` px beyond and is brought back in `fix` ms; `bow`: the bend of its way.
const CURSOR = { idle: 15000, rest: 1400, long: 140, past: 12, fix: 120, bow: 0.07, press: 200 };
const TOAST_TIME = 4200;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
// The agent's steps that use the window's one keyboard: they type or press keys in a page, or click in one (a click puts
// the keyboard into the page, as any click would); and keys go wherever the keyboard is.
const KEYBOARD = new Set(['browser_click', 'browser_type', 'browser_press', 'browser_select', 'browser_upload']);
// Such a step waits for a pause of `quiet` ms in the user's typing in the app, but no longer than `most` ms.
const PAUSE = { quiet: 700, most: 12000 };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const bridge = window.openghost?.browser || null;
const tools = window.openghost?.tools || null;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const svg = body => `<svg viewBox="30 30 60 60" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
 back: svg('<path d="M65 42 47 60l18 18"/>'),
 forward: svg('<path d="m55 42 18 18-18 18"/>'),
 reload: svg('<path d="M77.5 51A19 19 0 1 0 79 60"/><path d="M79 38v13.5H65.5"/>'),
 stop: svg('<path d="M46 46l28 28M74 46 46 74"/>'),
 plus: svg('<path d="M60 44v32M44 60h32"/>'),
 close: svg('<path d="M50 50l20 20M70 50 50 70"/>'),
 external: svg('<path d="M65 40h15v15M80 40 58 62"/><path d="M73 67v8a5 5 0 0 1-5 5H45a5 5 0 0 1-5-5V52a5 5 0 0 1 5-5h8"/>'),
};

const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

// `text` is shown as written, never read as markup: parts of a page's address come through here.
function element(tag, className, text) {
 const el = document.createElement(tag);
 if (className) el.className = className;
 if (text !== undefined) el.textContent = text;
 return el;
}

function hostOf(url) {
 try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function normalize(value) {
 const text = String(value || '').trim();
 if (!text) return '';
 if (/^(https?|file|about|data):/i.test(text)) return text;
 if (text.startsWith('/')) return `file://${text}`;
 if (/^[a-zA-Z]:[\\/]/.test(text)) return `file:///${text.replace(/\\/g, '/')}`;
 if (/^(localhost|127\.0\.0\.1|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(text)) return `http://${text}`;
 if (!/\s/.test(text) && /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/|$|\?|#)/i.test(text)) return `https://${text}`;
 return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

const blank = url => !url || url === 'about:blank';
const shortDate = time => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

class BrowserPanel {
 constructor({ app, main, toggle = null, split = false, quick = false, onReveal = null }) {
  this.app = app;
  this.main = main;
  this.toggle = toggle;
  this.split = !!split;
  this.quick = !!quick;
  this.onReveal = onReveal;
  this.storeKey = this.quick ? '' : (this.split ? SPLIT_STORE : STORE);
  PANELS.add(this);
  this.tabs = [];
  // How wide each site needs to be, in its own pixels, for a page of it to be seen whole (fitPage).
  this.widths = new Map();
  this.active = null;
  this.open = false;
  // Whether the window has room for the panel beside the chat (side-panels.js); without it an open panel is out of sight
  // until its button brings it over the chat (`peek`). `onLayout`: the panel opened, closed or took another width.
  this.docked = !this.split && !this.quick;
  this.peek = false;
  this.onLayout = null;
  // The chat's least room beside the panel (side-panels.js), WIDTH.chat when nothing tells it.
  this.chatRoom = null;
  // The agents at work in the browser now: each chat's conversation, with whether it works apart, in a tab of its own.
  this.drivers = new Map();
  // An agent that works apart (a mini chat's, or a chat's while another chat's agent works in the tab on screen) and the
  // tab it works in; which of them are chats'; and the tab the agent of the tab on screen keeps to while a tab like that
  // is the one on screen.
  this.seats = new Map();
  this.chats = new WeakSet();
  this.home = null;
  // The agents the user took the browser from (Take control), by where they work: null for the tab on screen.
  this.taken = new Set();
  // Metadata about active takeovers (`takenMeta`), takeovers that outlived a finished turn (`held`), and completed
  // handbacks not yet reported to the agent (`pendingHandback`).
  this.takenMeta = new Map();
  this.held = new Map();
  this.pendingHandback = new Map();
  this.listeners = new Set();
  this.previews = new Map();
  // For each agent, the page that had the keyboard when it was taken back from the agent's step (see `run`).
  this.lent = new Map();
  this.waiters = [];
  // The agent's steps running in the browser now, and those of them the user cut by taking control or stopped. `running`:
  // each step with where it works; `line`: the steps waiting for the keyboard; `holding`: the one whose clicks or keys
  // are going into its page now. `typed`: when the user last pressed a key in the app.
  this.steps = new Set();
  this.cut = new Set();
  this.cancelled = new Set();
  this.running = new Map();
  this.line = KEY_LINE;
  this.typed = -Infinity;
  this.mine = null;
  this.mineAt = -Infinity;
  this.cursorAt = null;
  this.accounts = read(ACCOUNTS) || [];
  const saved = this.storeKey ? (read(this.storeKey) || {}) : {};
  this.width = saved.width || 0;
  this.build();
  for (const item of (saved.tabs || []).slice(0, TABS_MAX)) this.addTab(item.url || '', { title: item.title || '' });
  this.select(this.tabs[saved.active] || this.tabs[0] || null, { lazy: true });
  this.fit();
  this.syncHiddenWide({ immediate: true });
  bridge?.onEvent(data => this.onEvent(data));
  this.onToggle = () => this.press();
  toggle?.addEventListener('browser-toggle', this.onToggle);
  window.addEventListener('resize', () => this.fit());
  if (saved.open && !this.split && !this.quick) this.setOpen(true);
  const yieldKeys = event => {
   const target = event.target;
   if (target instanceof Element && [...PANELS].some(panel => panel.root.contains(target))) return;
   for (const tab of this.tabs) tab.view?.blur();
  };
  document.addEventListener('pointerdown', yieldKeys, true);
  document.addEventListener('focusin', yieldKeys, true);
  document.addEventListener('keydown', () => { this.typed = performance.now(); }, true);
  // Where in the app the user's keyboard went last, and when: a step's keyboard goes back there if the user moved on
  // while the step was running.
  document.addEventListener('focusin', event => {
   if (!(event.target instanceof HTMLElement) || event.target.tagName === 'WEBVIEW') return;
   this.mine = event.target;
   this.mineAt = performance.now();
  }, true);
  this.render();
 }

 // Move the panel's controls, never its live webviews or agent/document ownership.
 bind({ main, toggle, split }) {
  if (this.main === main && this.toggle === toggle && this.split === split) return;
  this.toggle.removeEventListener('browser-toggle', this.onToggle);
  this.toggle.toggleAttribute('open', false);
  this.root.getAnimations().forEach(animation => animation.cancel());
  Object.assign(this, { main, toggle, split, storeKey: split ? SPLIT_STORE : STORE, docked: !split, peek: false });
  this.root.classList.toggle('is-split-browser', split);
  this.root.classList.remove('is-peek');
  toggle.addEventListener('browser-toggle', this.onToggle);
  this.sync();
  this.show();
  this.save();
 }

 get holding() { return keyHolding; }
 set holding(value) { keyHolding = value; }

 build() {
  const cls = this.quick ? 'browser is-quick-browser' : (this.split ? 'browser is-split-browser' : 'browser');
  const root = this.root = element('aside', cls);
  root.setAttribute('aria-label', I18n.t('browser.label'));
  root.inert = true;
  root.innerHTML = `
   <div class="browser-resize" aria-hidden="true"></div>
   <div class="browser-card">
    <div class="browser-tabs">
     <div class="browser-tab-list" role="tablist"></div>
     <button type="button" class="browser-icon browser-new" aria-label="${I18n.t('browser.newTab')}">${ICONS.plus}</button>
    </div>
    <div class="browser-bar">
     <button type="button" class="browser-icon browser-back" aria-label="${I18n.t('browser.back')}">${ICONS.back}</button>
     <button type="button" class="browser-icon browser-forward" aria-label="${I18n.t('browser.forward')}">${ICONS.forward}</button>
     <button type="button" class="browser-icon browser-reload" aria-label="${I18n.t('browser.reload')}">${ICONS.reload}</button>
     <label class="browser-address">
      <input class="browser-url" type="text" spellcheck="false" autocomplete="off" placeholder="${I18n.t('browser.address')}" aria-label="${I18n.t('browser.address')}">
      <span class="browser-url-view" aria-hidden="true"></span>
     </label>
     <button type="button" class="browser-icon browser-external" aria-label="${I18n.t('browser.external')}">${ICONS.external}</button>
    </div>
    <div class="browser-stage">
     <div class="browser-progress" aria-hidden="true"></div>
     <div class="browser-empty">${Glyphs.ghost}<p>${I18n.t('browser.empty')}</p></div>
     <div class="browser-error" hidden><p class="browser-error-title">${I18n.t('browser.failed')}</p><p class="browser-error-code"></p><button type="button" class="browser-pill">${I18n.t('browser.retry')}</button></div>
     <div class="browser-agent" aria-hidden="true">
      <div class="browser-badge">${Glyphs.ghost}<span>${I18n.t('browser.driving')}</span></div>
      <button type="button" class="browser-take browser-pill">${I18n.t('browser.take')}</button>
     </div>
     <div class="browser-cursor" aria-hidden="true"><img class="browser-cursor-arrow" src="desktop/cursor.png" alt=""></div>
     <div class="browser-user"><span>${I18n.t('browser.user')}</span><button type="button" class="browser-pill">${I18n.t('browser.handBack')}</button></div>
     <div class="browser-toast" hidden></div>
    </div>
   </div>`;
  (this.quick ? document.body : this.app).append(root);
  const $ = selector => root.querySelector(selector);
  this.list = $('.browser-tab-list');
  this.stage = $('.browser-stage');
  this.url = $('.browser-url');
  this.urlView = $('.browser-url-view');
  this.backButton = $('.browser-back');
  this.forwardButton = $('.browser-forward');
  this.reloadButton = $('.browser-reload');
  this.error = $('.browser-error');
  this.overlay = $('.browser-agent');
  this.cursor = $('.browser-cursor');
  this.cursorArrow = $('.browser-cursor-arrow');
  this.toast = $('.browser-toast');
  $('.browser-new').addEventListener('click', () => this.newTab());
  this.backButton.addEventListener('click', () => this.active?.view?.goBack());
  this.forwardButton.addEventListener('click', () => this.active?.view?.goForward());
  this.reloadButton.addEventListener('click', () => {
   const view = this.active?.view;
   if (!view) return;
   if (view.isLoading()) view.stop(); else view.reload();
  });
  $('.browser-external').addEventListener('click', () => { if (!blank(this.active?.url)) window.open(this.active.url, '_blank'); });
  $('.browser-error .browser-pill').addEventListener('click', () => { this.active.error = ''; this.active.view?.reload(); this.render(); });
  $('.browser-take').addEventListener('click', () => this.take());
  $('.browser-user .browser-pill').addEventListener('click', () => this.handBack());
  this.url.addEventListener('focus', () => { this.root.classList.add('is-editing'); this.url.select(); });
  this.url.addEventListener('blur', () => { this.root.classList.remove('is-editing'); this.syncBar(); });
  this.url.addEventListener('keydown', event => {
   if (event.key === 'Enter') { event.preventDefault(); this.go(this.url.value); this.url.blur(); }
   else if (event.key === 'Escape') { event.preventDefault(); this.syncBar(true); this.url.blur(); }
  });
  this.list.addEventListener('click', event => {
   const tab = this.tabs.find(item => item.el.contains(event.target));
   if (!tab) return;
   if (event.target.closest('.browser-tab-close')) this.close(tab);
   else this.select(tab);
  });
  this.list.addEventListener('auxclick', event => {
   const tab = this.tabs.find(item => item.el.contains(event.target));
   if (tab && event.button === 1) this.close(tab);
  });
  this.resizer($('.browser-resize'));
  // A panel that changed its size (dragged, the window resized, the sidebar folded) fits its pages anew once it stops.
  let resting = 0;
  new ResizeObserver(() => { clearTimeout(resting); resting = setTimeout(() => this.fitPages(), FIT.resize); }).observe(this.stage);
 }

 resizer(handle) {
  handle.addEventListener('pointerdown', event => {
   if (event.button !== 0) return;
   event.preventDefault();
   handle.setPointerCapture(event.pointerId);
   this.app.classList.add('is-browser-resizing');
   const startX = event.clientX, startWidth = this.root.offsetWidth;
   const move = e => this.fit(startWidth + startX - e.clientX);
   const up = () => {
    handle.removeEventListener('pointermove', move);
    this.app.classList.remove('is-browser-resizing');
    this.save();
    this.onLayout?.();
   };
   handle.addEventListener('pointermove', move);
   handle.addEventListener('pointerup', up, { once: true });
   handle.addEventListener('pointercancel', up, { once: true });
  });
 }

 // A page wider than the panel is zoomed out until it fits, for the user and for the agent alike: the agent sees and
 // reaches what the user sees. How wide each site needs to be is kept, so a panel made wider zooms the site back in.
 async fitPage(tab) {
  const view = tab?.view;
  if (!view?.isConnected || !tab.id || (tab.fits = (tab.fits || 0) + 1) > FIT.tries) return;
  const room = view.clientWidth;
  if (!room) return;
  let sizes = null;
  try { sizes = await view.executeJavaScript('[document.documentElement.scrollWidth, innerWidth]'); } catch {}
  if (!Array.isArray(sizes)) return;
  const [needs, inner] = sizes, host = hostOf(view.getURL()), zoom = view.getZoomFactor();
  let want = zoom;
  if (needs > inner + FIT.slack) {
   this.widths.set(host, needs);
   want = room / needs;
  } else if (zoom < 1) want = room / (this.widths.get(host) || room / zoom);
  want = Math.min(1, Math.max(FIT.min, Math.floor(want * 100) / 100));
  if (Math.abs(want - zoom) < 0.01) return;
  view.setZoomFactor(want);
  // A page that lays itself out anew at the width it now has is looked at once more.
  clearTimeout(tab.refit);
  tab.refit = setTimeout(() => this.fitPage(tab), FIT.again);
 }

 fitPages() {
  for (const tab of this.tabs) {
   if (!tab.view) continue;
   tab.fits = 0;
   this.fitPage(tab);
  }
 }

 fit(wanted = this.width) {
  const gap = parseFloat(getComputedStyle(this.app).getPropertyValue('--chat-gap')) || 8;
  if (this.split) {
   this.app.style.setProperty('--browser-hidden-width', `${hiddenWidth(innerWidth, gap, this.width)}px`);
   return;
  }
  const side = this.app.classList.contains('is-sidebar-collapsed') ? 0 : document.querySelector('.sidebar')?.offsetWidth || 0;
  const room = innerWidth - side - gap * 3;
  const max = Math.max(WIDTH.min, room - (this.chatRoom?.() || WIDTH.chat));
  const width = Math.round(Math.min(max, Math.max(WIDTH.min, wanted || room * WIDTH.share)));
  if (wanted) this.width = width;
  this.app.style.setProperty('--browser-width', `${width}px`);
  this.app.style.setProperty('--browser-hidden-width', `${hiddenWidth(innerWidth, gap, width)}px`);
 }

 clearHiddenWideWait() {
  if (this.hiddenWideTimer) {
   clearTimeout(this.hiddenWideTimer);
   this.hiddenWideTimer = 0;
  }
  if (this.hiddenWideCleanup) {
   this.hiddenWideCleanup();
   this.hiddenWideCleanup = null;
  }
 }

 // While the browser panel is closed/unseen, expand it silently behind the chat (opacity: 0, no overhang) so the
 // agent works in a full desktop viewport and the inline live preview card shows the whole desktop page. When the
 // user opens the panel, drop the wide class immediately so it reveals at the user's saved/docked width; when the
 // user closes a docked panel, wait until `.main` finishes sliding across it so there is zero flash or reflow bleed.
 syncHiddenWide({ immediate = false, waitMain = false } = {}) {
  const root = this.root;
  if (!root?.classList) return;
  this.clearHiddenWideWait();
  if (this.seen) {
   const wasWide = root.classList.contains('is-hidden-wide');
   root.classList.remove('is-hidden-wide');
   if (wasWide) {
    this.cursorAt = null;
    this.cursor?.classList?.remove('is-shown');
   }
   return;
  }
  const applyWide = () => {
   this.clearHiddenWideWait();
   if (this.seen || !root.classList) return;
   const added = !root.classList.contains('is-hidden-wide');
   root.classList.add('is-hidden-wide');
   if (added) {
    this.cursorAt = null;
    this.cursor?.classList?.remove('is-shown');
    this.emit('state', { reason: 'viewport', seen: false, wide: true });
   }
  };
  if (immediate || !waitMain || reducedMotion() || root.classList.contains('is-hidden-wide')) {
   applyWide();
   return;
  }
  const main = this.main;
  let delay = HIDE_WIDE_FALLBACK;
  if (typeof getComputedStyle === 'function' && main) {
   const raw = getComputedStyle(main).getPropertyValue('--motion-duration').trim();
   const parsed = raw.endsWith('ms') ? parseFloat(raw) : raw.endsWith('s') ? parseFloat(raw) * 1000 : NaN;
   if (Number.isFinite(parsed) && parsed > 0) delay = Math.round(parsed + 60);
  }
  if (typeof main?.addEventListener === 'function') {
   const onEnd = event => {
    if (event.target !== main || event.propertyName !== 'right') return;
    applyWide();
   };
   main.addEventListener('transitionend', onEnd);
   this.hiddenWideCleanup = () => main.removeEventListener('transitionend', onEnd);
  }
  this.hiddenWideTimer = setTimeout(applyWide, delay);
 }

 // The width the panel takes beside the chat when there is room: the one it was dragged to, or its share of the room.
 natural(room) {
  return Math.max(WIDTH.min, this.width || room * WIDTH.share);
 }

 get least() { return WIDTH.min; }

 // Whether the user sees the panel: open, beside the chat or over it.
 get seen() { return this.open && (this.docked || this.peek); }

 setOpen(open) {
  if (this.open === open) return;
  this.open = open;
  if (!open) this.peek = false;
  this.show();
  if (open) {
   this.fit();
   if (this.active && !this.active.view && !blank(this.active.url)) this.createView(this.active, this.active.url);
   if (this.seen && (!this.tabs.length || blank(this.active?.url))) requestAnimationFrame(() => this.url.focus());
  }
  this.save();
  this.onLayout?.();
 }

 // The globe. Beside the chat it opens and closes the panel; in a window too narrow for it, it brings the panel over
 // the chat, and pressed again closes it.
 press() {
  if (this.docked) this.setOpen(!this.open);
  else if (this.seen) this.setOpen(false);
  else {
   this.peek = true;
   if (this.open) this.show();
   else this.setOpen(true);
   if (!this.tabs.length || blank(this.active?.url)) requestAnimationFrame(() => this.url.focus());
  }
 }

 setDocked(docked) {
  if (this.split) docked = false;
  if (this.docked === docked) return;
  this.docked = docked;
  this.peek = false;
  this.show();
 }

 // Over the chat, or out of sight again (a press beside it, or Escape): it stays open, and comes back beside the chat
 // when the window has room.
 setPeek(peek) {
  if (this.docked || !this.open || this.peek === peek) return;
  this.peek = peek;
  this.show();
 }

 // What the user sees: the classes the layout reads, whether the panel can be reached, the globe. Over the chat it
 // comes in from the right, and goes back there before it is out of sight.
 show() {
  const peekClass = this.split ? 'is-split-browser-peek' : 'is-browser-peek';
  const seen = this.seen, over = seen && !this.docked, root = this.root;
  const was = this.app.classList.contains(peekClass);
  const wasDocked = !this.split && this.app.classList.contains('is-browser-open');
  const apply = () => {
   if (!this.split) this.app.classList.toggle('is-browser-open', this.open && this.docked);
   this.app.classList.toggle(peekClass, this.seen && !this.docked);
   root.classList.toggle('is-peek', this.seen && !this.docked);
  };
  root.inert = !seen;
  this.toggle?.toggleAttribute('open', seen);
  root.getAnimations().forEach(animation => animation.cancel());
  if (seen) this.syncHiddenWide({ immediate: true });
  if (was && !over && !this.docked && !reducedMotion()) {
   this.clearHiddenWideWait();
   root.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(24px)' }], { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished.then(() => {
    root.getAnimations().forEach(animation => animation.cancel());
    apply();
    this.syncHiddenWide({ immediate: true });
   }, () => {});
  } else {
   apply();
   if (!seen) this.syncHiddenWide({ waitMain: wasDocked });
   if (over && !was && !reducedMotion()) root.animate([{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
  }
  this.report();
  this.emit('state', { reason: 'show', seen: this.seen });
 }

 // Opens the panel on `tab` (docked when there is room, peek overlay otherwise) without interrupting running steps.
 reveal(tab = null) {
  if (this.quick) {
   this.onReveal?.(tab || this.active || null);
   return;
  }
  if (tab && this.tabs.includes(tab) && this.active !== tab) this.select(tab);
  if (this.seen) return;
  if (this.docked) {
   this.setOpen(true);
   if (!this.seen && !this.docked) this.setPeek(true);
  } else {
   this.peek = true;
   if (this.open) {
    this.show();
    this.onLayout?.();
   } else {
    this.setOpen(true);
   }
  }
 }

 isTabShown(tab = null) {
  return this.seen && (!tab || this.active === tab);
 }

 subscribe(fn) {
  (this.listeners ||= new Set()).add(fn);
  return () => this.listeners.delete(fn);
 }

 emit(type, detail = {}) {
  const event = { type, ...detail };
  if (this.listeners) for (const fn of [...this.listeners]) { try { fn(event); } catch {} }
  for (const fn of [...LISTENERS]) { try { fn(this, event); } catch {} }
 }

 // Tracks tabs currently displayed inside inline live preview cards so the main process keeps pointer timing smooth.
 setPreview(key, tabId) {
  const map = this.previews ||= new Map();
  const next = Number(tabId) || 0, prev = map.get(key) || 0;
  if (next === prev) return;
  if (next) map.set(key, next);
  else map.delete(key);
  this.report();
 }

 addTab(url, { title = '', after = null } = {}) {
  // `agent`: the chat's agent opened this tab, by itself or by a link that opens in a new one, and the user has not
  // taken it up since. The agent is told which these are, so that it closes them when done.
  const tab = { url, title, icon: '', loading: false, error: '', view: null, id: 0, ready: null, el: null, agent: false };
  const at = after ? this.tabs.indexOf(after) + 1 : this.tabs.length;
  this.tabs.splice(at, 0, tab);
  while (this.tabs.length > TABS_MAX) this.close(this.tabs.find(item => item !== tab && item !== this.active) || this.tabs[0], { quiet: true });
  return tab;
 }

 newTab(url = '', { after = null, background = false, focus = true } = {}) {
  const tab = this.addTab(url, { after });
  if (!blank(url) && (this.open || background)) this.createView(tab, url);
  if (!background) this.select(tab);
  this.render();
  this.save();
  if (!background && focus && blank(url) && this.seen) requestAnimationFrame(() => this.url.focus());
  return tab;
 }

 createView(tab, url) {
  const view = document.createElement('webview');
  view.className = 'browser-view';
  view.setAttribute('partition', PARTITION);
  view.setAttribute('allowpopups', '');
  view.setAttribute('src', url || 'about:blank');
  tab.view = view;
  tab.url = blank(url) ? tab.url : url;
  // A tab whose page never starts (its process died, or nothing came in time) says so instead of holding the agent.
  tab.ready = new Promise((resolve, reject) => {
   const fail = () => { clearTimeout(timer); reject(new Error('The browser tab did not start. Try the step again.')); };
   const timer = setTimeout(fail, READY_WAIT);
   tab.fail = fail;
   view.addEventListener('dom-ready', () => {
    clearTimeout(timer);
    tab.id = view.getWebContentsId();
    this.report();
    this.emit('tab', { reason: 'ready', tab });
    resolve(tab);
   }, { once: true });
   view.addEventListener('render-process-gone', fail, { once: true });
  });
  tab.ready.catch(() => {});
  const update = (reason = 'update') => { this.render(); if (tab === this.active) this.syncBar(); this.emit('tab', { reason, tab }); };
  // The tab spins while the page itself loads, as in Chrome. A frame inside it that loads (an ad, a widget, a counter)
  // also counts as loading for Electron, and would keep the spinner turning while the page sits still.
  view.addEventListener('did-start-navigation', event => {
   if (!event.isMainFrame || event.isInPlace) return;
   tab.loading = true;
   tab.error = '';
   update('nav');
  });
  view.addEventListener('did-stop-loading', () => {
   tab.loading = false;
   const now = view.getURL();
   if (!blank(now)) tab.url = now;
   tab.title = view.getTitle() || tab.title;
   update('load');
   this.save();
   tab.fits = 0;
   setTimeout(() => this.fitPage(tab), FIT.settle);
   setTimeout(() => this.fitPage(tab), FIT.late);
  });
  view.addEventListener('did-navigate-in-page', event => { if (event.isMainFrame) setTimeout(() => this.fitPage(tab), FIT.late); });
  view.addEventListener('page-title-updated', event => { tab.title = event.title; update('title'); });
  view.addEventListener('page-favicon-updated', event => { tab.icon = event.favicons?.[0] || ''; update('icon'); });
  view.addEventListener('did-navigate', event => { if (hostOf(event.url) !== hostOf(tab.url)) tab.icon = ''; if (!blank(event.url)) tab.url = event.url; update('nav'); });
  view.addEventListener('did-navigate-in-page', event => { if (event.isMainFrame && !blank(event.url)) { tab.url = event.url; update('nav'); } });
  view.addEventListener('did-fail-load', event => {
   if (!event.isMainFrame || event.errorCode === -3) return;
   tab.error = event.errorDescription || `Error ${event.errorCode}`;
   tab.loading = false;
   update('error');
  });
  view.addEventListener('ipc-message', event => { if (event.channel === 'signin') this.signedIn(String(event.args[0] || '')); });
  view.addEventListener('focus', () => this.grabbed(tab));
  view.classList.toggle('is-active', tab === this.active);
  this.stage.insertBefore(view, this.error);
  return view;
 }

 select(tab, { lazy = false } = {}) {
  this.active = tab;
  if (tab && !tab.owner) this.home = tab;
  for (const item of this.tabs) item.view?.classList.toggle('is-active', item === tab);
  if (tab && !tab.view && !blank(tab.url) && !lazy && this.open) this.createView(tab, tab.url);
  this.render();
  this.syncBar();
  if (!lazy) this.save();
  this.report();
  this.sync();
  this.emit('state', { reason: 'select', tab });
 }

 close(tab, { quiet = false } = {}) {
  const at = this.tabs.indexOf(tab);
  if (at < 0) return;
  this.tabs.splice(at, 1);
  tab.fail?.();
  tab.view?.remove();
  tab.el?.remove();
  // An agent whose own tab is closed goes on in another of its tabs, or opens a new one on its next step.
  if (tab.owner && this.seats.get(tab.owner) === tab) {
   const other = this.tabs.find(item => item.owner === tab.owner);
   if (other) this.seats.set(tab.owner, other);
   else this.seats.delete(tab.owner);
  }
  if (this.active === tab) this.select(this.tabs[Math.min(at, this.tabs.length - 1)] || null);
  if (!quiet) { this.render(); this.save(); }
  this.emit('tab', { reason: 'close', tab });
 }

 go(text) {
  const url = normalize(text);
  if (!url) return;
  const tab = this.active || this.newTab('', { focus: false });
  tab.error = '';
  tab.agent = false;
  if (tab.view) tab.view.loadURL(url).catch(() => {});
  else this.createView(tab, url);
  tab.url = url;
  this.render();
  this.syncBar();
  this.save();
 }

 render() {
  const list = this.list;
  for (const tab of this.tabs) {
   if (!tab.el) {
    tab.el = element('div', 'browser-tab');
    tab.el.innerHTML = `<span class="browser-tab-icon"></span><span class="browser-tab-mini" aria-hidden="true">${Glyphs.ghost}</span><span class="browser-tab-title"></span><button type="button" class="browser-tab-close" tabindex="-1" aria-label="${I18n.t('browser.closeTab')}">${ICONS.close}</button>`;
    tab.el.setAttribute('role', 'tab');
    if (!reducedMotion()) tab.el.animate([{ opacity: 0, transform: 'translateY(4px) scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
   }
   const title = tab.title || (blank(tab.url) ? I18n.t('browser.newTab') : hostOf(tab.url) || tab.url);
   tab.el.classList.toggle('is-mini', !!tab.owner);
   tab.el.querySelector('.browser-tab-title').textContent = title;
   tab.el.title = blank(tab.url) ? title : `${title}\n${tab.url}`;
   tab.el.classList.toggle('is-active', tab === this.active);
   tab.el.classList.toggle('is-loading', tab.loading);
   tab.el.setAttribute('aria-selected', String(tab === this.active));
   const icon = tab.el.querySelector('.browser-tab-icon');
   const key = tab.loading ? 'loading' : tab.icon || 'globe';
   if (icon.dataset.key !== key) {
    icon.dataset.key = key;
    icon.innerHTML = tab.loading ? '<span class="browser-spinner"></span>' : tab.icon ? '' : Glyphs.globe;
    if (tab.icon && !tab.loading) {
     const img = new Image();
     img.alt = '';
     img.onerror = () => { icon.dataset.key = 'globe'; icon.innerHTML = Glyphs.globe; };
     img.src = tab.icon;
     icon.append(img);
    }
   }
   if (tab.el.parentElement !== list || tab.el !== list.children[this.tabs.indexOf(tab)]) list.insertBefore(tab.el, list.children[this.tabs.indexOf(tab)] || null);
  }
  const tab = this.active;
  this.root.classList.toggle('is-blank', !tab || !tab.view);
  this.root.classList.toggle('is-loading', !!tab?.loading);
  this.error.hidden = !tab?.error;
  if (tab?.error) this.error.querySelector('.browser-error-code').textContent = `${hostOf(tab.url) || tab.url} · ${tab.error}`;
 }

 syncBar(force = false) {
  const tab = this.active, view = tab?.view;
  const ready = !!(view && tab.id);
  this.backButton.disabled = !ready || !view.canGoBack();
  this.forwardButton.disabled = !ready || !view.canGoForward();
  this.reloadButton.disabled = !ready;
  this.reloadButton.innerHTML = tab?.loading ? ICONS.stop : ICONS.reload;
  this.reloadButton.setAttribute('aria-label', I18n.t(tab?.loading ? 'browser.stop' : 'browser.reload'));
  const url = blank(tab?.url) ? '' : tab.url;
  if (force || !this.root.classList.contains('is-editing')) this.url.value = url;
  this.urlView.textContent = '';
  if (!url) return;
  try {
   const parsed = new URL(url);
   const lead = parsed.protocol === 'https:' ? '' : `${parsed.protocol}//`;
   const hostName = parsed.host.replace(/^www\./, '');
   const rest = `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}${parsed.hash}`;
   if (lead) this.urlView.append(element('span', 'browser-url-dim', lead));
   this.urlView.append(element('span', 'browser-url-host', hostName), element('span', 'browser-url-dim', decodeURI(rest)));
  } catch {
   this.urlView.textContent = url;
  }
 }

 save() {
  if (!this.storeKey) return;
  write(this.storeKey, {
   open: this.open,
   width: this.width,
   tabs: this.tabs.filter(tab => !blank(tab.url)).map(tab => ({ url: tab.url, title: tab.title })),
   active: Math.max(0, this.tabs.filter(tab => !blank(tab.url)).indexOf(this.active)),
  });
 }

 report() {
  const all = new Set(PANELS);
  all.add(this);
  const ids = [...all].filter(panel => panel.seen && panel.active?.id).map(panel => panel.active.id);
  const previewIds = [...new Set([...all].flatMap(panel => [...(panel.previews?.values() || [])]).filter(Boolean))];
  bridge?.shown({ open: [...all].some(panel => panel.seen), id: (this.seen && this.active?.id) || ids[0] || 0, ids, previewIds });
 }

 onEvent(data) {
  const from = this.tabs.find(tab => tab.id === data.id);
  if (data.type === 'open') {
   // A page an agent at work apart opened it: the tab is that agent's too, behind the one on screen, and unless it opened
   // in the background the agent goes on in it, as the agent of the tab on screen goes on in a tab opened on screen.
   if (from?.owner && this.drivers.has(from.owner)) {
    const tab = this.addTab(data.url, { after: from });
    tab.owner = from.owner;
    if (!data.background) this.seats.set(from.owner, tab);
    this.createView(tab, data.url);
    this.settle(tab);
    this.save();
    this.emit('state', { reason: 'open', tab });
    return;
   }
   // A page the agent of the tab on screen is at work in opened it, in the middle of a step of the agent's.
   const agent = !!from && !from.owner && this.steps.size > 0 && !this.taken.has(null) && from === this.current(null);
   this.newTab(data.url, { after: from, background: data.background }).agent = agent;
  } else if (data.type === 'input') {
   // The clicks or keys of the step that holds the keyboard are in its page: it only waits for the page now.
   const step = this.holding;
   if (step && step.tab === from) {
    this.holding = null;
    this.giveBack(step);
   }
   if (from) this.emit('input', { tab: from });
  } else if (data.type === 'key') {
   if (data.action === 'address') this.url.focus();
   else if (data.action === 'new') this.newTab();
   else if (data.action === 'close' && from) this.close(from);
  } else if (data.type === 'pointer') {
   // The page tells where it clicks in its own pixels; a page zoomed out to fit the panel is drawn smaller than that.
   if (from) {
    const zoom = from.view?.getZoomFactor?.() || 1;
    const ms = Number(data.ms) || 0;
    if (from === this.active && this.seen) this.point(data.x * zoom, data.y * zoom, ms);
    this.emit('pointer', { tab: from, x: data.x, y: data.y, zoom, ms });
   }
  } else if (data.type === 'download') {
   this.notify(I18n.t('browser.downloaded', { name: data.name }));
  }
 }

 notify(text) {
  const toast = this.toast;
  toast.textContent = text;
  toast.hidden = false;
  toast.classList.remove('is-shown');
  void toast.offsetWidth;
  toast.classList.add('is-shown');
  clearTimeout(this.toastTimer);
  this.toastTimer = setTimeout(() => toast.classList.remove('is-shown'), TOAST_TIME);
 }

 // The agent's pointer goes to x, y as a hand moves a mouse, in `ms` (the main process waits as long before it clicks):
 // off quickly, then slowing down for longer than it sped up, on a gentle bow that always bends the same way for the
 // same direction; on a long way it runs a little past and is brought back. It stays where it stopped, on screen for as
 // long as the agent goes on, and starts the next move from there.
 point(x, y, ms = 0) {
  const cursor = this.cursor, stage = this.stage;
  let from = this.cursorAt;
  // Still under way to the last place: it turns from where it is now.
  if (from && cursor.getAnimations().some(animation => animation.playState === 'running')) {
   const [nx, ny] = getComputedStyle(cursor).translate.split(' ').map(parseFloat);
   if (Number.isFinite(nx) && Number.isFinite(ny)) from = { x: nx, y: ny };
  }
  // The first time it comes in from below and to the right of where it goes, as a hand reaching for the mouse.
  if (!from) from = { x: Math.min(stage.clientWidth - 12, x + 96), y: Math.min(stage.clientHeight - 12, y + 104) };
  this.cursorAt = { x, y };
  cursor.classList.add('is-shown');
  this.keepCursor(CURSOR.idle);
  const press = () => {
   this.cursorArrow.animate([{ scale: 1 }, { scale: 0.86, offset: 0.4 }, { scale: 1 }], { duration: CURSOR.press, easing: 'ease-out' });
   const ring = element('span', 'browser-ripple');
   ring.style.translate = `${x}px ${y}px`;
   stage.append(ring);
   ring.addEventListener('animationend', () => ring.remove());
  };
  const dx = x - from.x, dy = y - from.y, dist = Math.hypot(dx, dy);
  cursor.getAnimations().forEach(animation => animation.cancel());
  cursor.style.translate = `${x}px ${y}px`;
  if (reducedMotion() || dist < 3 || ms < 60) { press(); return; }
  const ux = dx / dist, uy = dy / dist, nx = -uy, ny = ux;
  const fix = dist > CURSOR.long ? CURSOR.fix : 0, main = ms - fix;
  // Where the first sweep lands: a little past on a long way, a hair off to the side.
  const past = fix ? Math.min(CURSOR.past, dist * 0.03) : 0, aside = fix ? (Math.random() - 0.5) * 3 : 0;
  const end = { x: x + ux * past + nx * aside, y: y + uy * past + ny * aside };
  const bow = dist * CURSOR.bow * (0.7 + Math.random() * 0.3) * (dx >= 0 ? -1 : 1);
  const bend = { x: from.x + dx * 0.45 + nx * bow, y: from.y + dy * 0.45 + ny * bow };
  const smooth = t => t * t * t * (10 - 15 * t + 6 * t * t);
  const frames = [], steps = Math.max(12, Math.round(ms / 16));
  for (let i = 0; i <= steps; i++) {
   const time = i / steps * ms;
   let px, py;
   if (time <= main) {
    const s = smooth(1 - (1 - time / main) ** 1.35), r = 1 - s;
    px = r * r * from.x + 2 * r * s * bend.x + s * s * end.x;
    py = r * r * from.y + 2 * r * s * bend.y + s * s * end.y;
   } else {
    const s = smooth((time - main) / fix);
    px = end.x + (x - end.x) * s;
    py = end.y + (y - end.y) * s;
   }
   frames.push({ translate: `${px.toFixed(1)}px ${py.toFixed(1)}px`, offset: time / ms });
  }
  cursor.animate(frames, { duration: ms, easing: 'linear' }).finished.then(press, () => {});
 }

 // The pointer stays while the agent works and fades `after` ms after its last move; it keeps its place for the next.
 keepCursor(after) {
  clearTimeout(this.cursorTimer);
  this.cursorTimer = setTimeout(() => this.cursor.classList.remove('is-shown'), after);
 }

 signedIn(host) {
  const name = host.replace(/^www\./, '');
  if (!name) return;
  this.accounts = [{ host: name, at: Date.now() }, ...this.accounts.filter(item => item.host !== name)].slice(0, 30);
  write(ACCOUNTS, this.accounts);
 }

 // `apart`: the agent works in a tab of its own (see `seatOf`), not in the one on screen.
 drive(key, on, apart = false) {
  const was = this.drivers.has(key), seat = (on ? apart : this.drivers.get(key)) ? key : null;
  // A turn that never used the browser ends with nothing to change here.
  if (!on && !was) return;
  if (on) {
   this.drivers.set(key, apart);
   // Promote a held post-turn takeover back into active `taken` when the conversation starts driving again.
   if (this.held?.has(seat)) {
    const info = this.held.get(seat);
    this.held.delete(seat);
    this.taken.add(seat);
    (this.takenMeta ||= new Map()).set(seat, { ...info, conv: key });
   }
  } else {
   this.drivers.delete(key);
  }
  if (!on) {
   // If the user still holds control when this turn ends, preserve their hold (`held`) so "You're in control · Hand back"
   // stays visible until they press Hand back (which wakes the agent with the updated page).
   if (this.taken.has(seat)) {
    const meta = this.takenMeta?.get(seat);
    const tab = this.current(seat) || (meta?.tab && this.tabs.includes(meta.tab) ? meta.tab : null) || this.active;
    const stillDriven = [...this.drivers].some(([other, otherApart]) => (otherApart ? other : null) === seat);
    if (!stillDriven) {
     (this.held ||= new Map()).set(seat, { conv: meta?.conv || key, tab, url: meta?.url || tab?.url || '', title: meta?.title || tab?.title || '', at: meta?.at || Date.now() });
     this.taken.delete(seat);
     this.takenMeta?.delete(seat);
    }
   }
   if (!this.drivers.size) {
    this.taken.clear();
    this.takenMeta?.clear();
    if (this.cursor.classList.contains('is-shown')) this.keepCursor(CURSOR.rest);
   }
   this.release();
   this.loosen();
  }
  // The keyboard leaves the page on screen only for an agent that works in it.
  if (on && !was && !this.userHolds(seat) && this.current(seat) === this.active) this.active?.view?.blur();
  this.sync();
  this.emit('state', { reason: 'drive', key, on, apart, seat });
 }

 // Where the agent of a chat works: in the tab on screen, as ever, unless the agent of another chat is at work there;
 // then in a tab of its own, opened behind on its first step, so both can use the browser at once. An agent keeps to
 // where it began for as long as it is at work, and to a tab of its own for as long as it has one.
 seatOf(key) {
  if (this.drivers.has(key)) return this.drivers.get(key) ? key : null;
  if (this.current(key)) return key;
  for (const [other, apart] of this.drivers) {
   if (other !== key && !apart) {
    this.chats.add(key);
    return key;
   }
  }
  return null;
 }

 // A chat's tab of its own is the user's again once neither it nor any agent of the tab on screen is at work.
 loosen() {
  if ([...this.drivers.values()].some(apart => !apart)) return;
  for (const seat of [...this.seats.keys()]) if (this.chats.has(seat) && !this.drivers.has(seat) && !this.held?.has(seat)) this.vacate(seat);
 }

 // Where an agent works. The chat's agent works in the tab on screen, as ever. An agent that works apart has a tab of its
 // own, opened behind the others on its first step, so both can use the browser at the same time. While such a tab is
 // the one on screen, the chat's agent keeps to the tab that was there before it.
 current(seat) {
  if (seat) {
   const tab = this.seats.get(seat);
   return tab && this.tabs.includes(tab) ? tab : null;
  }
  if (!this.active?.owner) return this.active;
  return (this.home && this.tabs.includes(this.home) && !this.home.owner ? this.home : this.tabs.find(tab => !tab.owner)) || null;
 }

 target(seat) {
  let tab = this.current(seat);
  if (tab) return tab;
  if (!seat && !this.active) return this.newTab('', { focus: false });
  tab = this.addTab('');
  if (seat) {
   tab.owner = seat;
   this.seats.set(seat, tab);
  } else this.home = tab;
  this.settle(tab);
  return tab;
 }

 // A tab opened behind the others stays there, unless nothing is on screen: then it is what the user sees.
 settle(tab) {
  if (!this.active) this.select(tab);
  this.render();
  this.sync();
 }

 // An agent that worked apart is gone: its tabs stay, as the user's own.
 vacate(seat) {
  for (const tab of this.tabs) if (tab.owner === seat) tab.owner = null;
  this.seats.delete(seat);
  this.render();
  this.sync();
 }

 get userHas() {
  return (this.taken.size > 0 && this.drivers.size > 0) || (this.held?.size || 0) > 0;
 }

 // Whether the user took the browser from the agent that works at `seat` (null: in the tab on screen).
 userHolds(seat) {
  const key = seat || null;
  return (this.taken.has(key) && this.drivers.size > 0) || !!this.held?.has(key);
 }

 // Whether the user currently holds control (mid-turn or after-turn) for `conv`.
 holdsFor(conv) {
  if (!conv) return false;
  for (const meta of this.takenMeta?.values() || []) if (meta?.conv === conv) return true;
  for (const meta of this.held?.values() || []) if (meta?.conv === conv) return true;
  return false;
 }

 // Clears post-turn user control hold when a conversation is stopped, locked, cleared, or deleted.
 releaseHeld(conv = null) {
  if (!this.held?.size) return;
  let changed = false;
  for (const [seat, meta] of [...this.held]) {
   if (!conv || meta?.conv === conv || seat === conv) {
    this.held.delete(seat);
    changed = true;
   }
  }
  if (changed) {
   this.loosen();
   this.sync();
   this.emit('state', { reason: 'releaseHeld', conv });
  }
 }

 // The agents at work in the tab on screen stop where they are and wait for it: what the step each is in the middle of
 // had not yet done to the page is not done. Agents at work in tabs of their own go on.
 take() {
  const tab = this.active;
  if (tab) tab.agent = false;
  const events = [];
  const meta = this.takenMeta ||= new Map();
  for (const [key, apart] of this.drivers) {
   const seat = apart ? key : null;
   if (this.current(seat) === tab) {
    const fresh = !this.taken.has(seat);
    this.taken.add(seat);
    if (fresh || !meta.has(seat)) {
     const info = { conv: key, seat, tab, url: tab?.url || '', title: tab?.title || '', at: Date.now() };
     meta.set(seat, info);
     events.push(info);
    }
   }
  }
  for (const step of this.running.values()) if (this.taken.has(step.seat)) { this.cut.add(step.id); tools?.cancel(step.id); }
  this.sync();
  tab?.view?.focus();
  for (const info of events) this.emit('control', { action: 'take', ...info });
  this.emit('state', { reason: 'take' });
 }

 handBack() {
  const events = [];
  const pending = this.pendingHandback ||= new Map();
  const collect = (seat, meta, heldAfterTurn) => {
   const tab = this.current(seat) || (meta?.tab && this.tabs.includes(meta.tab) ? meta.tab : null) || this.active;
   const info = {
    conv: meta?.conv || (seat || null),
    seat,
    tab,
    fromUrl: meta?.url || '',
    fromTitle: meta?.title || '',
    toUrl: tab?.url || '',
    toTitle: tab?.title || '',
    at: Date.now(),
    heldAfterTurn,
   };
   pending.set(seat, info);
   events.push(info);
  };
  // The keyboard leaves the page with the user, and comes back to it for the agent's next step that types.
  for (const seat of this.taken) {
   this.lent.set(seat, this.current(seat)?.view || null);
   collect(seat, this.takenMeta?.get(seat), false);
  }
  this.taken.clear();
  this.takenMeta?.clear();
  for (const [seat, meta] of [...(this.held || [])]) {
   this.lent.set(seat, this.current(seat)?.view || null);
   collect(seat, meta, true);
  }
  this.held?.clear();
  this.active?.view?.blur();
  this.loosen();
  this.sync();
  this.release();
  for (const info of events) this.emit('control', { action: 'handback', ...info });
  this.emit('state', { reason: 'handback' });
 }

 // Consumes a recorded handback once so the agent is guaranteed to learn of it even between browser steps.
 consumeHandback(seat = null, conv = null) {
  const key = seat || null;
  const info = this.pendingHandback?.get(key);
  if (!info) return null;
  if (conv && info.conv && info.conv !== conv) return null;
  this.pendingHandback.delete(key);
  return info;
 }

 peekHandback(seat = null, conv = null) {
  const key = seat || null;
  const info = this.pendingHandback?.get(key);
  if (!info) return null;
  if (conv && info.conv && info.conv !== conv) return null;
  return info;
 }

 // Whether the user took the browser while this step of the agent's was running. Asked once.
 took(id) {
  return this.cut.delete(id);
 }

 waitForAgent(seat = null) {
  const key = seat || null;
  if (!this.userHolds(key)) return Promise.resolve();
  return new Promise(resolve => this.waiters.push({ seat: key, resolve }));
 }

 // The agents the user no longer holds the browser from go on.
 release() {
  this.waiters = this.waiters.filter(waiter => {
   if (this.userHolds(waiter.seat)) return true;
   waiter.resolve();
   return false;
  });
 }

 // A step stopped by the user; one still waiting for the keyboard goes no further.
 cancel(id) {
  if (this.running.has(id)) this.cancelled.add(id);
 }

 sync() {
  const driving = this.drivers.size > 0;
  const holding = (this.held?.size || 0) > 0;
  // The tabs agents work in, with who works in each; one of them not on screen is kept alive behind the one that is.
  const worked = new Map();
  for (const [key, apart] of this.drivers) {
   const seat = apart ? key : null, tab = this.current(seat);
   if (tab) worked.set(tab, [...(worked.get(tab) || []), seat]);
  }
  for (const tab of this.tabs) tab.view?.classList.toggle('is-worked', tab !== this.active && worked.has(tab));
  // The bar with Take control shows over the page an agent works in, not over the user's own while an agent works apart;
  // the one with Hand back while the user holds the browser, unless the page on screen is another agent's at work.
  const here = this.active ? worked.get(this.active) || [] : [];
  const busy = here.some(seat => !this.taken.has(seat));
  this.root.classList.toggle('is-agent', driving);
  this.root.classList.toggle('is-driving', busy);
  this.root.classList.toggle('is-user', ((driving && this.taken.size > 0) || holding) && !busy);
  this.toggle.toggleAttribute('live', driving);
 }

 async ensure(seat) {
  const tab = this.target(seat);
  if (!tab.view) {
   this.createView(tab, blank(tab.url) ? 'about:blank' : tab.url);
   this.sync();
  }
  try {
   await tab.ready;
  } catch (error) {
   // The next step starts the tab anew.
   if (this.tabs.includes(tab) && tab.view) { tab.view.remove(); tab.view = null; tab.id = 0; }
   throw error;
  }
  return tab;
 }

 // The tabs as the agent `seat` is told of them (the chat's agent when there is no seat). With no tab of an agent apart
 // among them this reads as it always has.
 tabsText(seat) {
  if (!this.tabs.length) return 'No tabs are open.';
  const mine = this.current(seat), apart = this.tabs.some(tab => tab.owner);
  const mark = tab => {
   if (!apart) return tab === this.active ? ' active' : '';
   if (seat) return tab.owner === seat ? (tab === mine ? ' — your own tab, the one you work in' : ' — your own tab') : ' — not yours, leave it alone';
   if (tab.owner) return this.chats.has(tab.owner) ? ' — the own tab of the agent of another chat, leave it to it' : ' — the mini chat\'s own tab, leave it to it';
   return tab === mine ? ' active' : '';
  };
  const opened = tab => !seat && tab.agent && !tab.owner ? ' — opened by you' : '';
  return this.tabs.map((tab, k) => `${k + 1}. ${tab.title || (blank(tab.url) ? 'New tab' : hostOf(tab.url))}${blank(tab.url) ? '' : ` (${tab.url})`}${mark(tab)}${opened(tab)}`).join('\n');
 }

 // A click of the agent's moves the keyboard into the page, as any click would, and the user's typing in the chat would
 // then land in the page. So the keyboard is back where the user was as soon as the step's clicks and keys are in, and a
 // step that types or presses keys where the page's focus is gets the keyboard back first, exactly as it would have had
 // it without the user: what the agent does and sees stays the same, and Escape reaches the app during every other step.
 // The window has one keyboard, and keys go wherever it is: so only one step at a time clicks or types, of whichever
 // agent, and it waits for a pause in the user's typing in the app (`keyboard`).
 // `apart`: the agent that works in a tab of its own (see `current`).
 async run(name, args, { id, cwd, apart = null }) {
  if (!tools) return { error: 'The browser is only available in the desktop app' };
  const step = { id, seat: apart || null, tab: null, back: document.activeElement, at: performance.now() };
  this.steps.add(id);
  this.running.set(id, step);
  try {
   if (name === 'browser_tabs') return await this.tabsTool(args, { id, cwd, apart });
   const tab = step.tab = await this.ensure(apart);
   if (KEYBOARD.has(name)) {
    if (!await this.keyboard(step)) return { error: 'Stopped by the user' };
    step.back = document.activeElement;
    step.at = performance.now();
   }
   const keys = name === 'browser_press' || (name === 'browser_type' && (args.ref === undefined || args.ref === null || args.ref === ''));
   if (keys && this.lent.get(step.seat) === tab.view) tab.view.focus();
   return await tools.run(id, name, { ...args, tab: tab.id }, cwd);
  } catch (error) {
   return { error: error.message };
  } finally {
   if (this.holding === step) this.holding = null;
   this.steps.delete(id);
   this.running.delete(id);
   this.cancelled.delete(id);
   step.tab ||= this.current(step.seat);
   this.giveBack(step);
  }
 }

 // The step's turn at the keyboard: after the steps of other agents that wait for it, and after a pause in the user's
 // typing. False if the step was stopped meanwhile.
 async keyboard(step) {
  const since = performance.now();
  this.line.push(step);
  try {
   while (this.line[0] !== step || this.holding || (performance.now() - this.typed < PAUSE.quiet && performance.now() - since < PAUSE.most)) {
    if (this.cut.has(step.id) || this.cancelled.has(step.id)) return false;
    await sleep(40);
   }
  } finally {
   this.line.splice(this.line.indexOf(step), 1);
  }
  if (this.cut.has(step.id) || this.cancelled.has(step.id)) return false;
  this.holding = step;
  return true;
 }

 // The keyboard goes back from the step's page to where the user was, unless the user holds the browser or put it there.
 // Only from the step's own page: another page may hold it for the keys of another agent's step. Where the user was: in
 // the app, or in a page of the user's own, when the step began; or wherever in the app the user went since. With
 // nowhere to go back to, it still leaves the page, so that nothing the user types lands in it.
 giveBack(step) {
  const view = document.activeElement;
  if (this.taken.has(step.seat) || !view || view !== step.tab?.view) return;
  let back = this.mineAt > step.at && this.mine?.isConnected ? this.mine : step.back;
  if (back === view) return;
  const page = this.tabs.find(tab => tab.view === back);
  if (!(back instanceof HTMLElement) || !back.isConnected || (page && !this.userIn(page))) back = null;
  this.lent.set(step.seat, view);
  view.blur();
  back?.focus({ preventScroll: true });
 }

 // Whether the user works in this tab: one the user holds, or one no agent at work works in.
 userIn(tab) {
  for (const [key, apart] of this.drivers) {
   const seat = apart ? key : null;
   if (this.current(seat) === tab) return this.taken.has(seat);
  }
  return true;
 }

 // The keyboard came into a page while agents are at work in the browser: it stays there for the step whose clicks or
 // keys are going in now, goes back to that step's page if another page took it, and otherwise goes back to the user
 // from a page whose step needs it no more (a click that has landed, a page that put its own focus in a field).
 grabbed(tab) {
  const holder = this.holding;
  if (holder) {
   if (holder.tab !== tab && holder.tab?.view) holder.tab.view.focus();
   return;
  }
  for (const step of this.running.values()) {
   if (step.tab === tab) {
    this.giveBack(step);
    return;
   }
  }
 }

 // An agent apart opens, switches between and closes only tabs of its own, behind the one on screen; the chat's agent
 // leaves those alone.
 async tabsTool(args, { id, cwd, apart = null }) {
  const action = String(args.action || 'list').toLowerCase();
  const pick = () => {
   const tab = this.tabs[Math.round(Number(args.tab)) - 1];
   if (!tab) throw new Error(`There is no tab ${args.tab}. Tabs:\n${this.tabsText(apart)}`);
   if (apart && tab.owner !== apart) throw new Error(`Tab ${args.tab} is not yours: you work in your own tabs only. Tabs:\n${this.tabsText(apart)}`);
   if (!apart && tab.owner) throw new Error(`Tab ${args.tab} is ${this.chats.has(tab.owner) ? 'the own tab of the agent of another chat' : 'the mini chat\'s own tab'}: leave it to it. Tabs:\n${this.tabsText(apart)}`);
   return tab;
  };
  try {
   if (action === 'new') {
    let tab;
    if (apart) {
     tab = this.addTab('');
     tab.owner = apart;
     this.seats.set(apart, tab);
     this.settle(tab);
     this.emit('state', { reason: 'newTab', tab });
    } else {
     tab = this.newTab('', { focus: false });
     tab.agent = true;
    }
    if (!args.url) return { text: `Opened a new empty tab.\n\nTabs:\n${this.tabsText(apart)}` };
    await this.ensure(apart);
    const result = await tools.run(id, 'browser_navigate', { url: args.url, tab: tab.id }, cwd);
    return result.error ? result : { ...result, text: `Tabs:\n${this.tabsText(apart)}\n\n${result.text}` };
   }
   if (action === 'switch') {
    if (apart) {
     const chosen = pick();
     this.seats.set(apart, chosen);
     this.sync();
     this.emit('state', { reason: 'select', tab: chosen });
    } else this.select(pick());
    const tab = await this.ensure(apart);
    return tools.run(id, 'browser_snapshot', { tab: tab.id }, cwd);
   }
   if (action === 'close') {
    this.close(pick());
    return { text: `Closed. Tabs:\n${this.tabsText(apart)}` };
   }
   return { text: `Tabs:\n${this.tabsText(apart)}` };
  } catch (error) {
   return { error: error.message };
  }
 }

 tabsLine(seat) {
  if (this.tabs.length < 2) return '';
  const mine = this.current(seat);
  // The tabs the chat's agent opened and left behind the one it works in: one may be there to compare with, more are
  // forgotten ones.
  const left = seat ? [] : this.tabs.filter(tab => tab.agent && !tab.owner && tab !== mine);
  const theirs = tab => this.chats.has(tab.owner) ? ' (another chat\'s)' : ' (the mini chat\'s)';
  const line = `Tabs: ${this.tabs.map((tab, k) => `${k + 1}. ${tab.title || hostOf(tab.url) || 'New tab'}${tab === mine ? ' (this one)' : !seat && tab.owner ? theirs(tab) : left.includes(tab) ? ' (opened by you)' : ''}`).join(' · ')}`;
  return left.length > 1 ? `${line}\nYou have ${left.length} tabs open behind this one that you opened yourself. Close the ones you are done with (browser_tabs, action close) before you go on.` : line;
 }

 // What the browser holds, for the note at the end of each request; a closed browser with nothing in it says nothing.
 context(seat) {
  const tabs = this.tabs.filter(tab => !blank(tab.url));
  const held = this.userHolds(seat);
  if (!this.seen && !tabs.length && !this.accounts.length && !held) return '';
  const tab = this.current(seat);
  const previewing = !this.seen && tab?.id && [...(this.previews?.values() || [])].includes(tab.id);
  const visibility = this.seen
   ? 'open, the user sees the page'
   : previewing
    ? 'closed, with a live preview shown in the chat (clicking it opens the full browser panel)'
    : 'closed; the browser still works, the user can open it with the globe button';
  const lines = [`- The browser panel is ${visibility}.`];
  if (held) {
   const info = this.takenMeta?.get(seat || null) || this.held?.get(seat || null);
   const where = info?.url && !blank(info.url) ? ` (taken on ${info.url})` : '';
   lines.push(`- Control: the user currently has control of the browser${where} and is interacting with the page themselves. Wait for them to press Hand back before acting on the page; do not assume previous element refs or page state still apply.`);
  }
  if (tabs.length) lines.push(`- Open tabs:\n${this.tabsText(seat).split('\n').map(line => `  ${line}`).join('\n')}`);
  else lines.push('- No pages are open in it yet.');
  if (seat) lines.push(`- You work in a tab of your own, behind the one on the user's screen, so you and ${this.chats.has(seat) ? 'the agents of the user\'s other chats' : 'the agent of the main conversation'} can use the browser at the same time. Your first browser step opens it.`);
  if (this.accounts.length) lines.push(`- The user signed in with this browser to: ${this.accounts.map(item => `${item.host} (${shortDate(item.at)})`).join(', ')}. Logins stay between chats but can expire; check before relying on one.`);
  return lines.join('\n');
 }
}

BrowserPanel.cancel = id => {
 for (const panel of PANELS) panel.cancel(id);
};
BrowserPanel.subscribe = fn => {
 LISTENERS.add(fn);
 return () => LISTENERS.delete(fn);
};
BrowserPanel.all = () => [...PANELS];
BrowserPanel.holdsFor = conv => [...PANELS].some(panel => panel.holdsFor?.(conv));
BrowserPanel.releaseHeld = conv => {
 for (const panel of PANELS) panel.releaseHeld?.(conv);
};
BrowserPanel.hiddenWidth = hiddenWidth;
BrowserPanel.WIDTH = WIDTH;
window.BrowserPanel = BrowserPanel;
})();
