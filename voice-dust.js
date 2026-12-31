(() => {
'use strict';

// What is seen of a voice: a ribbon of fine dust. In silence it lies as a thin line; the voice lifts it at its right end
// and the wave runs on to the left. Each word that is heard is made of that dust: its grains leave the ribbon, which is
// thinner there for a while, and settle into the shapes of its letters (dust-letters.js), from the first to the last;
// the ink comes up under them. A word taken back crumbles. All in the page's own ink.
//
// It is the microphone that turns into the ribbon. Pressed, its sign is dust: it leaps out of the button, grown large,
// and is poured into the ribbon from its foot up. In a pause the ribbon draws together into a microphone that hangs there
// and waits. When the talk is over it hops back into the button, and the words, dust again, fly down into the message
// field and settle there in its own small letters.
const RIBBON = { perPixel: 1.75, most: 1500, drift: 0.045 };
// How far back in time the far end of the ribbon stands (s), and how finely that time is kept.
const PAST = 1.35, STEP = 1 / 120;
// The voice's loudness, eased as a thing with a little weight.
const SPRING = [420, 30];
// The way out (s): the leap, and the pouring, which begins at `from` with the foot of the microphone and `apart` later with
// its head, and takes a grain `time`: down to the line first (`down` of that time), then along it. `large`: how large the
// microphone gets (px, the whole sign's square), `hop`: how high it leaps, `lean`: how far it leans on the way.
const OUT = { leap: 0.48, from: 0.42, apart: 0.34, time: 0.74, down: 0.55, large: 150, hop: 46, lean: 0.36 };
// Waiting in a pause: how large it is, how faint, and how it breathes.
const REST = { large: 104, ink: 0.62, breath: 0.022, sway: 0.05 };
// And the way home: the ribbon draws together, and the leap, begun before the last grain is there.
const HOME = { apart: 0.14, time: 0.36, from: 0.38, leap: 0.44, large: 92, hop: 30, lean: 0.3, fade: 0.1 };
// All this is for a stage as wide as this (px); on a smaller one the microphone is smaller.
const WIDE = 620;
// In the message field itself (voice-scene.js) there is room only for a small one, and the grains swing less.
const INSIDE = { small: 0.4, bend: 0.55 };
// A grain's way into a letter (s): how long, how much later the last letter begins than the first, how much apart the
// grains of one letter; how far it swings aside (px). `fine`: how many grains lie side by side in the height of a letter.
const FORM = { time: [0.38, 0.58], along: 0.16, apart: 0.1, bend: 26, fine: 21, most: 620 };
// The ink comes under the settled grains after so long (voice.css, .voice-word), and they fade into it.
const INK = { from: 0.52, time: 0.3, group: 0.09 };
const CRUMBLE = { time: 0.3, ash: 0.55, fall: 34 };
// The words' way down into the field (s): how long a grain flies, how much later the last word sets out than the first, how
// far it swings; when the field's own ink comes up, and how long the dust takes to fade into it. No more grains than `most`.
const LAND = { time: [0.42, 0.66], along: 0.24, bend: 60, ink: 0.7, fade: 0.32, most: 7500, wide: 1.2 };
// At most this part of the ribbon is given to the words that come at once, and it is whole again after so long.
const GIVEN = 0.4, REGROW = [0.35, 1.1];

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), between = ([a, b]) => a + Math.random() * (b - a);
const smooth = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t, over = t => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let sign = null;

class VoiceDust {
 // `stage`: what the dust is drawn over; `line` is the ribbon's place on it; `button`: the microphone. `landed`: called
 // once the dust is home in it.
 // `arrived`: the words are in the field.
 constructor({ stage, line, button, level, landed, arrived }) {
  Object.assign(this, { stage, line, button, level, landed, arrived, raf: 0, words: [], queue: [], phase: 'off' });
  this.tick = this.tick.bind(this);
 }

 // The painter and the microphone's shape, made ready while the app has nothing to do: made at the press, they cost its
 // first frames.
 static warm() {
  const painter = DustPainter.get();
  VoiceDust.sign();
  painter.begin('128, 128, 128');
  painter.dot(0, 0, 1, 0);
  painter.end();
 }

 static sign() { return sign ||= DustLetters.drawn(60, 60, 0.62, VoiceButton.draw).map(([x, y]) => [x / 60 - 0.5, y / 60 - 0.5]); }

 // Where the stage and the ribbon are; a stage drawn smaller than it is laid out is measured as it is laid out.
 measure() {
  this.painter.begin(this.ink);
  const { w, h } = this.painter, box = this.stage.getBoundingClientRect(), line = this.line.getBoundingClientRect(), scale = box.width / (w || 1) || 1;
  Object.assign(this, { w, h, box, scale, ribbon: { x: (line.left - box.left) / scale, y: (line.top - box.top) / scale, w: line.width / scale, h: line.height / scale } });
 }

 start(inside = false) {
  this.inside = inside;
  this.painter = DustPainter.get();
  this.stage.append(this.painter.canvas);
  this.tint();
  this.measure();
  this.grains = Array.from({ length: Math.min(RIBBON.most, Math.round(this.ribbon.w * RIBBON.perPixel)) }, () => ({
   at: Math.random(), off: (Math.random() + Math.random() + Math.random()) / 1.5 - 1, turn: Math.random() * 6.28, size: 0.55 + Math.random() * 0.75, ink: 0.28 + Math.random() * 0.66, pace: 0.5 + Math.random() * 1.4,
  }));
  this.past = new Float32Array(Math.ceil(PAST / STEP) + 2);
  Object.assign(this, { loud: 0, speed: 0, spare: 0, words: [], queue: [], seen: 0, poured: 0, time: 0, type: null, turn: 0, home: false, again: false, landing: null, phase: reducedMotion() ? 'on' : 'out' });
  this.shape();
  this.wake();
 }

 // The page's own ink; the theme may change while one speaks.
 tint() { this.ink = getComputedStyle(this.stage).getPropertyValue('--composer-accent-rgb').trim() || '128, 128, 128'; }

 // The chat it was in has gone: nothing more is drawn.
 quit() {
  cancelAnimationFrame(this.raf);
  Object.assign(this, { raf: 0, phase: 'off', words: [], queue: [], landing: null });
 }

 // The dust goes home; the last grains on their way to a word still arrive.
 stop() {
  if (this.phase === 'off') return;
  // Out of a pause it is a microphone already.
  this.turn = this.phase === 'rest' && this.turn > HOME.from ? HOME.from : 0;
  this.phase = 'home';
  if (reducedMotion()) { this.phase = 'off'; this.landed(); }
  this.shape();
  this.wake();
 }

 // In a pause the dust is a microphone that waits; after it, the ribbon again.
 pause(on) {
  if (this.phase === 'off' || this.phase === 'home' || reducedMotion()) return;
  Object.assign(this, { phase: on ? 'rest' : 'out', again: true, turn: on ? 0 : OUT.from });
  this.shape();
  this.wake();
 }

 wake() {
  if (this.raf) return;
  this.last = performance.now();
  this.raf = requestAnimationFrame(this.tick);
 }

 // Each grain gets its place in the microphone, those on the left of the ribbon the left ones: it opens like a curtain.
 shape() {
  const loosely = (list, at, spread) => list.map(one => [at(one) + (Math.random() - 0.5) * spread, one]).sort((a, b) => a[0] - b[0]).map(one => one[1]);
  const spots = loosely(VoiceDust.sign(), spot => spot[0], 0.3);
  loosely(this.grains, grain => grain.at, 0.5).forEach((grain, k, all) => {
   const [x, y] = spots[Math.floor(k / all.length * spots.length)];
   Object.assign(grain, { signX: x + (Math.random() - 0.5) * 0.01, signY: y + (Math.random() - 0.5) * 0.01, wait: Math.random(), bend: (Math.random() - 0.5) * 2 });
  });
 }

 // Where the microphone of dust is now, how large, and how far it leans.
 microphone() {
  const { turn, box, scale, ribbon } = this, at = this.button.getBoundingClientRect(), icon = parseFloat(getComputedStyle(this.button).getPropertyValue('--icon-size')) || 20;
  // A button that is not there (switched off meanwhile, or no room for it) has the dust go out where it is.
  const middle = { x: ribbon.x + ribbon.w / 2, y: ribbon.y + ribbon.h / 2 }, door = at.width && !this.button.parentElement?.classList.contains('is-full') ? { x: (at.left + at.width / 2 - box.left) / scale, y: (at.top + at.height / 2 - box.top) / scale } : middle, small = this.inside ? INSIDE.small : clamp(this.w / WIDE, 0.55, 1);
  if (this.phase === 'rest' || (this.phase === 'out' && this.again)) return { ...middle, size: REST.large * small * (1 + REST.breath * Math.sin(this.time * 1.9)), lean: REST.sway * Math.sin(this.time * 1.1) };
  if (this.phase === 'out') {
   const part = clamp(turn / OUT.leap), way = smooth(part);
   return { x: mix(door.x, middle.x, way), y: mix(door.y, middle.y - 14 * small, way) - OUT.hop * small * Math.sin(Math.PI * part), size: mix(icon, OUT.large * small, over(part)), lean: -OUT.lean * Math.sin(Math.PI * part) };
  }
  const part = clamp((turn - HOME.from) / HOME.leap), way = smooth(part);
  return { x: mix(middle.x, door.x, way), y: mix(middle.y, door.y, way) - HOME.hop * small * Math.sin(Math.PI * part), size: mix(HOME.large * small, icon, way), lean: HOME.lean * Math.sin(Math.PI * part) };
 }

 // ---- The words

 // The places of a word on the stage, one for each square of its ink. `box`: where it stands.
 spots(text, box) {
  if (!this.type) { const style = getComputedStyle(this.stage.querySelector('.voice-text')); this.type = { font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, tracking: style.letterSpacing === 'normal' ? '0px' : style.letterSpacing }; }
  const { points } = DustLetters.places(text, { ...this.type, height: Math.round(box.height / this.scale), spacing: this.grainOf(box) });
  return points.length > FORM.most ? points.filter(() => Math.random() < FORM.most / points.length) : points;
 }

 // How far apart its grains lie, by the size of its letters.
 grainOf(box) { return Math.round(Math.max(1, box.height / this.scale / FORM.fine / 1.3) * 20) / 20; }

 // The words' shapes in the field's own letters are looked at while the talk goes on, or the flight down began with a jerk.
 learn(texts, type) {
  if (reducedMotion() || !type) return;
  for (const text of texts) requestIdleCallback(() => DustLetters.places(text, { ...type, spacing: 1 }), { timeout: 1500 });
 }

 // The word in `span` is to be gathered `late` ms from now. Many words at once come as a wave, not in a heap, and each of
 // them out of dust: its ink waits for its grains.
 later(key, span, late) {
  if (reducedMotion() || this.closed) { span.classList.add('is-in'); return; }
  this.queue.push({ key, span, at: this.time + late / 1000 });
  this.wake();
 }

 // No word comes any more from the ribbon. In the field itself the last ones still do as the dust goes home: they stay there.
 get closed() { return this.phase === 'off' || (this.phase === 'home' && !this.inside); }

 // Whether every word has its ink, and nothing of it is dust.
 get still() { return !this.queue.length && !this.words.length; }

 // Words that waited and have gone up out of sight meanwhile have their ink at once; those in sight need not wait for them.
 // `seen`: whether one is; `apart`: how far apart the others come (ms). When the last of them does (ms from now).
 skim(seen, apart) {
  this.queue = this.queue.filter(({ span }) => { const stays = seen(span); if (!stays) span.classList.add('is-in'); return stays; });
  this.queue.forEach((word, k) => { word.at = Math.min(word.at, this.time + k * apart / 1000); });
  return this.queue.length ? Math.max(0, this.queue.at(-1).at - this.time) * 1000 + apart : 0;
 }

 // The words that still wait come now.
 hurry() { this.queue.forEach((word, k) => { word.at = Math.min(word.at, this.time + k * 0.02); }); }

 // The words whose grains have settled get their ink, several at a time: for each time the text is painted anew.
 pour() {
  const ready = this.words.filter(word => !word.inked && !word.ash && word.age >= INK.from);
  if (!ready.length || (this.time - this.poured < INK.group && ready[0].age < INK.from + INK.group)) return;
  this.poured = this.time;
  for (const word of ready) { word.inked = word.age; word.span.classList.add('is-in', 'is-new'); }
  requestAnimationFrame(() => { for (const word of ready) word.span.classList.remove('is-new'); });
 }

 // The word standing in `span` is gathered from the ribbon. It follows the word if that has to move.
 gather(key, span) {
  const bare = () => { span.classList.add('is-in'); };
  if (reducedMotion() || this.closed) { bare(); return; }
  const place = span.getBoundingClientRect(), { box, scale, ribbon } = this, spacing = this.grainOf(place), points = this.spots(span.textContent, place);
  const left = (place.left - box.left) / scale, top = (place.top - box.top) / scale, width = place.width / scale || 1;
  if (!points.length) { bare(); return; }
  let given = Math.round(this.grains.length * GIVEN / 2);
  this.words.push({ key, span, inked: 0, age: 0, left, top, grains: points.map(([x, y]) => {
   // Of a few grains of the ribbon the nearest to its place goes.
   let from = null;
   for (let k = 0; k < 4; k++) { const one = this.grains[Math.floor(Math.random() * this.grains.length)], near = Math.abs(ribbon.x + one.at * ribbon.w - left - x); if (!from || near < from.near) from = { one, near }; }
   const { one } = from;
   if (given > 0 && this.time > (one.back || 0)) { given--; one.gone = this.time; one.back = this.time + between(REGROW); }
   return { x: one.x ?? ribbon.x + one.at * ribbon.w, y: one.y ?? ribbon.y + ribbon.h / 2, toX: x, toY: y, late: x / width * FORM.along + Math.random() * FORM.apart, life: between(FORM.time), bend: (Math.random() - 0.5) * 2 * FORM.bend * (this.inside ? INSIDE.bend : 1), size: spacing * (1 + Math.random() * 0.35) };
  }) });
  this.wake();
 }

 // A word that turned out to be another one lets its dust go.
 lose(key) {
  this.queue = this.queue.filter(word => word.key !== key);
  for (const word of this.words) if (word.key === key) word.lost ??= this.time;
 }

 loseAll() {
  this.queue = [];
  for (const word of this.words) word.lost ??= this.time;
 }

 // Words that already stand there, [{ text, box }], fall to dust.
 crumble(list) {
  if (reducedMotion()) return;
  const { box: stage, scale } = this;
  for (const { text, box } of list) {
   const spacing = this.grainOf(box);
   this.words.push({ ash: true, lost: this.time, age: 9, left: (box.left - stage.left) / scale, top: (box.top - stage.top) / scale, grains: this.spots(text, box).map(([x, y]) => ({ toX: x, toY: y, late: 0, life: 1, bend: (Math.random() - 0.5) * 60, size: spacing * (1.1 + Math.random() * 0.4), fall: 0.4 + Math.random() })) });
  }
  this.wake();
 }

 // The words go down into the field: `from`, [{ text, box }] on the stage (or none, where one is out of sight), `to`: where
 // each stands in the field, [left, top, height] from the corner of `anchor`, and the field's `font`.
 land({ from, to, anchor, type }) {
  if (reducedMotion() || !to.length) { this.arrived(); return; }
  const { box, scale, ribbon } = this, shapes = to.map(one => DustLetters.places(one.text, { ...type, spacing: 1 })), all = shapes.reduce((sum, one) => sum + one.points.length, 0), part = Math.min(1, LAND.most / (all || 1)), fine = 1 / Math.sqrt(part), grains = [];
  to.forEach((one, k) => {
   const here = from[k], own = here && this.spots(here.text, here.box), wait = k / to.length * LAND.along, down = (one.height - shapes[k].height) / 2;
   for (const [x, y] of shapes[k].points) {
    if (part < 1 && Math.random() > part) continue;
    // A word out of sight comes down from over the ribbon.
    const spot = own?.length ? own[Math.floor(Math.random() * own.length)] : null;
    grains.push({ x: spot ? (here.box.left - box.left) / scale + spot[0] : ribbon.x + Math.random() * ribbon.w, y: spot ? (here.box.top - box.top) / scale + spot[1] : ribbon.y - Math.random() * 40, toX: one.left + x, toY: one.top + down + y, late: wait + Math.random() * 0.1, life: between(LAND.time), bend: (Math.random() - 0.5) * 2 * LAND.bend });
   }
  });
  this.landing = { grains, anchor, age: 0, wide: fine * LAND.wide, done: false };
  this.wake();
 }

 fly(dt) {
  const { painter, landing, box, scale } = this;
  landing.age += dt;
  const at = landing.anchor.getBoundingClientRect(), own = at.width / (landing.anchor.offsetWidth || 1) || 1, left = (at.left - box.left) / scale, top = (at.top - box.top) / scale, size = own / scale;
  if (landing.age > LAND.ink && !landing.done) { landing.done = true; this.arrived(); }
  const faded = clamp((landing.age - LAND.ink) / LAND.fade);
  if (faded === 1) { this.landing = null; return; }
  for (const grain of landing.grains) {
   const part = clamp((landing.age - grain.late) / grain.life), way = smooth(part), aside = Math.sin(Math.PI * way) * grain.bend;
   painter.dot(mix(grain.x, left + grain.toX * size, way) + aside, mix(grain.y, top + grain.toY * size, way) + aside * 0.35, mix(1.7, landing.wide, way), 0.92 * (1 - faded));
  }
 }

 // ---- Frame by frame

 tick(now) {
  if (!this.stage.isConnected) { this.quit(); return; }
  const dt = Math.min(0.032, (now - this.last) / 1000);
  this.last = now;
  this.time += dt;
  this.turn += dt;
  const want = this.phase === 'home' || this.phase === 'rest' ? 0 : this.level();
  this.speed += ((want - this.loud) * SPRING[0] - this.speed * SPRING[1]) * dt;
  this.loud = clamp(this.loud + this.speed * dt, 0, 1.12);
  for (this.spare += dt; this.spare >= STEP; this.spare -= STEP) { this.past.copyWithin(1, 0); this.past[0] = this.loud; }
  if (this.phase === 'out' && this.turn > OUT.from + OUT.apart + OUT.time) this.phase = 'on';
  if (this.time - this.seen > 0.5) { this.seen = this.time; this.tint(); }
  this.measure();
  // A word a frame is looked at, two when many wait: no frame has to wait for the letters of all.
  for (let k = this.queue.length > 14 ? 2 : 1; k && this.queue[0]?.at <= this.time; k--) { const { key, span } = this.queue.shift(); if (span.isConnected) this.gather(key, span); }
  if (this.phase !== 'off') this.dust(dt);
  this.letters(dt);
  this.pour();
  if (this.landing) this.fly(dt);
  this.painter.end();
  if (this.phase === 'home' && this.turn > HOME.from + HOME.leap) {
   if (!this.home) { this.home = true; this.landed(); }
   if (this.turn > HOME.from + HOME.leap + HOME.fade) this.phase = 'off';
  }
  this.raf = this.phase !== 'off' || this.words.length || this.queue.length || this.landing ? requestAnimationFrame(this.tick) : 0;
  if (!this.raf) { this.painter.begin(this.ink); this.painter.end(); }
 }

 dust(dt) {
  const { painter, phase, turn, ribbon: { x: x0, y: y0, w, h } } = this, middle = y0 + h / 2, tall = h / 2 - 4, t = this.time, end = this.past.length - 1, still = reducedMotion();
  const mic = phase === 'on' ? null : this.microphone(), lean = mic && [Math.cos(mic.lean), Math.sin(mic.lean)];
  for (const grain of this.grains) {
   if (!still) { grain.at -= RIBBON.drift * grain.pace * dt; if (grain.at < 0) grain.at += 1; }
   const u = grain.at, loud = this.past[Math.min(end, Math.round((1 - u) * end))];
   let x = x0 + u * w, y = middle + loud * tall * (0.55 * Math.sin(u * 17 - t * 7.5) + 0.3 * Math.sin(u * 34 + t * 5 + 1)) + grain.off * (1.2 + loud * tall * 0.62) + Math.sin(t * grain.pace * 2.2 + grain.turn) * (0.6 + loud * 3);
   grain.x = x;
   grain.y = y;
   // One that went into a word is missing here until the ribbon closes over it.
   const whole = grain.back > t ? smooth(clamp((t - grain.gone) / (grain.back - grain.gone))) ** 2 : 1;
   let ink = whole * clamp(u / 0.2) * clamp((1 - u) / 0.14) * grain.ink * (0.62 + 0.38 * loud), size = grain.size * (0.9 + loud * 0.4);
   if (mic) {
    const signX = mic.x + (grain.signX * lean[0] - grain.signY * lean[1]) * mic.size, signY = mic.y + (grain.signX * lean[1] + grain.signY * lean[0]) * mic.size;
    // How far it has come from the microphone into the ribbon: `part` along the line, `fall` down to it.
    let part, fall, aside = 0;
    if (phase === 'out') {
     const gone = clamp((turn - OUT.from - (0.5 - grain.signY) * OUT.apart - grain.wait * 0.05) / OUT.time);
     fall = smooth(clamp(gone / OUT.down));
     part = gone < 0.5 ? 4 * gone ** 3 : 1 - (2 - 2 * gone) ** 3 / 2;
     aside = Math.sin(Math.PI * gone) * grain.bend * 5;
    } else {
     part = fall = 1 - smooth(clamp((turn - grain.wait * HOME.apart) / HOME.time));
     aside = Math.sin(Math.PI * part) * grain.bend * 26;
    }
    x = mix(signX, x, part);
    y = mix(signY, y, fall) + aside;
    ink = mix(phase === 'rest' ? mix(0.86, REST.ink, clamp(turn / 0.8)) : this.again && phase === 'out' ? 0.72 : 0.86, ink, part) * (phase === 'home' ? 1 - clamp((turn - HOME.from - HOME.leap) / HOME.fade) : 1);
    size = mix(mix(0.6, 1, clamp(mic.size / 110)), size, part);
   }
   if (ink < 0.01) continue;
   painter.dot(x, y, size * 2, ink);
  }
 }

 letters(dt) {
  const { painter, time, box, scale } = this;
  for (const word of this.words) {
   word.age += dt;
   const gone = word.lost === undefined ? 0 : clamp((time - word.lost) / (word.ash ? CRUMBLE.ash : CRUMBLE.time)), faded = word.inked ? clamp((word.age - word.inked) / INK.time) : 0;
   if (gone === 1 || faded === 1) { word.over = true; continue; }
   // The word may have moved to make room for the next: its dust goes where it is now.
   if (word.span?.isConnected) { const at = word.span.getBoundingClientRect(); word.left = (at.left - box.left) / scale; word.top = (at.top - box.top) / scale; }
   for (const grain of word.grains) {
    const part = (word.age - grain.late) / grain.life;
    if (part <= 0) continue;
    const toX = word.left + grain.toX, toY = word.top + grain.toY;
    // Quick out of the ribbon, slow into the letter.
    const way = part >= 1 ? 1 : 1 - (1 - part) ** 3, aside = grain.bend * Math.sin(Math.PI * way) * (1 - way), size = grain.size * (1 - 0.25 * faded);
    const x = way === 1 ? toX : mix(grain.x, toX, way) + aside, y = way === 1 ? toY : mix(grain.y, toY, way);
    painter.dot(x + gone * grain.bend * 0.6, y + gone * gone * CRUMBLE.fall * (grain.fall || 0.6), size * 1.14, Math.min(1, part * 5) * 0.92 * (1 - faded) * (1 - gone));
   }
  }
  this.words = this.words.filter(word => !word.over);
 }
}

window.VoiceDust = VoiceDust;
})();
