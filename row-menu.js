(() => {
'use strict';

// The small menu of a chat's row in the sidebar. The row itself keeps two buttons, the pin and three dots; the dots
// call this menu, which stands over the chat right beside the row: rename, the password, delete. It is the app's glass
// and comes and goes as the search and the usage panel do. Deleting asks twice, the way it always has: the first press
// turns the line into the question, the second deletes.
const OPEN = { duration: 133, easing: 'cubic-bezier(0.37, 0, 0.63, 1)' };
const CLOSE = { duration: 110, easing: 'ease-out', fill: 'forwards' };
// The menu turning into the lines of one of its lines: it goes to their size as they come out of a slight blur.
const TURN = { duration: 280, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const FROM = { opacity: 0, transform: 'scale(1.09, 0.96)', filter: 'blur(4px)' };
const REST = { opacity: 1, transform: 'none', filter: 'blur(0px)' };
const AWAY = { opacity: 0, transform: 'scale(1.06)', filter: 'blur(12px)' };
const CONFIRM_TIME = 4000;
// The menu keeps this far from the row and from the window's edges.
const GAP = 16;
const EDGE = 8;

// The highlight follows the pointer on the springs the list of chats has: it keeps its speed from line to line, and
// fades in and out.
const GLIDE_SPRING = [520, 40];
const FADE_SPRING = [320, 32];
function spring(s, goal, [k, c], dt) {
 const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
 for (let i = 0; i < steps; i++) { s[1] += ((goal - s[0]) * k - s[1] * c) * h; s[0] += s[1] * h; }
 if (Math.abs(goal - s[0]) < 0.01 && Math.abs(s[1]) < 0.05) { s[0] = goal; s[1] = 0; return false; }
 return true;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

class RowMenu {
 // items(id): the lines to show; act(name, id, row, from, value): one was chosen. The password card can grow from this
 // menu. A line with `lines` of its own turns the menu into them, and `value` comes back with the one chosen there.
 constructor({ items, act, scroller }) {
  Object.assign(this, { items, act });
  this.id = '';
  this.pending = '';
  this.opening = 0;
  this.row = null;
  this.button = null;
  this.armed = null;
  this.timer = 0;
  this.leaving = null;
  // The highlight: where it is and how fast it goes, how much of it shows, and the line it is going to.
  this.g = { y: [0, 0], o: [0, 0] };
  this.pointed = null;
  this.raf = 0;
  this.last = 0;
  this.tick = this.tick.bind(this);
  const root = this.root = Object.assign(document.createElement('div'), { className: 'row-menu glass-lens' });
  root.setAttribute('popover', 'manual');
  root.setAttribute('role', 'menu');
  document.body.append(root);
  root.addEventListener('click', event => {
   const line = event.target.closest('.row-menu-line');
   if (line && !line.disabled) this.choose(line);
  });
  root.addEventListener('keydown', event => this.onKey(event));
  root.addEventListener('pointermove', event => this.point(event.target.closest?.('.row-menu-line:not(:disabled)') || null));
  root.addEventListener('pointerleave', () => this.point(null));
  root.addEventListener('focusin', event => this.point(event.target.closest?.('.row-menu-line') || null));
  // A press anywhere else puts the menu away; the dots themselves toggle it.
  document.addEventListener('pointerdown', event => {
   if ((this.id || this.pending) && !root.contains(event.target) && !event.target.closest?.('[data-action="more"]')) this.close();
  }, true);
  document.addEventListener('keydown', event => {
   if (this.pending && event.key === 'Escape' && !event.isComposing) { event.preventDefault(); this.close(true); }
  });
  window.addEventListener('resize', () => this.close(true));
  scroller?.addEventListener('scroll', () => this.close(), { passive: true });
 }

 toggle(id, row, button) {
  if (this.id === id || this.pending === id) { this.close(); return; }
  this.open(id, row, button);
 }

 async open(id, row, button, point = null) {
  this.finish();
  const request = ++this.opening;
  this.pending = id;
  let lines;
  try { lines = await this.items(id); } catch { if (request === this.opening) this.pending = ''; return false; }
  if (request !== this.opening) return false;
  this.pending = '';
  if (!lines?.length || row?.isConnected === false || button?.isConnected === false) return false;
  this.show(id, row, button, lines, point);
  return true;
 }

 show(id, row, button, lines, point = null) {
  Object.assign(this, { id, row, button, spot: point });
  this.root.replaceChildren(...this.fill(lines));
  this.root.showPopover();
  this.place(point);
  row.classList.add('is-carding');
  button.setAttribute('aria-expanded', 'true');
  this.root.querySelector('.row-menu-line:not(:disabled)')?.focus({ preventScroll: true });
  this.root.animate(reducedMotion() ? [{ opacity: 0 }, { opacity: 1 }] : [FROM, REST], OPEN);
 }

 // The lines as buttons, with the highlight that goes between them.
 fill(lines) {
  this.glide = Object.assign(document.createElement('span'), { className: 'row-menu-glide' });
  this.glide.setAttribute('aria-hidden', 'true');
  this.g = { y: [0, 0], o: [0, 0] };
  this.pointed = null;
  return [this.glide, ...lines.map(({ name, label, icon, disabled, title, lines: more, value }) => {
   const line = Object.assign(document.createElement('button'), { type: 'button', className: `row-menu-line is-${name}${icon ? '' : ' is-no-icon'}`, disabled: !!disabled, title: title || '' });
   line.dataset.name = name;
   line.setAttribute('role', 'menuitem');
   if (more) line.setAttribute('aria-haspopup', 'menu');
   Object.assign(line, { __lines: more, __value: value });
   line.innerHTML = `${icon || ''}<span class="row-menu-word"></span>`;
   line.querySelector('.row-menu-word').textContent = label;
   return line;
  })];
 }

 // The menu turns into the lines of one of its lines, where it stands. They may be many, so they scroll.
 turn(lines) {
  const size = () => { const { width, height, left, top } = getComputedStyle(this.root); return { width, height, left, top }; };
  const was = size(), list = Object.assign(document.createElement('div'), { className: 'row-menu-list' });
  list.append(...this.fill(lines));
  this.root.replaceChildren(list);
  this.place(this.spot);
  list.querySelector('.row-menu-line:not(:disabled)')?.focus({ preventScroll: true });
  if (reducedMotion()) { list.animate([{ opacity: 0 }, { opacity: 1 }], OPEN); return; }
  this.root.animate([{ ...was, overflow: 'hidden' }, { ...size(), overflow: 'hidden' }], TURN);
  list.animate([{ opacity: 0, filter: 'blur(4px)', transform: 'translateX(10px)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], TURN);
 }

 // The menu stands at the pointer when opened via context menu, or right of the row beside the three dots.
 place(point = null) {
  const root = this.root;
  if (point) {
   const left = Math.round(Math.min(Math.max(EDGE, point.x + 2), innerWidth - root.offsetWidth - EDGE));
   const top = Math.round(Math.min(Math.max(EDGE, point.y + 2), innerHeight - root.offsetHeight - EDGE));
   Object.assign(root.style, { left: `${left}px`, top: `${top}px` });
   return;
  }
  const rect = this.row.getBoundingClientRect();
  const left = Math.round(Math.min(rect.right + GAP, innerWidth - root.offsetWidth - EDGE));
  const top = Math.round(Math.min(Math.max(EDGE, rect.top + rect.height / 2 - 24), innerHeight - root.offsetHeight - EDGE));
  Object.assign(root.style, { left: `${left}px`, top: `${top}px` });
 }

 // The highlight goes to the line under the pointer or the keys.
 point(line) {
  if (line === this.pointed) return;
  this.pointed = line;
  if (this.raf) return;
  this.last = performance.now();
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  this.raf = 0;
  const glide = this.glide, line = this.pointed?.isConnected ? this.pointed : null;
  if (!glide?.isConnected) return;
  const dt = Math.min(Math.max((now - this.last) / 1000, 0), 0.032), g = this.g;
  this.last = now;
  let moving = false;
  if (reducedMotion()) {
   if (line) g.y = [line.offsetTop, 0];
   g.o = [line ? 1 : 0, 0];
  } else {
   // Coming in, it appears on its line and fades up there; it slides only from line to line.
   if (line && g.o[0] < 0.02) g.y = [line.offsetTop, 0];
   if (line) moving = spring(g.y, line.offsetTop, GLIDE_SPRING, dt) || moving;
   moving = spring(g.o, line ? 1 : 0, FADE_SPRING, dt) || moving;
  }
  glide.style.transform = `translateY(${g.y[0].toFixed(2)}px)`;
  glide.style.opacity = Math.min(1, Math.max(0, g.o[0])).toFixed(3);
  if (moving) this.raf = requestAnimationFrame(this.tick);
 }

 choose(line) {
  const name = line.dataset.name;
  if (line.__lines) { this.turn(line.__lines()); return; }
  // A reset is complete only when it is on disk. Keep the menu open on failure so it can be retried.
  if (name === 'permissions') {
   const { id, row } = this;
   if (line.disabled) return;
   line.disabled = true;
   line.querySelector('.row-menu-word').textContent = I18n.t('approve.resetting');
   Promise.resolve().then(() => this.act(name, id, row)).then(() => {
    if (this.id !== id || !this.root.contains(line)) return;
    this.close(true);
    row?.focus({ preventScroll: true });
   }, () => {
    if (this.id !== id || !this.root.contains(line)) return;
    line.disabled = false;
    line.querySelector('.row-menu-word').textContent = I18n.t('approve.resetFailed');
    line.focus({ preventScroll: true });
   });
   return;
  }
  // Deleting asks twice.
  if (name === 'delete' && this.armed !== line) {
   this.armed = line;
   line.classList.add('is-confirming');
   line.querySelector('.row-menu-word').textContent = I18n.t('chat.deleteConfirm');
   clearTimeout(this.timer);
   this.timer = setTimeout(() => {
    if (this.armed !== line) return;
    this.armed = null;
    line.classList.remove('is-confirming');
    line.querySelector('.row-menu-word').textContent = I18n.t('chat.delete');
   }, CONFIRM_TIME);
   return;
  }
  const { id, row } = this;
  let from = null;
  if (name === 'lock') {
   const style = getComputedStyle(this.root), content = document.createElement('div');
   content.className = 'lock-menu-content';
   content.append(...[...this.root.children].map(node => node.cloneNode(true)));
   from = { rect: this.root.getBoundingClientRect(), radius: style.borderRadius, padding: style.padding, content };
  }
  this.close(true);
  this.act(name, id, row, from, line.__value);
 }

 onKey(event) {
  if (event.key === 'Escape') {
   event.preventDefault();
   const row = this.row;
   this.close();
   row?.focus({ preventScroll: true });
   return;
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const lines = [...this.root.querySelectorAll('.row-menu-line:not(:disabled)')], at = lines.indexOf(document.activeElement);
  const next = lines[(Math.max(0, at) + step + lines.length) % lines.length];
  next?.focus({ preventScroll: true });
  next?.scrollIntoView({ block: 'nearest' });
 }

 close(instant = false) {
  this.opening++;
  this.pending = '';
  if (!this.id) return;
  this.release();
  if (instant || !this.root.matches(':popover-open')) { this.finish(); return; }
  const gone = this.leaving = this.root.animate(reducedMotion() ? { opacity: 0 } : AWAY, CLOSE);
  const done = () => { if (this.leaving === gone) this.finish(); };
  gone.finished.then(done, done);
 }

 // The menu lets go of its row.
 release() {
  clearTimeout(this.timer);
  this.armed = null;
  this.row?.classList.remove('is-carding');
  this.button?.setAttribute('aria-expanded', 'false');
  this.id = '';
 }

 finish() {
  this.opening++;
  this.pending = '';
  if (this.id) this.release();
  this.leaving = null;
  for (const animation of this.root.getAnimations()) animation.cancel();
  if (this.root.matches(':popover-open')) this.root.hidePopover();
 }
}

window.RowMenu = RowMenu;
})();
