(() => {
'use strict';

// The search by meaning, shown (search-mind.js holds it, desktop/search.js does the work). Four scenes, one ghost:
//   offer   two ways to say one thing, and a light draws the thread between them;
//   load    the ghost gathers out of dust, as much of it as has come of the model, and opens its eyes when it is whole;
//   read    every chat is a small page in the depth of the night. The ghost flies up to one with its lantern, and words
//           of that very chat come out of it and go to dust, as a deleted message does (dust.js). A chat read to its end
//           it takes in its hands, carries to the pile and lays on top; behind with its work, it takes a few at a time;
//   end     the pile goes page by page into the magnifier.
// The pages, their order, the words: all of it is what is really being read.
const MOST = 140, DUST = 1150;
// The pile: how thick a page lies, how high the pile may grow, how many pages the ghost takes at most, and how long one falls.
const PILE = { page: 2.4, tall: 84, hands: 4, fall: 340, next: 80 };
// How large a page is, against its drawn size: in the air, with the ghost at it, in its hands, on the pile.
const PAGE = { air: 1.55, near: 1.95, hand: 2.35, pile: 3.9 }, TALL = 36;
const SHAPE = Glyphs.ghost.match(/ d="([^"]+)"/)[1], GHOST = new Path2D(SHAPE), EYES = [17, 41];
const LEFT = [[217, 178, 122], [148, 178, 156], [142, 166, 196], [204, 150, 134], [172, 156, 196], [190, 184, 150]];
const RIGHT = [[168, 118, 52], [86, 124, 98], [78, 106, 146], [160, 92, 76], [118, 98, 150], [128, 120, 78]];
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = t => t * t * (3 - 2 * t), out = t => 1 - (1 - t) ** 3;
const drop = (list, one) => { const k = list.indexOf(one); if (k >= 0) list.splice(k, 1); };
const seeded = text => { let h = 2166136261; for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; }; };

class SearchSky {
 constructor(canvas) {
  this.canvas = canvas;
  this.pen = canvas.getContext('2d');
  this.scene = '';
  this.stars = new Map();
  this.words = [];
  this.trail = [];
  this.said = [];
  // Read chats that wait to be fetched, those in the ghost's hands, and the pile, the lowest first.
  this.queue = [];
  this.hand = [];
  this.pile = [];
  this.bump = 0;
  this.grains = null;
  // How much has come, and how much of it is shown: a download comes in jerks, the dust in an even stream.
  this.share = 0;
  this.shown = 0;
  this.pace = 0;
  // The dust turning into the ghost itself, 0 to 1.
  this.solid = 1;
  this.turn = 0;
  this.time = 0;
  this.tones = 0;
  this.ghost = { x: 0, y: -60, vx: 0, vy: 0, to: null, tall: 26, job: '' };
  this.raf = 0;
  this.tick = this.tick.bind(this);
  new ResizeObserver(() => this.size()).observe(canvas);
  this.size();
 }

 size() {
  const { clientWidth: w, clientHeight: h } = this.canvas, scale = Math.min(2, devicePixelRatio || 1);
  if (!w || !h) return;
  const was = this.w ? { w: this.w, h: this.h } : null;
  this.w = w;
  this.h = h;
  this.canvas.width = Math.round(w * scale);
  this.canvas.height = Math.round(h * scale);
  this.scale = scale;
  if (was) for (const star of this.stars.values()) { star.x *= w / was.w; star.hx *= w / was.w; star.y *= h / was.h; star.hy *= h / was.h; }
  else this.strew();
  this.wake();
 }

 colours() {
  const style = getComputedStyle(this.canvas), light = document.documentElement.dataset.theme === 'light';
  this.ink = style.getPropertyValue('--fg-rgb').trim() || '255, 255, 255';
  this.paper = light ? '252, 250, 245' : '74, 74, 85';
  this.eye = light ? '250, 248, 243' : '38, 38, 43';
  this.palette = (light ? RIGHT : LEFT).map(rgb => rgb.join(', '));
  this.font = style.fontFamily;
 }

 enter(scene) {
  if (this.scene === scene) return;
  const from = this.scene;
  this.scene = scene;
  this.time = 0;
  this.colours();
  const g = this.ghost;
  if (scene === 'load') { this.solid = 0; g.tall = 138; g.x = this.w / 2; g.y = this.h / 2 - 4; g.vx = g.vy = 0; this.shown = this.pace = 0; this.grow(); for (const d of this.grains) d.p = 0; }
  // Whole now, the dust draws together into the ghost, and it is off to the chats.
  else if (from === 'load') { this.solid = 0; this.share = 1; }
  else { this.solid = 1; g.tall = TALL; if (from !== 'read') { g.x = this.door ?? this.w * 0.8; g.y = -40; g.vx = 0; g.vy = 1.5; } }
  this.wake();
 }

 // ---- What it is told

 offer(pairs) { this.pairs = pairs; this.enter('offer'); }

 load(share) { this.enter('load'); this.share = clamp(share); this.wake(); }

 // The chats there are, the latest first; `known` were read before.
 read(order = [], known = []) {
  this.enter('read');
  const list = order.slice(0, MOST), keep = new Set(list);
  for (const id of this.stars.keys()) if (!keep.has(id)) this.stars.delete(id);
  for (const name of ['queue', 'hand', 'pile']) this[name] = this[name].filter(star => keep.has(star.id));
  this.order = list;
  this.strew();
  for (const { id, near, whole } of known) this.finish(id, near, whole !== false, true);
 }

 // Strewn as the seeds of a sunflower: even, and never in rows.
 strew() {
  if (!this.w) return;
  (this.order || []).forEach((id, k, list) => {
   if (this.stars.has(id)) return;
   const chance = seeded(id), r = Math.sqrt((k + 0.8) / list.length), turn = k * 2.39996 + chance() * 0.7;
   const x = this.w / 2 + Math.cos(turn) * r * (this.w / 2 - 34), y = this.h / 2 + Math.sin(turn) * r * (this.h / 2 - 26);
   this.stars.set(id, { id, k, x, y, hx: x, hy: y, z: (chance() - 0.5) * 210, vx: 0, vy: 0, lit: 0, on: false, at: 'air', tone: 0, tilt: (chance() - 0.5) * 0.7, size: 1.5 + chance() * 0.9, phase: chance() * 6.28 });
  });
 }

 at(id, words = null) {
  const star = this.stars.get(id) || null;
  if (this.ghost.to !== star) { this.ghost.to = star; this.said = []; this.next = 0; }
  if (words?.length) this.said = words;
  this.wake();
 }

// `whole`: read to its end, so it goes to the pile; a long chat read in short is only brighter until then. `quiet`: it was
 // so before anybody looked.
 finish(id, near, whole = true, quiet = false) {
  const star = this.stars.get(id), other = this.stars.get(near);
  if (!star || star.at !== 'air' || this.queue.includes(star)) return;
  if (!star.on) star.tone = other?.on ? other.tone : this.tones++ % LEFT.length;
  star.on = true;
  if (quiet) star.lit = 1;
  if (whole) { if (quiet || reduced()) this.lay(star); else this.queue.push(star); }
  this.wake();
 }

 // A page on the pile, each a little askew.
 lay(star) {
  star.at = 'pile';
  star.lit = 1;
  this.pile.push(star);
 }

 get place() { return { x: this.w - 86, y: this.h - 24 }; }

 // Where the page of that number lies.
 slot(k) {
  const thick = Math.min(PILE.page, PILE.tall / Math.max(1, this.pile.length + this.hand.length)), chance = seeded(`pile ${k}`);
  return { x: this.place.x + (chance() - 0.5) * 4.6, y: this.place.y - k * thick * (1 - this.bump * 0.16), tilt: (chance() - 0.5) * 0.16 };
 }

 // `lens`: where the magnifier is, in the canvas's own coordinates (over its upper edge). `done` once all are in it.
 end(lens, done) {
  this.lens = lens;
  this.going = null;
  this.after = done;
  this.ghost.to = null;
  // What is still in the air or in its hands falls onto the pile first.
  const late = [...this.stars.values()].filter(star => star.at !== 'pile' && star.at !== 'fall');
  late.forEach((star, k) => this.fall(star, k * 34));
  this.queue = [];
  this.hand = [];
  this.wait = late.length ? 420 + late.length * 34 : 260;
  this.enter('end');
 }

 stop() {
  cancelAnimationFrame(this.raf);
  this.raf = 0;
 }

 wake() {
  if (this.raf || !this.scene || !this.w || !this.canvas.isConnected) return;
  this.last = performance.now();
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  this.raf = 0;
  if (!this.canvas.isConnected || !this.canvas.clientHeight) return;
  const passed = clamp(now - this.last, 0, 48);
  this.last = now;
  this.time += passed;
  this.turn = reduced() ? 0 : Math.sin(now / 9000) * 0.42;
  const f = passed / 16.67, pen = this.pen;
  pen.setTransform(this.scale, 0, 0, this.scale, 0, 0);
  pen.clearRect(0, 0, this.w, this.h);
  pen.lineCap = 'round';
  this[`${this.scene}Scene`](f, now, passed);
  this.raf = requestAnimationFrame(this.tick);
 }

 // ---- Offer: said one way, meant the same

 offerScene(f, now) {
  const LAST = 5200, { pen, w, h } = this, still = reduced(), t = still ? 3000 : this.time % LAST, [asks, says] = this.pairs[Math.floor(still ? 0 : this.time / LAST) % this.pairs.length], tone = this.palette[Math.floor(this.time / LAST) % 5];
  const y = h / 2 + 4, away = still ? 1 : 1 - ease(clamp((t - LAST + 620) / 560));
  pen.font = `500 14.5px ${this.font}`;
  pen.textBaseline = 'middle';
  const left = pen.measureText(asks).width, right = pen.measureText(says).width, a = 26 + left + 14, b = w - 26 - right - 14, p = ease(clamp((t - 700) / 1050));
  this.letters(asks, 26, y, clamp(t / 620) * away, this.ink, 0.9, 1);
  const bow = x => y - Math.sin(clamp((x - a) / (b - a)) * Math.PI) * 20;
  pen.strokeStyle = `rgba(${tone}, ${0.7 * away})`;
  pen.lineWidth = 1.3;
  pen.beginPath();
  for (let k = 0; k <= 26; k++) { const x = a + (b - a) * p * k / 26; k ? pen.lineTo(x, bow(x)) : pen.moveTo(x, bow(x)); }
  if (p > 0) pen.stroke();
  for (const [x, on] of [[a, clamp((t - 600) / 200)], [b, clamp((t - 1650) / 260)]]) this.glow(x, y, 2.6, tone, on * away);
  this.letters(says, b + 14, y, clamp((t - 1500) / 900) * away, tone, 1, 9);
  // A light runs ahead of the thread and sheds a few sparks; once over, one goes along it now and then.
  const run = p < 1 ? p : ((t - 2300) / 1500) % 1, x = a + (b - a) * run;
  if (p > 0 && (p < 1 || t > 2300)) this.glow(x, bow(x), p < 1 ? 2.4 : 1.4, tone, (p < 1 ? 1 : Math.sin(run * Math.PI) * 0.8) * away);
  if (p > 0.02 && p < 1 && !still && Math.random() < 0.7 * f) this.trail.push({ x, y: bow(x), vx: -0.2 - Math.random() * 0.3, vy: 0.1 + Math.random() * 0.35, t: 0.9, size: 0.6 + Math.random() * 0.8, tone: 0 });
  this.sparks(f);
 }

 // Letters that come out of a scatter and stand.
 letters(text, x, y, p, rgb, alpha, far) {
  if (p <= 0) return;
  const pen = this.pen, chance = seeded(text), signs = [...text];
  signs.forEach((sign, k) => {
   const own = clamp((p * (1 + signs.length * 0.035)) - k * 0.035), e = out(own), dx = (chance() - 0.5) * far * 5, dy = (chance() - 0.5) * far * 4;
   pen.fillStyle = `rgba(${rgb}, ${alpha * ease(own)})`;
   pen.fillText(sign, x + dx * (1 - e), y + dy * (1 - e));
   x += pen.measureText(sign).width;
  });
 }

 // ---- Load: a ghost out of dust

 grow() {
  if (this.grains) return;
  const probe = document.createElement('canvas').getContext('2d'), chance = seeded('dust'), list = [];
  for (let n = 0; list.length < DUST && n < DUST * 6; n++) {
   const x = chance() * 58, y = chance() * 60;
   if (!probe.isPointInPath(GHOST, x, y) || EYES.some(e => ((x - e) / 4.6) ** 2 + ((y - 29.5) / 4.9) ** 2 < 1)) continue;
   // It fills from the hem up, not in a line.
   list.push({ x: x - 29, y: y - 30, need: clamp((1 - y / 60) * 0.8 + chance() * 0.2, 0.004, 0.992), p: 0, turn: chance() * 6.28, far: 110 + chance() * 210, spin: 0.3 + chance() * 0.7, size: 1 + chance() * 0.9, tone: chance() < 0.16 ? 1 + Math.floor(chance() * 4) : -1, phase: chance() * 6.28 });
  }
  this.grains = list;
 }

 loadScene(f, now) {
  const g = this.ghost;
  g.x = this.w / 2;
  g.y = this.h / 2 + 2;
  this.stream(f);
  this.dust(f, now, 1);
 }

 // The stream follows what has come as a heavy thing would: it gathers speed, and slows before it stands. All come at
 // once, it still takes its second and a half.
 stream(f) {
  const want = clamp((this.share - this.shown) * 0.03, 0, 0.011);
  this.pace += (want - this.pace) * 0.045 * f;
  this.shown = Math.min(1, this.shown + this.pace * f + (this.share >= 1 && this.shown > 0.9 ? 0.0012 * f : 0));
 }

 dust(f, now, alpha) {
  const { pen, ghost: g, shown, w } = this, k = g.tall / 60, still = reduced(), breath = still ? 1 : 1 + Math.sin(now / 1500) * 0.012;
  for (const d of this.grains) {
   if (shown >= d.need || still && this.share >= d.need) d.p = still ? 1 : Math.min(1, d.p + (0.0062 + 0.004 * d.spin) * f);
   const e = ease(ease(d.p)), turn = d.turn + (still ? 0 : now / 5200 * d.spin) + e * 2.1, far = d.far * (1 - e);
   const x = g.x + d.x * k * breath * e + Math.cos(turn) * far * 1.25, y = g.y + d.y * k * breath * e + Math.sin(turn) * far * 0.5 + (still ? 0 : Math.sin(now / 700 + d.phase) * 0.5);
   if (x < -4 || x > w + 4) continue;
   // What has not come yet turns round it far off, hardly seen.
   const seen = (0.09 + 0.05 * Math.sin(now / 900 + d.phase)) * (1 - e) + (0.62 + 0.3 * Math.sin(now / 820 + d.phase) ** 2) * e;
   pen.fillStyle = `rgba(${d.tone >= 0 ? this.palette[d.tone % this.palette.length] : this.ink}, ${seen * alpha})`;
   const r = d.size * (0.75 + 0.4 * e) * (0.55 + 0.45 * Math.min(1, k / 1.2));
   pen.fillRect(x - r / 2, y - r / 2, r, r);
  }
 }

 // ---- Read

 // Where a chat is on the screen at this moment, its swaying included: whatever is drawn at it, the page, the star or a
 // thread, asks here, so nothing comes loose from it.
 project(star, now) {
  const cx = this.w / 2, cos = Math.cos(this.turn), sin = Math.sin(this.turn), dx = star.x - cx, x = dx * cos + star.z * sin, z = star.z * cos - dx * sin;
  star.s = 1 + z / 520;
  star.px = cx + x * (0.9 + star.s * 0.12);
  star.py = this.h / 2 + (star.y - this.h / 2) * (0.88 + star.s * 0.1) + (reduced() ? 0 : Math.sin(now / 1300 + star.phase) * 1.3);
 }

 readScene(f, now, passed) {
  const g = this.ghost, { pen } = this;
  if (this.solid < 1) {
   // Not before the last grain has come to its place.
   this.stream(f);
   if (this.solid || reduced() || this.grains.every(d => d.p > 0.96)) this.solid = Math.min(1, this.solid + 0.015 * f);
   g.tall = 138 + (TALL - 138) * ease(this.solid);
  }
  this.move(f, now);
  const list = [...this.stars.values()].filter(star => star.at === 'air').sort((a, b) => a.s - b.s), here = clamp(this.solid * 1.6 - 0.5);
  for (const star of list) this.drawStar(star, now, here);
  const job = this.work(now), to = !job && g.to?.at === 'air' ? g.to : null;
  const goal = this.solid < 0.7 ? { x: this.w / 2, y: this.h / 2 - 4 } : job || (to ? { x: to.px + (to.px > this.w * 0.6 ? -33 : 33), y: to.py - 17 } : { x: this.w / 2 + Math.sin(now / 1900) * 70, y: this.h / 2 - 12 + Math.cos(now / 1500) * 18 });
  g.side = to ? Math.sign(to.px - g.x) : 0;
  // Fetching and carrying it hurries, the more the longer the chats have waited.
  this.fly(f, goal, job ? 1.7 + Math.min(1.5, this.queue.length * 0.22) : 1);
  if (this.solid < 1) this.dust(f, now, 1 - ease(clamp(this.solid * 1.5)));
  this.heap(passed, here);
  this.sparks(f);
  this.lantern(now);
  // The words come out from behind the ghost, so they are drawn before it.
  this.speak(passed, now);
  this.drawGhost(now, ease(clamp(this.solid * 1.7 - 0.3)), to || g.job ? 2.2 : 0);
  this.held(now);
 }

 // What the ghost does next: → where it flies, or null when there is nothing to fetch or to lay down.
 work(now) {
  const g = this.ghost, { queue, hand } = this;
  if (this.solid < 1) return null;
  const most = Math.min(PILE.hands, 1 + Math.floor((queue.length + hand.length) / 2));
  if (!hand.length || (g.job !== 'lay' && queue.length && hand.length < most)) g.job = queue.length ? 'take' : '';
  else g.job = 'lay';
  if (g.job === 'take') {
   const star = queue.reduce((best, one) => Math.hypot(one.px - g.x, one.py - g.y) < Math.hypot(best.px - g.x, best.py - g.y) ? one : best), goal = { x: star.px, y: star.py - 22 };
   if (Math.hypot(goal.x - g.x, goal.y - g.y) < 9) {
    drop(queue, star);
    Object.assign(star, { at: 'hand', took: now, from: { x: star.px, y: star.py, tilt: star.tilt, size: star.s * PAGE.near } });
    hand.push(star);
   }
   return goal;
  }
  if (g.job === 'lay') {
   const top = this.slot(this.pile.length), goal = { x: top.x, y: top.y - 54 };
   if (Math.hypot(goal.x - g.x, goal.y - g.y) < 13) {
    hand.forEach((star, k) => this.fall(star, k * PILE.next));
    this.hand = [];
    g.job = '';
   }
   return goal;
  }
  return null;
 }

 // A page on its way down to the pile, from wherever it is.
 fall(star, wait = 0) {
  star.from = star.shown || { x: star.px, y: star.py, tilt: star.tilt, size: star.s * PAGE.air };
  star.at = 'fall';
  star.t = -wait;
 }

 // The pile, and what is falling onto it.
 heap(passed, alpha) {
  const { pen, place } = this;
  this.bump = Math.max(0, this.bump - passed / 260);
  if (this.pile.length) {
   const shade = pen.createRadialGradient(place.x, place.y + 5, 0, place.x, place.y + 5, 34);
   shade.addColorStop(0, `rgba(0, 0, 0, ${0.2 * alpha})`);
   shade.addColorStop(1, 'rgba(0, 0, 0, 0)');
   pen.save();
   pen.translate(0, (place.y + 5) * 0.72);
   pen.scale(1, 0.28);
   pen.fillStyle = shade;
   pen.fillRect(place.x - 36, place.y - 32, 72, 72);
   pen.restore();
  }
  this.pile.forEach((star, k) => { const at = this.slot(k); this.page(at.x, at.y, { tilt: at.tilt, flat: 1, size: PAGE.pile, tone: star.tone, lit: 1, alpha }); });
  const falling = [...this.stars.values()].filter(star => star.at === 'fall').sort((a, b) => b.t - a.t);
  falling.forEach((star, k) => {
   star.t += passed;
   const p = clamp(star.t / PILE.fall), e = p * p * (2.2 - 1.2 * p), goal = this.slot(this.pile.length + k), { from } = star, mix = (a, b) => a + (b - a) * e;
   if (p >= 1) {
    this.lay(star);
    this.bump = 1;
    if (!reduced()) for (let n = 0; n < 7; n++) { const side = n % 2 ? 1 : -1; this.trail.push({ x: goal.x + side * (10 + Math.random() * 8), y: goal.y + 3, vx: side * (0.25 + Math.random() * 0.5), vy: -0.12 - Math.random() * 0.2, t: 0.8, size: 0.6 + Math.random() * 0.8, tone: -1 }); }
   }
   this.page(mix(from.x, goal.x) + Math.sin(p * Math.PI * 2) * 5 * (1 - p), mix(from.y, goal.y), { tilt: mix(from.tilt, goal.tilt) + Math.sin(p * Math.PI * 2) * 0.2, flat: ease(clamp(p * 1.5 - 0.5)), size: mix(from.size, PAGE.pile), tone: star.tone, lit: 1, alpha: 1 });
  });
 }

 // The pages in the ghost's hands: held before it, swinging behind its way, a few of them as a fan.
 held(now) {
  const g = this.ghost, n = this.hand.length, bob = reduced() ? 0 : Math.sin(now / 620) * 1.5;
  this.hand.forEach((star, k) => {
   const e = ease(clamp((now - star.took) / 240)), { from } = star, fan = k - (n - 1) / 2;
   const x = g.x + fan * 9 - g.vx * 1.1, y = g.y + 22 + bob + Math.abs(fan) * 1.4 + Math.abs(g.vx) * 0.3, tilt = fan * 0.2 + clamp(g.vx * -0.07, -0.4, 0.4);
   star.shown = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e, tilt: from.tilt + (tilt - from.tilt) * e, size: from.size + (PAGE.hand - from.size) * e };
   this.page(star.shown.x, star.shown.y, { ...star.shown, tone: star.tone, lit: 1, alpha: 1 });
  });
 }

 // One page: `flat`: from standing before the eye (0) to lying on a pile (1); `lit`: how much of its subject's colour it has.
 page(x, y, { tilt = 0, flat = 0, size = 1, tone = 0, lit = 0, alpha = 1, dim = 1 }) {
  const pen = this.pen;
  pen.save();
  pen.translate(x, y);
  pen.scale(1, 1 - flat * 0.6);
  pen.rotate(tilt);
  pen.scale(size, size);
  pen.globalAlpha = alpha * dim;
  // Opaque once it is read, so the pages of a pile cover each other.
  pen.fillStyle = `rgb(${this.paper})`;
  pen.beginPath();
  pen.roundRect(-4.2, -5.4, 8.4, 10.8, 1.5);
  pen.globalAlpha = alpha * dim * (0.35 + 0.65 * lit);
  pen.fill();
  pen.globalAlpha = alpha * dim;
  pen.strokeStyle = `rgba(${this.ink}, ${0.5 - 0.1 * flat})`;
  pen.lineWidth = 0.85 / size * Math.min(size, 1.2);
  pen.stroke();
  if (lit > 0) {
   pen.globalAlpha = alpha * dim * lit;
   pen.fillStyle = `rgb(${this.palette[tone]})`;
   pen.beginPath();
   pen.roundRect(-2.3, -3.8, 2.6, 1.5, 0.6);
   pen.fill();
   pen.globalAlpha = alpha * dim;
  }
  pen.strokeStyle = `rgba(${this.ink}, 0.42)`;
  pen.lineWidth = 0.7;
  pen.beginPath();
  for (const [row, end] of [[-0.7, 2.3], [1.3, 2.3], [3.3, 0.4]]) { pen.moveTo(-2.3, row); pen.lineTo(end, row); }
  pen.stroke();
  pen.restore();
 }

 move(f, now) {
  const stars = [...this.stars.values()].filter(star => star.at === 'air'), { place } = this;
  for (const a of stars) {
   let fx = (a.hx - a.x) * 0.0012, fy = (a.hy - a.y) * 0.0012;
   for (const b of stars) {
    if (a === b) continue;
    const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy, room = 900;
    if (d2 > room || !d2) continue;
    const push = (1 - d2 / room) * 0.045, d = Math.sqrt(d2);
    fx += dx / d * push;
    fy += dy / d * push;
   }
   // The corner of the pile is kept clear.
   const dx = a.x - place.x, dy = a.y - place.y + 24, d = Math.hypot(dx, dy) || 1;
   if (d < 104) { fx += dx / d * (1 - d / 104) * 0.3; fy += dy / d * (1 - d / 104) * 0.3; }
   if (a.x < 30) fx += 0.06; else if (a.x > this.w - 30) fx -= 0.06;
   if (a.y < 26) fy += 0.06; else if (a.y > this.h - 20) fy -= 0.06;
   a.vx = (a.vx + fx * f) * 0.935;
   a.vy = (a.vy + fy * f) * 0.935;
   a.x += a.vx * f;
   a.y += a.vy * f;
   if (a.on && a.lit < 1) a.lit = reduced() ? 1 : Math.min(1, a.lit + 0.03 * f);
   this.project(a, now);
  }
 }

 glow(x, y, r, rgb, alpha) {
  if (alpha <= 0) return;
  const pen = this.pen, light = pen.createRadialGradient(x, y, 0, x, y, r * 4.6);
  light.addColorStop(0, `rgba(${rgb}, ${0.5 * alpha})`);
  light.addColorStop(0.35, `rgba(${rgb}, ${0.16 * alpha})`);
  light.addColorStop(1, `rgba(${rgb}, 0)`);
  pen.fillStyle = light;
  pen.beginPath();
  pen.arc(x, y, r * 4.6, 0, 6.3);
  pen.fill();
  pen.fillStyle = `rgba(${rgb}, ${0.98 * alpha})`;
  pen.beginPath();
  pen.arc(x, y, r, 0, 6.3);
  pen.fill();
 }

 // A chat in the air: a small page, brighter once it is read in short, larger while the ghost is at it.
 drawStar(a, now, alpha) {
  const being = this.ghost.to === a;
  this.page(a.px, a.py, { tilt: a.tilt + (reduced() ? 0 : Math.sin(now / 2100 + a.phase) * 0.08), size: a.s * (being ? PAGE.near : PAGE.air), tone: a.tone, lit: a.lit, alpha, dim: being ? 1 : 0.5 + 0.3 * (a.s - 0.6) + 0.3 * a.lit });
 }

 // The words of the chat being read. Each comes out of the ghost to its side or over its head, goes along with it while it
 // is whole, and crumbles from its first letter on: the grains are lifted and carried off by a light wind. The ghost off
 // to another chat, all of them go at once, so it never flies through a word.
 speak(passed, now) {
  const { pen, ghost: g } = this, star = g.to?.at === 'air' && !g.job && !this.hand.length ? g.to : null, close = star && Math.hypot(g.x - star.px, g.y - star.py) < 72 && Math.hypot(g.vx, g.vy) < 1.5;
  if (close && this.said.length && !reduced() && this.solid >= 1 && now > (this.next || 0)) {
   // Places round the ghost: right, left, above, each a little higher than the last; one still taken is passed over.
   const place = [0, 1, 2, 3, 4].map(k => ((this.wordAt = (this.wordAt || 0) + 1) + k) % 5).find(at => !this.words.some(word => word.place === at && word.t < 1500));
   if (place !== undefined) {
    const text = this.said.shift();
    this.said.push(text);
    this.next = now + 430;
    const word = this.wordOf(text, place);
    if (word) this.words.push(word);
   }
  }
  for (const word of this.words) {
   word.t += passed;
   if (!close && !word.loose) word.loose = word.t;
   if (!word.loose && word.t > 1050) word.loose = word.t;
   if (!word.loose || word.t - word.loose < 40) { word.x = g.x; word.y = g.y; }
   const come = 1 - (1 - clamp(word.t / 620)) ** 3, x = word.x + word.dx * come, y = word.y + word.dy * come - Math.max(0, word.t - 620) * 0.004, size = 0.35 + 0.65 * come, age = word.loose ? word.t - word.loose : -1;
   if (age < 0) {
    pen.globalAlpha = 0.92 * clamp(word.t / 260);
    pen.drawImage(word.sheet, x - word.w / 2 * size, y - word.h / 2 * size, word.w * size, word.h * size);
    pen.globalAlpha = 1;
    continue;
   }
   word.end = true;
   pen.fillStyle = `rgb(${this.ink})`;
   for (const d of word.grains) {
    const s = Math.max(0, age - d.start) / 1000, part = s * 1000 / d.life;
    if (part >= 1) continue;
    word.end = false;
    pen.globalAlpha = 0.92 * d.a * (1 - part) ** 1.7 * clamp(word.t / 260);
    pen.fillRect(x + (d.x - word.w / 2) * size + d.vx * s + 62 * s * s + Math.sin(s * d.swing + d.phase) * 5 * part, y + (d.y - word.h / 2) * size + d.vy * s - 30 * s * s, word.grain, word.grain);
   }
   pen.globalAlpha = 1;
  }
  this.words = this.words.filter(word => !word.end);
 }

 // A word drawn once, and cut into the grains it will go to.
 wordOf(text, place) {
  const k = 2, sheet = document.createElement('canvas'), pen = sheet.getContext('2d', { willReadFrequently: true }), font = `600 ${13 * k}px ${this.font}`;
  pen.font = font;
  const w = Math.ceil(pen.measureText(text).width / k) + 4, h = 20;
  sheet.width = w * k;
  sheet.height = h * k;
  pen.font = font;
  pen.textBaseline = 'middle';
  pen.fillStyle = `rgb(${this.ink})`;
  pen.fillText(text, 2 * k, h * k / 2);
  const { data } = pen.getImageData(0, 0, sheet.width, sheet.height), grains = [];
  for (let y = 0; y < sheet.height; y += 2) for (let x = 0; x < sheet.width; x += 2) {
   const a = data[(y * sheet.width + x) * 4 + 3] / 255;
   if (a < 0.2) continue;
   const turn = -2.3 + Math.random() * 2.1, speed = 8 + Math.random() * 34;
   grains.push({ x: x / k, y: y / k, a, start: x / sheet.width * 330 + Math.random() * 130, life: 460 + Math.random() * 560, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed, swing: 4 + Math.random() * 5, phase: Math.random() * 6.28 });
  }
  // Clear of the ghost, and inside the picture: with no room on one side it goes to the other, or over the head.
  const g = this.ghost, side = 29 + w / 2, spots = [[side, -5], [-side, -12], [0, -39], [side - 6, -32], [-side + 6, -36]];
  let [dx, dy] = spots[place];
  if (g.x + dx + w / 2 > this.w - 8) dx = -side;
  if (g.x + dx - w / 2 < 8) dx = side;
  if (g.y + dy < 14) dy = 26;
  return { text, place, sheet, grains, w, h, dx, dy, x: g.x, y: g.y, t: 0, loose: 0, grain: 1.1 };
 }

 fly(f, goal, haste = 1) {
  const g = this.ghost;
  g.vx = (g.vx + (goal.x - g.x) * 0.0115 * haste * f) * 0.865;
  g.vy = (g.vy + (goal.y - g.y) * 0.0115 * haste * f) * 0.865;
  g.x += g.vx * f;
  g.y += g.vy * f;
  const fast = Math.hypot(g.vx, g.vy);
  if (fast > 1.1 && !reduced() && Math.random() < 0.65 * f && this.solid >= 1) this.trail.push({ x: g.x + (Math.random() - 0.5) * 12, y: g.y + 9 + (Math.random() - 0.5) * 6, vx: -g.vx * 0.05, vy: 0.08, t: 1, size: 0.7 + Math.random() * 1.1, tone: Math.random() < 0.4 ? 0 : -1 });
 }

 sparks(f) {
  const pen = this.pen;
  for (const d of this.trail) {
   d.t -= 0.018 * f;
   d.x += d.vx * f;
   d.y += d.vy * f;
   if (d.t <= 0) continue;
   pen.fillStyle = `rgba(${d.tone < 0 ? this.ink : this.palette[0]}, ${0.55 * d.t})`;
   pen.beginPath();
   pen.arc(d.x, d.y, d.size, 0, 6.3);
   pen.fill();
  }
  this.trail = this.trail.filter(d => d.t > 0);
 }

 lantern(now) {
  const g = this.ghost, to = g.to?.at === 'air' && !g.job ? g.to : null;
  if (this.solid < 0.8) return;
  const pen = this.pen, near = to && Math.hypot(g.x - to.px, g.y - to.py) < 70, lamp = this.lamp ||= { x: g.x, y: g.y };
  // The light goes with the ghost, and leans over to the chat it is at.
  lamp.x += ((near ? (g.x + to.px) / 2 : g.x) - lamp.x) * 0.45;
  lamp.y += ((near ? (g.y + to.py) / 2 : g.y) - lamp.y) * 0.45;
  const x = lamp.x, y = lamp.y + 4, r = 74 + (reduced() ? 0 : Math.sin(now / 340) * 1.6), light = pen.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, `rgba(${this.palette[0]}, 0.17)`);
  light.addColorStop(0.5, `rgba(${this.palette[0]}, 0.06)`);
  light.addColorStop(1, `rgba(${this.palette[0]}, 0)`);
  pen.fillStyle = light;
  pen.fillRect(x - r, y - r, r * 2, r * 2);
 }

 drawGhost(now, alpha, down = 0) {
  if (alpha <= 0) return;
  const pen = this.pen, g = this.ghost, k = g.tall / 60, still = reduced(), bob = still ? 0 : Math.sin(now / 620) * 1.5, blink = !still && now % 3700 < 130 ? 0.12 : 1;
  pen.save();
  pen.globalAlpha = alpha;
  pen.translate(g.x, g.y + bob);
  pen.rotate(clamp(g.vx * 0.055, -0.24, 0.24));
  // Quick, it stretches a little along its way.
  const quick = clamp(Math.hypot(g.vx, g.vy) * 0.016, 0, 0.09);
  pen.scale(k * (1 + quick), k * (1 - quick * 0.6));
  pen.translate(-29, -30);
  pen.fillStyle = `rgba(${this.ink}, 0.96)`;
  pen.fill(GHOST);
  pen.fillStyle = `rgb(${this.eye})`;
  const side = clamp((g.side || 0) * 3 + g.vx, -4, 4);
  for (const x of EYES) { pen.beginPath(); pen.ellipse(x + side, 29.5 + down, 3.8, 4.1 * blink, 0, 0, 6.3); pen.fill(); }
  pen.restore();
 }

 // ---- End: into the magnifier

 endScene(f, now, passed) {
  const { lens } = this, t = this.time - this.wait;
  if (t < 0) this.heap(passed, 1);
  else {
   // From the top of the pile, one after another, each turning as it goes and small at the glass.
   this.going ||= [...this.pile].map((star, k) => ({ star, ...this.slot(k), k }));
   const n = this.going.length, step = Math.min(30, 1000 / Math.max(1, n));
   this.pile = this.going.filter(({ k }) => t <= (n - 1 - k) * step).map(({ star }) => star);
   this.heap(passed, clamp(this.pile.length / 3));
   for (const { star, x, y, tilt, k } of this.going) {
    const p = clamp((t - (n - 1 - k) * step) / 640), e = p * p * (1.6 - 0.6 * p), bend = Math.sin(p * Math.PI) * 38;
    if (p <= 0 || p >= 1) continue;
    this.page(x + (lens.x - x) * e + bend * 0.5, y + (lens.y - y) * e + bend * 0.4, { tilt: tilt + e * 5, flat: clamp(1 - p * 3), size: PAGE.pile - (PAGE.pile - 0.6) * e, tone: star.tone, lit: 1, alpha: clamp((1 - p) * 6) });
   }
   if (this.going.length && t > (n - 1) * step + 640) this.going = [];
  }
  const left = t < 0 || this.going.length || [...this.stars.values()].some(star => star.at === 'fall'), g = this.ghost;
  // It looks after them, and goes back up the way it came.
  this.fly(f, left ? { x: this.w / 2, y: this.h / 2 + 14 } : { x: this.door ?? this.w * 0.8, y: -70 });
  g.side = left ? -1 : 0;
  this.sparks(f);
  this.speak(passed, now);
  this.drawGhost(now, 1, left ? -2.4 : 0);
  if (!left && this.after) { const done = this.after; this.after = null; done(); }
 }
}

window.SearchSky = SearchSky;
})();
