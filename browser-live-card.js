(() => {
'use strict';

// Inline live preview card shown in the chat while the agent works in the built-in browser and the right browser panel
// is closed (or showing another tab). Streams lightweight compositor frames, mirrors the agent's curved pointer and
// click ripples, glides smoothly downward via a critically-damped FLIP spring as streaming text grows above it, and
// expands seamlessly into the browser panel on click without interrupting the running step.
const GLIDE = { k: 260, c: 32.25, maxUp: 40, maxY: 80, keepGap: 8, settleY: 0.25, settleV: 2, step: 0.004 };
const CAPTURE = { active: 220, idle: 520, burst: 90, settle: 340 };
const CURSOR = { idle: 15000, long: 100, past: 8, fix: 110, bow: 0.07, press: 200 };
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const ENTER = { duration: 320, easing: EASE };
const LEAVE = { duration: 220, easing: EASE, fill: 'forwards' };
const HOST_ROLL = { duration: 360, easing: EASE };
const EXPAND_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
// Matches the app's own browser toggle globe icon (browser-toggle.js) pixel-for-pixel.
const browserIcon = id => `<svg class="glyph glyph-browser" viewBox="30 30 60 60" fill="none" aria-hidden="true"><defs><clipPath id="${id}"><circle cx="60" cy="60" r="22"/></clipPath></defs><circle cx="60" cy="60" r="22" stroke="currentColor" stroke-width="5.5"/><g clip-path="url(#${id})"><ellipse cx="60" cy="60" rx="10" ry="22" stroke="currentColor" stroke-width="5.5"/></g><line x1="38.5" y1="60" x2="81.5" y2="60" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/></svg>`;
let seq = 0;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;
const blank = url => !url || url === 'about:blank';

function hostOf(url) {
 try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// Critically-damped spring integration toward y = 0 (substepped for frame-rate independence, matching Chat.followStep).
function stepSpring(y, v, dt, k = GLIDE.k, c = GLIDE.c) {
 const clamped = Math.min(Math.max(dt, 0), 0.05);
 if (!clamped) return { y, v };
 const steps = Math.max(1, Math.ceil(clamped / GLIDE.step)), h = clamped / steps;
 let py = y, pv = v;
 for (let i = 0; i < steps; i++) {
  pv += (-py * k - pv * c) * h;
  py += pv * h;
 }
 return { y: py, v: pv };
}

class BrowserLiveCard {
 constructor({ conv, panel, seat = null, onVisible = null, onOpen = null }) {
  this.conv = conv;
  this.panel = panel;
  this.seat = seat || null;
  this.onVisible = onVisible;
  this.onOpen = onOpen;
  this.previewKey = `live-card-${++seq}`;
  this.disposed = false;
  this.visible = false;
  this.entering = false;
  this.leaving = false;
  this.enterAnim = null;
  this.leaveAnim = null;
  this.hostText = '';
  this.tab = null;
  this.hasFrame = false;
  this.lastCaptureW = 0;
  this.lastCaptureH = 0;
  this.capturing = false;
  this.captureTimer = 0;
  this.burstTimer = 0;
  this.cursorAt = null;
  this.cursorTimer = 0;
  this.lastTop = null;
  this.glideY = 0;
  this.glideV = 0;
  this.glideRaf = 0;
  this.glideAt = 0;
  this.glideTick = this.glideTick.bind(this);
  this.onVisibility = () => this.onDocVisibility();
  this.build();
  this.unsub = panel?.subscribe?.(event => this.onPanelEvent(event)) || null;
  document.addEventListener('visibilitychange', this.onVisibility);
  this.sync();
 }

 build() {
  const wrap = this.el = document.createElement('div');
  wrap.className = 'browser-live';
  const card = this.card = document.createElement('button');
  card.type = 'button';
  card.className = 'browser-live-card';
  card.setAttribute('aria-label', I18n.t('browser.live.open'));
  card.innerHTML = `
   <div class="browser-live-stage">
    <div class="browser-live-placeholder" aria-hidden="true">
     <div class="browser-live-ghost">${Glyphs.ghost}</div>
    </div>
    <div class="browser-live-screen" hidden>
     <img class="browser-live-img" alt="" draggable="false">
     <div class="browser-live-cursor" aria-hidden="true"><img class="browser-live-cursor-arrow" src="desktop/cursor.png" alt="" draggable="false"></div>
    </div>
    <span class="browser-live-expand" aria-hidden="true">${EXPAND_ICON}</span>
   </div>
   <div class="browser-live-foot">
    <div class="browser-live-site">
     <span class="browser-live-globe" aria-hidden="true">${browserIcon(`og-live-globe-${this.previewKey}`)}</span>
     <span class="browser-live-host-slot"><span class="browser-live-host"></span></span>
    </div>
    <div class="browser-live-status">
     <span class="browser-live-dot" aria-hidden="true"></span>
     <span class="browser-live-state"></span>
    </div>
   </div>`;
  wrap.append(card);
  this.stage = card.querySelector('.browser-live-stage');
  this.placeholder = card.querySelector('.browser-live-placeholder');
  this.screen = card.querySelector('.browser-live-screen');
  this.img = card.querySelector('.browser-live-img');
  this.cursor = card.querySelector('.browser-live-cursor');
  this.cursorArrow = card.querySelector('.browser-live-cursor-arrow');
  this.hostSlot = card.querySelector('.browser-live-host-slot');
  this.hostEl = card.querySelector('.browser-live-host');
  this.stateEl = card.querySelector('.browser-live-state');
  this.statusEl = card.querySelector('.browser-live-status');
  card.addEventListener('click', event => {
   event.preventDefault();
   event.stopPropagation();
   this.openBrowser();
  });
 }

 currentTab() {
  if (!this.panel) return null;
  return this.panel.current?.(this.seat) || this.panel.active || null;
 }

 isDriving() {
  if (!this.panel || this.disposed) return false;
  return !!this.panel.drivers?.has(this.conv);
 }

 shouldShow() {
  if (this.disposed || !this.conv?.list || !this.isDriving()) return false;
  const tab = this.currentTab();
  if (this.panel.isTabShown?.(tab)) return false;
  return true;
 }

 // Updates visibility, metadata, and capture state whenever browser panel state changes.
 sync() {
  if (this.disposed) return;
  const nextTab = this.currentTab();
  const tabChanged = nextTab !== this.tab;
  this.tab = nextTab;
  if (tabChanged) {
   this.cursorAt = null;
   this.cursor.classList.remove('is-shown');
  }
  const want = this.shouldShow();
  if (want) {
   this.updateMeta();
   if (!this.visible || this.leaving) {
    this.show();
   } else {
    this.ensureBottom();
    this.syncPreviewRegistration();
    if (tabChanged) this.captureNow(true);
   }
  } else if (this.visible && !this.leaving) {
   this.hide();
  }
 }

 setHost(next) {
  if (next === this.hostText) return;
  const had = !!this.hostText;
  this.hostText = next;
  const slot = this.hostSlot;
  if (!slot) {
   if (this.hostEl) this.hostEl.textContent = next;
   return;
  }
  if (!had || reducedMotion() || !this.visible || !this.el.offsetParent || typeof slot.animate !== 'function') {
   for (const child of [...slot.children]) if (child !== this.hostEl) child.remove();
   this.hostEl.getAnimations?.().forEach(animation => animation.cancel());
   this.hostEl.classList.remove('is-gone');
   this.hostEl.textContent = next;
   return;
  }
  const outgoing = [...slot.children].filter(child => !child.classList.contains('is-gone'));
  const incoming = document.createElement('span');
  incoming.className = 'browser-live-host';
  incoming.textContent = next;
  slot.append(incoming);
  this.hostEl = incoming;
  incoming.animate([
   { transform: 'translate3d(0, 0.85em, 0)', opacity: 0, filter: 'blur(4px)' },
   { transform: 'translate3d(0, 0, 0)', opacity: 1, filter: 'blur(0px)' },
  ], HOST_ROLL);
  for (const old of outgoing) {
   old.classList.add('is-gone');
   const clean = () => old.remove();
   old.animate([
    { transform: 'translate3d(0, 0, 0)', opacity: 1, filter: 'blur(0px)' },
    { transform: 'translate3d(0, -0.85em, 0)', opacity: 0, filter: 'blur(4px)' },
   ], { ...HOST_ROLL, fill: 'forwards' }).finished.then(clean, clean);
  }
 }

 updateMeta() {
  const tab = this.tab;
  const url = tab?.url || '';
  const host = blank(url) ? '' : (hostOf(url) || tab?.title || url);
  this.setHost(host || I18n.t('browser.live.starting'));
  const held = !!this.panel?.userHolds?.(this.seat);
  this.statusEl.classList.toggle('is-user', held);
  this.stateEl.textContent = I18n.t(held ? 'browser.user' : 'browser.live');
  this.card.classList.toggle('is-loading', !!tab?.loading);
 }

 show() {
  const list = this.conv?.list;
  if (!list || this.disposed) return;
  this.leaveAnim?.cancel();
  this.leaveAnim = null;
  this.enterAnim?.cancel();
  this.enterAnim = null;
  this.leaving = false;
  this.visible = true;
  this.entering = false;
  this.resetGlide();
  this.el.style.height = '';
  this.el.style.marginTop = '';
  this.el.style.overflow = '';
  this.el.style.opacity = '';
  this.el.style.transform = '';
  if (this.el.parentElement !== list || this.el.nextElementSibling) list.append(this.el);
  // Cancel any animations after attaching to DOM too (getAnimations() returns [] on detached nodes in Chromium).
  this.el.getAnimations?.().forEach(animation => animation.cancel());
  this.attachObservers(list);
  this.syncPreviewRegistration();
  if (!reducedMotion() && this.el.offsetParent) {
   const targetH = this.el.offsetHeight;
   if (targetH > 0) {
    this.entering = true;
    this.el.style.overflow = 'hidden';
    const anim = this.enterAnim = this.el.animate([
     { height: '0px', opacity: 0, transform: 'translate3d(0, 10px, 0) scale(0.97)' },
     { height: `${targetH}px`, opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
    ], ENTER);
    anim.finished.then(() => {
     if (this.enterAnim === anim) this.enterAnim = null;
     this.entering = false;
     if (!this.visible || this.leaving) return;
     this.el.style.overflow = '';
     this.lastTop = this.el.offsetParent ? this.el.offsetTop : null;
    }, () => {
     if (this.enterAnim === anim) this.enterAnim = null;
     this.entering = false;
     this.el.style.overflow = '';
    });
   }
  } else {
   this.lastTop = this.el.offsetParent ? this.el.offsetTop : null;
  }
  this.onVisible?.(true);
  this.captureNow(true);
 }

 hide(immediate = false) {
  this.stopCapture();
  this.clearPreviewRegistration();
  this.detachObservers();
  this.resetGlide();
  this.lastTop = null;
  this.entering = false;
  this.enterAnim?.cancel();
  this.enterAnim = null;
  this.leaveAnim?.cancel();
  this.leaveAnim = null;
  if (!this.visible && !this.el.isConnected) return;
  this.visible = false;
  if (immediate || reducedMotion() || !this.el.isConnected || !this.el.offsetParent) {
   this.leaving = false;
   this.el.getAnimations?.().forEach(animation => animation.cancel());
   this.el.style.overflow = '';
   this.el.style.height = '';
   this.el.style.marginTop = '';
   this.el.style.opacity = '';
   this.el.style.transform = '';
   this.el.remove();
   this.onVisible?.(false);
   return;
  }
  this.leaving = true;
  const h = this.el.offsetHeight;
  const gap = this.el.previousElementSibling ? parseFloat(getComputedStyle(this.el.parentElement).rowGap) || 0 : 0;
  this.el.style.overflow = 'hidden';
  const anim = this.leaveAnim = this.el.animate([
   { height: `${h}px`, opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
   { height: '0px', marginTop: `${-gap}px`, opacity: 0, transform: 'translate3d(0, -6px, 0) scale(0.97)' },
  ], LEAVE);
  const done = () => {
   if (this.leaveAnim === anim) this.leaveAnim = null;
   if (!this.leaving) return;
   this.leaving = false;
   anim.cancel();
   this.el.style.overflow = '';
   this.el.style.height = '';
   this.el.style.marginTop = '';
   this.el.style.opacity = '';
   this.el.style.transform = '';
   this.el.remove();
   this.onVisible?.(false);
  };
  anim.finished.then(done, done);
 }

 openBrowser() {
  if (this.disposed) return;
  const tab = this.currentTab();
  this.hide(false);
  this.panel?.reveal?.(tab);
  this.onOpen?.(tab);
 }

 // Keeps the card strictly below all streaming text and queued bubbles in `conv.list`, preserving FLIP continuity.
 ensureBottom() {
  if (!this.visible || this.leaving || !this.conv?.list) return;
  const list = this.conv.list;
  if (this.el.parentElement !== list || this.el.nextElementSibling !== null) {
   if (this.el.isConnected && this.el.offsetParent && this.lastTop === null) this.lastTop = this.el.offsetTop;
   list.append(this.el);
  }
  this.trackLayout();
 }

 // Maximum upward FLIP offset that still guarantees strict clearance below streaming text above the card.
 minGlideY(top = this.el.offsetTop) {
  let prev = this.el.previousElementSibling;
  while (prev && (prev.hidden || prev.offsetHeight === 0)) prev = prev.previousElementSibling;
  if (!prev) return -GLIDE.maxUp;
  const clearance = Math.max(0, top - (prev.offsetTop + prev.offsetHeight) - GLIDE.keepGap);
  return -Math.min(GLIDE.maxUp, clearance);
 }

 // Captures discrete layout top increases from streaming text above and turns them into a silky downward glide
 // without ever letting the card overlap a single pixel of text above it.
 trackLayout() {
  if (!this.visible || this.leaving || !this.el.isConnected) return;
  if (!this.el.offsetParent) {
   this.lastTop = null;
   this.resetGlide();
   return;
  }
  const top = this.el.offsetTop;
  if (this.lastTop === null) {
   this.lastTop = top;
   return;
  }
  const delta = top - this.lastTop;
  if (Math.abs(delta) < 0.5) return;
  this.lastTop = top;
  if (reducedMotion() || this.entering) {
   this.resetGlide();
   return;
  }
  const minY = this.minGlideY(top);
  this.glideY = Math.max(minY, Math.min(GLIDE.maxY, this.glideY - delta));
  this.el.style.transform = `translate3d(0, ${this.glideY.toFixed(2)}px, 0)`;
  if (!this.glideRaf) {
   this.glideAt = performance.now();
   this.glideRaf = requestAnimationFrame(this.glideTick);
  }
 }

 glideTick(now) {
  this.glideRaf = 0;
  if (!this.visible || this.leaving || !this.el.isConnected || !this.el.offsetParent || reducedMotion()) {
   this.resetGlide();
   return;
  }
  const top = this.el.offsetTop;
  if (this.lastTop !== null && Math.abs(top - this.lastTop) >= 0.5) {
   const delta = top - this.lastTop;
   this.lastTop = top;
   this.glideY = Math.max(this.minGlideY(top), Math.min(GLIDE.maxY, this.glideY - delta));
  }
  const dt = Math.min(Math.max((now - this.glideAt) / 1000, 0), 0.05);
  this.glideAt = now;
  const next = stepSpring(this.glideY, this.glideV, dt);
  this.glideY = Math.max(this.minGlideY(top), next.y);
  this.glideV = next.v;
  if (Math.abs(this.glideY) < GLIDE.settleY && Math.abs(this.glideV) < GLIDE.settleV) {
   this.resetGlide();
   return;
  }
  this.el.style.transform = `translate3d(0, ${this.glideY.toFixed(2)}px, 0)`;
  this.glideRaf = requestAnimationFrame(this.glideTick);
 }

 resetGlide() {
  cancelAnimationFrame(this.glideRaf);
  this.glideRaf = 0;
  this.glideY = 0;
  this.glideV = 0;
  this.el.style.transform = '';
 }

 attachObservers(list) {
  this.detachObservers();
  if (typeof ResizeObserver === 'function') {
   this.listObserver = new ResizeObserver(() => this.trackLayout());
   this.listObserver.observe(list);
  }
  if (typeof MutationObserver === 'function') {
   this.mutObserver = new MutationObserver(() => {
    if (!this.visible || this.leaving) return;
    if (this.el.parentElement === list && this.el.nextElementSibling !== null) this.ensureBottom();
    else this.trackLayout();
   });
   this.mutObserver.observe(list, { childList: true });
  }
 }

 detachObservers() {
  this.listObserver?.disconnect();
  this.listObserver = null;
  this.mutObserver?.disconnect();
  this.mutObserver = null;
 }

 isOnScreen() {
  return this.visible && !this.leaving && !document.hidden && this.el.isConnected && this.el.offsetParent !== null;
 }

 syncPreviewRegistration() {
  const id = this.isOnScreen() ? (this.tab?.id || 0) : 0;
  this.panel?.setPreview?.(this.previewKey, id);
 }

 clearPreviewRegistration() {
  this.panel?.setPreview?.(this.previewKey, 0);
 }

 onDocVisibility() {
  if (this.disposed) return;
  this.syncPreviewRegistration();
  if (this.isOnScreen()) this.captureNow(true);
  else this.stopCapture();
 }

 // Called when a chat becomes visible again after the user switched back to it.
 onActivate() {
  if (this.disposed || !this.visible || this.leaving) return;
  this.resetGlide();
  this.lastTop = this.el.offsetParent ? this.el.offsetTop : null;
  this.syncPreviewRegistration();
  if (this.isOnScreen()) this.captureNow(true);
 }

 onPanelEvent(event) {
  if (this.disposed || !event) return;
  if (event.type === 'state') {
   this.sync();
   if (event.reason === 'viewport' && this.visible && !this.leaving) {
    this.cursorAt = null;
    this.cursor?.classList?.remove('is-shown');
    this.scheduleBurst();
   }
   return;
  }
  if (event.type === 'tab') {
   if (!this.tab) this.tab = this.currentTab();
   if (event.tab === this.tab || !this.tab) {
    this.sync();
    if (this.visible && !this.leaving && (event.reason === 'ready' || event.reason === 'nav' || event.reason === 'load')) {
     this.captureNow(event.reason === 'ready');
    }
   }
   return;
  }
  if (event.type === 'input') {
   if (this.visible && !this.leaving && event.tab === this.tab) this.scheduleBurst();
   return;
  }
  if (event.type === 'pointer') {
   if (this.visible && !this.leaving && event.tab === this.tab) {
    this.point(event.x, event.y, event.zoom || 1, event.ms || 0);
   }
  }
 }

 // Mirrors BrowserPanel.point inside the scaled live viewport screen so the user sees exact agent clicks.
 point(pageX, pageY, zoom = 1, ms = 0) {
  const tab = this.tab;
  const stageW = tab?.view?.clientWidth || this.panel?.stage?.clientWidth || this.lastCaptureW || 0;
  const stageH = tab?.view?.clientHeight || this.panel?.stage?.clientHeight || this.lastCaptureH || 0;
  const screenW = this.screen.clientWidth, screenH = this.screen.clientHeight;
  if (!stageW || !stageH || !screenW || !screenH) return;
  const nx = Math.max(0, Math.min(1, (pageX * zoom) / stageW));
  const ny = Math.max(0, Math.min(1, (pageY * zoom) / stageH));
  const x = nx * screenW, y = ny * screenH;
  const cursor = this.cursor, screen = this.screen;
  let from = this.cursorAt;
  if (from && cursor.getAnimations?.().some(animation => animation.playState === 'running')) {
   const [curX, curY] = getComputedStyle(cursor).translate.split(' ').map(parseFloat);
   if (Number.isFinite(curX) && Number.isFinite(curY)) from = { x: curX, y: curY };
  }
  if (!from) from = { x: Math.min(screenW - 8, x + 48), y: Math.min(screenH - 8, y + 52) };
  this.cursorAt = { x, y };
  cursor.classList.add('is-shown');
  clearTimeout(this.cursorTimer);
  this.cursorTimer = setTimeout(() => cursor.classList.remove('is-shown'), CURSOR.idle);
  const press = () => {
   this.cursorArrow.animate?.([{ scale: 1 }, { scale: 0.85, offset: 0.4 }, { scale: 1 }], { duration: CURSOR.press, easing: 'ease-out' });
   const ring = document.createElement('span');
   ring.className = 'browser-live-ripple';
   ring.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
   screen.append(ring);
   ring.addEventListener('animationend', () => ring.remove());
   this.scheduleBurst();
  };
  const dx = x - from.x, dy = y - from.y, dist = Math.hypot(dx, dy);
  cursor.getAnimations?.().forEach(animation => animation.cancel());
  cursor.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  if (reducedMotion() || dist < 2 || ms < 60 || !cursor.animate) { press(); return; }
  const ux = dx / dist, uy = dy / dist, perpX = -uy, perpY = ux;
  const fix = dist > CURSOR.long ? Math.min(CURSOR.fix, ms * 0.35) : 0, main = ms - fix;
  const past = fix ? Math.min(CURSOR.past, dist * 0.03) : 0, aside = fix ? (Math.random() - 0.5) * 2 : 0;
  const end = { x: x + ux * past + perpX * aside, y: y + uy * past + perpY * aside };
  const bow = dist * CURSOR.bow * (0.7 + Math.random() * 0.3) * (dx >= 0 ? -1 : 1);
  const bend = { x: from.x + dx * 0.45 + perpX * bow, y: from.y + dy * 0.45 + perpY * bow };
  const smooth = t => t * t * t * (10 - 15 * t + 6 * t * t);
  const frames = [], steps = Math.max(12, Math.round(ms / 16));
  for (let i = 0; i <= steps; i++) {
   const time = (i / steps) * ms;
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

 scheduleBurst() {
  clearTimeout(this.captureTimer);
  this.captureTimer = setTimeout(() => { this.captureTimer = 0; this.captureNow(false); }, CAPTURE.burst);
  clearTimeout(this.burstTimer);
  this.burstTimer = setTimeout(() => { this.burstTimer = 0; this.captureNow(false); }, CAPTURE.settle);
 }

 scheduleCapture() {
  if (this.disposed || !this.visible || this.leaving) return;
  clearTimeout(this.captureTimer);
  const busy = (this.panel?.steps?.size || 0) > 0 || !!this.tab?.loading;
  const delay = busy ? CAPTURE.active : CAPTURE.idle;
  this.captureTimer = setTimeout(() => { this.captureTimer = 0; this.captureNow(false); }, delay);
 }

 stopCapture() {
  clearTimeout(this.captureTimer);
  clearTimeout(this.burstTimer);
  this.captureTimer = 0;
  this.burstTimer = 0;
 }

 async captureNow(force = false) {
  if (this.disposed || !this.visible || this.leaving) return;
  const bridge = window.openghost?.browser;
  if (!bridge?.frame) return;
  this.syncPreviewRegistration();
  if (!this.isOnScreen()) {
   this.scheduleCapture();
   return;
  }
  const tab = this.tab || this.currentTab();
  if (!tab?.id) {
   this.scheduleCapture();
   return;
  }
  if (this.capturing) return;
  this.capturing = true;
  try {
   const shot = await bridge.frame(tab.id, { force: force || !this.hasFrame });
   if (this.disposed || !this.visible || this.leaving) return;
   if (shot) {
    if (shot.viewWidth && shot.viewHeight) {
     this.lastCaptureW = shot.viewWidth;
     this.lastCaptureH = shot.viewHeight;
     if (this.stage?.style) {
      const ratio = Math.max(1.2, Math.min(1.85, shot.viewWidth / shot.viewHeight));
      this.stage.style.aspectRatio = ratio.toFixed(3);
     }
    }
    if (shot.url) {
     this.img.src = shot.url;
     if (!this.hasFrame) {
      this.hasFrame = true;
      this.screen.hidden = false;
      this.placeholder.hidden = true;
      this.card.classList.add('has-frame');
     }
    }
   }
  } catch {
   // Frame capture failure is benign while navigating or shutting down.
  } finally {
   this.capturing = false;
   if (!this.disposed && this.visible && !this.leaving) this.scheduleCapture();
  }
 }

 dispose(immediate = false) {
  if (this.disposed) return;
  this.disposed = true;
  this.unsub?.();
  this.unsub = null;
  document.removeEventListener('visibilitychange', this.onVisibility);
  clearTimeout(this.cursorTimer);
  this.hide(immediate);
 }
}

BrowserLiveCard.stepSpring = stepSpring;
BrowserLiveCard.GLIDE = GLIDE;
window.BrowserLiveCard = BrowserLiveCard;
})();
