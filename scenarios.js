(() => {
'use strict';

// What an empty chat can begin with: a few plain lines under the message field, other ones in Chat than in Ghost. Each
// ends in an example of what it is about, and the examples turn into others one after another, a line at a time, so it
// is seen that anything can stand there. A line pressed flies into the field and lands as the message, its example
// selected: the user types their own over it, or sends it as it is. Words of the user's own put the lines away, an
// empty field brings them back. The lines are on the page only while the chat is empty and there is a model to write to.
// Two of the four are the user's own, where there are such (scenarios-own.js); no line comes again before all the others
// of its space have been there, after a restart either.
const LINES = {
 chat: ['explain', 'weak', 'check', 'widget', 'teach', 'table', 'if', 'choose', 'argue', 'plan', 'simple', 'week'],
 ghost: ['site', 'report', 'folder', 'app', 'prices', 'game', 'gather', 'morning', 'why', 'slides', 'rename', 'watch'],
};
const COUNT = 4, OWN = 2;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const IN = { duration: 620, stagger: 70, delay: 60, blur: 8, rise: 12, side: 18 };
const OUT = { duration: 200, stagger: 22, blur: 6 };
// From one space to the other the lines change in one place: the old ones are gone before the new can be read.
const CROSS = { out: 130, delay: 110, duration: 460, stagger: 45 };
// How long an example stands before the next line's turns, and the turn itself.
const TURN = { every: 2600, first: 2200, duration: 460 };
const FLIGHT = { duration: 460, fade: 110 };
const KEY = 'openghost.scenarios', NEXT = 'openghost.scenarios.next';
// How long the empty chat has stood before new lines of the user's own are asked for.
const CALM = 2500;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = v => Math.min(1, Math.max(0, v));
const glide = t => 1 - (1 - t) ** 3.2;

function element(tag, className, text) {
 const el = document.createElement(tag);
 if (className) el.className = className;
 if (text != null) el.textContent = text;
 return el;
}

// «Do this with {one|another|a third}»: what stands before the example, and the examples.
function read(mode, name) {
 const [, lead, examples] = I18n.t(`scenario.${mode}.${name}`).match(/^(.*)\{(.*)\}$/s) || [];
 return { lead: lead || '', examples: (examples || '').split('|') };
}

// The example of a message just placed, there to be replaced: instead of the plain wash of a selection it lies on a soft
// tab of its own, and a calm run of colour goes through its letters. It is the selection still: a key typed replaces it.
// The field's letters are drawn by its mirror (composer-text.js), so the word is hidden there and drawn here in its
// place. It ends with the first change of the text or of what is selected.
const BLANK = { in: 420, out: 180, name: 'scenario-blank' };
class Blank {
 constructor(field) {
  this.field = field;
  this.input = field.querySelector('.composer-input');
  this.mirror = field.querySelector('.composer-mirror-lines');
  this.el = null;
  this.check = this.check.bind(this);
  this.size = new ResizeObserver(() => { if (this.el) this.lay(); });
  this.redrawn = new MutationObserver(() => { if (this.el) { this.check(); if (this.el) this.lay(); } });
 }

 show(from, to) {
  this.end(true);
  // highlight.js has the name Highlight for its code colours; the browser's own is kept as MarkHighlight.
  if (!CSS.highlights || !window.MarkHighlight) return;
  Object.assign(this, { from, to, value: this.input.value });
  if (from >= to || this.input.selectionStart !== from || this.input.selectionEnd !== to) return;
  const el = this.el = element('span', 'scenario-pick');
  el.setAttribute('aria-hidden', 'true');
  el.append(element('span', 'scenario-pick-word', this.value.slice(from, to)));
  this.field.append(el);
  if (!this.lay()) return;
  this.field.classList.add('has-pick');
  document.addEventListener('selectionchange', this.check);
  this.input.addEventListener('input', this.check);
  this.size.observe(this.field);
  this.redrawn.observe(this.mirror, { childList: true, subtree: true, characterData: true });
  if (!reducedMotion()) el.animate([{ opacity: 0, '--tab': '0.7' }, { opacity: 1, '--tab': '1' }], { duration: BLANK.in, easing: EASE });
 }

 // Over the word where the mirror has it. A word that goes over two lines, or is not drawn there, stays a plain selection.
 lay() {
  const range = document.createRange(), walk = document.createTreeWalker(this.mirror, NodeFilter.SHOW_TEXT);
  let at = 0, start = false, end = false;
  for (let node = walk.nextNode(); node && !end; node = walk.nextNode()) {
   const size = node.data.length;
   if (!start && this.from < at + size) { range.setStart(node, this.from - at); start = true; }
   if (start && this.to <= at + size) { range.setEnd(node, this.to - at); end = true; }
   at += size;
  }
  const boxes = end ? range.getClientRects() : [], home = this.field.getBoundingClientRect(), box = boxes[0];
  if (!box || [...boxes].some(one => Math.abs(one.top - box.top) > 2) || range.toString() !== this.value.slice(this.from, this.to)) { this.end(true); return false; }
  const all = range.getBoundingClientRect();
  Object.assign(this.el.style, { left: `${all.left - home.left}px`, top: `${all.top - home.top}px`, width: `${all.width}px`, height: `${all.height}px`, lineHeight: `${all.height}px` });
  CSS.highlights.set(BLANK.name, new window.MarkHighlight(range));
  return true;
 }

 check() {
  if (this.input.value !== this.value) this.end(false, true);
  else if (this.input.selectionStart !== this.from || this.input.selectionEnd !== this.to) this.end();
 }

 end(now = false, replaced = false) {
  const el = this.el;
  if (!el) return;
  this.el = null;
  document.removeEventListener('selectionchange', this.check);
  this.input.removeEventListener('input', this.check);
  this.size.disconnect();
  this.redrawn.disconnect();
  this.field.classList.remove('has-pick');
  CSS.highlights.delete(BLANK.name);
  if (replaced) el.classList.add('is-replaced');
  if (now || reducedMotion()) { el.remove(); return; }
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: BLANK.out, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}).then(() => el.remove());
 }
}

class Scenarios {
 // `mode`: which space the empty chat is in; `ready`: whether there is a model to write to; `empty`: whether the field
 // holds nothing; `place`: puts a message into it with a part of it selected; `own`: the lines made for this user.
 constructor({ main, composer, field, mode, ready, empty, place, own = null }) {
  Object.assign(this, { main, composer, field, mode, ready, empty, place, own });
  this.blank = new Blank(field);
  this.list = null;
  this.shown = '';
  this.flying = null;
  // Where in the lines of each space the next empty chat begins, so that all of them are met in time.
  this.next = { chat: 0, ghost: 0 };
  try { for (const [name, at] of Object.entries(JSON.parse(localStorage.getItem(NEXT)) || {})) if (LINES[name]) this.next[name] = Math.max(0, Math.floor(at) || 0) % LINES[name].length; } catch {}
  this.listeners = new Set();
  try { this.on = localStorage.getItem(KEY) !== 'off'; } catch { this.on = true; }
  new MutationObserver(() => this.sync()).observe(main, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('splashend', () => this.sync(), { once: true });
  this.sync();
 }

 setOn(on) {
  this.on = !!on;
  try { on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, 'off'); } catch {}
  for (const listener of this.listeners) listener(this.on);
  this.sync();
 }

 onChange(listener) { this.listeners.add(listener); }

 sync() {
  const fits = this.on && this.main.classList.contains('is-empty') && this.ready();
  if (this.main.classList.contains('has-scenarios') !== fits) this.main.classList.toggle('has-scenarios', fits);
  const want = fits && !document.documentElement.classList.contains('is-splash') && this.empty() ? this.mode() : '';
  if (want === this.shown) return;
  const from = this.shown;
  this.shown = want;
  const side = from && want ? (want === 'ghost' ? 1 : -1) : 0;
  this.leave(side);
  if (want) this.enter(want, side);
 }

 enter(mode, side) {
  // The same lines again after a few words typed and wiped out; the next ones in the next empty chat.
  if (this.kept?.mode !== mode || !this.main.classList.contains('is-empty')) {
   const names = LINES[mode], at = this.next[mode], own = this.own?.take(mode, OWN) || [], count = COUNT - own.length;
   this.kept = { mode, lines: [...own, ...Array.from({ length: count }, (_, k) => read(mode, names[(at + k) % names.length]))] };
   this.next[mode] = (at + count) % names.length;
   try { localStorage.setItem(NEXT, JSON.stringify(this.next)); } catch {}
  }
  const list = this.list = element('div', `scenario-list is-${mode}`);
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', I18n.t('scenario.label'));
  this.lines = this.kept.lines.map(({ lead, examples }) => {
   const line = element('button', 'scenario-line');
   line.type = 'button';
   const words = element('span', 'scenario-words'), blank = element('span', 'scenario-blank');
   blank.append(element('span', 'scenario-example', examples[0]));
   words.append(element('span', 'scenario-lead', lead), blank);
   line.append(words);
   const item = { line, words, blank, lead, examples, at: 0 };
   line.setAttribute('aria-label', lead + examples[0]);
   line.addEventListener('click', () => this.pick(item));
   line.addEventListener('focus', () => { if (line.matches(':focus-visible')) this.ghost?.look(0, 2.2, 1400); });
   list.append(line);
   return item;
  });
  // A press on a line is not a press on the field it hangs under.
  list.addEventListener('mousedown', event => event.stopPropagation());
  this.composer.append(list);
  if (!reducedMotion()) this.lines.forEach(({ line }, k) => line.animate([
   { opacity: 0, filter: side ? 'none' : `blur(${IN.blur}px)`, transform: side ? `translateX(${side * IN.side}px)` : `translateY(${IN.rise}px)` },
   { opacity: 1, filter: side ? 'none' : 'blur(0px)', transform: 'none' },
  ], side ? { duration: CROSS.duration, delay: CROSS.delay + k * CROSS.stagger, easing: EASE, fill: 'backwards' } : { duration: IN.duration, delay: IN.delay + k * IN.stagger, easing: EASE, fill: 'backwards' }));
  this.turning = 0;
  clearInterval(this.timer);
  clearTimeout(this.wait);
  clearTimeout(this.asking);
  this.asking = setTimeout(() => { if (this.list && !document.hidden) this.own?.make().catch(() => {}); }, CALM);
  if (!reducedMotion()) this.wait = setTimeout(() => { this.turn(); this.timer = setInterval(() => this.turn(), TURN.every); }, TURN.first);
 }

 leave(side = 0) {
  const list = this.list;
  clearInterval(this.timer);
  clearTimeout(this.wait);
  if (!list) return;
  this.list = null;
  if (!this.main.classList.contains('is-empty')) this.kept = null;
  list.inert = true;
  list.classList.add('is-leaving');
  if (reducedMotion()) { list.remove(); return; }
  const lines = [...list.children].filter(line => line !== this.flying?.line);
  Promise.all(lines.map((line, k) => line.animate([{}, { opacity: 0, ...(side ? { transform: `translateX(${-side * IN.side}px)` } : { filter: `blur(${OUT.blur}px)` }) }],
   { duration: side ? CROSS.out : OUT.duration, delay: side ? 0 : k * OUT.stagger, easing: 'ease-out', fill: 'both' }).finished)).catch(() => {}).then(() => list.remove());
 }

 // The next line's example gives way to its next one. They stand still while one is being chosen, and while the window
 // is out of sight.
 turn() {
  if (!this.list || document.hidden || !document.hasFocus() || this.list.matches(':hover, :focus-within')) return;
  const shown = this.lines.filter(item => item.line.offsetParent);
  if (!shown.length) return;
  const item = shown[this.turning++ % shown.length];
  if (item.examples.length < 2) return;
  item.at = (item.at + 1) % item.examples.length;
  const old = item.blank.lastElementChild, now = element('span', 'scenario-example', item.examples[item.at]), timing = { duration: TURN.duration, easing: EASE };
  old.classList.add('is-turning', 'is-old');
  now.classList.add('is-turning');
  item.blank.append(now);
  item.line.setAttribute('aria-label', item.lead + item.examples[item.at]);
  now.animate([{ opacity: 0, filter: 'blur(5px)', transform: 'translateY(0.6em)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], timing).finished.catch(() => {}).then(() => now.classList.remove('is-turning'));
  old.animate([{ opacity: 1, filter: 'blur(0px)', transform: 'none' }, { opacity: 0, filter: 'blur(5px)', transform: 'translateY(-0.6em)' }], { ...timing, duration: TURN.duration * 0.6, fill: 'forwards' }).finished.catch(() => {}).then(() => old.remove());
 }

 get ghost() { return this.main.querySelector('.welcome ghost-thinking'); }

 pick(item) {
  if (this.flying) return;
  const text = item.lead + item.examples[item.at], from = item.words.getBoundingClientRect(), still = reducedMotion();
  let copy = null;
  if (!still) {
   copy = element('div', 'scenario-flight');
   copy.append(element('span', 'scenario-lead', item.lead), element('span', 'scenario-blank', item.examples[item.at]));
   const style = getComputedStyle(item.words);
   copy.style.font = style.font;
   copy.style.letterSpacing = style.letterSpacing;
   item.line.style.visibility = 'hidden';
   this.flying = item;
   this.field.classList.add('is-landing');
   document.body.append(copy);
   this.ghost?.look(0, 2.2, FLIGHT.duration + 700);
  }
  // The message is in the field at once, unseen until the line has come: whatever the field grows to meanwhile, the
  // line is led to where its first word stands.
  this.place(text, item.lead.length, text.length);
  if (still) { this.blank.show(item.lead.length, text.length); return; }
  const mirror = this.field.querySelector('.composer-mirror-lines'), start = performance.now();
  const frame = now => {
   const t = clamp((now - start) / FLIGHT.duration), p = glide(t), to = mirror.getBoundingClientRect();
   copy.style.transform = `translate(${from.left + (to.left - from.left) * p}px, ${from.top + (to.top - from.top) * p}px)`;
   copy.style.setProperty('--ink', p.toFixed(3));
   if (t < 1) { requestAnimationFrame(frame); return; }
   this.field.classList.remove('is-landing');
   this.flying = null;
   this.blank.show(item.lead.length, text.length);
   this.ghost?.blink?.();
   copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLIGHT.fade, fill: 'forwards' }).finished.catch(() => {}).then(() => copy.remove());
  };
  requestAnimationFrame(frame);
 }
}

Scenarios.LINES = LINES;
Scenarios.read = read;
window.Scenarios = Scenarios;
})();
