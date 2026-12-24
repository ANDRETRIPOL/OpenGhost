(() => {
'use strict';

// The opening, on the Ghost theme's ground (look.js). One sentence in three lines comes into focus, a line after a line. Its words
// part and marks step in between them, at another place in each line: an idea in the first, drawn by hand and turning
// into another; models in the second, one giving way to the next; the ghost in the last. Then the words go, the marks fly into the ghost as it comes to the
// middle, it takes its name beside it and flies into the empty chat. Times are in ms from the first smooth frame.
const LINES = { at: 60, stagger: 120, duration: 720, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', blur: 16, rise: 0.2 };
const PART = { at: 820, stagger: 90, duration: 640, easing: 'cubic-bezier(0.3, 1.25, 0.45, 1)' };
const TURN = { at: 1700, out: 150, in: 340, late: 140 };
// The drawings: when the second takes the place of the first, how often they change, and how long the pen draws one.
const SKETCH = { at: 1390, every: 580, out: 130, late: 70, draw: 290, first: 420, part: 30 };
const GATHER = { at: 2640, words: 280, marks: 440, stagger: 60, ghost: 560, bend: 0.32 };
const SHIFT = { duration: 640, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
// `spread`: how much farther apart the letters start, in em, before they draw together.
const WORD = { at: GATHER.at + 510, gap: 26, stagger: 24, duration: 520, track: 900, spread: 0.265, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };
const HOLD = 80;
const OPEN = { duration: 760, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
// How the name leaves when the app opens, and when the ghost sets off for the chat.
const LEAVE = { word: 200, haze: 0.35, fly: 90 };
const GAZE = { marks: [0, -3], word: [4, 0.4], land: [0, 1.4] };
// The scene starts once frames come evenly: while the app is still busy opening, a moment of it would be lost.
const START = { even: 3, frame: 24, wait: 700 };
// The lines are set as large as the window has room for: `high` of its height, `most` px, `wide` of its width.
const SIZE = { high: 0.128, most: 128, wide: 0.86 };
const root = document.documentElement;
const splash = document.querySelector('.splash');
const bar = () => window.Theme?.titleBar();
const wait = ms => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));

// The app is on its own from here; work held back while the opening played can start.
function finish() {
 root.classList.remove('is-splash');
 splash?.remove();
 bar();
 window.dispatchEvent(new Event('splashend'));
}

if (!splash || !root.classList.contains('is-splash')) {
 finish();
 return;
}

// One of these by chance, never the one of the start before.
function chance(key, names) {
 let last = '';
 try { last = localStorage.getItem(key) || ''; } catch {}
 const others = names.filter(name => name !== last), name = others[Math.floor(Math.random() * others.length)];
 try { localStorage.setItem(key, name); } catch {}
 return name;
}

// The sentence of this start (i18n.js, splash.*).
const WORDS = chance('openghost.opening.words', ['any', 'kinds', 'start', 'then', 'big', 'enough', 'main']);

// What an idea may be, in strokes of one pen on a field of 24: a scribble, and things it turns out to be.
const SKETCHES = {
 scribble: ['M2.4 14.6C4 6.6 8.8 3.4 10 6.8s-6 9.4-3.6 11 6.8-13 9.4-11.2-5.4 10.2-2.8 11.4 6-4.6 8.8-9.4'],
 note: ['M9 18.2V6.2L19 4.2V16.2', 'M9 18.2a2.6 2.4 0 1 1-5.2 0 2.6 2.4 0 0 1 5.2 0Z', 'M19 16.2a2.6 2.4 0 1 1-5.2 0 2.6 2.4 0 0 1 5.2 0Z'],
 rocket: ['M12 2.4c3.7 2.7 5.1 6.3 5.1 9.8l-2 4.8H8.9l-2-4.8c0-3.5 1.4-7.1 5.1-9.8Z', 'M13.8 9.6a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0Z', 'M7 12.6l-2.8 2.9v3.5l3.8-1.8M17 12.6l2.8 2.9v3.5L16 17.2', 'M10.6 20.2 12 22.2l1.4-2'],
 house: ['M2.8 11.6 12 3.6l9.2 8', 'M5.4 9.8V20.6h13.2V9.8', 'M9.8 20.6v-6h4.4v6'],
 plant: ['M12 21.4v-9.6', 'M12 14.6c-5 0-7.6-2.4-7.6-7.2 5 0 7.6 2.4 7.6 7.2Z', 'M12 11.8c0-4.8 2.6-7.4 7.8-7.4 0 4.8-2.6 7.4-7.8 7.4Z'],
};

// A scribble and two of the things at a start, or none of them could be made out; another two at the next one.
const THINGS = Object.keys(SKETCHES).slice(1);
const IDEAS = ['scribble', ...chance('openghost.opening.ideas', THINGS.flatMap(a => THINGS.filter(b => b !== a).map(b => `${a} ${b}`))).split(' ')];

// What stands in each line, one after another; the last is the ghost itself. The models' marks are their makers' own
// (brands/SOURCES.txt); Anthropic has three, one of them by chance.
const MARKS = [IDEAS, ['huggingface', chance('openghost.opening', ['claude', 'claude-app', 'anthropic'])], ['ghost']];

function element(className, text) {
 const el = document.createElement('span');
 el.className = className;
 if (text != null) el.textContent = text;
 return el;
}

// Three frames in a row on time, or a short wait at most.
const even = () => new Promise(resolve => {
 let first = 0, seen = 0, count = 0;
 const frame = now => {
  first ||= now;
  count = !seen || now - seen < START.frame ? count + 1 : 0;
  seen = now;
  if (count >= START.even || now - first >= START.wait) resolve();
  else requestAnimationFrame(frame);
 };
 requestAnimationFrame(frame);
});

// The lines as they will stand with their marks in, each word held to its neighbour as if there were none (`join`).
function lay(box) {
 const sentence = I18n.t(`splash.${WORDS}`).split('\n');
 const lines = MARKS.map((names, k) => {
  const [before = '', after = ''] = (sentence[k] || '').split('{mark}');
  const line = element('splash-line'), slot = element('splash-slot');
  const words = [element('splash-side', before.trim()), element('splash-side', after.trim())];
  const marks = names[0] === 'ghost' ? [] : names.map(name => {
   const mark = element('splash-mark');
   mark.dataset.mark = name;
   if (SKETCHES[name]) mark.innerHTML = `<svg viewBox="0 0 24 24">${SKETCHES[name].map(d => `<path pathLength="1" d="${d}"/>`).join('')}</svg>`;
   // Anthropic's own is of one colour, the words' (styles.css); the others come in theirs.
   else if (name !== 'anthropic') mark.append(Object.assign(new Image(), { src: `brands/${name}.${name === 'claude-app' ? 'png' : 'svg'}`, alt: '' }));
   slot.append(mark);
   return mark;
  });
  // At an end of its line a mark has a word on one side only.
  slot.classList.toggle('is-first', !before.trim());
  slot.classList.toggle('is-last', !after.trim());
  line.append(words[0], slot, words[1]);
  box.append(line);
  return { line, slot, words, marks, spaced: /\s$/.test(before) && !!after.trim() };
 });
 let size = Math.min(innerHeight * SIZE.high, SIZE.most);
 box.style.fontSize = `${size}px`;
 const widest = Math.max(...lines.map(({ line }) => line.getBoundingClientRect().width));
 size = Math.min(size, size * innerWidth * SIZE.wide / widest);
 box.style.fontSize = `${size.toFixed(2)}px`;
 for (const item of lines) {
  const [left, right] = item.words.map(word => word.getBoundingClientRect());
  item.join = (right.left - left.right - (item.spaced ? size * 0.24 : 0)) / 2;
 }
 return { lines, size };
}

// A way from one point to another that bends to its side, as keyframes with the pace already in them.
function arc(dx, dy, bend, from, to) {
 const frames = [];
 for (let k = 0; k <= 14; k++) {
  const t = k / 14, u = t * t * (3 - 2 * t) * 0.4 + t * t * 0.6, side = bend * 4 * u * (1 - u) / 2;
  frames.push({ translate: `${(dx * u - dy * side).toFixed(2)}px ${(dy * u + dx * side).toFixed(2)}px`, scale: (from + (to - from) * u ** 1.5).toFixed(4), opacity: t < 0.82 ? 1 : (1 - t) / 0.18 });
 }
 return frames;
}

// The pen draws a mark, a stroke after a stroke.
function draw(mark, at, duration) {
 [...mark.querySelectorAll('path')].forEach((path, k) => path.animate([{ strokeDashoffset: 1.1 }, { strokeDashoffset: 0 }], { duration, delay: at + k * SKETCH.part, easing: 'cubic-bezier(0.45, 0.1, 0.25, 1)', fill: 'both' }));
}

async function play() {
 const fly = splash.querySelector('.splash-fly'), box = splash.querySelector('.splash-ghost'), body = splash.querySelector('.splash-ghost-body');
 const word = splash.querySelector('.splash-word'), ghost = splash.querySelector('ghost-thinking');
 bar();
 await Promise.all([customElements.whenDefined('ghost-thinking'), Promise.race([document.fonts.load('600 96px Allo', 'OpenGhost'), wait(600)])]);
 const { lines, size } = lay(splash.querySelector('.splash-lines'));

 await Promise.all([...splash.querySelectorAll('.splash-mark img')].map(image => image.decode().catch(() => {})));

 // The name, and under it the same name out of focus: soft letters painted once, which the sharp ones fade in over.
 const haze = word.cloneNode(false), text = word.textContent;
 haze.classList.add('splash-haze');
 word.after(haze);
 const split = el => {
  const spans = [...text].map(char => element('', char));
  el.replaceChildren(...spans);
  el.classList.add('is-set');
  return spans;
 };
 const letters = split(word), soft = split(haze);

 // The ghost waits, small, in its place in the last line.
 const home = lines.at(-1).slot.getBoundingClientRect(), middle = { x: innerWidth / 2, y: innerHeight / 2 };
 const seat = { x: home.left + home.width / 2 - middle.x, y: home.top + home.height / 2 - middle.y, scale: home.height / fly.offsetHeight };
 await even();
 const start = performance.now(), until = at => wait(at - (performance.now() - start));

 lines.forEach(({ line, slot, words, marks, join }, k) => {
  line.animate([
   { opacity: 0, filter: `blur(${LINES.blur}px)`, transform: `translateY(${LINES.rise}em)` },
   { opacity: 1, filter: 'blur(0px)', transform: 'none' },
  ], { duration: LINES.duration, delay: LINES.at + k * LINES.stagger, easing: LINES.easing, fill: 'both' });
  const part = { duration: PART.duration, delay: PART.at + k * PART.stagger, easing: PART.easing, fill: 'both' };
  words[0].animate([{ translate: `${join}px` }, { translate: '0px' }], part);
  words[1].animate([{ translate: `${-join}px` }, { translate: '0px' }], part);
  const pop = [{ opacity: 0, scale: 0.3 }, { opacity: 1, offset: 0.35 }, { opacity: 1, scale: 1 }], late = { ...part, delay: part.delay + 70 };
  if (k === 0) {
   marks[0].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 60, delay: late.delay, fill: 'both' });
   draw(marks[0], late.delay, SKETCH.first);
  } else if (marks.length) marks[0].animate(pop, late);
  else fly.animate([{ opacity: 0, translate: `${seat.x}px ${seat.y}px`, scale: seat.scale * 0.3 }, { opacity: 1, offset: 0.35 }, { opacity: 1, translate: `${seat.x}px ${seat.y}px`, scale: seat.scale }], late);
  // One mark gives way to the next in the same place.
  for (let n = 1; n < marks.length; n++) {
   const sketch = k === 0, at = sketch ? SKETCH.at + (n - 1) * SKETCH.every : TURN.at;
   marks[n - 1].animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-0.34em) scale(0.72)' }], { duration: (sketch ? SKETCH : TURN).out, delay: at, easing: 'ease-in', fill: 'forwards' });
   if (sketch) {
    marks[n].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 50, delay: at + SKETCH.late, fill: 'both' });
    draw(marks[n], at + SKETCH.late, SKETCH.draw);
   } else marks[n].animate([{ opacity: 0, transform: 'translateY(0.34em) scale(0.72)' }, { opacity: 1, transform: 'none' }], { duration: TURN.in, delay: at + TURN.late, easing: LINES.easing, fill: 'both' });
  }
 });
 await until(PART.at + PART.duration);
 ghost.look(...GAZE.marks, GATHER.at - PART.at);

 // The words go, the marks fly into the ghost on its way to the middle, and it takes them with a gulp.
 await until(GATHER.at);
 for (const [k, { words }] of lines.entries()) for (const side of words) side.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(10px)' }], { duration: GATHER.words, delay: k * 30, easing: 'ease-out', fill: 'forwards' });
 fly.animate([{ translate: `${seat.x}px ${seat.y}px`, scale: seat.scale }, { translate: '0px 0px', scale: 1 }], { duration: GATHER.ghost, easing: SHIFT.easing, fill: 'forwards' });
 lines.forEach(({ slot, marks }, k) => {
  const mark = marks.at(-1);
  if (!mark) return;
  const at = slot.getBoundingClientRect();
  mark.animate(arc(middle.x - at.left - at.width / 2, middle.y - at.top - at.height / 2, k ? GATHER.bend : -GATHER.bend, 1, 0.22), { duration: GATHER.marks, delay: k * GATHER.stagger, fill: 'forwards' });
 });
 body.animate([{ scale: '1 1' }, { scale: '1.12 0.88', offset: 0.3 }, { scale: '0.95 1.06', offset: 0.62 }, { scale: '1 1' }], { duration: 460, delay: GATHER.marks * 0.8, easing: 'ease-in-out' });

 // The ghost makes room and its name comes into focus beside it, the letters drawing together as they sharpen.
 await until(WORD.at);
 ghost.blink();
 const shift = (WORD.gap + word.offsetWidth) / 2;
 word.style.left = haze.style.left = `calc(50% - ${shift}px + ${fly.offsetWidth / 2 + WORD.gap}px)`;
 ghost.look(...GAZE.word, 2000);
 box.animate({ translate: ['0 0', `${-shift}px 0`] }, { ...SHIFT, fill: 'forwards' });
 // Each letter moves on its own, so drawing them together never lays the word out again.
 const spread = parseFloat(getComputedStyle(word).fontSize) * WORD.spread;
 letters.forEach((letter, k) => {
  const timing = { duration: WORD.duration, delay: k * WORD.stagger, easing: 'ease-out', fill: 'both' };
  for (const el of [letter, soft[k]]) el.animate([{ transform: `translateX(${k * spread}px)` }, { transform: 'none' }], { duration: WORD.track, easing: WORD.easing, fill: 'both' });
  soft[k].animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], timing);
  letter.animate([{ opacity: 0 }, { opacity: 0, offset: 0.18 }, { opacity: 1 }], timing);
 });
 await wait(letters.length * WORD.stagger + WORD.duration + HOLD);
 for (const animation of splash.getAnimations({ subtree: true })) animation.finish();
 await open(fly, word, soft, ghost);
 finish();
}

function open(fly, word, soft, ghost) {
 splash.classList.add('is-opening');
 const welcome = document.querySelector('.main.is-empty .welcome'), mark = welcome?.querySelector('ghost-thinking');
 for (const animation of welcome?.getAnimations() || []) animation.finish();
 const target = welcome && getComputedStyle(welcome).display !== 'none' ? welcome.querySelector('.welcome-flight').getBoundingClientRect() : null;
 const now = fly.getBoundingClientRect(), current = splash.querySelector('.splash-ghost-body').getBoundingClientRect();
 const app = document.querySelector('.app');
 // The name goes out of focus as it leaves: the sharp letters fade and the soft ones show for a moment. The ghost sets
 // off once the name is half gone, so it doesn't fly across it.
 word.animate([{ opacity: 1, transform: 'translateY(-54%)' }, { opacity: 0, transform: 'translateY(-54%) scale(0.98)' }], { duration: LEAVE.word, easing: 'ease-out', fill: 'forwards' });
 for (const letter of soft) letter.animate([{ opacity: 0 }, { opacity: LEAVE.haze, offset: 0.3 }, { opacity: 0 }], { duration: LEAVE.word + 60, easing: 'ease-out', fill: 'forwards' });
 splash.querySelector('.splash-bg').animate([{ opacity: 1 }, { opacity: 0 }], { duration: OPEN.duration, delay: 80, easing: 'ease', fill: 'forwards' });
 app.animate([{ opacity: 0, transform: 'scale(0.975)' }, { opacity: 1, transform: 'none' }], OPEN);
 setTimeout(bar, OPEN.duration / 2);
 if (!target) return fly.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.8)' }], { ...OPEN, fill: 'forwards' }).finished;
 const s = target.width / current.width, origin = { x: now.left + now.width / 2, y: now.top + now.height / 2 };
 const center = { x: current.left + current.width / 2, y: current.top + current.height / 2 };
 const dx = target.left + target.width / 2 - origin.x - s * (center.x - origin.x), dy = target.top + target.height / 2 - origin.y - s * (center.y - origin.y);
 ghost.look(...GAZE.land, OPEN.duration + 400);
 if (mark) {
  mark.start = ghost.start;
  mark.look?.(...GAZE.land, OPEN.duration + 1200);
 }
 return fly.animate({ translate: ['0 0', `${dx}px ${dy}px`], scale: [1, s] }, { ...OPEN, delay: LEAVE.fly, fill: 'both' }).finished;
}

// A press or a key during the scene changes nothing: cut short, it ended in a jolt, the app thrown open at once. The
// scene is short and plays to its end.
play().catch(finish);
})();
