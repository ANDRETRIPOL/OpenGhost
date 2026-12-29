(() => {
'use strict';

// What was typed leaves the field and lands in the very words it was found in, so one sees at once why a chat is there.
// The lines glide and the panel grows while the words are on their way: each word asks anew at every frame where its
// place is now, so it comes down on it exactly. Should its line go meanwhile, the word fades where it is.
const SHORT = { time: 500, step: 34, most: 8 }, LONG = { time: 780, step: 70, most: 8 };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
// Quick off the mark and slow at its place.
const ease = t => t < 0.5 ? 2.6 * t * t : 1 - (1 - t) ** 2.4 * 1.85;
const way = t => clamp(ease(clamp(t)));

class SearchWords {
 constructor({ panel, input, lens, results }) {
  Object.assign(this, { panel, input, lens, results });
  this.layer = Object.assign(document.createElement('div'), { className: 'spotlight-flights' });
  this.layer.setAttribute('aria-hidden', 'true');
  panel.append(this.layer);
  this.flights = [];
  this.pen = document.createElement('canvas').getContext('2d');
  this.raf = 0;
  this.tick = this.tick.bind(this);
 }

 // `rows`: the lines that have just come. The words found in them fly in from the field; a letter or two would be only a
 // flicker.
 found(rows) {
  if (reduced()) return;
  const query = this.input.value.toLowerCase(), style = getComputedStyle(this.input), size = parseFloat(style.fontSize), pad = parseFloat(style.paddingLeft);
  this.pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const marks = rows.flatMap(row => [...row.querySelectorAll('mark')]).filter(mark => mark.textContent.length > 2 && this.seen(mark)).slice(0, SHORT.most);
  marks.forEach((mark, k) => {
   // From the word it answers to, if the field holds it as it stands; else from the first one.
   const word = mark.textContent.toLowerCase(), typed = query.split(/\s+/).filter(Boolean), own = typed.find(one => word.startsWith(one.slice(0, 3))) || typed[0] || '', at = Math.max(0, query.indexOf(own));
   const x = pad + this.pen.measureText(this.input.value.slice(0, at)).width - this.input.scrollLeft;
   this.send(mark, () => { const box = this.input.getBoundingClientRect(); return { x: box.left + x, y: box.top + box.height / 2, size }; }, k * SHORT.step, SHORT.time, k);
  });
 }

 // After the reading: the names of the chats come out of the magnifier the stars went into.
 named(rows) {
  if (reduced()) return;
  rows.slice(0, LONG.most).forEach((row, k) => {
   const title = row.querySelector('.spotlight-row-title');
   for (const el of [row.querySelector('.spotlight-row-sign'), row.querySelector('.spotlight-row-time')]) el?.animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: k * LONG.step + LONG.time * 0.8, easing: 'cubic-bezier(0.34, 1.4, 0.5, 1)', fill: 'backwards' });
   if (title) this.send(title, () => { const box = this.lens.getBoundingClientRect(); return { x: box.left + box.width * 0.4, y: box.top + box.height * 0.42, size: 3 }; }, k * LONG.step, LONG.time, k, true);
  });
 }

 // The lines were written anew under the words on their way (another letter was typed): each takes the word that stands
 // in the place of its own now, and flies on.
 again() {
  for (const flight of this.flights) {
   if (flight.goal.isConnected || !flight.row?.isConnected) continue;
   const next = flight.row.querySelectorAll('mark')[flight.place];
   if (!next || !this.seen(next)) continue;
   flight.goal = next;
   flight.el.textContent = next.textContent;
   next.classList.add('is-awaited');
  }
 }

 // Whether a word can be seen in its line, which may be cut short, and in the list.
 seen(el) {
  const box = el.getBoundingClientRect(), line = el.parentElement.getBoundingClientRect(), list = this.results.getBoundingClientRect();
  return box.width > 0 && box.right <= line.right + 1 && box.top - list.top < 340;
 }

 send(goal, from, delay, time, k, whole = false) {
  const style = getComputedStyle(goal), el = document.createElement('span');
  el.className = 'spotlight-flight';
  el.textContent = whole ? goal.firstChild?.textContent || goal.textContent : goal.textContent;
  Object.assign(el.style, { font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, letterSpacing: style.letterSpacing, color: whole ? style.color : '', maxWidth: whole ? `${goal.clientWidth}px` : '' });
  this.layer.append(el);
  goal.classList.add('is-awaited');
  const row = whole ? null : goal.closest('.spotlight-row');
  this.flights.push({ row, place: row ? [...row.querySelectorAll('mark')].indexOf(goal) : 0, el, goal, from, t: -delay, time, size: parseFloat(style.fontSize), bow: 26 + (k % 4) * 11, tall: el.offsetHeight });
  if (!this.raf) { this.last = performance.now(); this.step(0); this.raf = requestAnimationFrame(this.tick); }
 }

 tick(now) {
  this.raf = 0;
  this.step(clamp(now - this.last, 0, 40));
  this.last = now;
  if (this.flights.length) this.raf = requestAnimationFrame(this.tick);
 }

 step(passed) {
  const base = this.panel.getBoundingClientRect(), near = this.panel.offsetWidth ? base.width / this.panel.offsetWidth : 1;
  // All places are asked for first and all words moved after, so the page is laid out once a frame.
  const now = this.flights.map(flight => ({ flight, box: flight.goal.isConnected ? flight.goal.getBoundingClientRect() : null, start: flight.from() }));
  for (const { flight, box, start } of now) {
   flight.t += passed;
   if (!box || !box.width) { this.drop(flight); continue; }
   const p = clamp(flight.t / flight.time), q = way(p), k0 = start.size / flight.size, k = mix(k0, 1, q);
   const x = mix((start.x - base.left) / near, (box.left - base.left) / near, q) + Math.sin(q * Math.PI) * flight.bow;
   const middle = mix((start.y - base.top) / near, (box.top + box.height / 2 - base.top) / near, q);
   flight.el.style.transform = `translate(${x.toFixed(2)}px, ${(middle - flight.tall * k / 2).toFixed(2)}px) scale(${k.toFixed(4)})`;
   flight.el.style.opacity = String(clamp(p / 0.1) * (flight.t < 0 ? 0 : 1));
   if (p >= 1) this.land(flight);
  }
  this.flights = this.flights.filter(flight => !flight.over);
 }

 // The word itself takes over from the one that flew, in the same frame.
 land(flight) {
  flight.over = true;
  flight.goal.classList.remove('is-awaited');
  flight.el.remove();
  if (flight.goal.tagName === 'MARK') flight.goal.classList.add('is-lit');
 }

 drop(flight) {
  flight.over = true;
  flight.goal.classList.remove('is-awaited');
  flight.el.animate([{ opacity: getComputedStyle(flight.el).opacity }, { opacity: 0 }], { duration: 110, fill: 'forwards' }).finished.then(() => flight.el.remove(), () => flight.el.remove());
 }

 clear() {
  cancelAnimationFrame(this.raf);
  this.raf = 0;
  for (const { el, goal } of this.flights) { el.remove(); goal.classList.remove('is-awaited'); }
  this.flights = [];
  this.layer.replaceChildren();
 }
}

window.SearchWords = SearchWords;
})();
