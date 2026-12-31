(() => {
'use strict';

// The website's page: the headline that comes out of a blur and lets marks in between its words, the real app under it
// and a short tour through it, and what moves further down. What is out of sight stands still.
const REPO = 'ANDRETRIPOL/OpenGhost';
const FALLBACK = '2.0.0';
// How many stars there were when the page was made; the present number comes with stars.json (worker.mjs).
const STARS = 607;

const root = document.documentElement;
const $ = (selector, at = document) => at.querySelector(selector), $$ = (selector, at = document) => [...at.querySelectorAll(selector)];
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const night = window.matchMedia('(prefers-color-scheme: dark)');
const wait = ms => new Promise(done => setTimeout(done, ms));
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)', MOVE = 'cubic-bezier(0.32, 0.72, 0, 1)';
let lang = root.lang in window.SITE_WORDS ? root.lang : 'en';
const words = () => window.SITE_WORDS[lang];
const t = (key, vars = {}) => String(words()[key] ?? window.SITE_WORDS.en[key] ?? key).replace(/\{(\w+)\}/g, (all, name) => vars[name] ?? all);
const make = (tag, className = '', html = '') => { const el = document.createElement(tag); if (className) el.className = className; if (html) el.innerHTML = html; return el; };

// A text with coloured tabs in it («plain [words on a tab|colour]»), each drawn in as it comes into sight.
function put(el, text) {
 el.replaceChildren(...String(text).split(/(\[[^\]]+\])/).filter(Boolean).map((part, k, all) => {
  const [, inside, tone] = /^\[([^|]+)\|(\w+)\]$/.exec(part) || [];
  if (!inside) return part;
  const tab = make('mark', 'tab');
  tab.textContent = inside;
  tab.style.setProperty('--tone', `var(--${tone})`);
  if (/^[.,!?]/.test(all[k + 1] || '')) tab.classList.add('is-tight');
  once(tab, () => tab.classList.add('is-in'), '-14% 0px');
  return tab;
 }));
}

// Calls `seen(true | false)` as an element comes into sight and leaves it.
function watch(el, seen, margin = '0px') {
 new IntersectionObserver(entries => seen(entries[entries.length - 1].isIntersecting), { rootMargin: margin }).observe(el);
}
function once(el, run, margin = '-12% 0px') {
 const eye = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { eye.disconnect(); run(); } }, { rootMargin: margin });
 eye.observe(el);
}

// ---- Drawings: what an idea may be, as in the app's own opening (splash.js), in strokes on a field of 24.
const DRAWN = {
 scribble: ['M2.4 14.6C4 6.6 8.8 3.4 10 6.8s-6 9.4-3.6 11 6.8-13 9.4-11.2-5.4 10.2-2.8 11.4 6-4.6 8.8-9.4'],
 note: ['M9 18.2V6.2L19 4.2V16.2', 'M9 18.2a2.6 2.4 0 1 1-5.2 0 2.6 2.4 0 0 1 5.2 0Z', 'M19 16.2a2.6 2.4 0 1 1-5.2 0 2.6 2.4 0 0 1 5.2 0Z'],
 rocket: ['M12 2.4c3.7 2.7 5.1 6.3 5.1 9.8l-2 4.8H8.9l-2-4.8c0-3.5 1.4-7.1 5.1-9.8Z', 'M13.8 9.6a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0Z', 'M7 12.6l-2.8 2.9v3.5l3.8-1.8M17 12.6l2.8 2.9v3.5L16 17.2', 'M10.6 20.2 12 22.2l1.4-2'],
 house: ['M2.8 11.6 12 3.6l9.2 8', 'M5.4 9.8V20.6h13.2V9.8', 'M9.8 20.6v-6h4.4v6'],
 plant: ['M12 21.4v-9.6', 'M12 14.6c-5 0-7.6-2.4-7.6-7.2 5 0 7.6 2.4 7.6 7.2Z', 'M12 11.8c0-4.8 2.6-7.4 7.8-7.4 0 4.8-2.6 7.4-7.8 7.4Z'],
};
const drawing = name => `<svg viewBox="0 0 24 24">${DRAWN[name].map(d => `<path pathLength="1" d="${d}"/>`).join('')}</svg>`;
const GHOST = 'M0 29A29 29 0 0 1 58 29L58 57A2.5 2.5 0 0 1 53 57A6 6 0 0 0 41 57A3 3 0 0 1 35 57A6 6 0 0 0 23 57A3 3 0 0 1 17 57A6 6 0 0 0 5 57A2.5 2.5 0 0 1 0 57Z';

// ---- The headline
const anthropic = ['claude', 'claude-app', 'anthropic'][Math.floor(Math.random() * 3)];
const MARKS = [Object.keys(DRAWN), ['huggingface', anthropic], ['ghost']];
const slots = $$('#hero-title .slot');

function mark(name) {
 const el = make('span', 'mark');
 el.dataset.mark = name;
 if (DRAWN[name]) { el.classList.add('is-drawn'); el.innerHTML = drawing(name); }
 else if (name !== 'anthropic') el.append(Object.assign(new Image(), { src: `app/brands/${name}.${name === 'claude-app' ? 'png' : 'svg'}`, alt: '' }));
 return el;
}
const pen = (el, delay = 0, duration = 420) => $$('path', el).forEach((path, k) => path.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0 }], { duration, delay: delay + k * 45, easing: 'cubic-bezier(0.45, 0.1, 0.25, 1)', fill: 'backwards' }));

function sayHero() {
 const lines = words().hero.map(line => line.split('{m}').map(side => side.trim()));
 $$('#hero-title .hero-line').forEach((line, k) => $$('.side', line).forEach((side, n) => { side.textContent = lines[k][n]; }));
 $('#hero-title').setAttribute('aria-label', words().hero.join(' ').replace(/\{m\} ?/g, ''));
}

// Lines out of a blur one after another, the rest of the first screen after them; then the words part and marks step in.
// The app comes up only after that: it is some megabytes and holds the page's thread for a second or two, and a line that
// was still on its way would stand in its blur all that time.
async function openHero() {
 await Promise.race([document.fonts.load('600 80px Allo', 'Aя'), wait(900)]).catch(() => {});
 const lines = $$('#hero-title .hero-line'), ghost = make('ghost-thinking');
 slots[2].append(ghost);
 MARKS.slice(0, 2).forEach((names, k) => slots[k].append(mark(names[0])));
 if (still) { root.classList.add('is-in'); openApp(); return; }
 const em = parseFloat(getComputedStyle(lines[0]).fontSize);
 const joins = lines.map(line => { const [a, b] = $$('.side', line).map(side => side.getBoundingClientRect()); return (b.left - a.right - em * 0.24) / 2; });
 root.classList.add('is-in');
 const from = (el, delay, blur = 14, rise = 0.18) => el.animate([{ opacity: 0, filter: `blur(${blur}px)`, transform: `translateY(${rise}em)` }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], { duration: 820, delay, easing: OUT, fill: 'backwards' });
 lines.forEach((line, k) => {
  from(line, 260 + k * 130);
  const part = { duration: 700, delay: 1240 + k * 110, easing: 'cubic-bezier(0.3, 1.25, 0.45, 1)', fill: 'backwards' }, [a, b] = $$('.side', line);
  a.animate([{ translate: `${joins[k]}px` }, { translate: '0px' }], part);
  b.animate([{ translate: `${-joins[k]}px` }, { translate: '0px' }], part);
  const inside = slots[k].firstElementChild;
  inside.animate([{ opacity: 0, scale: 0.3 }, { opacity: 1, offset: 0.35 }, { opacity: 1, scale: 1 }], { ...part, delay: part.delay + 70 });
  if (k === 0) pen(inside, part.delay + 70, 460);
 });
 $$('.come').forEach((el, k) => from(el, 700 + k * 120, 8, 0.4));
 await wait(2300);
 turnMarks();
 openApp();
}

// The marks give way to the next ones, each line at a pace of its own.
function turnMarks() {
 let seen = true;
 watch($('.hero'), on => { seen = on; });
 const at = [0, 0], turn = line => {
  if (!seen || document.hidden) return;
  const names = MARKS[line], old = slots[line].lastElementChild;
  at[line] = (at[line] + 1) % names.length;
  const next = mark(names[at[line]]);
  old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-0.34em) scale(0.72)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished.then(() => old.remove());
  slots[line].append(next);
  if (line === 0) { next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 60, delay: 110, fill: 'backwards' }); pen(next, 110, 340); }
  else next.animate([{ opacity: 0, transform: 'translateY(0.34em) scale(0.72)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 110, easing: OUT, fill: 'backwards' });
 };
 // How long a mark stands, and how soon the first one goes.
 for (const [line, first, stands] of [[0, 250, 950], [1, 700, 1700]]) setTimeout(() => { turn(line); setInterval(turn, stands, line); }, first);
}

// ---- The line at the top
const topLine = y => { $('#top').classList.toggle('is-over', y > 12); $('#top').classList.toggle('is-past', y > innerHeight * 0.62); };
addEventListener('scroll', () => topLine(scrollY), { passive: true });

// ---- From the first screen to the app and back the page is led, not scrolled: one push of the wheel or a finger is enough,
// it cannot stop half-way or fly past. Everywhere else it scrolls as any page does.
const demo = $('#demo'), demoAt = () => Math.round(demo.getBoundingClientRect().top + scrollY);
const lead = { on: null, calm: 0, last: 0, size: 0, way: 1, was: scrollY };
// The page is moved by the compositor and the scroll set once it has come: the app coming up in the meantime, which holds
// the page's own thread, cannot make it stumble. The line at the top is moved the other way by as much, and so stays.
function glide(to, ms = 1000) {
 const by = to - scrollY, arrive = () => { scrollTo({ top: to, behavior: 'instant' }); lead.was = scrollY; lead.on = null; lead.calm = performance.now() + 1000; };
 if (still) { scrollTo({ top: to, behavior: 'instant' }); return; }
 if (Math.abs(by) < 2 || lead.on) return;
 lead.on = {};
 topLine(to);
 const how = { duration: ms, easing: 'cubic-bezier(0.62, 0, 0.24, 1)', fill: 'forwards' };
 const moves = [[$('#page'), -by], [$('#top'), by]].map(([el, y]) => el.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${y}px)` }], how));
 for (const move of moves) move.startTime = document.timeline.currentTime;
 moves[0].finished.then(() => { arrive(); for (const move of moves) move.cancel(); });
}
if (!still) {
 addEventListener('wheel', event => {
  if (!event.ctrlKey && push(event.deltaY * (event.deltaMode === 1 ? 32 : 1))) event.preventDefault();
 }, { passive: false });
 // A turn of the wheel; true when the page is led by it, or stands still in spite of it.
 function push(by) {
  const now = performance.now(), size = Math.abs(by), fresh = now - lead.last > 110 || size > lead.size * 1.6 + 4;
  lead.last = now; lead.size = size;
  if (lead.on) return true;
  // What is left of the push that has brought the page here does not carry it on.
  if (now < lead.calm && !fresh) return true;
  lead.calm = 0;
  const y = scrollY, at = demoAt();
  if (y < at - 2) { if (size > 1) glide(by > 0 ? at : 0); return true; }
  if (by < 0 && y + by * 1.3 < at - 2) { glide(y > at + 2 ? at : 0, y > at + 2 ? 420 : 1050); return true; }
  return false;
 }
 lead.push = push;
 let finger = null;
 addEventListener('touchstart', event => { finger = event.touches.length === 1 ? event.touches[0].clientY : null; }, { passive: true });
 addEventListener('touchmove', event => {
  if (lead.on) { if (event.cancelable) event.preventDefault(); return; }
  if (finger === null || !event.cancelable) return;
  const by = finger - event.touches[0].clientY, y = scrollY, at = demoAt();
  if (y > at + 2 || (y >= at - 2 && by > 0) || (y <= 0 && by < 0)) return;
  event.preventDefault();
  if (Math.abs(by) > 9) { finger = null; glide(by > 0 ? at : 0, 850); }
 }, { passive: false });
 addEventListener('keydown', event => {
  if (event.target.closest?.('input, textarea, [contenteditable]') || event.altKey || event.ctrlKey || event.metaKey) return;
  const y = scrollY, at = demoAt(), down = event.key === 'ArrowDown' || event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey && event.target === document.body), up = event.key === 'ArrowUp' || event.key === 'PageUp';
  if ((down && y < at - 2) || (up && y > 0 && y <= at + 2)) { event.preventDefault(); if (!lead.on) glide(down ? at : 0); }
 });
 // However else it came to stand between the two (the scrollbar, a wheel over the app), it goes on the way it was going.
 let rest = 0;
 addEventListener('scroll', () => {
  if (scrollY !== lead.was) lead.way = scrollY > lead.was ? 1 : -1;
  lead.was = scrollY;
  clearTimeout(rest);
  if (!lead.on) rest = setTimeout(() => { const at = demoAt(); if (!lead.on && scrollY > 2 && scrollY < at - 2) glide(lead.way > 0 ? at : 0, 700); }, 150);
 }, { passive: true });
}
for (const link of $$('a[href="#demo"]')) link.addEventListener('click', event => { event.preventDefault(); glide(demoAt(), Math.min(1500, 900 + Math.abs(scrollY - demoAt()) * 0.12)); });
once(demo, () => { if (!still) $('#stand').animate([{ opacity: 0, transform: 'translateY(70px) scale(0.965)' }, { opacity: 1, transform: 'none' }], { duration: 1100, delay: 120, easing: OUT, fill: 'backwards' }); }, '0px 0px -4% 0px');

// ---- The app, and the tour through it. `ms`: about how long a scene goes on, for the line that fills under its name.
const TOUR = [['ask', 32000], ['note', 9500], ['side', 28500], ['ghost', 30000], ['work', 34000]];
const stage = $('#stage'), frame = $('#app'), tour = $('#tour'), holder = $('#hold');
// `state`: 'on' a scene goes on; 'held' it stands in the middle; 'mine' the visitor has taken the app over; 'over' all of
// it has been shown. `away`: held only while it is out of sight.
const show = { ready: false, seen: false, at: -1, state: '', away: false, gone: 0, last: 0 };
let isUp;
const up = new Promise(done => { isUp = done; });
const tell = payload => { try { frame.contentWindow?.postMessage({ type: 'openghost-demo', ...payload }, '*'); } catch {} };

// The app is not drawn narrower than its own smallest window: on a phone it is that window, made a little smaller.
function fitStage() {
 const width = stage.clientWidth, least = 460;
 stage.style.setProperty('--zoom', width < least ? (width / least).toFixed(4) : '1');
}
new ResizeObserver(fitStage).observe(stage);

function openApp() {
 if (frame.getAttribute('src')) return;
 // Should the app never say that it is up, it is shown all the same, some time after it has loaded.
 frame.addEventListener('load', () => { clearTimeout(show.late); show.late = setTimeout(ready, 5000); });
 frame.src = `app/index.html?lang=${lang}&theme=brand&mode=chat&tour=1`;
}
function ready() {
 clearTimeout(show.late);
 if (show.ready) return;
 show.ready = true;
 isUp();
 stage.classList.add('is-ready');
 frame.inert = false;
 if (show.at >= 0 && show.state === 'on') play(show.at); else begin();
}
// The first scene begins by itself, once most of the app is in sight.
function begin() {
 if (show.ready && show.seen && show.at < 0 && !still) play(0);
}
function look() {
 begin();
 const away = !show.seen || document.hidden;
 if (show.state !== 'on' || away === show.away) return;
 show.away = away;
 tell({ hold: away });
}
new IntersectionObserver(entries => { show.seen = entries[entries.length - 1].intersectionRatio >= 0.5; look(); }, { threshold: [0, 0.3, 0.5, 0.8] }).observe(stage);
document.addEventListener('visibilitychange', look);

const sayHold = () => {
 const [key, look] = { on: ['pause', 'pause'], held: ['on', 'play'], mine: ['back', 'play'], over: ['again', 'again'] }[show.state] || ['pause', 'pause'];
 holder.dataset.look = look;
 holder.dataset.state = show.state;
 $('span', holder).textContent = t(`hold.${key}`);
};
function turn(state) { show.state = state; sayHold(); }
function play(k) {
 closeEnd();
 show.at = k; show.gone = 0; show.last = 0; show.away = false;
 turn('on');
 [...tour.children].forEach((step, n) => { step.setAttribute('aria-selected', String(n === k)); step.style.setProperty('--done', n < k ? 1 : 0); });
 const step = tour.children[k];
 if (tour.scrollWidth > tour.clientWidth) tour.scrollTo({ left: step.offsetLeft - (tour.clientWidth - step.offsetWidth) / 2, behavior: 'smooth' });
 if (!show.ready) return;
 tell({ tour: TOUR[k][0] });
 const line = now => {
  if (show.at !== k || show.state === 'over') return;
  if (show.state === 'on' && !show.away && show.ready && show.last) show.gone += Math.min(100, now - show.last);
  show.last = now;
  step.style.setProperty('--done', Math.min(0.97, show.gone / TOUR[k][1]).toFixed(3));
  requestAnimationFrame(line);
 };
 requestAnimationFrame(line);
}
function ended() {
 if (show.state !== 'on') return;
 const k = show.at;
 tour.children[k]?.style.setProperty('--done', 1);
 // With motion turned down a scene is shown as it ends, and nothing follows by itself.
 if (still) { turn('over'); return; }
 if (k + 1 < TOUR.length) play(k + 1); else { turn('over'); sayEnd(); }
}
addEventListener('message', event => {
 if (event.source !== frame.contentWindow || event.data?.type !== 'openghost-app') return;
 if (event.data.ready) { clearTimeout(show.soon); show.soon = setTimeout(ready, 160); }
 if (event.data.event === 'done') ended();
 // The demo sets its stage anew for a scene that does not follow the last one.
 if (event.data.event === 'reload') { clearTimeout(show.soon); clearTimeout(show.late); show.ready = false; stage.classList.remove('is-ready'); }
 // While the tour goes on, the wheel over the app moves the page.
 if (event.data.event === 'wheel' && Number.isFinite(event.data.by) && !lead.push?.(event.data.by)) scrollBy({ top: event.data.by, behavior: Math.abs(event.data.by) >= 60 ? 'smooth' : 'instant' });
 // The visitor took the app over: nothing goes on by itself until they ask for it.
 if (event.data.event === 'touched' && !/^(mine|over)$/.test(show.state)) { if (show.at < 0) show.at = 0; turn('mine'); }
});
holder.addEventListener('click', () => {
 openApp();
 if (show.state === 'on') { turn('held'); tell({ hold: true }); }
 else if (show.state === 'held') { turn('on'); show.last = 0; tell({ hold: false }); }
 else if (show.state === 'over') play(0);
 // Taken over near its end, a scene is not shown once more.
 else play(Math.max(0, show.gone / (TOUR[show.at]?.[1] || 1) > 0.85 && show.at + 1 < TOUR.length ? show.at + 1 : show.at));
});

// ---- The end of the tour: over the app, out of focus now, a feather writes what has been seen, in a hand of its own
// (pen.js). The ink comes out from under its tip: what is written is always just as long as the way the tip has gone.
const finale = $('#finale'), quill = $('.finale-pen');
quill.innerHTML = '<g transform="translate(0 147)"><path fill="currentColor" d="M0 0C4-13 9-24 15-34 10-60 26-96 58-120 74-132 96-141 122-146 124-126 119-108 110-94L98-92 104-85C97-75 89-67 80-60L67-60 72-54C57-44 40-37 22-34 14-24 8-13 3 1Z"/><path class="rib" d="M19-36C36-66 62-98 98-126"/></g>';
let ending = 0, sheet = null;

// The lines one under another, each in the middle, and a line under the name: every stroke with its place in time.
function compose(narrow) {
 let lines = [...words().end];
 // On a phone the first line is made two, as even as they come.
 if (narrow) { const parts = lines[0].split(' '), all = lines[0].length, cut = parts.map((_, k) => parts.slice(0, k).join(' ').length).reduce((best, long, k) => Math.abs(long - all * 0.45) < Math.abs(best[1] - all * 0.45) ? [k, long] : best, [1, 0])[0]; lines = [parts.slice(0, cut).join(' '), parts.slice(cut).join(' '), lines[1]]; }
 const TALL = 318, laid = lines.map(line => window.SITE_PEN.lay(line)), wide = Math.max(...laid.map(line => line.wide)) + 60, strokes = [];
 laid.forEach((line, k) => { for (const stroke of line.strokes) strokes.push({ word: stroke.word, line: k, way: stroke.map(([x, y, w]) => [x + (wide - line.wide) / 2, y + 236 + k * TALL, w]) }); });
 const name = strokes.filter(stroke => stroke.line === lines.length - 1 && stroke.word === 1).flatMap(stroke => stroke.way).map(p => p[0]), left = Math.min(...name) + 20, part = Math.max(...name) - left, low = 236 + (lines.length - 1) * TALL + 142;
 strokes.push({ under: true, way: window.SITE_PEN.ink([[0, 0], [0.34, 13], [0.72, 15], [1.02, 6], [0.86, -4], [0.66, -10], [0.5, -20]].map(([x, y]) => [x * part, y]), 0).map(([x, y]) => [left + x, low + y, 11]) });
 // A hand is slower where it turns, and where it sets the pen down and takes it up; all of it changes gradually.
 let clock = 0, was = null;
 for (const stroke of strokes) {
  const { way } = stroke, first = way[0], n = way.length;
  // The way through the air to where the next stroke begins.
  if (was) clock += 70 + Math.hypot(first[0] - was[0], first[1] - was[1]) * 0.34;
  const long = way.map((p, k) => k ? Math.hypot(p[0] - way[k - 1][0], p[1] - way[k - 1][1]) : 0), whole = long.reduce((a, b) => a + b, 0);
  let slow = way.map((p, k) => { const a = way[Math.max(0, k - 3)], b = way[Math.min(n - 1, k + 3)], one = [p[0] - a[0], p[1] - a[1]], two = [b[0] - p[0], b[1] - p[1]]; return Math.min(1.5, Math.abs(Math.atan2(one[0] * two[1] - one[1] * two[0], one[0] * two[0] + one[1] * two[1])) * 0.9); });
  for (let turn = 0; turn < 2; turn++) slow = slow.map((_, k) => { let sum = 0, count = 0; for (let i = Math.max(0, k - 6); i <= Math.min(n - 1, k + 6); i++) { sum += slow[i]; count++; } return sum / count; });
  let gone = 0;
  stroke.at = way.map((_, k) => { gone += long[k]; const end = Math.min(gone, whole - gone); return clock += long[k] * ((stroke.under ? 0.42 : 0.5) + (stroke.under ? 0 : slow[k] * 0.55) + 0.55 * Math.max(0, 1 - end / 46)); });
  was = way.at(-1);
 }
 return { strokes, wide, high: low + 44, long: clock, last: strokes.find(stroke => stroke.line === lines.length - 1).at[0] };
}
// Where the feather is at every moment of the writing. Its tip goes with the ink, only the smallest jolts of the hand
// are evened out; its other end, being light, comes after. `every`: how many units of the clock lie between two places.
function follow(text, pace) {
 const every = 4 * pace, count = Math.ceil(text.long / every) + 1, raw = [];
 let k = 0, i = 0;
 for (let n = 0; n < count; n++) {
  const now = n * every;
  while (k < text.strokes.length - 1 && now >= text.strokes[k + 1].at[0]) { k++; i = 0; }
  const { way, at } = text.strokes[k], next = text.strokes[k + 1];
  if (now <= at.at(-1) || !next) {
   while (i < way.length - 2 && at[i + 1] < now) i++;
   const b = Math.min(i + 1, way.length - 1), part = Math.min(1, Math.max(0, (now - at[i]) / (at[b] - at[i] || 1)));
   raw.push([way[i][0] + (way[b][0] - way[i][0]) * part, way[i][1] + (way[b][1] - way[i][1]) * part, 0]);
  } else {
   const a = way.at(-1), b = next.way[0], p = (now - at.at(-1)) / (next.at[0] - at.at(-1)), part = p * p * (3 - 2 * p);
   raw.push([a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, Math.sin(p * Math.PI) ** 2]);
  }
 }
 // Three passes of a plain mean come close to a bell; `ms`: how far each looks to either side.
 const even = (list, ms) => { const far = Math.max(1, Math.round(ms / 4)); for (let turn = 0; turn < 3; turn++) { const sums = [[0, 0, 0]]; for (const p of list) { const s = sums.at(-1); sums.push([s[0] + p[0], s[1] + p[1], s[2] + p[2]]); } list = list.map((_, n) => { const a = Math.max(0, n - far), b = Math.min(list.length, n + far + 1); return [0, 1, 2].map(axis => (sums[b][axis] - sums[a][axis]) / (b - a)); }); } return list; };
 const tip = even(raw, 12), end = even(raw, 150);
 return now => {
  const at = Math.min(count - 1, now / every), n = Math.floor(at), m = Math.min(count - 1, n + 1), part = at - n, mix = (list, axis) => list[n][axis] + (list[m][axis] - list[n][axis]) * part;
  const x = mix(tip, 0), y = mix(tip, 1), lag = mix(end, 0) - x;
  return [x, y, mix(tip, 2), Math.max(-11, Math.min(11, lag * 0.055))];
 };
}
// Draws what is written between two moments; from 0, all of it anew.
function write(from, to) {
 const canvas = $('#finale-say canvas'), g = canvas.getContext('2d'), { text, scale, ink } = sheet;
 if (!from) g.clearRect(0, 0, canvas.width, canvas.height);
 g.lineCap = 'round';
 for (const { way, at, under } of text.strokes) {
  if (at[0] > to) break;
  if (at.at(-1) < from) continue;
  g.strokeStyle = under ? ink[1] : ink[0];
  for (let k = 1; k < way.length && at[k - 1] <= to; k++) {
   if (at[k] < from) continue;
   const a = way[k - 1], b = way[k], size = at[k] - at[k - 1] || 1, one = Math.max(0, (from - at[k - 1]) / size), two = Math.min(1, (to - at[k - 1]) / size), on = part => [(a[0] + (b[0] - a[0]) * part) * scale, (a[1] + (b[1] - a[1]) * part) * scale];
   g.lineWidth = (a[2] + b[2]) / 2 * scale;
   g.beginPath(); g.moveTo(...on(one)); g.lineTo(...on(two)); g.stroke();
  }
 }
}
function spread() {
 const canvas = $('#finale-say canvas'), wide = canvas.clientWidth, dense = Math.min(3, devicePixelRatio || 1), narrow = wide < 520;
 if (!wide) return;
 if (sheet?.narrow !== narrow) sheet = { text: compose(narrow), narrow, gone: 0 };
 const { text } = sheet;
 canvas.style.height = `${wide * text.high / text.wide}px`;
 Object.assign(canvas, { width: Math.round(wide * dense), height: Math.round(wide * dense * text.high / text.wide) });
 sheet.scale = canvas.width / text.wide;
 sheet.ease = wide / text.wide;
 sheet.ink = [getComputedStyle(canvas).color, getComputedStyle(root).getPropertyValue('--rocket').trim()];
}
// The app as it is seen out of focus: its colours at every 24th point, run into one another, under a veil of the page's own.
// Blurring the living app costs a frame in every two, and the feather would go by jerks; this costs nothing.
function mist() {
 const page = frame.contentWindow, doc = frame.contentDocument, canvas = $('.finale-mist'), across = Math.max(16, Math.round(stage.clientWidth / 24)), down = Math.max(12, Math.round(stage.clientHeight / 24));
 const probe = make('canvas').getContext('2d', { willReadFrequently: true }), known = new Map();
 const colour = text => { if (!known.has(text)) { probe.canvas.width = 1; probe.fillStyle = text; probe.fillRect(0, 0, 1, 1); const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data; known.set(text, [r, g, b, a / 255]); } return known.get(text); };
 const over = (top, low, a) => [0, 1, 2].map(k => top[k] * a + low[k] * (1 - a)), ground = colour(getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#888');
 let cells = Array.from({ length: across * down }, (_, n) => {
  const layers = [];
  for (let el = doc.elementFromPoint((n % across + 0.5) / across * page.innerWidth, (Math.floor(n / across) + 0.5) / down * page.innerHeight); el; el = el.parentElement) {
   const look = page.getComputedStyle(el), own = colour(look.backgroundColor);
   if (!layers.length && [...el.childNodes].some(node => node.nodeType === 3 && node.data.trim())) layers.push([colour(look.color), 0.22]);
   if (own[3] > 0.02) layers.push([own, own[3]]);
   if (own[3] > 0.98) break;
  }
  return over(layers.reduceRight((low, [top, a]) => over(top, low, a), ground), ground, 0.3);
 });
 for (let turn = 0; turn < 3; turn++) for (const step of [1, across]) cells = cells.map((cell, n) => { const x = n % across, y = Math.floor(n / across), before = step === 1 ? x > 0 : y > 0, after = step === 1 ? x < across - 1 : y < down - 1, a = before ? cells[n - step] : cell, b = after ? cells[n + step] : cell; return cell.map((c, k) => (a[k] + 2 * c + b[k]) / 4); });
 Object.assign(canvas, { width: across, height: down });
 const g = canvas.getContext('2d'), picture = g.createImageData(across, down);
 cells.forEach((cell, n) => picture.data.set([...cell, 255], n * 4));
 g.putImageData(picture, 0, 0);
}
async function sayEnd() {
 const mine = ++ending, after = [$('.finale-lead'), $('#finale-go')];
 try { mist(); } catch (error) { console.warn('Mist:', error); }
 frame.inert = true;
 finale.hidden = false;
 stage.classList.add('is-end');
 $('#finale-say').setAttribute('aria-label', words().end.join(' '));
 sheet = null;
 spread();
 const all = sheet.text.long, { last } = sheet.text, pace = all / 7600, way = follow(sheet.text, pace), feather = quill.clientHeight || 90;
 if (still) { sheet.gone = all; write(0, all); quill.style.visibility = 'hidden'; return; }
 finale.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out', fill: 'backwards' });
 for (const el of after) el.style.visibility = 'hidden';
 const put = now => { const [x, y, lift, lean] = way(now); quill.style.transform = `translate(${(x * sheet.ease).toFixed(2)}px, ${(y * sheet.ease - feather - lift * 9).toFixed(2)}px) rotate(${(lean + lift * 3).toFixed(2)}deg)`; };
 wait(720).then(() => { if (mine === ending) stage.classList.add('is-misty'); });
 quill.style.visibility = '';
 put(0);
 quill.animate([{ opacity: 0, translate: '70px -90px' }, { opacity: 1, translate: '0 0' }], { duration: 620, delay: 260, easing: OUT, fill: 'backwards' });
 await wait(880);
 let now = performance.now(), told = false;
 while (mine === ending && sheet.gone < all) {
  await new Promise(requestAnimationFrame);
  if (mine !== ending) return;
  const next = performance.now(), from = sheet.gone;
  sheet.gone = Math.min(all, from + Math.min(50, next - now) * pace); now = next;
  write(from, sheet.gone);
  put(sheet.gone);
  if (!told && sheet.gone >= last) { told = true; after.forEach((el, n) => { el.style.visibility = ''; el.animate([{ opacity: 0, transform: 'translateY(14px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], { duration: 700, delay: 160 + n * 130, easing: OUT, fill: 'backwards' }); }); }
 }
 if (mine !== ending) return;
 quill.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '110px -100px' }], { duration: 760, delay: 120, easing: 'cubic-bezier(0.5, 0, 0.6, 1)' }).finished.then(() => { if (mine === ending) quill.style.visibility = 'hidden'; });
}
// Another size or another light: what has been written so far is drawn again.
const rewrite = () => { if (finale.hidden || !sheet) return; const { gone, text } = sheet; spread(); if (sheet.text !== text) sheet.gone = sheet.text.long * gone / text.long; write(0, sheet.gone); };
new ResizeObserver(rewrite).observe($('#finale-say'));
// The picture of the app is of the light it was taken in.
night.addEventListener('change', closeEnd);

function closeEnd() {
 if (finale.hidden) return;
 const mine = ++ending;
 frame.inert = false;
 stage.classList.remove('is-end', 'is-misty');
 const out = finale.animate([{ opacity: 1 }, { opacity: 0 }], { duration: still ? 1 : 320, easing: 'ease-out', fill: 'forwards' });
 out.finished.then(() => { if (mine === ending) finale.hidden = true; out.cancel(); });
}
// The button, a press beside it and Escape all give the app over.
finale.addEventListener('click', () => { closeEnd(); frame.focus({ preventScroll: true }); });
addEventListener('keydown', event => { if (event.key === 'Escape') closeEnd(); });

function sayTour() {
 sayHold();
 tour.replaceChildren(...TOUR.map(([name], k) => {
  const step = make('button', 'tour-step', '<i></i><span></span>');
  step.type = 'button';
  step.setAttribute('role', 'tab');
  step.setAttribute('aria-selected', String(k === show.at));
  step.lastElementChild.textContent = t(`tour.${name}`);
  step.addEventListener('click', () => { openApp(); play(k); });
  return step;
 }));
}

// ---- Downloads: the newest version there is (release.json), the visitor's own system first.
const assetsFor = version => ({
 win: { name: `OpenGhost-${version}-Setup.exe`, url: `https://github.com/${REPO}/releases/download/v${version}/OpenGhost-${version}-Setup.exe` },
 mac: { name: `OpenGhost-${version}-mac.dmg`, url: `https://github.com/${REPO}/releases/download/v${version}/OpenGhost-${version}-mac.dmg` },
 linux: { name: `OpenGhost-${version}-linux.tar.gz`, url: `https://github.com/${REPO}/releases/download/v${version}/OpenGhost-${version}-linux.tar.gz` },
});
let release = { version: FALLBACK, assets: assetsFor(FALLBACK) };

function readRelease(data) {
 const version = String(data?.tag_name || '').replace(/^v/i, '');
 if (data?.draft || !/^\d+\.\d+\.\d+$/.test(version)) return null;
 const list = (Array.isArray(data.assets) ? data.assets : []).filter(a => a?.state === 'uploaded');
 if (![/\.exe$/i, /\.dmg$/i, /\.(AppImage|tar\.gz|deb)$/i].every(rx => list.some(a => rx.test(a.name)))) return null;
 const find = (rx, prefer) => list.filter(a => rx.test(a.name)).sort((a, b) => prefer.test(b.name) - prefer.test(a.name))[0];
 const asset = a => a && { name: a.name, url: a.browser_download_url, size: a.size };
 const guess = assetsFor(version);
 return {
  version,
  assets: {
   win: asset(find(/\.exe$/i, /setup/i)) || guess.win,
   mac: asset(find(/\.dmg$/i, /mac|universal/i)) || guess.mac,
   linux: asset(find(/\.(AppImage|tar\.gz|deb)$/i, /linux/i)) || guess.linux,
  },
 };
}

function pickRelease(data) {
 const arr = (Array.isArray(data) ? data : [data]).map(readRelease).filter(Boolean);
 arr.sort((a, b) => {
  const x = a.version.split('.').map(Number), y = b.version.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i];
  return 0;
 });
 return arr[0] || null;
}

async function loadRelease() {
 for (const url of ['release.json', 'https://api.github.com/repositories/1387462962/releases?per_page=20']) {
  try {
   const res = await fetch(url, { cache: 'no-store', headers: url.startsWith('http') ? { Accept: 'application/vnd.github+json' } : {} });
   if (!res.ok) continue;
   const found = pickRelease(await res.json());
   if (found) { release = found; break; }
  } catch {}
 }
 paintRelease();
}

const ua = navigator.userAgent || '';
const plat = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
const phone = /android|iphone|ipad|ipod/i.test(ua) || (navigator.maxTouchPoints > 1 && /mac/.test(plat));
const OS = phone ? '' : /win/.test(plat) || /windows/i.test(ua) ? 'win' : /mac/.test(plat) ? 'mac' : /linux|x11|cros/.test(plat + ua.toLowerCase()) ? 'linux' : '';
const OS_NAME = { win: 'Windows', mac: 'macOS', linux: 'Linux' };

function paintRelease() {
 for (const el of $$('[data-version]')) el.textContent = `v${release.version}`;
 const button = $('[data-get]');
 if (OS) button.href = release.assets[OS].url;
 $('[data-get-text]').textContent = OS ? t('get.for', { os: OS_NAME[OS] }) : t('get.desk');
 $('#gets').replaceChildren(...['win', 'mac', 'linux'].sort((a, b) => (b === OS) - (a === OS)).map((kind, k) => {
  const asset = release.assets[kind], link = make('a', `pill${kind === OS || (!OS && !k) ? ' is-dark' : ''}`);
  link.href = asset.url;
  link.append(OS_NAME[kind]);
  if (asset.size) link.append(' ', make('small', '', `${Math.round(asset.size / 1048576)} MB`));
  return link;
 }));
}

// ---- Whose models: the makers' own marks, in the page's ink.
const HOUSES = [['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['copilot', 'GitHub Copilot'], ['huggingface', 'Hugging Face'], ['openrouter', 'OpenRouter']];
function sayWorks() {
 const marks = window.ProviderMarks || {};
 $('#works').replaceChildren(...HOUSES.map(([key, name]) => {
  const item = make('li', '', key === 'huggingface' ? '<img src="app/brands/huggingface.svg" alt="">' : marks[key] || '');
  item.append(name);
  return item;
 }), (() => { const item = make('li', '', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5h16v10.5H4ZM9 20h6M12 16v4"/></svg>'); item.append(t('works.local')); return item; })());
}

// ---- A line that types itself, and under it the answers, alive (strip.html), the one asked for in the middle.
const strip = $('#strip'), asked = window.SITE_ANSWERS;
const stripTo = (go, now = false) => { try { strip.contentWindow?.postMessage({ type: 'openghost-strip', go, now }, '*'); } catch {} };
let sayAsk = () => {};
async function typing() {
 const line = $('#typed'), names = asked.names;
 let k = 0, seen = false, own = 0;
 const words = () => asked.ask(names[(k * 2) % names.length], lang);
 watch($('#ask'), on => { seen = on; });
 sayAsk = () => { k = 0; line.textContent = words(); strip.src = `strip.html?lang=${lang}`; };
 // The twelve of them are drawn once the visitor comes near.
 line.textContent = words();
 once($('#ask'), () => { strip.src = `strip.html?lang=${lang}`; }, '900px 0px');
 addEventListener('message', event => {
  if (event.source !== strip.contentWindow || event.data?.type !== 'openghost-strip') return;
  if (event.data.ready) { stripTo(k * 2, true); strip.classList.add('is-ready'); }
  // Somebody is trying one out: it stays where it is.
  if (event.data.touched) own = performance.now() + 12000;
 });
 if (still) return;
 for (;;) {
  await wait(3400);
  while (!seen || document.hidden || performance.now() < own) await wait(300);
  for (let text = line.textContent; text; text = text.slice(0, -1)) { line.textContent = text.slice(0, -1); await wait(11); }
  k = (k + 1) % (names.length / 2);
  stripTo(k * 2);
  await wait(120);
  const text = words();
  for (let n = 1; n <= text.length; n++) { line.textContent = text.slice(0, n); await wait(27); }
 }
}

// ---- Six cards, each with a small thing that moves while it is in sight.
const loop = (el, frames, options) => { const motion = el.animate(frames, { iterations: Infinity, ...options }); motion.pause(); return motion; };
const NEEDS = {
 draw: {
  art: '<svg viewBox="0 0 240 130"><path d="M10 120h220" opacity=".18"/><g class="bars" stroke="none"><rect x="22" y="70" width="26" height="50" rx="6" fill="var(--rocket)"/><rect x="66" y="48" width="26" height="72" rx="6" fill="var(--plant)"/><rect x="110" y="62" width="26" height="58" rx="6" fill="var(--house)"/><rect x="154" y="30" width="26" height="90" rx="6" fill="var(--note)"/><rect x="198" y="12" width="26" height="108" rx="6" fill="currentColor"/></g></svg>',
  move: el => $$('.bars rect', el).map((bar, k) => { bar.style.transformBox = 'fill-box'; bar.style.transformOrigin = '50% 100%'; return loop(bar, [{ transform: 'scaleY(1)' }, { transform: `scaleY(${[1.5, 0.6, 1.4, 0.7, 0.85][k]})`, offset: 0.4 }, { transform: `scaleY(${[0.8, 1.2, 0.7, 1.1, 0.6][k]})`, offset: 0.7 }, { transform: 'scaleY(1)' }], { duration: 5200, easing: 'ease-in-out' }); }),
 },
 web: {
  art: '<svg viewBox="0 0 240 140"><rect x="16" y="8" width="208" height="126" rx="14" fill="var(--sheet)" stroke="var(--line)"/><path d="M16 36h208" stroke="var(--line)"/><rect x="60" y="16" width="120" height="12" rx="6" fill="currentColor" opacity=".1" stroke="none"/><rect x="34" y="52" width="80" height="10" rx="5" fill="currentColor" opacity=".7" stroke="none"/><path d="M34 78h122M34 92h96" opacity=".2"/><rect x="34" y="106" width="58" height="18" rx="9" fill="var(--rocket)" stroke="none"/><path class="cursor" d="M0 0v17l4.6-4.3 3.1 6.8 3.2-1.5-3.1-6.6h6.2Z" fill="currentColor" stroke="var(--bg)" stroke-width="1.5"/></svg>',
  move: el => [loop($('.cursor', el), [{ transform: 'translate(190px, 58px)' }, { transform: 'translate(120px, 86px)', offset: 0.3 }, { transform: 'translate(66px, 114px)', offset: 0.55 }, { transform: 'translate(66px, 114px) scale(.86)', offset: 0.6 }, { transform: 'translate(66px, 114px)', offset: 0.65 }, { transform: 'translate(190px, 58px)' }], { duration: 5600, easing: 'ease-in-out' })],
 },
 files: {
  art: `<svg viewBox="0 0 240 140">${[['var(--rocket)', 64], ['var(--house)', 96], ['var(--plant)', 128]].map(([colour, x]) => `<g class="sheet"><path d="M${x} 24h34l16 16v56a8 8 0 0 1-8 8h-42a8 8 0 0 1-8-8V32a8 8 0 0 1 8-8Z" fill="var(--sheet)" stroke="var(--line)"/><path d="M${x + 4} 58h28M${x + 4} 72h20" stroke="${colour}" stroke-width="5"/></g>`).join('')}<path d="M44 72h50l12 12h90v38a12 12 0 0 1-12 12H56a12 12 0 0 1-12-12Z" fill="var(--card)" stroke="currentColor"/></svg>`,
  move: el => $$('.sheet', el).map((sheet, k) => loop(sheet, [{ transform: 'translateY(-6px)' }, { transform: 'translateY(56px)', offset: 0.32 + k * 0.08 }, { transform: 'translateY(56px)', offset: 0.7 }, { transform: 'translateY(-6px)' }], { duration: 4800, delay: k * 120, easing: 'ease-in-out' })),
 },
 time: {
  art: '<svg viewBox="0 0 160 160"><circle cx="80" cy="80" r="62" fill="var(--sheet)" stroke="var(--line)"/><path d="M80 28v6M80 126v6M28 80h6M126 80h6" opacity=".35"/><path class="hour" d="M80 80V50" stroke-width="5"/><path class="minute" d="M80 80V36" stroke-width="3.5"/><circle cx="80" cy="80" r="4.5" fill="currentColor" stroke="none"/><circle class="ring" cx="80" cy="80" r="70" stroke="var(--house)" pathLength="1" stroke-dasharray=".22 1" stroke-width="4" transform="rotate(-90 80 80)"/></svg>',
  move: el => { for (const hand of $$('.hour, .minute', el)) hand.style.transformOrigin = '80px 80px'; return [loop($('.minute', el), [{ transform: 'rotate(0)' }, { transform: 'rotate(720deg)' }], { duration: 9000 }), loop($('.hour', el), [{ transform: 'rotate(120deg)' }, { transform: 'rotate(480deg)' }], { duration: 54000 }), loop($('.ring', el), [{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }], { duration: 9000 })]; },
 },
 days: {
  art: `<svg viewBox="0 0 210 140">${Array.from({ length: 28 }, (_, k) => `<rect x="${7 + k % 7 * 29}" y="${8 + Math.floor(k / 7) * 32}" width="22" height="22" rx="7" fill="currentColor" opacity="${[3, 9, 10, 17, 24].includes(k) ? 0.24 : 0.08}" stroke="none"/>`).join('')}<rect class="day" x="0" y="0" width="22" height="22" rx="7" fill="var(--house)" stroke="none"/></svg>`,
  move: el => { const at = k => `translate(${7 + k % 7 * 29}px, ${8 + Math.floor(k / 7) * 32}px)`, stops = [3, 9, 17, 24, 3], frames = []; stops.forEach((stop, n) => { frames.push({ transform: at(stop), offset: n / (stops.length - 1) * 0.98 }); if (n < stops.length - 1) frames.push({ transform: at(stop), offset: n / (stops.length - 1) * 0.98 + 0.17 }); }); return [loop($('.day', el), frames, { duration: 6400, easing: 'ease-in-out' })]; },
 },
 notes: {
  art: `<svg viewBox="0 0 200 140"><rect x="22" y="4" width="156" height="134" rx="16" fill="var(--sheet)" stroke="var(--line)"/>${[34, 68, 102].map(y => `<rect x="40" y="${y - 9}" width="18" height="18" rx="6" opacity=".3"/><path class="tick" d="m45 ${y}  3.4 3.6 6-7" stroke="var(--plant)" stroke-width="2.6" pathLength="1" stroke-dasharray="1 1.2"/><path d="M72 ${y}h${y === 68 ? 60 : 84}" opacity=".2" stroke-width="6"/>`).join('')}</svg>`,
  move: el => $$('.tick', el).map((tick, k) => loop(tick, [{ strokeDashoffset: 1.1 }, { strokeDashoffset: 1.1, offset: 0.12 + k * 0.16 }, { strokeDashoffset: 0, offset: 0.2 + k * 0.16 }, { strokeDashoffset: 0, offset: 0.9 }, { strokeDashoffset: 1.1 }], { duration: 5400 })),
 },
};
function sayNeeds() {
 $('#needs-grid').replaceChildren(...Object.entries(NEEDS).map(([key, { art, move }]) => {
  const [title, text] = words().needs[key], card = make('article', 'need', `<div class="need-art" aria-hidden="true">${art}</div><h3></h3><p></p>`);
  $('h3', card).textContent = title;
  $('p', card).textContent = text;
  if (!still) { const motions = move(card); watch(card, on => motions.forEach(motion => on ? motion.play() : motion.pause())); }
  return card;
 }));
}

// ---- Talked over, then done: a wish, four answers in a few words each, the best of them as a list, and Ghost makes of it
// the thing itself, a small website that puts itself together.
const HAND = '<svg viewBox="0 0 24 24"><path d="M5 2.6 19.4 14.2l-6.6.7-3.6 5.9Z" fill="#17171a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
// Three photographs, drawn: the sea at dusk, a hill in the mist, a window with a plant.
const PHOTOS = [
 '<svg viewBox="0 0 120 150" preserveAspectRatio="xMidYMid slice"><rect width="120" height="150" fill="#e9c9a3"/><circle cx="60" cy="74" r="21" fill="#f8ead0"/><path d="M0 86h120v64H0Z" fill="#5f7f98"/><path d="M42 94h36M36 103h48M47 112h26M41 121h38" stroke="#f3dfc0" stroke-width="3" stroke-linecap="round" opacity=".8"/></svg>',
 '<svg viewBox="0 0 120 150" preserveAspectRatio="xMidYMid slice"><rect width="120" height="150" fill="#cfd9d3"/><path d="M0 96C22 70 40 62 58 78c16-22 38-26 62-4v76H0Z" fill="#a7bcae"/><path d="M0 116c26-18 48-14 66-2 18-12 36-12 54-4v40H0Z" fill="#6f917a"/><path d="M84 112V84m0 6-9 12h18Zm0-10-7 10h14Z" fill="#48654f" stroke="#48654f" stroke-width="2.4" stroke-linejoin="round"/></svg>',
 '<svg viewBox="0 0 120 150" preserveAspectRatio="xMidYMid slice"><rect width="120" height="150" fill="#d8c6d6"/><rect x="24" y="18" width="72" height="84" rx="4" fill="#f4eef0"/><path d="M60 18v84M24 58h72" stroke="#d8c6d6" stroke-width="5"/><path d="M0 116h120v34H0Z" fill="#9c7f9d"/><path d="M50 116l3-17h16l3 17Z" fill="#7d5c74"/><path d="M61 99c0-16-9-24-19-26 0 13 6 22 19 26Zm0 0c0-18 8-29 20-32 1 16-6 27-20 32Z" fill="#6f8f72"/></svg>',
];
let playing = 0;
async function playChat() {
 const box = $('#play'), mine = ++playing, w = words().play, marks = window.ProviderMarks || {};
 const ask = make('div', 'p-ask'), cards = make('div', 'p-cards'), best = make('div', 'p-best'), go = make('div', 'p-go'), site = make('div', 'p-site'), done = make('div', 'p-done'), hand = make('div', 'p-hand', HAND);
 const ghost = (size, eyes) => `<svg viewBox="-1 -1 60 62" width="${size}"><path fill="currentColor" d="${GHOST}"/><g fill="${eyes}"><ellipse cx="17" cy="29.5" rx="4.2" ry="4.6"/><ellipse cx="41" cy="29.5" rx="4.2" ry="4.6"/></g></svg>`;
 ask.textContent = w.ask;
 cards.replaceChildren(...['<img src="app/brands/claude.svg" alt="">', marks.openai, '<img src="app/brands/huggingface.svg" alt="">', marks.openrouter].map((sign, k) => { const card = make('div', 'p-card', `<b>${sign || ''}</b><p></p>`); put($('p', card), w.cards[k]); return card; }));
 best.innerHTML = `<h4></h4>${w.list.map(() => '<div class="p-line"><svg viewBox="0 0 24 24"><path pathLength="1" d="m5 12.5 4.6 4.6L19.2 7"/></svg><span></span></div>').join('')}`;
 $('h4', best).textContent = w.best;
 $$('span', best).forEach((el, k) => { el.textContent = w.list[k]; });
 go.innerHTML = `${ghost(17, 'var(--ink)')}<span></span>`; go.lastElementChild.textContent = w.go;
 site.innerHTML = `<div class="p-bar"><i></i><i></i><i></i></div><div class="p-page"><div class="p-top"><b></b><span class="p-write"></span></div><h4></h4><div class="p-photos">${PHOTOS.map(photo => `<div>${photo}</div>`).join('')}</div></div>`;
 $('.p-top b', site).textContent = w.name; $('.p-write', site).textContent = w.button; $('h4', site).textContent = w.title;
 done.innerHTML = `${ghost(18, 'var(--ink)')}<span></span>`; done.lastElementChild.textContent = w.done;
 box.replaceChildren(ask, cards, best, go, site, done, hand);
 const all = [ask, cards, best, go, site, done, hand];
 if (still) { for (const el of [cards, best, go, hand]) el.remove(); for (const tab of $$('.tab', box)) tab.classList.add('is-in'); return; }
 let seen = false;
 watch(box, on => { seen = on; });
 const both = { fill: 'both' };
 const come = (el, delay = 0, { y = 16, scale = 1, ms = 620 } = {}) => el.animate([{ opacity: 0, transform: `translateY(${y}px) scale(${scale})`, filter: 'blur(7px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: ms, delay, easing: OUT, ...both });
 const leave = (el, delay = 0, ms = 300) => el.animate([{}, { opacity: 0, transform: 'translateY(-8px)', filter: 'blur(5px)' }], { duration: ms, delay, easing: 'ease-in', ...both });
 const reach = async (el, x, y, ms = 620) => { const home = box.getBoundingClientRect(), to = el.getBoundingClientRect(), at = `translate(${to.left - home.left + to.width * x}px, ${to.top - home.top + to.height * y}px)`; hand.animate([{ opacity: hand.dataset.at ? 1 : 0, transform: hand.dataset.at || `translate(${home.width * 0.82}px, ${home.height * 0.96}px)` }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: at }], { duration: ms, easing: MOVE, ...both }); hand.dataset.at = at; await wait(ms); };
 const press = el => { hand.firstElementChild.animate([{ scale: 1 }, { scale: 0.8 }, { scale: 1 }], { duration: 240 }); el.animate([{ scale: 1 }, { scale: 0.94 }, { scale: 1 }], { duration: 300 }); };
 for (const el of all) el.style.opacity = 0;
 for (;;) {
  while (mine === playing && (!seen || document.hidden)) await wait(200);
  if (mine !== playing) return;
  for (const el of all) for (const motion of el.getAnimations({ subtree: true })) motion.cancel();
  for (const tab of $$('.p-card .tab', box)) tab.classList.remove('is-in');
  delete hand.dataset.at;
  come(ask, 0, { scale: 0.94 }); await wait(620);
  cards.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1, ...both });
  [...cards.children].forEach((card, k) => { come(card, k * 130, { y: 26, scale: 0.94, ms: 700 }); setTimeout(() => $$('.tab', card).forEach(tab => tab.classList.add('is-in')), 520 + k * 170); });
  await wait(2700);
  // The four fly into one.
  const goal = best.getBoundingClientRect();
  [...cards.children].forEach((card, k) => { const from = card.getBoundingClientRect(); card.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.5 }, { transform: `translate(${goal.left + goal.width / 2 - from.left - from.width / 2}px, ${goal.top + goal.height * (0.32 + k * 0.17) - from.top - from.height / 2}px) scale(0.72)`, opacity: 0 }], { duration: 620, delay: k * 45, easing: MOVE, ...both }); });
  await wait(430);
  come(best, 0, { y: 0, scale: 0.9, ms: 640 });
  $$('.p-line', best).forEach((line, k) => { come(line, 160 + k * 130, { y: 10, ms: 480 }); $('path', line).animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0 }], { duration: 360, delay: 380 + k * 130, easing: OUT, ...both }); });
  await wait(1050);
  come(go, 0, { y: 12, scale: 0.9, ms: 480 }); await wait(360);
  await reach(go, 0.62, 0.6); press(go); await wait(280);
  // The list opens into the window of the website.
  leave(go, 0, 220);
  $$('.p-line, h4', best).forEach((line, k) => leave(line, k * 25, 220));
  const a = best.getBoundingClientRect(), b = site.getBoundingClientRect();
  best.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 420, ...both });
  site.animate([{ opacity: 0, clipPath: `inset(${a.top - b.top}px ${b.right - a.right}px ${b.bottom - a.bottom}px ${a.left - b.left}px round 20px)` }, { opacity: 1, offset: 0.25 }, { opacity: 1, clipPath: 'inset(0 0 0 0 round 20px)' }], { duration: 760, easing: MOVE, ...both });
  come($('.p-top b', site), 420, { y: 8 }); come($('h4', site), 540, { y: 24 });
  $$('.p-photos > div', site).forEach((photo, k) => { photo.animate([{ clipPath: 'inset(100% 0 0 0 round 12px)' }, { clipPath: 'inset(0 0 0 0 round 12px)' }], { duration: 820, delay: 700 + k * 150, easing: OUT, ...both }); photo.firstElementChild.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 1500, delay: 700 + k * 150, easing: OUT, ...both }); });
  come($('.p-write', site), 1200, { y: 6, scale: 0.86, ms: 460 });
  await wait(1500);
  await reach($('.p-write', site), 0.6, 0.62, 700); press($('.p-write', site)); await wait(200);
  come(done, 0, { y: 22, scale: 0.9, ms: 600 }); await wait(2500);
  hand.animate([{}, { opacity: 0 }], { duration: 240, ...both });
  leave(done); leave(site, 80, 380); leave(ask, 120); await wait(620);
 }
}

// ---- The stars: a dot for each, coming together as the ghost. They give way to the pointer.
let stars = STARS;
const sayStars = () => { for (const el of $$('[data-stars]')) el.textContent = String(stars); const form = new Intl.PluralRules(lang).select(stars); $('[data-stars-word]').textContent = words()['stars.a'][form] || words()['stars.a'].many; };
// The number rolls to its place, each figure on a reel of its own, the last one longest.
function rollStars() {
 const place = $('#count'), figures = [...String(stars)];
 place.classList.remove('is-waiting');
 place.setAttribute('aria-label', String(stars));
 place.replaceChildren(...figures.map((figure, k) => {
  const window_ = make('span', 'figure'), reel = make('span', 'reel'), turns = 1 + k, last = turns * 10 + Number(figure);
  window_.setAttribute('aria-hidden', 'true');
  reel.append(...Array.from({ length: last + 1 }, (_, n) => { const one = make('span'); one.textContent = String(n % 10); return one; }));
  window_.append(reel);
  const end = `translateY(${-last}em)`;
  reel.style.transform = end;
  if (!still) window_.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: k * 60, easing: 'ease-out', fill: 'backwards' });
  if (!still) reel.animate([{ transform: 'translateY(0)', filter: 'blur(0px)' }, { filter: 'blur(5px)', offset: 0.12 }, { filter: 'blur(0px)', offset: 0.62 }, { transform: end, filter: 'blur(0px)' }], { duration: 2100 + k * 420, easing: 'cubic-bezier(0.16, 0.84, 0.2, 1)', fill: 'backwards' });
  return window_;
 }));
}
// Whether a point is in the ghost (GHOST above, on its field of 58 by 60), and not in an eye.
function inGhost(x, y) {
 if (((x - 17) / 4.7) ** 2 + ((y - 29.5) / 5.1) ** 2 < 1 || ((x - 41) / 4.7) ** 2 + ((y - 29.5) / 5.1) ** 2 < 1) return false;
 if (y < 29) return (x - 29) ** 2 + (y - 29) ** 2 < 841;
 if (x < 0 || x > 58) return false;
 if (y < 57) return ![11, 29, 47].some(at => (x - at) ** 2 + (y - 57) ** 2 < 36);
 return [[2.5, 2.5], [20, 3], [38, 3], [55.5, 2.5]].some(([at, r]) => (x - at) ** 2 + (y - 57) ** 2 < r * r);
}
// Rows of dots, alike on both sides of the middle, at the one distance that makes them exactly as many as the stars.
function ghostDots(count) {
 const lay = (gap, up, odd) => { const out = []; for (let row = 0, y = up; y < 60.5; row++, y += gap * 0.866) for (let k = 0, off = (row + odd) % 2 / 2; k * gap < 30; k++) { const by = (k + off) * gap; if (inGhost(29 + by, y)) out.push([29 + by, y]); if (by && inGhost(29 - by, y)) out.push([29 - by, y]); } return out; };
 const about = Math.sqrt(2.3 ** 2 * lay(2.3, 0.8, 0).length / count);
 let best = null;
 for (let k = 0; k < 160; k++) for (const [up, odd] of [[0.8, 0], [0.8, 1], [1.4, 0], [1.4, 1]]) {
  const gap = about * (1 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.0009), dots = lay(gap, up, odd), over = dots.length - count;
  if (over === 0) return { dots, gap };
  if (over > 0 && (!best || over < best.over)) best = { dots, gap, over };
 }
 // Some too many: the lowest are left out, from both sides by turns.
 best.dots.sort((a, b) => a[1] - b[1] || Math.abs(a[0] - 29) - Math.abs(b[0] - 29));
 return { dots: best.dots.slice(0, count), gap: best.gap };
}
function openStars() {
 const field = $('#stars'), canvas = $('#dots'), place = $('#place'), pencil = canvas.getContext('2d'), { dots, gap } = ghostDots(stars), pointer = { x: -999, y: -999 };
 // They come from all round, faint at first, so that nothing shows where the drawing ends.
 const parts = dots.map(([x, y]) => { const a = Math.random() * Math.PI * 2, far = 34 + Math.random() * 70; return { x, y, at: [29 + Math.cos(a) * far * 1.25, 30 + Math.sin(a) * far * 0.8], v: [0, 0], wait: 120 + Math.random() * 900 + Math.hypot(x - 29, y - 30) * 9, seen: 0 }; });
 let raf = 0, seen = false, size = 1, start = 0, last = 0, ox = 0, oy = 0, ratio = 1;
 const fit = () => {
  ratio = Math.min(2, devicePixelRatio || 1);
  const all = field.getBoundingClientRect(), box = place.getBoundingClientRect();
  canvas.width = Math.round(all.width * ratio); canvas.height = Math.round(all.height * ratio);
  size = Math.min(box.width / 58, box.height / 60) * ratio;
  ox = (box.left - all.left + box.width / 2) * ratio - 29 * size; oy = (box.top - all.top + box.height / 2) * ratio - 30 * size;
  wake();
 };
 const step = now => {
  raf = 0;
  start ||= now;
  const dt = Math.min(2.2, last ? (now - last) / 16.7 : 1); last = now;
  pencil.clearRect(0, 0, canvas.width, canvas.height);
  pencil.fillStyle = getComputedStyle(canvas).color;
  let moving = false;
  for (const part of parts) {
   if (still) { part.at = [part.x, part.y]; part.seen = 1; }
   else if (now - start > part.wait) {
    part.seen = Math.min(1, part.seen + 0.022 * dt);
    const dx = part.at[0] - pointer.x, dy = part.at[1] - pointer.y, near = Math.hypot(dx, dy) || 1, push = Math.max(0, 9 - near) * 0.075;
    for (const [n, goal, away] of [[0, part.x, dx / near], [1, part.y, dy / near]]) { part.v[n] = (part.v[n] + ((goal - part.at[n]) * 0.021 + away * push) * dt) * 0.85 ** dt; part.at[n] += part.v[n] * dt; }
    if (Math.abs(part.v[0]) + Math.abs(part.v[1]) > 0.003 || part.seen < 1) moving = true;
   } else moving = true;
   if (!part.seen) continue;
   pencil.globalAlpha = part.seen * part.seen;
   pencil.beginPath();
   pencil.arc(ox + part.at[0] * size, oy + part.at[1] * size, gap * size * 0.36 * (0.5 + part.seen * 0.5), 0, 7);
   pencil.fill();
  }
  if (moving && seen) raf = requestAnimationFrame(step);
 };
 const wake = () => { last = 0; if (!raf) raf = requestAnimationFrame(step); };
 watch(canvas, on => { seen = on; if (on) wake(); });
 field.addEventListener('pointermove', event => { const all = field.getBoundingClientRect(); pointer.x = ((event.clientX - all.left) * ratio - ox) / size; pointer.y = ((event.clientY - all.top) * ratio - oy) / size; if (!raf) wake(); });
 field.addEventListener('pointerleave', () => { pointer.x = pointer.y = -999; wake(); });
 night.addEventListener('change', wake);
 new ResizeObserver(fit).observe(field);
}
async function loadStars() {
 try { const res = await fetch('stars.json', { cache: 'no-store' }), count = Number((await res.json()).stars); if (count > 0) stars = count; } catch {}
 sayStars();
 $('#count').textContent = String(stars);
 // Until it is come to, its place is empty: seen whole and then begun from nothing, it looked like a mistake.
 if (!still) $('#count').classList.add('is-waiting');
 once($('#count'), rollStars, '-6% 0px');
 once($('#place'), openStars, '-22% 0px');
}

// ---- Drawings going round at both sides of the price.
function piles() {
 for (const [side, box] of $$('.pile').entries()) {
  const names = ['rocket', 'house', 'note', 'plant', 'scribble'], items = names.map(name => { const el = make('span', '', drawing(name)); el.style.color = `var(--${name})`; box.append(el); return el; });
  let raf = 0, seen = false, turn = side * 0.5, last = 0;
  const step = now => {
   turn += (last ? Math.min(50, now - last) : 0) * 0.00022;
   last = now;
   items.forEach((el, k) => {
    const a = (k / items.length) * Math.PI * 2 + turn * (side ? -1 : 1) * Math.PI, front = Math.cos(a);
    el.style.transform = `translate(${(front * 34 * (side ? -1 : 1)).toFixed(1)}px, ${(Math.sin(a) * 138).toFixed(1)}px) scale(${(0.78 + front * 0.22).toFixed(3)}) rotate(${(Math.sin(a) * 14).toFixed(1)}deg)`;
    el.style.opacity = (0.5 + front * 0.5).toFixed(2);
    el.style.zIndex = Math.round(front * 10);
   });
   raf = seen && !still ? requestAnimationFrame(step) : 0;
  };
  watch(box, on => { seen = on; last = 0; if (on && !raf) raf = requestAnimationFrame(step); });
 }
}

// ---- The footer's yard: ghosts and drawings fall in and pile up on the name; they can be taken and thrown.
function yard() {
 const box = $('#yard'), size = Math.max(46, Math.min(84, innerWidth * 0.06)), TILES = { note: '#c4aacb', rocket: '#9bb8d6', house: '#d9b483', plant: '#a3c5a6', scribble: '#e9e4da' };
 const kinds = [...Object.keys(DRAWN), 'ghost', 'huggingface', 'claude', 'ghost', ...Object.keys(DRAWN), 'ghost', 'huggingface', 'claude', 'ghost', ...Object.keys(DRAWN), 'ghost', ...Object.keys(DRAWN), 'claude', 'ghost', 'huggingface'].slice(0, innerWidth < 640 ? 16 : 40);
 const parts = kinds.map((name, k) => {
  const el = make('div', `fall${DRAWN[name] ? ' is-drawn' : ''}`), r = size * (0.42 + (k * 37 % 10) / 70);
  if (DRAWN[name]) { el.innerHTML = drawing(name); el.style.background = TILES[name]; }
  else if (name === 'ghost') el.innerHTML = `<svg viewBox="-1 -1 60 62"><path fill="#f3f1ec" d="${GHOST}"/><ellipse cx="17" cy="29.5" rx="3.8" ry="4.1" fill="#1a1a1c"/><ellipse cx="41" cy="29.5" rx="3.8" ry="4.1" fill="#1a1a1c"/></svg>`;
  else el.append(Object.assign(new Image(), { src: `app/brands/${name}.svg`, alt: '', draggable: false, width: r * 2, height: r * 2 }));
  Object.assign(el.style, { width: `${r * 2}px`, height: `${r * 2}px` });
  box.append(el);
  return { el, r, x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0, held: false };
 });
 let raf = 0, seen = false, last = 0, calm = 0, fallen = false;
 const paint = () => { for (const p of parts) p.el.style.transform = `translate(${(p.x - p.r).toFixed(1)}px, ${(p.y - p.r).toFixed(1)}px) rotate(${p.a.toFixed(3)}rad)`; };
 const throwIn = () => { const w = box.clientWidth; parts.forEach((p, k) => { p.x = p.r + ((k * 0.618) % 1) * (w - 2 * p.r); p.y = -p.r - 60 - k * 74; p.vx = (Math.random() - 0.5) * 160; p.vy = 0; p.va = (Math.random() - 0.5) * 5; }); };
 const step = now => {
  const w = box.clientWidth, h = box.clientHeight, dt = Math.min(0.022, last ? (now - last) / 1000 : 0.016) / 2;
  last = now;
  for (let part = 0; part < 2; part++) {
   for (const p of parts) {
    if (p.held) continue;
    p.vy += 1900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; p.vx *= 0.998;
    if (p.x < p.r) { p.x = p.r; p.vx = Math.abs(p.vx) * 0.4; } else if (p.x > w - p.r) { p.x = w - p.r; p.vx = -Math.abs(p.vx) * 0.4; }
    if (p.y > h - p.r) { p.y = h - p.r; p.vy = -Math.abs(p.vy) * 0.28; if (Math.abs(p.vy) < 24) p.vy = 0; p.vx *= 0.965; p.va = p.vx / p.r; }
   }
   for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const a = parts[i], b = parts[j], dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1, over = a.r + b.r - far;
    if (over <= 0) continue;
    const nx = dx / far, ny = dy / far, hit = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (!a.held) { a.x -= nx * over * (b.held ? 1 : 0.5); a.y -= ny * over * (b.held ? 1 : 0.5); }
    if (!b.held) { b.x += nx * over * (a.held ? 1 : 0.5); b.y += ny * over * (a.held ? 1 : 0.5); }
    if (hit < 0) { const push = -hit * 0.62; if (!a.held) { a.vx -= nx * push; a.vy -= ny * push; } if (!b.held) { b.vx += nx * push; b.vy += ny * push; } const slip = ((b.vx - a.vx) * -ny + (b.vy - a.vy) * nx) * 0.02; a.va += slip / 4; b.va += slip / 4; }
    a.va *= 0.985; b.va *= 0.985;
   }
  }
  paint();
  calm = parts.every(p => !p.held && Math.abs(p.vx) + Math.abs(p.vy) < 26) ? calm + 1 : 0;
  raf = seen && calm < 60 ? requestAnimationFrame(step) : 0;
 };
 const wake = () => { calm = 0; last = 0; if (!raf) raf = requestAnimationFrame(step); };
 // The yard lies under the page: it is in sight once the page's lower edge has come up over it.
 const page = $('#page');
 const look = () => {
  const on = innerHeight - page.getBoundingClientRect().bottom > Math.min(260, innerHeight * 0.3);
  if (on === seen) return;
  seen = on;
  if (!on) return;
  if (!fallen) { fallen = true; throwIn(); if (still) for (let k = 0; k < 900; k++) step(k * 16); }
  if (!still) wake();
 };
 addEventListener('scroll', look, { passive: true });
 look();
 for (const p of parts) p.el.addEventListener('pointerdown', event => {
  if (still || event.pointerType === 'touch') return;
  event.preventDefault();
  const home = box.getBoundingClientRect(); p.held = true; p.el.setPointerCapture(event.pointerId); let was = event.timeStamp;
  const move = e => { const x = e.clientX - home.left, y = Math.min(box.clientHeight - p.r, e.clientY - home.top), dt = Math.max(8, e.timeStamp - was) / 1000; p.vx = (x - p.x) / dt * 0.5; p.vy = (y - p.y) / dt * 0.5; p.x = x; p.y = y; was = e.timeStamp; wake(); };
  const up = () => { p.held = false; p.el.removeEventListener('pointermove', move); wake(); };
  p.el.addEventListener('pointermove', move); p.el.addEventListener('pointerup', up, { once: true }); p.el.addEventListener('pointercancel', up, { once: true });
  wake();
 });
}

// ---- The words, in the language of the visitor or the one picked.
function say() {
 root.lang = lang;
 document.title = t('title');
 for (const el of $$('[data-t]')) put(el, t(el.dataset.t));
 $('[data-stars-word]').replaceChildren(); sayStars();
 for (const el of $$('[data-t-title]')) el.title = t(el.dataset.tTitle);
 for (const button of $$('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
 const get = $('.top-get');
 get.style.setProperty('--get-w', `${get.offsetWidth}px`);
 sayHero();
 sayTour();
 sayWorks();
 sayNeeds();
 playChat();
 paintRelease();
}
for (const button of $$('[data-lang]')) button.addEventListener('click', () => {
 if (button.dataset.lang === lang) return;
 lang = button.dataset.lang;
 try { localStorage.setItem('og.site.lang', lang); } catch {}
 say();
 sayAsk();
 if (frame.getAttribute('src')) { closeEnd(); show.at = -1; turn(''); tell({ lang }); }
});
for (const link of $$('[data-step]')) link.addEventListener('click', () => { openApp(); play(TOUR.findIndex(([name]) => name === link.dataset.step)); });

say();
typing();
piles();
yard();
loadRelease();
loadStars();
// The app's files are fetched ahead; it comes up once the headline stands, or as soon as the visitor is on the way to it.
for (const file of frame.dataset.ahead.split(' ').filter(Boolean)) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: file.endsWith('.css') ? 'style' : 'script', href: file }));
openHero().catch(() => { root.classList.add('is-in'); openApp(); });
once(stage, openApp, '0px 0px -30% 0px');
})();
