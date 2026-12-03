(() => {
'use strict';

const EFFORTS = ['none', 'low', 'high', 'max'];
const FOLLOW = [1400, 75];
const SETTLE = [320, 26];
const STRETCH = [520, 34];
const PRESS = [420, 30];
const LENS = { width: 36, height: 24 };
const PRESS_GROW = 0.1;
const KICK = 12;
const TRACK_CAP = 3;
const GRAB_SLOP = 6;
const MAGNET = { reach: 0.22, pull: 0.45 };
const RUBBER = { limit: 0.16, k: 0.55 };
const FLING = 0.06;
const STRETCH_PER_SPEED = 0.035;
const STRETCH_MAX = 0.3;
const PAINT_ZONE = { enter: 0.4, leave: 0.6 };
const LENS_REVEAL = { from: 0.88, fade: 0.96, scale: 0.55 };
const PAINT_FADE = [0.55, 1];
const PAINT_ARRIVE = [0.92, 0.96];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const backOut = v => 1 + 2.2 * (v - 1) ** 3 + 1.2 * (v - 1) ** 2;
const rubber = d => (1 - 1 / (d * RUBBER.k / RUBBER.limit + 1)) * RUBBER.limit;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

class EffortSlider {
 constructor({ button, panel, settings, chat = null }) {
  this.button = button;
  this.defaultButton = button;
  this.override = null;
  this.panel = panel;
  this.settings = settings;
  this.chat = chat;
  this.scope = chat?.active;
  this.slider = panel.querySelector('.effort-slider');
  this.track = panel.querySelector('.effort-track');
  this.fill = panel.querySelector('.effort-fill');
  this.thumb = panel.querySelector('.effort-thumb');
  this.thumb.style.width = `${LENS.width}px`;
  this.thumb.style.height = `${LENS.height}px`;
  new LiquidGlass(this.thumb, LENS);
  this.paint = new EffortPaint(panel);
  this.painted = false;
  this.opened = false;
  this.locked = false;
  this.lens = 0;
  const config = this.configuration();
  this.efforts = config.efforts?.length ? config.efforts.slice() : EFFORTS.slice();
  // A model with one level has nothing to choose: its control is not shown at all.
  button.toggleAttribute('hidden', this.efforts.length < 2);
  this.morph = new EffortMorph({
   panel, button, track: this.track, fill: this.fill, levels: this.efforts.length,
   onProgress: m => this.onMorph(m),
   onLanded: () => this.paint.bloomIn(),
   onOpened: () => this.onOpened(),
   onClosed: () => this.onClosed(),
  });
  this.stage = new EffortStage(panel, { onDismiss: () => this.close(), lens: () => this.thumb.getBoundingClientRect(), room: () => this.button.closest('.mini, .main')?.getBoundingClientRect() || null });
  this.ticks = [];
  this.fillTicks();
  const saved = this.efforts.indexOf(config.effort);
  this.value = saved < 0 ? Math.max(0, this.efforts.indexOf('high')) : saved;
  this.pos = this.value;
  this.vel = 0;
  this.goal = this.value;
  this.stretch = [0, 0];
  this.press = [0, 0];
  this.drag = null;
  this.geo = null;
  this.raf = 0;
  this.last = 0;
  this.tick = this.tick.bind(this);

  const fast = this.fastButton = document.createElement('button');
  fast.type = 'button';
  fast.className = 'effort-fast';
  fast.hidden = true;
  fast.innerHTML = window.Glyphs?.bolt || '';
  fast.setAttribute('aria-pressed', 'false');
  panel.insertBefore(fast, this.slider);
  fast.addEventListener('click', () => {
   if (this.locked || !this.configuration().fast) return;
   const value = this.configuration().speed === 'fast' ? 'standard' : 'fast';
   const ok = this.override?.onSpeed ? this.override.onSpeed(value) : this.chat?.setSpeed(value);
   if (ok) this.syncSpeed();
  });
  window.addEventListener('model-speed-change', () => this.follow());
  panel.addEventListener('focusout', event => {
   if (panel.contains(event.relatedTarget)) return;
   requestAnimationFrame(() => {
    if (this.opened && !panel.contains(document.activeElement)) this.close();
   });
  });

  button.addEventListener('effort-toggle', e => this.toggle(e.detail.keyboard));
  this.slider.addEventListener('pointerdown', e => this.onDown(e));
  this.slider.addEventListener('pointermove', e => this.onMove(e));
  this.slider.addEventListener('pointerup', e => this.onUp(e));
  this.slider.addEventListener('pointercancel', e => this.onUp(e));
  this.slider.addEventListener('lostpointercapture', e => this.onUp(e));
  this.slider.addEventListener('keydown', e => this.onKey(e));
  window.addEventListener('resize', () => {
   if (this.override?.button?.isConnected && this.panel.matches(':popover-open')) this.placeFor(this.override.button);
   this.measureOrigin();
   this.render();
  });
  document.addEventListener('pointerdown', e => {
   const path = e.composedPath();
   if (this.isOpen && !path.includes(panel) && !path.includes(this.button)) this.close();
  }, true);
  panel.addEventListener('keydown', e => {
   if (e.key === 'Escape' && this.isOpen) { e.preventDefault(); this.close(true); }
  });
  new ResizeObserver(() => this.relayout()).observe(panel);

  this.commit(this.value, false);
  button.setLevel(this.value, true);
  button.setCount(this.efforts.length);
  const prior = settings.onEfforts;
  settings.onEfforts = efforts => { prior?.(efforts); this.setEfforts(this.configuration().efforts || efforts); this.follow(); };
  this.syncSpeed(config);
 }

 syncSpeed(config = this.configuration()) {
  if (!this.fastButton) return;
  const supported = config.fast === true && (typeof this.override?.onSpeed === 'function' || typeof this.chat?.setSpeed === 'function');
  const changed = supported !== this.fastSupported;
  this.fastSupported = supported;
  this.fastButton.hidden = !supported;
  this.fastButton.disabled = !!this.locked;
  const on = supported && config.speed === 'fast';
  this.fastButton.setAttribute('aria-pressed', String(on));
  const action = I18n.t(on ? 'effort.fast.disable' : 'effort.fast.enable');
  const cost = I18n.t(config.provider === 'chatgpt' ? 'effort.fast.chatgpt' : 'effort.fast.cost');
  this.fastButton.setAttribute('aria-label', action);
  this.fastButton.title = `${action}\n${cost}`;
  this.panel.classList.toggle('has-fast', supported);
  this.panel.classList.toggle('fast-only', supported && this.efforts.length < 2);
  this.button.toggleAttribute('hidden', this.efforts.length < 2 && !supported);
  this.button.style.minWidth = supported && this.efforts.length < 2 ? '34px' : '';
  this.button.setAttribute('data-speed', on ? 'fast' : 'standard');
  const name = EffortStage.nameOf(config.effort);
  this.button.setAttribute('label', I18n.t(on ? 'effort.current.fast' : 'effort.current', { name }));
  if (changed && this.opened) this.relayout();
  const model = this.settings.find?.(config.id);
  if (config.fastLookup && model && window.Providers?.speed && this.speedModel !== model) {
   this.speedModel = model;
   const key = config.key;
   window.Providers.speed(config).then(info => {
    if (this.settings.find(config.id) !== model || this.settings.configFor(config.id).key !== key) return;
    model.fast = info.fast === true;
    window.dispatchEvent(new CustomEvent('model-speed-change', { detail: { id: config.id } }));
   }).catch(() => {}); // Unknown is hidden until a fresh catalogue can confirm it; inference failures never change this.
  }
 }

 configuration() {
  if (this.override) return this.override.getConfig ? this.override.getConfig() : this.override.config;
  return this.chat ? this.chat.config(this.chat.active) : { effort: this.settings.effort, efforts: this.settings.efforts };
 }

 // Opens the exact same Liquid Glass slider morphing straight out of a multi-model roster chip's effort button,
 // positioning it safely inside the active pane even at the minimum 500x540 window size.
 openFor({ button, slotId, config, getConfig, onEffort, onSpeed }) {
  if (this.locked || !button) return;
  if (this.opened && this.override?.slotId === slotId) { this.close(true); return; }
  if (this.opened || this.panel.matches(':popover-open')) this.restoreTarget();
  this.override = { button, slotId, config, getConfig, onEffort, onSpeed };
  this.button = button;
  this.morph.button = button;
  const cur = this.configuration();
  const next = cur.efforts?.length ? cur.efforts.slice() : EFFORTS.slice();
  this.efforts = next;
  this.button.setCount(next.length);
  this.morph.setLevels(next.length);
  this.fillTicks();
  const idx = Math.max(0, next.indexOf(cur.effort));
  this.value = this.goal = this.pos = idx;
  this.button.setLevel(idx, true);
  this.commit(idx, false);
  this.placeFor(button);
  this.open();
 }

 placeFor(button) {
  const b = button.getBoundingClientRect();
  const room = button.closest('.mini, .main')?.getBoundingClientRect() || { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const panelW = 264;
  const padLeft = 22;
  const padRight = 32; // extra breathing room for the Max oil-paint ghost cloud on the right edge
  const minLeft = Math.max(padLeft, room.left + padLeft);
  const maxLeft = Math.max(minLeft, Math.min(innerWidth - padRight, room.right - padRight) - panelW);
  const left = Math.min(maxLeft, Math.max(minLeft, b.right - panelW));
  const bottom = Math.max(16, innerHeight - b.top + 10);
  this.panel.style.positionAnchor = 'none';
  this.panel.style.positionArea = 'none';
  this.panel.style.left = `${Math.round(left)}px`;
  this.panel.style.right = 'auto';
  this.panel.style.top = 'auto';
  this.panel.style.bottom = `${Math.round(bottom)}px`;
  this.panel.style.margin = '0';
 }

 restoreTarget() {
  if (this.panel.matches(':popover-open')) this.panel.hidePopover();
  this.stage.clear();
  this.paint.park();
  this.paint.set(false, true);
  this.painted = false;
  this.opened = false;
  if (this.button) {
   this.button.hideSegments(false);
   this.button.removeAttribute('expanded');
  }
  this.override = null;
  this.button = this.defaultButton;
  this.morph.button = this.defaultButton;
  this.panel.style.positionAnchor = '';
  this.panel.style.positionArea = '';
  this.panel.style.left = '';
  this.panel.style.right = '';
  this.panel.style.top = '';
  this.panel.style.bottom = '';
  this.panel.style.margin = '';
 }

 get isOpen() {
  return this.opened;
 }

 measureGeometry() {
  return { left: this.track.offsetLeft, width: this.track.offsetWidth, origin: this.slider.getBoundingClientRect().left };
 }

 // Use the lens's spring position, never the selected stop, so a hand can reverse the resize midway.
 updateCompact() {
  const amount = this.fastSupported && this.max > 0 ? Number(smoothstep(0, 1, this.pos).toFixed(4)) : 0;
  if (amount === this.compact) return false;
  this.compact = amount;
  this.panel.style.setProperty('--effort-compact', String(amount));
  return true;
 }

 toggle(keyboard) {
  if (this.opened) this.close(keyboard);
  else if (!this.locked) this.open();
 }

 // A chat switch or a library refresh only displays that chat's value; it never saves a choice into another chat.
 follow() {
  const scope = this.chat?.active;
  if (scope !== this.scope) { if (this.opened) this.close(); this.scope = scope; }
  const config = this.configuration();
  this.setEfforts(config.efforts);
  this.syncSpeed(config);
  const index = this.efforts.indexOf(config.effort);
  if (index < 0 || this.opened) return;
  this.value = this.goal = this.pos = index;
  this.commit(index, false);
  this.button.setLevel(index, true);
 }

 // While OpenGhost works the effort stays as the turn started with it.
 lock(locked) {
  if (locked === this.locked) return;
  this.locked = locked;
  this.button.toggleAttribute('disabled', locked);
  this.button.title = locked ? I18n.t('effort.locked') : '';
  if (this.fastButton) this.fastButton.disabled = locked;
  if (locked) this.close();
 }

 open() {
  this.opened = true;
  if (!this.panel.matches(':popover-open')) {
   this.panel.showPopover();
   this.pos = this.goal = this.value;
   this.updateCompact();
   this.geo = this.measureGeometry();
   this.vel = 0;
   this.stretch = [0, 0];
   this.press = [0, 0];
   this.paint.layout(this.paintBox());
   this.painted = this.value === this.max;
   if (this.painted) this.paint.ready();
   else this.paint.set(false, true);
   this.paint.fade(0);
   this.panel.style.setProperty('--shell-paint', 0);
   this.render();
   this.morph.measure(this.value);
  }
  this.button.setAttribute('expanded', '');
  this.button.hideSegments(true);
  this.stage.open({ index: this.value, levels: this.efforts });
  this.morph.to(1);
  (this.efforts.length < 2 && this.fastSupported ? this.fastButton : this.slider).focus({ preventScroll: true });
 }

 close(focusButton = false) {
  if (!this.opened) return;
  this.opened = false;
  if (this.drag) this.release();
  this.panel.style.setProperty('--shell-paint', 0);
  if (this.morph.settled) this.morph.measure(this.value);
  this.stage.close();
  this.morph.to(0);
  if (focusButton) this.button.focus();
 }

 onOpened() {
  this.panel.style.setProperty('--shell-paint', 0);
  this.paint.fade(1);
  this.syncPaint();
  if (this.relayoutPending) this.relayout();
 }

 relayout() {
  if (!this.opened || !this.panel.matches(':popover-open')) return;
  if (!this.morph.settled) { this.relayoutPending = true; return; }
  this.relayoutPending = false;
  this.geo = this.measureGeometry();
  this.morph.measure(this.value);
  this.paint.layout(this.paintBox());
  this.render();
 }

 onClosed() {
  const wasOverride = !!this.override;
  this.panel.hidePopover();
  this.stage.clear();
  this.button.hideSegments(false);
  this.button.removeAttribute('expanded');
  this.paint.park();
  this.paint.set(false, true);
  this.painted = false;
  if (wasOverride) {
   this.override = null;
   this.button = this.defaultButton;
   this.morph.button = this.defaultButton;
   this.panel.style.positionAnchor = '';
   this.panel.style.positionArea = '';
   this.panel.style.left = '';
   this.panel.style.right = '';
   this.panel.style.top = '';
   this.panel.style.bottom = '';
   this.panel.style.margin = '';
   this.follow();
  }
 }

 onMorph(m) {
  this.lens = m;
  if (this.fastButton) {
   this.panel.style.setProperty('--fast-reveal', smoothstep(0.82, 0.98, m).toFixed(3));
   this.fastButton.style.pointerEvents = m >= 0.96 ? '' : 'none';
  }
  this.thumb.style.opacity = smoothstep(LENS_REVEAL.from, LENS_REVEAL.fade, m).toFixed(3);
  this.paint.fade(smoothstep(...(this.opened ? PAINT_ARRIVE : PAINT_FADE), m));
  this.render();
 }

 syncPaint() {
  if (!this.opened || !this.morph.settled) return;
  const level = this.drag ? this.goal : this.value;
  const on = level > this.max - (this.painted ? PAINT_ZONE.leave : PAINT_ZONE.enter);
  if (on === this.painted) return;
  this.painted = on;
  this.paint.set(on);
 }

 paintBox() {
  return {
   width: this.panel.offsetWidth,
   height: this.panel.offsetHeight,
   lensRight: this.slider.offsetLeft + this.x(this.max) + LENS.width / 2,
  };
 }

 get max() {
  return Math.max(0, this.efforts.length - 1);
 }

 fillTicks() {
  this.ticks.forEach(tick => tick.remove());
  this.ticks = this.efforts.slice(1, -1).map((_, k) => {
   const tick = document.createElement('span');
   tick.className = 'effort-tick';
   tick.style.setProperty('--i', k + 1);
   this.track.append(tick);
   return tick;
  });
  this.track.style.setProperty('--last', this.max);
  this.slider.setAttribute('aria-valuemax', String(this.max));
 }

 setEfforts(efforts) {
  const next = efforts?.length ? efforts.slice() : EFFORTS.slice();
  const same = next.length === this.efforts.length && next.every((level, i) => level === this.efforts[i]);
  if (same) return;
  this.efforts = next;
  const speedAvailable = this.configuration().fast === true && (typeof this.override?.onSpeed === 'function' || typeof this.chat?.setSpeed === 'function');
  this.button.toggleAttribute('hidden', next.length < 2 && !speedAvailable);
  if (next.length < 2 && !speedAvailable && this.opened) this.close();
  this.button.setCount(next.length);
  this.morph.setLevels(next.length);
  this.fillTicks();
  let index = next.indexOf(this.configuration().effort);
  if (index < 0) index = next.indexOf('high');
  if (index < 0) index = Math.min(next.length - 1, 2);
  this.value = this.goal = this.pos = index;
  this.button.setLevel(index, true);
  this.commit(index, false);
  if (this.opened && this.panel.matches(':popover-open')) {
   this.geo = this.measureGeometry();
   this.morph.measure(this.value);
   this.paint.layout(this.paintBox());
   this.stage.show({ index, levels: next, dir: 1 });
   this.render();
  }
 }

 x(pos) {
  return this.geo.left + pos / (this.max || 1) * this.geo.width;
 }

 // The glass reads its backdrop on the device pixel grid, so a lens resting between pixels makes the refraction shimmer.
 snap(x) {
  const ratio = window.devicePixelRatio || 1, origin = this.geo.origin;
  return Math.round((origin + x) * ratio) / ratio - origin;
 }

 measureOrigin() {
  if (this.geo && this.panel.matches(':popover-open')) this.geo.origin = this.slider.getBoundingClientRect().left;
 }

 pointerPos(e) {
  const rect = this.slider.getBoundingClientRect(), scale = rect.width / this.slider.offsetWidth || 1;
  return ((e.clientX - rect.left) / scale - this.geo.left - (this.drag?.offset || 0)) / this.geo.width * (this.max || 1);
 }

 shape(raw) {
  if (raw < 0) return -rubber(-raw);
  if (raw > this.max) return this.max + rubber(raw - this.max);
  const d = raw - Math.round(raw);
  return raw - d * MAGNET.pull * (1 - smoothstep(0, MAGNET.reach, Math.abs(d)));
 }

 onDown(e) {
  if (e.button !== 0 || !this.geo) return;
  e.preventDefault();
  this.slider.focus({ preventScroll: true });
  this.slider.setPointerCapture(e.pointerId);
  const raw = this.pointerPos(e);
  const onThumb = Math.abs(raw - this.pos) / (this.max || 1) * this.geo.width <= LENS.width / 2 + GRAB_SLOP;
  this.drag = { id: e.pointerId, x: e.clientX, offset: onThumb ? (raw - this.pos) / (this.max || 1) * this.geo.width : 0 };
  this.panel.classList.add('is-dragging');
  this.goal = this.shape(this.pointerPos(e));
  this.wake();
 }

 onMove(e) {
  if (!this.drag || e.pointerId !== this.drag.id) return;
  this.drag.x = e.clientX;
  this.goal = this.shape(this.pointerPos(e));
  this.syncPaint();
  this.wake();
 }

 onUp(e) {
  if (this.drag && e.pointerId === this.drag.id) this.release();
 }

 release() {
  const id = this.drag.id;
  this.drag = null;
  if (this.slider.hasPointerCapture(id)) this.slider.releasePointerCapture(id);
  this.panel.classList.remove('is-dragging');
  this.moveTo(Math.round(clamp(this.goal + this.vel * FLING, 0, this.max)));
 }

 moveTo(i) {
  if (this.locked || !this.commit(i)) return;
  this.goal = i;
  this.syncPaint();
  this.wake();
 }

 onKey(e) {
  const step = { ArrowLeft: -1, ArrowDown: -1, PageDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 1 }[e.key];
  const to = step ? clamp(this.value + step, 0, this.max) : { Home: 0, End: this.max }[e.key];
  if (to !== undefined) { e.preventDefault(); if (!this.drag) this.moveTo(to); }
  else if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); this.close(true); }
  else if (e.key === 'Tab' && !this.fastSupported) this.close();
 }

 commit(i, remember = true) {
  const value = this.efforts[i];
  if (!value) return false;
  if (remember) {
   if (this.override?.onEffort) { if (!this.override.onEffort(value)) return false; }
   else if (this.chat) { if (!this.chat.setEffort(value)) return false; }
   else if (value !== this.settings.effort) this.settings.setEffort(value);
  }
  const name = EffortStage.nameOf(value);
  this.value = i;
  this.slider.setAttribute('aria-valuenow', String(i));
  this.slider.setAttribute('aria-valuetext', name);
  this.button.setAttribute('label', I18n.t('effort.current', { name }));
  this.syncSpeed();
  return true;
 }

 wake() {
  if (this.raf || !this.geo) return;
  this.last = performance.now();
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  this.raf = 0;
  const dt = Math.max(0, Math.min((now - this.last) / 1000, 0.032));
  this.last = now;
  const pressGoal = this.drag ? 1 : 0;
  if (reducedMotion()) {
   this.pos = this.goal;
   this.vel = 0;
   this.stretch = [0, 0];
   this.press = [pressGoal, 0];
   this.render();
   return;
  }
  const [k, c] = this.drag ? FOLLOW : SETTLE;
  const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
  for (let n = 0; n < steps; n++) {
   this.vel += ((this.goal - this.pos) * k - this.vel * c) * h;
   this.pos += this.vel * h;
   this.spring(this.stretch, Math.min(STRETCH_MAX, Math.abs(this.vel) * STRETCH_PER_SPEED), STRETCH, h);
   this.spring(this.press, pressGoal, PRESS, h);
  }
  const moving = this.drag || Math.abs(this.goal - this.pos) > 0.0005 || Math.abs(this.vel) > 0.002
   || Math.abs(this.stretch[0]) > 0.001 || Math.abs(this.stretch[1]) > 0.005
   || Math.abs(pressGoal - this.press[0]) > 0.001 || Math.abs(this.press[1]) > 0.005;
  if (!moving) {
   this.pos = this.goal;
   this.vel = 0;
   this.stretch = [0, 0];
   this.press = [pressGoal, 0];
  }
  this.render();
  if (moving && !this.raf) this.raf = requestAnimationFrame(this.tick);
 }

 kick() {
  if (reducedMotion()) return;
  this.press[1] += KICK;
  this.wake();
 }

 spring(s, goal, [k, c], h) {
  s[1] += ((goal - s[0]) * k - s[1] * c) * h;
  s[0] += s[1] * h;
 }

 render() {
  if (!this.geo) return;
  if (this.updateCompact()) {
   this.geo = this.measureGeometry();
   if (this.drag) { this.goal = this.shape(this.pointerPos({ clientX: this.drag.x })); this.syncPaint(); }
  }
  const appear = LENS_REVEAL.scale + (1 - LENS_REVEAL.scale) * backOut(clamp((this.lens - LENS_REVEAL.from) / (1 - LENS_REVEAL.from), 0, 1));
  const x = this.snap(this.x(this.pos)), grow = (1 + PRESS_GROW * clamp(this.press[0], 0, 1.2)) * appear, stretch = this.stretch[0];
  this.thumb.style.transform = `translate(${x - LENS.width / 2}px, ${-LENS.height / 2}px) scale(${grow * (1 + stretch)}, ${grow * (1 - 0.35 * stretch)})`;
  this.fill.style.setProperty('--fill-cut', `${this.geo.width + TRACK_CAP - Math.max(0, x - this.geo.left)}px`);
  this.ticks.forEach((tick, k) => tick.style.setProperty('--under', clamp((this.pos - k - 1) * 6 + 0.5, 0, 1).toFixed(3)));
  // Only a hand on the lens strains the name; half a level at most, the rest is the next name's to show.
  const strain = this.drag ? clamp(this.pos - this.stage.index, -0.5, 0.5) / (this.max || 1) : 0;
  this.stage.follow(strain, this.vel);
  if (this.stage.aim(this.goal, this.efforts, this.drag ? Math.abs(this.vel) : 0)) this.kick();
  this.button.setLevel(clamp(this.pos, 0, this.max));
 }
}

window.EffortSlider = EffortSlider;
})();
