(() => {
'use strict';

// The theme picked in Settings → Appearance: light, dark, the one the computer uses, or the app's own look, Ghost
// (`brand`): light or dark with the computer, in colours, texture and wallpaper chosen for it. Ghost is always as it was
// made. Whoever changes anything of it goes over to the plain theme on screen (settle), which takes Ghost's look with
// it, so that nothing but the one thing changes; Ghost itself stays to come back to.
// It lands on <html> before the first paint, so the app never flashes the other theme while it loads.
const CHOICES = ['system', 'light', 'dark', 'brand'];
const KEY = 'openghost.theme';
// Someone who opens the app for the first time meets it in its own look. Someone who used it before and never picked a
// theme keeps the dark one they know. Nothing kept yet is how the first time is told (as for the language, i18n.js).
const FIRST = (() => { try { return !localStorage.length; } catch { return false; } })();
const DEFAULT = FIRST ? 'brand' : 'dark';
const REVEAL = { duration: 760, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', feather: 0.16 };
const FADE = 420;

const root = document.documentElement;
const bridge = window.openghost;
const system = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// The transition on screen; one started on top of it cuts it short.
let running = null;

function saved() {
 let value = null;
 try { value = localStorage.getItem(KEY); } catch {}
 return CHOICES.includes(value) ? value : DEFAULT;
}

let choice = saved();
// Whether the computer is dark. The desktop app answers this when the choice changes, since its own answer arrives
// here a moment later; the media query keeps it current after that.
let systemDark = system.matches;
const follows = () => choice === 'system' || choice === 'brand';
const resolve = () => follows() ? (systemDark ? 'dark' : 'light') : choice;
// Under which name the looks of the theme `name` are kept now.
const slot = (name = resolve()) => choice === 'brand' ? `brand-${name}` : name;
let painted = '';
const leaving = new Set();

function paint() {
 const theme = resolve();
 root.dataset.theme = theme;
 painted = slot();
 for (const listener of listeners) listener(theme);
}

function hex(color) {
 const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
 return m ? `#${m.slice(1, 4).map(n => (+n).toString(16).padStart(2, '0')).join('')}` : '';
}

// Where the window is of glass (Windows 11, macOS), the backdrop lets it show through.
root.classList.toggle('is-glass', !!bridge?.glass);

// The window's own title bar buttons (Windows) sit on the app background and take the theme's symbol color.
function titleBar() {
 // Over a living wallpaper (sidebar-scene.js) the title bar wears its tone, whatever the theme. While the opening plays
 // (splash.js) the buttons lie on its ground (look.js).
 const opening = root.classList.contains('is-splash') && !document.querySelector('.splash.is-opening');
 const style = getComputedStyle(!opening && root.dataset.scene && document.querySelector('.titlebar') || root);
 const color = hex(opening && style.getPropertyValue('--opening-bg') || style.getPropertyValue(opening ? '--chat-bg' : '--app-bg')), symbols = hex(style.getPropertyValue('--titlebar-symbols'));
 if (color) bridge?.setTitleBar?.(color, symbols);
}

function apply(origin) {
 if (painted === slot()) return;
 if (reducedMotion() || !document.startViewTransition) {
  paint();
  titleBar();
  return;
 }
 // Picked by hand, the new theme spreads from the pointer like ink; changed by the system, it simply fades in.
 // A quick second pick cuts the first transition short and takes its place, with its own look.
 root.classList.remove('is-theme-reveal', 'is-theme-fade');
 root.classList.add(origin ? 'is-theme-reveal' : 'is-theme-fade');
 const transition = running = document.startViewTransition(paint);
 transition.ready.then(() => {
  if (!origin) return;
  const { x, y } = origin;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) / (1 - REVEAL.feather);
  const at = size => `${x - size / 2}px ${y - size / 2}px`;
  root.animate({
   maskSize: ['0px 0px', `${reach * 2}px ${reach * 2}px`],
   maskPosition: [at(0), at(reach * 2)],
  }, { duration: REVEAL.duration, easing: REVEAL.easing, pseudoElement: '::view-transition-new(root)', fill: 'both' });
 }).catch(() => {});
 transition.finished.finally(() => {
  // The first transition, cut short, finishes too; only the last one clears the classes it shares.
  if (running !== transition) return;
  running = null;
  root.classList.remove('is-theme-reveal', 'is-theme-fade');
  titleBar();
 });
}

paint();

system.addEventListener('change', event => {
 systemDark = event.matches;
 if (follows()) apply(null);
});

// The desktop app keeps the choice too: it paints the window in the right color before the page loads,
// and tells the web pages in the built-in browser which theme to use.
const told = name => name === 'brand' ? 'system' : name;
bridge?.setTheme?.(told(choice))?.then?.(dark => {
 if (!follows() || typeof dark !== 'boolean' || dark === systemDark) return;
 systemDark = dark;
 apply(null);
}).catch?.(() => {});
// The look of the first start is kept as if picked, once the language has seen that this is the first (i18n.js).
if (FIRST) window.addEventListener('load', () => { try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, choice); } catch {} }, { once: true });

window.Theme = {
 CHOICES,
 FADE,
 // The app's very first start on this computer (see FIRST).
 first: FIRST,
 get choice() { return choice; },
 get current() { return resolve(); },
 slot,
 // Something of the look is about to be changed: from Ghost to the plain theme, with no show made of it. Each keeper of
 // a part of the look (look.js, sidebar-scene.js, backdrops.js) hands its Ghost over to that theme first.
 settle() {
  if (choice !== 'brand') return;
  const name = resolve();
  for (const hand of leaving) hand(name);
  choice = name;
  try { localStorage.setItem(KEY, name); } catch {}
  bridge?.setTheme?.(name)?.catch?.(() => {});
  paint();
 },
 onSettle(hand) { leaving.add(hand); },
 // While a theme spreads, the picture of the transition covers the window and every click lands on <html>.
 get moving() { return !!running; },
 async set(next, origin = null) {
  if (!CHOICES.includes(next) || next === choice) return;
  choice = next;
  try { localStorage.setItem(KEY, next); } catch {}
  const dark = await bridge?.setTheme?.(told(next))?.catch?.(() => null);
  if (follows()) systemDark = typeof dark === 'boolean' ? dark : system.matches;
  apply(origin);
 },
 onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 },
 // The theme was picked in another window of the app: this one takes it, with no show made of it.
 sync() {
  const next = saved();
  if (next === choice) return;
  choice = next;
  systemDark = system.matches;
  paint();
 },
 titleBar,
};
})();
