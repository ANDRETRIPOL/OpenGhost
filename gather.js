(() => {
'use strict';

// Several answers become one (multi-chat.js). Their words come loose as fine dust, the dust draws together into a ghost,
// and the marks of the models it came from go round it for as long as the one answer is being thought over. When its
// first words come, the ghost gives itself away grain by grain: the dust runs to where the words are being written and
// settles into them. All of it is drawn on a sheet over the window of the chat, so nothing in the chat moves for it.
const GRAINS = 1250;
// The part of them that goes round the ghost and not into it.
const LOOSE = 0.1;
// The ghost as tall as this (px), and how far round it the marks go.
const TALL = 88, ROUND = { x: 98, y: 30, tilt: -0.2, turn: 0.62 };
// Coming together: each grain sets out within `spread` ms and is drawn by a soft spring; `swirl` sends it round first.
const COME = { spread: 520, spring: [30, 8.6], swirl: 1.5 };
// Going into the words: the ghost is gone within `spread` ms, a grain takes `flight` ms.
const GO = { spread: 1300, flight: [380, 720] };
// While the words go on, this many grains a second settle at their end.
const FALL = 60;
// Calm, matt colours: most grains have the page's own ink, a few are tinted.
const TINTS = ['#b39abc', '#8eaecd', '#d3a672', '#92b89a'];
const BODY = 'M0 29A29 29 0 0 1 58 29L58 57A2.5 2.5 0 0 1 53 57A6 6 0 0 0 41 57A3 3 0 0 1 35 57A6 6 0 0 0 23 57A3 3 0 0 1 17 57A6 6 0 0 0 5 57A2.5 2.5 0 0 1 0 57Z';
const EYES = [[17, 29.5], [41, 29.5]];

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const between = ([low, high]) => low + Math.random() * (high - low);
const soft = x => x * x * (3 - 2 * x);

// Places all over the ghost, thicker along its edge, none in its eyes; from its middle, one unit being its height.
let shape = null;
function places() {
 if (shape) return shape;
 const canvas = Object.assign(document.createElement('canvas'), { width: 58, height: 60 }), g = canvas.getContext('2d'), path = new Path2D(BODY);
 const inside = (x, y) => g.isPointInPath(path, x, y) && !EYES.some(([ex, ey]) => ((x - ex) / 5.8) ** 2 + ((y - ey) / 6.6) ** 2 < 1);
 g.lineWidth = 5;
 const list = [];
 for (let tries = 0; list.length < 2400 && tries < 60000; tries++) {
  const x = Math.random() * 58, y = Math.random() * 60;
  if (inside(x, y) && (Math.random() < 0.5 || g.isPointInStroke(path, x, y))) list.push([(x - 29) / 60, (y - 30) / 60]);
 }
 return shape = list;
}

// Where the words of these cards stand on the screen: the lines of their texts, as far as they are seen.
function words(cards, field) {
 const lines = [];
 for (const card of cards) {
  const own = card.getBoundingClientRect(), before = lines.length;
  if (!own.width || !own.height) continue;
  const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node = walk.nextNode(), n = 0; node && n < 90; node = walk.nextNode()) {
   if (!node.data.trim()) continue;
   range.selectNodeContents(node);
   for (const box of range.getClientRects()) {
    if (box.width < 4 || box.bottom < Math.max(own.top, field.top) || box.top > Math.min(own.bottom, field.bottom)) continue;
    lines.push(box); n++;
   }
  }
  if (lines.length === before) lines.push(own);
 }
 return lines;
}

class Gather {
 // `stage`: the place in the chat where the ghost comes together; `cards`: the answers; `marks`: their models' marks,
 // each with the place it stands at; `front`: tells where the words are being written, or null.
 constructor({ thread, stage, cards, marks = [], front }) {
  this.thread = thread;
  this.stage = stage;
  this.front = front;
  this.state = 'gather';
  const field = thread.getBoundingClientRect(), lines = words(cards, field), weight = lines.reduce((sum, box) => sum + box.width, 0);
  const layer = this.layer = document.createElement('div');
  layer.className = 'gather-layer';
  layer.setAttribute('aria-hidden', 'true');
  this.canvas = document.createElement('canvas');
  layer.append(this.canvas);
  thread.after(layer);
  this.fit();
  const spots = places(), one = () => { let at = Math.random() * weight; for (const box of lines) if ((at -= box.width) <= 0) return [box.left + Math.random() * box.width - this.at.left, box.top + box.height * (0.25 + Math.random() * 0.5) - this.at.top]; return [field.width / 2, field.height / 2]; };
  const loose = Math.round(GRAINS * LOOSE);
  this.grains = Array.from({ length: GRAINS }, (_, k) => {
   const [x, y] = lines.length ? one() : [field.width / 2, field.height / 2], [hx, hy] = spots[Math.floor(Math.random() * spots.length)] || [0, 0];
   return { x, y, vx: 0, vy: 0, hx, hy, deep: (Math.random() - 0.5) * 0.12, free: k < loose, angle: Math.random() * Math.PI * 2, far: 0.78 + Math.random() * 0.5, own: Math.random() * Math.PI * 2, size: 1.05 + Math.random() ** 2 * 1.15, tint: Math.random() < 0.3 ? 1 + Math.floor(Math.random() * TINTS.length) : 0, start: Math.random() * COME.spread, gone: Infinity, kicked: false };
  });
  this.marks = marks.map(({ html, rect }, k) => {
   const el = document.createElement('span');
   el.className = 'gather-mark';
   el.innerHTML = html;
   layer.append(el);
   return { el, x: rect.left + rect.width / 2 - this.at.left, y: rect.top + rect.height / 2 - this.at.top, angle: k / marks.length * Math.PI * 2 - Math.PI / 2 };
  });
  this.fall = [];
  this.began = this.last = performance.now();
  this.tick = this.tick.bind(this);
  this.raf = requestAnimationFrame(this.tick);
 }

 // The sheet lies over the window the chat is seen through, and is as large as that window.
 fit() {
  const { thread, layer, canvas } = this, box = thread.getBoundingClientRect(), base = layer.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
  this.at = box;
  if (this.wide === box.width && this.high === box.height && this.left === box.left - base.left && this.top === box.top - base.top) return;
  Object.assign(this, { wide: box.width, high: box.height, left: box.left - base.left, top: box.top - base.top });
  Object.assign(layer.style, { left: `${this.left}px`, top: `${this.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  this.dense = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(box.width * this.dense);
  canvas.height = Math.round(box.height * this.dense);
 }

 // The first words are there: the ghost goes into them.
 speak() {
  if (this.state !== 'gather') return;
  this.state = 'speak';
  this.spoke = performance.now();
  for (const grain of this.grains) grain.gone = this.spoke + Math.random() * GO.spread * (grain.free ? 0.5 : 1);
 }

 // The last word is written: what still flies settles, and the sheet is taken away.
 done() {
  if (this.state === 'gather') this.speak();
  this.state = 'done';
  if (document.hidden) this.remove();
 }

 // It came to nothing: the dust is blown away.
 scatter() {
  this.state = 'scatter';
  this.spoke = performance.now();
  for (const grain of this.grains) { const turn = Math.random() * Math.PI * 2, speed = 60 + Math.random() * 190; grain.vx += Math.cos(turn) * speed; grain.vy += Math.sin(turn) * speed - 40; }
  if (document.hidden) this.remove();
 }

 remove() {
  cancelAnimationFrame(this.raf);
  this.raf = 0;
  this.layer.remove();
  this.state = 'gone';
 }

 tick(now) {
  this.raf = 0;
  if (!this.layer.isConnected || !this.thread.isConnected) { this.remove(); return; }
  this.fit();
  const dt = Math.min(0.034, Math.max(0, (now - this.last) / 1000)), t = now - this.began, s = t / 1000, { canvas, dense, at } = this;
  this.last = now;
  const stage = this.stage.getBoundingClientRect(), cx = stage.left + stage.width / 2 - at.left, cy = stage.top + 74 - at.top;
  const g = canvas.getContext('2d'), ink = getComputedStyle(this.stage).color, [k, c] = COME.spring, speaking = this.state === 'speak' || this.state === 'done';
  const front = speaking ? this.front?.() : null;
  if (front) this.end = { x: front.x - at.left, y: front.y - at.top };
  const goal = this.end || { x: stage.left - at.left + 12, y: stage.top - at.top + 40 };
  g.setTransform(dense, 0, 0, dense, 0, 0);
  g.clearRect(0, 0, this.wide, this.high);
  // It floats, breathes and turns a little from side to side.
  const turn = Math.sin(s * 0.8) * 0.24, rise = Math.sin(s * 1.9) * 2.6, breath = 1 + Math.sin(s * 1.3) * 0.018, cos = Math.cos(turn), sin = Math.sin(turn);
  const layers = [[], [], [], [], []];
  let flying = 0;
  for (const p of this.grains) {
   if (p.over) continue;
   let alpha = 1;
   if (this.state === 'scatter') {
    const part = (now - this.spoke) / 620;
    if (part >= 1) { p.over = true; continue; }
    alpha = (1 - part) ** 1.4;
    p.vx *= 1 - dt * 2.2; p.vy *= 1 - dt * 2.2;
    p.x += p.vx * dt; p.y += p.vy * dt;
   } else if (now >= p.gone) {
    // On its way into the words, in a bow; it goes after their end, wherever that has come to by now.
    p.leave ||= { x: p.x, y: p.y, at: now, long: between(GO.flight), bow: (Math.random() - 0.5) * 90, dx: (Math.random() - 0.7) * 34, dy: (Math.random() - 0.5) * 14 };
    const part = (now - p.leave.at) / p.leave.long;
    if (part >= 1) { p.over = true; continue; }
    const e = soft(part), gx = goal.x + p.leave.dx, gy = goal.y + p.leave.dy, lift = Math.sin(part * Math.PI) * p.leave.bow;
    p.x = p.leave.x + (gx - p.leave.x) * e; p.y = p.leave.y + (gy - p.leave.y) * e - lift * 0.6;
    alpha = part > 0.72 ? (1 - part) / 0.28 : 1;
   } else if (t >= p.start) {
    let hx, hy, depth;
    if (p.free) {
     const a = p.angle + s * ROUND.turn * 1.25, rx = ROUND.x * p.far, ry = ROUND.y * p.far, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
     hx = x * Math.cos(ROUND.tilt) - y * Math.sin(ROUND.tilt); hy = x * Math.sin(ROUND.tilt) + y * Math.cos(ROUND.tilt); depth = Math.sin(a);
     alpha = 0.22 + (depth + 1) * 0.24;
    } else {
     hx = (p.hx * cos + p.deep * sin) * TALL * breath; hy = p.hy * TALL * breath; depth = p.deep * cos - p.hx * sin;
     hx += Math.sin(s * 1.7 + p.own) * 0.6; hy += Math.cos(s * 1.4 + p.own * 1.7) * 0.6 + rise;
     alpha = 0.82 + depth * 1.4;
    }
    const gx = cx + hx, gy = cy + hy;
    if (!p.kicked) { p.kicked = true; const dx = gx - p.x, dy = gy - p.y; p.vx = -dy * COME.swirl + (Math.random() - 0.5) * 60; p.vy = dx * COME.swirl * 0.5 - 30 - Math.random() * 60; }
    p.vx += ((gx - p.x) * k - p.vx * c) * dt; p.vy += ((gy - p.y) * k - p.vy * c) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
   }
   if (t < 220) alpha *= t / 220;
   flying++;
   layers[p.tint].push(p.x, p.y, p.size, Math.max(0, Math.min(1, alpha)));
  }
  // While the words go on, a little dust settles at their end.
  if (this.state === 'speak' && front && now - this.spoke > 500 && Math.random() < FALL * dt) this.fall.push({ x: goal.x + (Math.random() - 0.2) * 74, y: goal.y - 8 - Math.random() * 44, at: now, long: between([300, 520]), dx: -Math.random() * 16, dy: (Math.random() - 0.5) * 9, size: 0.8 + Math.random() * 0.9, tint: Math.random() < 0.4 ? 1 + Math.floor(Math.random() * TINTS.length) : 0 });
  this.fall = this.fall.filter(p => {
   const part = (now - p.at) / p.long;
   if (part >= 1) return false;
   const e = soft(part);
   layers[p.tint].push(p.x + (goal.x + p.dx - p.x) * e, p.y + (goal.y + p.dy - p.y) * e, p.size, Math.sin(part * Math.PI) * 0.75);
   return true;
  });
  layers.forEach((list, tint) => {
   g.fillStyle = tint ? TINTS[tint - 1] : ink;
   for (let n = 0; n < list.length; n += 4) { g.globalAlpha = list[n + 3]; const size = list[n + 2]; g.fillRect(list[n] - size / 2, list[n + 1] - size / 2, size, size); }
  });
  g.globalAlpha = 1;
  // The marks leave their cards for the way round the ghost, behind it and before it; with the first words they go into it.
  const come = soft(Math.min(1, t / 1100)), leave = this.state === 'gather' ? 0 : soft(Math.min(1, (now - this.spoke) / 520));
  for (const mark of this.marks) {
   const a = mark.angle + s * ROUND.turn, near = 1 - leave, x = Math.cos(a) * ROUND.x * near, y = Math.sin(a) * ROUND.y * near, depth = Math.sin(a);
   const ox = cx + x * Math.cos(ROUND.tilt) - y * Math.sin(ROUND.tilt), oy = cy + x * Math.sin(ROUND.tilt) + y * Math.cos(ROUND.tilt);
   const px = mark.x + (ox - mark.x) * come, py = mark.y + (oy - mark.y) * come - Math.sin(come * Math.PI) * 26;
   mark.el.style.transform = `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px) scale(${(1 + (depth * 0.16) * come) * (1 - leave * 0.6)})`;
   mark.el.style.opacity = ((1 - come) + come * (0.66 + depth * 0.34)) * (1 - leave);
  }
  if ((this.state === 'done' || this.state === 'scatter') && !flying && !this.fall.length) { this.remove(); return; }
  this.raf = requestAnimationFrame(this.tick);
 }

 static able() {
  return !reducedMotion() && !document.hidden;
 }
}

window.Gather = Gather;
})();
