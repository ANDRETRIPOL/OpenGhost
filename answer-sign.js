(() => {
'use strict';

// How a chat of the list says that its answer has come (chat-list.js). While its agent works a small ghost stands in its
// row; when the answer is there and the chat is not on screen, the ghost shuts its eyes, draws itself together and turns
// into the stroke at the row's edge, which stays until the chat is opened. The stroke itself is the row's own (styles.css):
// here is only the way from one to the other, drawn as one outline that never breaks.
const TIME = 820;
const POINTS = 120;
// The stroke, px: the same as `.chat-stroke`. The ghost's own box is 58 by 60 of its units.
const BAR = { x: 1, w: 3, h: 26 };
const BODY = { w: 58, h: 60, round: 29 / 60, hem: 56.9 / 60 };
const EYES = { x: [17, 41], y: 29.5, rx: 3.8, ry: 4.1 };
const TRAIL = 0.075;
const NS = 'http://www.w3.org/2000/svg';
const clamp = value => Math.min(1, Math.max(0, value));
const mix = (from, to, k) => from + (to - from) * k;
// The part of the way between two moments, off and to rest softly.
const part = (p, from, to) => { const k = clamp((p - from) / (to - from)); return k * k * k * (k * (k * 6 - 15) + 10); };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let outline = null;
// The ghost's outline as points, each with its place in the ghost's box: u from its middle to its side (-1 to 1), v down.
function points() {
 if (outline) return outline;
 const path = document.createElementNS(NS, 'path');
 path.setAttribute('d', window.Glyphs.ghost.match(/ d="([^"]+)"/)[1]);
 const length = path.getTotalLength(), found = Array.from({ length: POINTS }, (_, k) => path.getPointAtLength(length * k / POINTS));
 outline = found.map(({ x, y }) => ({ u: x / BODY.w * 2 - 1, v: clamp(y / BODY.h) }));
 return outline;
}

// The outline on the way: a box w by h round cx, cy, the ghost's own shape in it at `k` 0 and a stroke's at 1. Its head
// goes to the stroke's upper end, its sides to the sides, and the waves of its hem smooth out into the lower end.
function shape({ cx, cy, w, h, k }) {
 const r = Math.min(w, h) / 2, bend = x => Math.sqrt(Math.max(0, r * r - x * x));
 return `${points().map(({ u, v }, n) => {
  const x = u * w / 2, inner = Math.max(-r, Math.min(r, x));
  // The waves reach up between the feet: what is not at the very side down there is hem.
  const goal = v < BODY.round ? r - bend(inner) : v > BODY.hem || Math.abs(u) < 0.985 ? h - r + bend(inner) : r + (v - BODY.round) / (BODY.hem - BODY.round) * (h - 2 * r);
  return `${n ? 'L' : 'M'}${(cx + x).toFixed(2)} ${(cy - h / 2 + mix(v * h, goal, k)).toFixed(2)}`;
 }).join('')}Z`;
}

// Where everything is at `p`, 0 to 1, of the way.
function at(p, from, to) {
 const go = part(p, 0.13, 0.8);
 return {
  cx: mix(from.cx, to.cx, part(p, 0.2, 0.86)), cy: mix(from.cy, to.cy, go),
  w: mix(from.w, to.w, part(p, 0.13, 0.7)), h: mix(from.h, to.h, part(p, 0.24, 0.9)), k: part(p, 0.08, 0.46),
 };
}

// Turns the ghost of a row into the row's stroke; `done` once the stroke itself may show. → a way to end it at once.
function turn(row, ghost, done) {
 const frame = row.getBoundingClientRect(), box = ghost.getBoundingClientRect();
 const finish = () => { ghost.remove(); done(); };
 if (reducedMotion() || !box.width || !frame.width) { finish(); return () => {}; }
 const unit = box.width / 64, x = box.left - frame.left, y = box.top - frame.top;
 const from = { cx: x + (3 + BODY.w / 2) * unit, cy: y + (5 + BODY.h / 2) * unit, w: BODY.w * unit, h: BODY.h * unit };
 const to = { cx: BAR.x + BAR.w / 2, cy: frame.height / 2, w: BAR.w, h: BAR.h };
 const svg = document.createElementNS(NS, 'svg');
 svg.setAttribute('class', 'chat-turning');
 svg.setAttribute('aria-hidden', 'true');
 svg.setAttribute('width', Math.ceil(x + box.width + 6));
 svg.setAttribute('height', Math.ceil(frame.height));
 svg.innerHTML = '<path class="chat-turning-trail"/><path/><ellipse/><ellipse/>';
 const [trail, body, ...eyes] = svg.children, style = getComputedStyle(ghost);
 svg.style.setProperty('--ghost-rgb', style.getPropertyValue('--ghost-rgb'));
 svg.style.setProperty('--ghost-eye', style.getPropertyValue('--ghost-eye'));
 row.append(svg);
 ghost.remove();
 let raf = 0, over = false;
 const end = () => {
  if (over) return;
  over = true;
  cancelAnimationFrame(raf);
  clearTimeout(late);
  svg.remove();
  done();
 };
 const start = performance.now();
 const step = now => {
  const p = clamp((now - start) / TIME), way = at(p, from, to);
  body.setAttribute('d', shape(way));
  // A breath of it stays behind on the way.
  trail.setAttribute('d', shape(at(Math.max(0, p - TRAIL), from, to)));
  trail.style.opacity = (0.34 * part(p, 0.15, 0.4) * (1 - part(p, 0.62, 0.96))).toFixed(3);
  const shut = part(p, 0, 0.17), gone = part(p, 0.3, 0.44);
  eyes.forEach((eye, n) => {
   eye.setAttribute('cx', (way.cx + (EYES.x[n] / BODY.w - 0.5) * way.w).toFixed(2));
   eye.setAttribute('cy', (way.cy + (EYES.y / BODY.h - 0.5) * way.h).toFixed(2));
   eye.setAttribute('rx', (EYES.rx / BODY.w * way.w).toFixed(2));
   eye.setAttribute('ry', Math.max(0.28, EYES.ry * unit * (1 - shut)).toFixed(2));
   eye.style.opacity = (1 - gone).toFixed(3);
  });
  if (p < 1) raf = requestAnimationFrame(step);
  else end();
 };
 // A window out of sight draws no frames: the stroke must stand there all the same.
 const late = setTimeout(end, TIME + 500);
 step(start);
 return end;
}

// The cloud over the other mode's name (workspace-mode.js): an answer waits there. Two lines are cut out of it, and are
// written as it comes. `name` keeps the cuts of two clouds apart.
const cloud = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><mask id="answer-cut-${name}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><g stroke="#000" stroke-width="2.6" stroke-linecap="round" fill="none"><path class="answer-line" pathLength="1" d="M7.6 9.7h8.8"/><path class="answer-line" pathLength="1" d="M7.6 13.6h5.2"/></g></mask><path d="M12 3.2c-5.4 0-9.6 3.6-9.6 8.2 0 2.5 1.2 4.7 3.2 6.2l-.7 3.2c-.1.6.5 1 1 .8l3.7-1.7c.8.1 1.6.2 2.4.2 5.4 0 9.6-3.9 9.6-8.7s-4.2-8.2-9.6-8.2Z" fill="currentColor" mask="url(#answer-cut-${name})"/></svg>`;

window.AnswerSign = { turn, cloud };
})();
