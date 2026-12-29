(() => {
'use strict';

// Under what the search found: the search by meaning offered, the way there and its end, each a small scene
// (search-sky.js). After that there is nothing here, only stars in the magnifier: the search just finds more.
const LATER = 'openghost.search.sense.later';
const SIGN = '<svg class="mind-star" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M4.4 12.6 8.7 5.4M8.7 5.4l5 3.4" opacity=".6"/><circle cx="4.2" cy="13" r="1.5" fill="currentColor" stroke="none"/><circle cx="8.8" cy="5.1" r="1.9" fill="currentColor" stroke="none"/><circle cx="14" cy="9" r="1.3" fill="currentColor" stroke="none"/></svg>';
const mb = bytes => Math.round(bytes / 1e6);
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

class SearchMind {
 constructor(root, { panel, lens, titleOf, ghost = null, onOver = null, onProgress = null }) {
  Object.assign(this, { root, panel, lens, titleOf, ghost, onOver, onProgress });
  this.bridge = window.openghost?.search;
  this.state = null;
  this.asked = this.none = this.ending = false;
  root.hidden = true;
  if (!this.bridge) return;
  root.innerHTML = `
   <div class="mind-in">
    <canvas class="mind-sky" aria-hidden="true"></canvas>
    <div class="mind-row">
     <span class="mind-words"><span class="mind-title"></span><span class="mind-hint"></span></span>
     <span class="mind-count" hidden><b></b><i></i></span>
     <button type="button" class="mind-button is-quiet" tabindex="-1"></button>
     <button type="button" class="mind-button is-main" tabindex="-1"></button>
    </div>
   </div>`;
  const $ = name => root.querySelector(name);
  Object.assign(this, { title: $('.mind-title'), hint: $('.mind-hint'), count: $('.mind-count'), quiet: $('.is-quiet'), main: $('.is-main'), canvas: $('.mind-sky') });
  this.main.addEventListener('click', () => this.bridge.on());
  this.quiet.addEventListener('click', () => {
   if (this.state?.stage === 'loading') { this.bridge.cancel(); return; }
   try { localStorage.setItem(LATER, '1'); } catch {}
   this.paint();
  });
  this.height = new SmoothHeight(root, $('.mind-in'));
  this.bridge.watch(state => this.hear(state));
  this.bridge.state().then(state => state && this.hear(state), () => {});
 }

 // The search is open or shut: nothing is drawn while nobody looks.
 look(open) {
  this.open = open;
  if (!this.bridge) return;
  if (!open) { this.sky?.stop(); this.ending = this.folding = this.inside = false; }
  this.paint();
 }

 // Whether the offer stands under the empty field.
 get offers() {
  try { return this.state?.stage === 'off' && localStorage.getItem(LATER) !== '1'; } catch { return false; }
 }

 // What is typed, and whether nothing was found: the offer stands under an empty field, or under nothing found.
 ask(asked, none = false) {
  if (this.asked === asked && this.none === none) return;
  this.asked = asked;
  this.none = none;
  this.paint();
 }

 hide(on) {
  this.away = on;
  this.paint();
 }

 hear(state) {
  const was = this.state && (this.state.stage === 'reading' || this.state.deep && !!this.state.reading);
  this.state = state;
  this.onProgress?.(state.stage === 'loading' ? state.got / state.size : state.stage === 'reading' || state.deep ? state.share : null);
  if (was && state.stage === 'ready' && !state.deep && this.open && this.shown && !this.asked) this.finish();
  else if (state.stage !== 'ready') this.ending = false;
  this.paint(state.step);
 }

 // All is read: the pile goes into the magnifier, and it keeps a few stars of it.
 finish() {
  if (!this.sky || this.sky.scene !== 'read') return;
  this.ending = true;
  const own = this.canvas.getBoundingClientRect(), lens = this.lens.getBoundingClientRect();
  this.sky.end({ x: lens.left + lens.width * 0.42 - own.left, y: lens.top + lens.height * 0.42 - own.top }, () => {
   this.lens.classList.add('is-caught');
   setTimeout(() => this.lens.classList.remove('is-caught'), 1600);
   setTimeout(() => this.over(), 760);
  });
 }

 // The night lifts and the picture folds away, while the chats come out of the magnifier where it stood.
 over() {
  if (!this.ending) return;
  const { root } = this, tall = root.offsetHeight;
  this.folding = true;
  this.panel.classList.remove('is-watching');
  // The ghost has gone up out of the picture: it is on the edge again.
  if (this.inside) { this.inside = false; this.ghost?.dive(false); }
  this.onOver?.();
  const end = () => { this.folding = this.ending = false; root.style.height = ''; this.paint(); };
  if (reduced() || !this.open) { end(); return; }
  root.animate([{ height: `${tall}px`, opacity: 1 }, { opacity: 0, offset: 0.55 }, { height: '0px', opacity: 0 }], { duration: 600, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' }).finished.then(animation => { end(); animation.cancel(); }, end);
 }

 paint(step = null) {
  const { state } = this;
  if (!this.bridge || !state || this.folding) return;
  // The long chats are read to their end while the search already works: the same picture, under an empty field.
  const deep = state.stage === 'ready' && state.deep && !!state.reading && !this.asked;
  const stage = this.ending ? 'done' : deep ? 'reading' : state.stage, t = (key, values) => I18n.t(`search.sense${key}`, values), read = state.reading;
  this.lens.classList.toggle('has-mind', !!state.on && stage === 'ready' || stage === 'done');
  let later = false;
  try { later = localStorage.getItem(LATER) === '1'; } catch {}
  const busy = stage === 'loading' || stage === 'reading' || stage === 'done', offer = stage === 'off';
  // A few new messages are read in a blink: only a real reading is worth a picture.
  const small = stage === 'reading' && read && read.left < 24 && !this.shown;
  const shown = !this.away && !small && (busy || stage === 'failed' || stage === 'error' || (offer && (this.asked ? this.none : !later)));
  this.shown = shown;
  this.root.hidden = !shown;
  const tight = busy && this.asked, scene = shown && this.open && !tight ? (offer ? 'offer' : stage === 'loading' ? 'load' : stage === 'reading' ? 'read' : stage === 'done' ? 'end' : '') : '';
  // The ghost sitting on the panel is the one that flies in the picture: it is in one place at a time.
  const inside = scene && scene !== 'offer';
  if (this.open && !!inside !== !!this.inside) { this.inside = !!inside; this.ghost?.dive(!!inside); }
  if (!shown) { this.sky?.stop(); this.panel.classList.remove('is-watching'); return; }
  this.root.dataset.stage = stage;
  this.root.classList.toggle('is-tight', tight);
  this.root.classList.toggle('has-sky', !!scene);
  // While there is something to watch, the chats used last make room for it.
  this.panel.classList.toggle('is-watching', !!scene && !offer);
  const size = mb(state.size), title = stage === 'reading' && read?.now ? this.titleOf(read.now) : '';
  this.say(this.title, stage === 'loading' ? t('.loading') : stage === 'reading' ? title || t('.reading') : stage === 'done' ? t('.done') : stage === 'failed' ? t('.failed') : stage === 'error' ? t('.stopped') : t(''), stage === 'reading' || stage === 'done');
  this.say(this.hint, offer ? t('.hint', { size }) : deep ? t('.deep', { percent: Math.min(99, Math.floor(state.share * 100)) }) : stage === 'reading' && title ? t('.reading') : '');
  const [now, all] = stage === 'loading' ? [mb(state.got), size] : stage === 'reading' && read ? [deep ? read.ended : read.ready, read.total] : [0, 0];
  this.count.hidden = !all;
  if (all) { this.roll(this.count.firstChild, String(now)); this.say(this.count.lastChild, stage === 'loading' ? t('.of', { size: all }) : `/ ${all}`); }
  this.say(this.main, stage === 'failed' || stage === 'error' ? t('.again') : t('.on'));
  this.main.hidden = busy;
  this.say(this.quiet, stage === 'loading' ? t('.cancel') : t('.later'));
  this.quiet.hidden = !(stage === 'loading' || (offer && !this.asked));
  if (!scene) { this.sky?.stop(); return; }
  this.sky ||= new SearchSky(this.canvas);
  this.sky.door = this.canvas.clientWidth - 78;
  if (scene === 'offer') this.sky.offer(t('.pairs').split(';').map(pair => pair.split('|')));
  else if (scene === 'load') this.sky.load(state.got / state.size);
  else if (scene === 'read' && read) {
   const fresh = this.sky.scene !== 'read';
   this.sky.read(read.order || [], fresh ? read.known || [] : []);
   if (step?.event === 'done') this.sky.finish(step.id, step.near, step.whole);
   this.sky.at(read.now || null, step?.event === 'chat' ? step.words : null);
  }
  this.sky.wake();
 }

 // A line gives way to the next: the old one goes up into nothing, the new one comes from below.
 say(el, text, moving = false) {
  if (el.__text === text) return;
  el.__text = text;
  if (!moving || reduced() || !this.open) { el.textContent = text; return; }
  el.getAnimations().forEach(animation => animation.cancel());
  el.animate([{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateY(-7px)', filter: 'blur(3px)' }], { duration: 130, easing: 'ease-in', fill: 'forwards' }).finished.then(animation => {
   el.textContent = el.__text;
   animation.cancel();
   el.animate([{ opacity: 0, transform: 'translateY(8px)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, () => {});
 }

 // Only the figures that changed turn over.
 roll(el, text) {
  if (el.__text === text) return;
  el.__text = text;
  while (el.children.length > text.length) el.firstChild.remove();
  while (el.children.length < text.length) el.prepend(document.createElement('span'));
  [...text].forEach((sign, k) => {
   const own = el.children[k];
   if (own.textContent === sign) return;
   own.textContent = sign;
   if (!reduced() && this.open) own.animate([{ opacity: 0, transform: 'translateY(45%)', filter: 'blur(2px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  });
 }
}
SearchMind.SIGN = SIGN;

window.SearchMind = SearchMind;
})();
