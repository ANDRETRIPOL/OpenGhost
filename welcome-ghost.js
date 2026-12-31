(() => {
'use strict';

const LEAVE_TIME = 520;
const FLIGHT = {
 duration: 720,
 x: 'cubic-bezier(0.5, 0, 0.3, 1)',
 y: 'cubic-bezier(0.25, 0.7, 0.3, 1)',
 scale: 'cubic-bezier(0.45, 0, 0.3, 1)',
 tilt: 8,
};
const HANDOFF = { duration: 160, easing: 'ease', fill: 'forwards' };
const EYES = { x: 4, up: 2.4, down: 2.2, center: 0.49, reach: 90 };
const TYPING_GAZE = 1400;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

class WelcomeGhost {
 constructor({ main, root, input }) {
  this.main = main;
  this.root = root;
  this.flight = root.querySelector('.welcome-flight');
  this.ghost = null;
  this.shown = false;
  this.generation = 0;
  this.timer = 0;
  this.frame = 0;
  new MutationObserver(() => this.sync()).observe(main, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('pointermove', event => this.lookAt(event.clientX, event.clientY), { passive: true });
  input.addEventListener('input', () => {
   if (this.shown) this.ghost?.look(0, EYES.down, TYPING_GAZE);
  });
  this.sync();
 }

 // The search has opened over the chat, and the ghost would only shine through its glass: it flies up and sits on the
 // panel's upper edge (`edge`: { x, y }), looking down at what is typed. With no edge it goes back to its place.
 perch(edge) {
  const el = this.flight, { ghost } = this;
  if (!this.shown || !ghost) return false;
  const was = this.sits, now = getComputedStyle(el), from = { translate: now.translate, scale: now.scale, opacity: now.opacity };
  if (!edge && !was) return false;
  const base = this.root.getBoundingClientRect(), size = 0.6, to = edge
   ? { translate: `${(edge.x - base.left - base.width / 2).toFixed(1)}px ${(edge.y - base.bottom + 3 + base.height * (1 - size) / 2 * 0).toFixed(1)}px`, scale: String(size), opacity: '1' }
   : { translate: '0px 0px', scale: '1', opacity: '1' };
  this.sits = !!edge;
  // The height of this very edge: the window may have changed since the last search.
  this.seat = edge ? edge.y - base.bottom + 3 : 0;
  el.style.transformOrigin = '50% 100%';
  this.hop?.cancel();
  const frames = reducedMotion() ? [to, to] : [from, to];
  this.hop = el.animate(frames, { duration: reducedMotion() ? 0 : edge ? 620 : 520, easing: edge ? 'cubic-bezier(0.34, 1.28, 0.5, 1)' : 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' });
  if (!edge) { const own = this.hop; own.finished.then(() => { if (this.hop === own) this.settle(); }, () => {}); }
  ghost.look(edge ? -EYES.x : 0, edge ? EYES.down : 0, edge ? 60000 : 400);
  return true;
 }

 // Off the edge and into the panel, where it goes on in the picture (search-sky.js), or back out of it.
 dive(on) {
  if (!this.sits || !this.hop) return;
  const el = this.flight, now = getComputedStyle(el), [x, y] = now.translate.split(' ').map(parseFloat);
  const seat = this.seat || y || 0;
  this.hop = (old => { const next = el.animate([{ translate: now.translate, scale: now.scale, opacity: now.opacity }, { translate: `${x || 0}px ${seat + (on ? 64 : 0)}px`, scale: '0.6', opacity: on ? '0' : '1' }], { duration: reducedMotion() ? 0 : 380, easing: on ? 'cubic-bezier(0.5, 0, 0.8, 0.5)' : 'cubic-bezier(0.34, 1.4, 0.5, 1)', fill: 'forwards' }); old.cancel(); return next; })(this.hop);
 }

 sync() {
  const empty = this.main.classList.contains('is-empty');
  if (empty === this.shown) return;
  this.shown = empty;
  if (empty) this.enter();
  else this.leave();
 }

 enter() {
  this.reset();
  this.ghost = document.createElement('ghost-thinking');
  this.flight.append(this.ghost);
  void this.root.offsetWidth;
  this.root.classList.add('is-shown');
 }

 leave() {
  const generation = this.generation, ghost = this.ghost, status = this.status();
  // A window too low for the welcome hides it; with nothing on screen to fly, the thread's own ghost shows at once.
  if (!ghost || reducedMotion() || !this.flight.getBoundingClientRect().width) { this.reset(); return; }
  if (!status) {
   this.root.classList.replace('is-shown', 'is-leaving');
   ghost.look(0, -EYES.up, LEAVE_TIME);
   this.timer = setTimeout(() => this.reset(), LEAVE_TIME);
   return;
  }
  // Still on its way back from the search, it sets off from its own place.
  this.settle();
  this.root.classList.replace('is-shown', 'is-flying');
  // The welcome stands where the composer's height puts it, and a long message leaves a shorter composer behind: its place
  // is held for the flight. Wherever the agent's ghost moves meanwhile, the flight bends to meet it (see follow).
  this.root.style.top = `${this.root.offsetTop}px`;
  this.root.style.left = `${this.root.offsetLeft}px`;
  status.classList.add('is-arriving');
  for (const animation of status.getAnimations()) animation.finish();
  const target = status.querySelector('ghost-thinking');
  const from = this.flight.getBoundingClientRect(), to = target.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const timing = { duration: FLIGHT.duration, fill: 'forwards' }, len = Math.hypot(dx, dy) || 1;
  ghost.look(dx / len * EYES.x, dy / len * EYES.up, FLIGHT.duration);
  const flight = this.root.animate({ translate: ['0 0', `${dx}px 0`] }, { ...timing, easing: FLIGHT.x });
  const fall = this.flight.animate({ translate: ['0 0', `0 ${dy}px`] }, { ...timing, easing: FLIGHT.y });
  this.flight.animate({ scale: [1, to.width / from.width] }, { ...timing, easing: FLIGHT.scale });
  this.flight.animate({ rotate: ['0deg', `${Math.sign(dx) * FLIGHT.tilt}deg`, '0deg'], offset: [0, 0.4, 1] }, { duration: FLIGHT.duration, easing: 'ease-in-out' });
  this.follow(generation, target, to, flight, fall);
  flight.finished.then(() => {
   if (generation !== this.generation) return;
   this.landed(status);
   return this.root.animate({ opacity: [1, 0] }, HANDOFF).finished.then(() => {
    if (generation === this.generation) this.reset();
   });
  }).catch(() => {});
 }

 // The agent's ghost shows in its place; the line of the work waits for that (agent-line.js).
 landed(status) {
  status.classList.remove('is-arriving');
  status.dispatchEvent(new Event('ghost-landed'));
 }

 // How far the agent's ghost has moved since the flight set off, added in step with the flight along each axis, so the
 // welcome lands on it wherever it is now and stays on it while it fades.
 follow(generation, target, to, flight, fall) {
  const step = () => {
   if (generation !== this.generation) return;
   const now = target.getBoundingClientRect(), x = now.left - to.left, y = now.top - to.top;
   const along = animation => animation.effect.getComputedTiming().progress ?? 1;
   this.root.style.transform = x || y ? `translate(${x * along(flight)}px, ${y * along(fall)}px)` : '';
   this.frame = requestAnimationFrame(step);
  };
  this.frame = requestAnimationFrame(step);
 }

 status() {
  const status = this.main.querySelector('.thread-list:not(.is-parked) > .message.is-assistant:last-child > .message-status');
  return status && !status.classList.contains('is-leaving') && status.querySelector('ghost-thinking') ? status : null;
 }

 // The search's seat is given up, and what it changed with it. On the edge the ghost shrinks about its feet; in flight it
 // shrinks about its middle, or it comes down lower than its place and leaps up into it.
 settle() {
  this.hop?.cancel();
  this.hop = null;
  this.sits = false;
  this.flight.style.transformOrigin = '';
 }

 reset() {
  this.settle();
  this.generation++;
  clearTimeout(this.timer);
  cancelAnimationFrame(this.frame);
  this.root.style.top = this.root.style.left = this.root.style.transform = '';
  for (const animation of this.root.getAnimations({ subtree: true })) animation.cancel();
  for (const status of this.main.querySelectorAll('.message-status.is-arriving')) this.landed(status);
  this.root.classList.remove('is-shown', 'is-leaving', 'is-flying');
  this.ghost?.remove();
  this.ghost = null;
 }

 lookAt(x, y) {
  if (this.sits) return;
  if (!this.shown || !this.ghost) return;
  const box = this.root.getBoundingClientRect();
  const dx = x - (box.left + box.width / 2), dy = y - (box.top + box.height * EYES.center);
  const len = Math.hypot(dx, dy) || 1, reach = len / (len + EYES.reach);
  this.ghost.look(dx / len * reach * EYES.x, dy / len * reach * (dy < 0 ? EYES.up : EYES.down));
 }
}

window.WelcomeGhost = WelcomeGhost;
})();
