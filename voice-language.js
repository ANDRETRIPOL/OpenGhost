(() => {
'use strict';

// Which language a person speaks: asked once, at the first press of the microphone, over the button itself, and again
// from the settings. Out of the button comes dust, and it gathers into a greeting in the language under the pointer;
// over another one it is poured into the greeting of that one. A pick sends the dust back into the button, and the talk
// can begin at once. The app's own language stands first.
const LANGS = {
 ru: ['Русский', 'Привет'], en: ['English', 'Hello'], uk: ['Українська', 'Вітаю'], fr: ['Français', 'Bonjour'], it: ['Italiano', 'Ciao'],
 pt: ['Português', 'Olá'], zh: ['中文', '你好'], de: ['Deutsch', 'Hallo'], es: ['Español', 'Hola'],
};
const EDGE = 12, COLUMNS = 3;
// The greeting: how large (px), one grain for each such square of ink, and how many grains there are in all; those the
// word has no place for hang about it, faint.
const WORD = { size: 50, weight: 600, spacing: 1.55, most: 1500, loose: 130 };
// A grain is drawn to its place by a spring; let go from another word it first flies apart a little.
const PULL = [105, 15.5], BURST = [30, 150], LATE = 0.13;
// It gives way to the pointer this near.
const NEAR = 30, PUSH = 2600;
// Picked, the dust is home in the button after so long (s).
const HOME = 0.3;

const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const between = ([a, b]) => a + Math.random() * (b - a), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

class Greeting {
 constructor(canvas) {
  this.canvas = canvas;
  this.pen = canvas.getContext('2d');
  this.tick = this.tick.bind(this);
  this.raf = 0;
 }

 // `door`: where the dust comes from, `middle`: the middle of the greeting, both from the card's corner.
 open(door, middle) {
  const { canvas } = this, scale = Math.min(2, window.devicePixelRatio || 1), style = getComputedStyle(canvas);
  Object.assign(this, { door, middle, w: canvas.offsetWidth, h: canvas.offsetHeight, time: 0, home: 0, pointer: null });
  canvas.width = Math.round(this.w * scale);
  canvas.height = Math.round(this.h * scale);
  this.pen.setTransform(scale, 0, 0, scale, 0, 0);
  this.pen.fillStyle = `rgb(${style.getPropertyValue('--composer-accent-rgb').trim() || '128, 128, 128'})`;
  this.font = `${WORD.weight} ${WORD.size}px ${style.fontFamily}`;
  this.grains = Array.from({ length: WORD.most + WORD.loose }, () => ({ x: door.x + (Math.random() - 0.5) * 16, y: door.y + (Math.random() - 0.5) * 12, vx: 0, vy: 0, turn: Math.random() * 6.28, pace: 0.6 + Math.random() * 1.2, size: 1 + Math.random() * 0.5, ink: 0, want: 0 }));
  this.last = performance.now();
  cancelAnimationFrame(this.raf);
  this.raf = requestAnimationFrame(this.tick);
 }

 say(text) {
  const { points, width, height } = DustLetters.places(text, { font: this.font, spacing: WORD.spacing }), { middle } = this, first = !this.text;
  this.text = text;
  while (points.length > WORD.most) points.splice(Math.floor(Math.random() * points.length), 1);
  // From left to right, the grains and their places alike, each a little out of its turn: the word is poured over, not
  // shaken up.
  const loosely = spread => { const seeds = new Map(); return (a, b, at) => { for (const one of [a, b]) if (!seeds.has(one)) seeds.set(one, at(one) + (Math.random() - 0.5) * spread); return seeds.get(a) - seeds.get(b); }; };
  const byPlace = loosely(26), byGrain = loosely(26);
  points.sort((a, b) => byPlace(a, b, one => one[0]));
  this.grains.sort((a, b) => byGrain(a, b, one => one.x));
  const every = this.grains.length / points.length, taken = new Map(points.map((place, k) => [Math.floor(k * every), place]));
  this.grains.forEach((grain, k) => {
   const place = taken.get(k), out = Math.random() * 6.28, burst = first ? 0 : between(BURST);
   grain.toX = middle.x + (place ? place[0] - width / 2 : (Math.random() - 0.5) * (width + 70));
   grain.toY = middle.y + (place ? place[1] - height / 2 : (Math.random() - 0.5) * 66);
   grain.want = place ? 0.94 : k % Math.ceil(this.grains.length / WORD.loose) ? 0 : 0.2;
   grain.loose = !place;
   grain.wait = this.time + Math.random() * LATE + (first ? Math.random() * 0.16 : 0);
   grain.vx += Math.cos(out) * burst;
   grain.vy += Math.sin(out) * burst;
  });
  if (reducedMotion()) for (const grain of this.grains) Object.assign(grain, { x: grain.toX, y: grain.toY, ink: grain.want, vx: 0, vy: 0 });
 }

 leave() { this.home = this.time || 0.001; }

 close() { cancelAnimationFrame(this.raf); this.raf = 0; this.text = ''; }

 tick(now) {
  const dt = Math.min(0.032, (now - this.last) / 1000), { pen, pointer, door, home } = this, still = reducedMotion();
  this.last = now;
  this.time += dt;
  const { time } = this, going = home ? clamp((time - home) / HOME) : 0;
  pen.clearRect(0, 0, this.w + 2, this.h + 2);
  for (const grain of this.grains) {
   if (!still) {
    if (home) {
     const pull = 1 - Math.exp(-dt * (6 + going * 34) * grain.pace);
     grain.x += (door.x - grain.x) * pull;
     grain.y += (door.y - grain.y) * pull;
    } else {
     const free = time < grain.wait, sway = grain.loose ? 5 : 0.35;
     const toX = grain.toX + Math.sin(time * grain.pace + grain.turn) * sway, toY = grain.toY + Math.cos(time * grain.pace * 0.9 + grain.turn) * sway;
     let ax = free ? 0 : (toX - grain.x) * PULL[0], ay = free ? 0 : (toY - grain.y) * PULL[0];
     if (pointer) {
      const dx = grain.x - pointer.x, dy = grain.y - pointer.y, far = Math.hypot(dx, dy) || 1;
      if (far < NEAR) { const push = PUSH * (1 - far / NEAR); ax += dx / far * push; ay += dy / far * push; }
     }
     grain.vx += (ax - grain.vx * PULL[1]) * dt;
     grain.vy += (ay - grain.vy * PULL[1]) * dt;
     grain.x += grain.vx * dt;
     grain.y += grain.vy * dt;
    }
   }
   grain.ink += (grain.want - grain.ink) * (1 - Math.exp(-dt * 9));
   const ink = grain.ink * (1 - going ** 3);
   if (ink < 0.02) continue;
   pen.globalAlpha = ink;
   pen.fillRect(grain.x - grain.size / 2, grain.y - grain.size / 2, grain.size, grain.size);
  }
  this.raf = requestAnimationFrame(this.tick);
 }
}

let card = null, greeting = null, answer = null, leaving = 0, last = { anchor: null, at: -1e4 };
const $ = name => card.querySelector(name), all = () => [...card.querySelectorAll('.voice-lang')];

// The light under the names goes to the one pointed at, and the dust says hello in it.
function point(row, instant = false) {
 if (!row || row.classList.contains('is-at')) return;
 for (const one of all()) one.classList.toggle('is-at', one === row);
 const light = $('.voice-light');
 if (instant) light.style.transition = 'none';
 Object.assign(light.style, { transform: `translate(${row.offsetLeft}px, ${row.offsetTop}px)`, width: `${row.offsetWidth}px`, height: `${row.offsetHeight}px` });
 if (instant) { void light.offsetWidth; light.style.transition = ''; }
 greeting.say(LANGS[row.dataset.lang][1]);
}

function pick(row) {
 if (leaving) return;
 const say = answer;
 answer = null;
 card.classList.add('is-picked');
 greeting.leave();
 leaving = setTimeout(() => { leaving = 0; card.hidePopover(); }, reducedMotion() ? 0 : HOME * 1000 - 60);
 say?.(row.dataset.lang);
}

function build() {
 card = document.createElement('div');
 card.className = 'voice-card glass-lens';
 card.popover = 'auto';
 card.setAttribute('role', 'dialog');
 card.setAttribute('aria-labelledby', 'voice-card-title');
 card.addEventListener('toggle', event => {
  if (event.newState !== 'closed') return;
  clearTimeout(leaving);
  leaving = 0;
  greeting?.close();
  // Out of the page once it has gone out of sight.
  setTimeout(() => { if (!card.matches(':popover-open')) card.remove(); }, 450);
  const say = answer;
  answer = null;
  say?.('');
 });
 // Pressed while the card is out, its button puts it away, as a press anywhere beside it does.
 document.addEventListener('pointerdown', event => { if (card.matches(':popover-open') && last.anchor?.contains(event.target)) last.at = performance.now(); }, true);
 card.addEventListener('click', event => { const row = event.target.closest('.voice-lang'); if (row) pick(row); });
 card.addEventListener('pointerover', event => { if (!leaving) event.target.closest('.voice-lang')?.focus({ preventScroll: true }); });
 card.addEventListener('focusin', event => { if (!leaving) point(event.target.closest('.voice-lang')); });
 card.addEventListener('pointermove', event => { const box = card.getBoundingClientRect(); greeting.pointer = { x: event.clientX - box.left, y: event.clientY - box.top }; });
 card.addEventListener('pointerleave', () => { greeting.pointer = null; });
 card.addEventListener('keydown', event => {
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[event.key];
  if (!step) return;
  event.preventDefault();
  const rows = all(), at = Math.max(0, rows.indexOf(document.activeElement));
  (rows[at + step] || rows[at]).focus();
 });
}

const VoiceLanguage = {
 // Whether the card was put away by this very press of its own button, which must not open it again.
 left: anchor => last.anchor === anchor && performance.now() - last.at < 700,

 name: lang => LANGS[lang]?.[0] || lang,

 // Answers the language picked, or '' when the card was put away.
 ask(anchor, { langs, lang }) {
  if (!card) build();
  last = { anchor, at: -1e4 };
  const now = lang || I18n.lang, list = [now, ...Object.keys(LANGS).filter(code => code !== now)].filter(code => LANGS[code] && langs.includes(code)), t = key => escapeHtml(I18n.t(key));
  card.classList.remove('is-picked');
  card.innerHTML = `
   <canvas class="voice-hello" aria-hidden="true"></canvas>
   <p class="voice-card-title" id="voice-card-title">${t('voice.ask')}</p>
   <div class="voice-card-stage"></div>
   <div class="voice-langs"><span class="voice-light" aria-hidden="true"></span>${list.map((code, k) => `<button type="button" class="voice-lang" data-lang="${code}" lang="${code}" style="--k:${k}">${LANGS[code][0]}</button>`).join('')}</div>
   <p class="voice-card-note">${t('voice.auto.hint')}</p>`;
  // Inside an open dialog the card has to belong to it, or it could not be pressed.
  (anchor.closest('dialog[open]') || document.body).append(card);
  card.showPopover();
  const at = anchor.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight, above = at.top - h - 10, up = above >= EDGE;
  const left = Math.max(EDGE, Math.min(innerWidth - EDGE - w, at.right - w + 6)), top = up ? above : Math.min(innerHeight - EDGE - h, at.bottom + 10);
  const door = { x: at.left + at.width / 2 - left, y: up ? h + 4 : -4 }, stage = $('.voice-card-stage');
  Object.assign(card.style, { left: `${left}px`, top: `${top}px`, transformOrigin: `${door.x}px ${door.y}px` });
  greeting = new Greeting($('.voice-hello'));
  greeting.open(door, { x: stage.offsetLeft + stage.offsetWidth / 2, y: stage.offsetTop + stage.offsetHeight / 2 });
  point(all()[0], true);
  all()[0].focus({ preventScroll: true });
  return new Promise(say => { answer = say; });
 },
};

window.VoiceLanguage = VoiceLanguage;
})();
