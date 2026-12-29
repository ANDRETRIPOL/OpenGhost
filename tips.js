(() => {
'use strict';

// The app's own hints. What a thing under the pointer has to say is written, as ever, in its `title` (or in the <title> of
// a drawing): here those words are taken before the system shows them in a box of its own, and shown in the app's look.
// They come after a moment, at once when the pointer goes on to a neighbour, and are gone with the first press. A name
// that is already there to be read in full is not said twice.
const WAIT = 420, WARM = 500, GAP = 8, EDGE = 8;
// A thing larger than this is not pointed at by its middle: its hint stands by the pointer.
const LARGE = { width: 260, height: 96 };
const SVG = 'http://www.w3.org/2000/svg';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const flat = text => String(text || '').replace(/\s+/g, ' ').trim();

let box = null, held = null, timer = 0, last = 0, pointer = { x: 0, y: 0 };
const watcher = new MutationObserver(records => {
 if (!held) return;
 for (const { target } of records) if (target !== held.way.node && target.title && !held.around.some(way => way.node === target)) held.around.push(wordsOf(target));
 keep(held);
});

// The words of an element, wherever they stand, and the way to put them back.
function wordsOf(el) {
 if (el.namespaceURI === SVG) {
  const own = [...el.children].find(child => child.localName === 'title');
  if (own?.textContent.trim()) return { node: own, get: () => own.textContent, set: text => { own.textContent = text; } };
 }
 return el.getAttribute?.('title')?.trim() ? { node: el, get: () => el.getAttribute('title') || '', set: text => { if (text) el.setAttribute('title', text); else el.removeAttribute('title'); } } : null;
}

// A thing with a hint may lie in another with a hint of its own (the time in a chat's row): with the inner words taken the
// system goes on to the next ones out, so all of them on the way are taken, and only the innermost are shown.
function hush(one) {
 for (const other of one.around) { const text = other.get(); if (text.trim()) { other.text = text; other.set(''); } }
}

// While the pointer is on it, the element is without its words, or the system would show them too. Words the app writes
// into it meanwhile are taken as well.
function keep(one) {
 hush(one);
 watcher.takeRecords();
 const now = one.way.get().trim();
 if (!now) return;
 one.text = one.way.get();
 one.way.set('');
 watcher.takeRecords();
 if (one.shown) { if (redundant(one)) hide(); else { write(one.text); place(one); } }
}

function let_go() {
 clearTimeout(timer);
 watcher.disconnect();
 const one = held;
 held = null;
 // Nothing was written into it by the app meanwhile: it gets back what it had.
 if (one) for (const way of [one.way, ...one.around]) if (!way.get().trim()) way.set(way === one.way ? one.text : way.text || '');
 if (one?.shown) { last = performance.now(); hide(); }
}

const redundant = ({ el, text }) => {
 const said = flat(el.textContent);
 if (!said || said !== flat(text)) return false;
 return ![el, ...el.querySelectorAll('*')].some(part => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).overflowX !== 'visible');
};

function take(el, way, path) {
 let_go();
 const out = path.slice(path.indexOf(el) + 1).filter(one => one instanceof Element);
 held = { el, way, text: '', shown: false, around: out.map(wordsOf).filter(Boolean) };
 keep(held);
 watcher.observe(way.node, { attributes: true, attributeFilter: ['title'], childList: true, characterData: true, subtree: way.node !== el });
 // Those round it too: one of them may be given its words only now.
 for (const one of out) watcher.observe(one, { attributes: true, attributeFilter: ['title'] });
 const warm = performance.now() - last < WARM;
 timer = setTimeout(show, warm ? 60 : WAIT, held, warm);
}

function write(text) {
 const [first, ...rest] = text.trim().split('\n');
 box.replaceChildren();
 const head = document.createElement('span');
 head.textContent = first;
 box.append(head);
 if (rest.join('').trim()) { const more = document.createElement('small'); more.textContent = rest.join('\n').trim(); box.append(more); }
}

function show(one, warm) {
 if (held !== one || !one.el.isConnected || redundant(one)) return;
 if (!box) {
  box = document.createElement('div');
  box.className = 'tip';
  box.setAttribute('popover', 'manual');
  box.setAttribute('aria-hidden', 'true');
  document.body.append(box);
 }
 box.getAnimations().forEach(animation => animation.cancel());
 write(one.text);
 if (box.matches(':popover-open')) box.hidePopover();
 // Opened anew each time, so it stands over whatever has opened since.
 box.showPopover();
 one.shown = true;
 const side = place(one);
 if (warm || reducedMotion()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90 });
 else box.animate([{ opacity: 0, transform: `translateY(${side * -5}px) scale(0.96)` }, { opacity: 1, transform: 'none' }], { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

// Under the thing, or over it where there is no room. → 1 under, -1 over.
function place({ el }) {
 const at = el.getBoundingClientRect(), large = at.width > LARGE.width || at.height > LARGE.height, { offsetWidth: w, offsetHeight: h } = box;
 const spot = large ? { left: pointer.x, right: pointer.x, top: pointer.y - 6, bottom: pointer.y + 16 } : at;
 const under = spot.bottom + GAP + h <= innerHeight - EDGE;
 const x = Math.max(EDGE, Math.min(innerWidth - w - EDGE, (spot.left + spot.right) / 2 - w / 2)), y = under ? spot.bottom + GAP : Math.max(EDGE, spot.top - GAP - h);
 box.style.left = `${Math.round(x)}px`;
 box.style.top = `${Math.round(y)}px`;
 return under ? 1 : -1;
}

function hide() {
 if (!box?.matches(':popover-open')) return;
 const gone = box.animate({ opacity: 0 }, { duration: 90, easing: 'ease-out', fill: 'forwards' });
 gone.finished.then(() => { gone.cancel(); if (!held?.shown) box.hidePopover(); }, () => {});
}

document.addEventListener('pointerover', event => {
 pointer = { x: event.clientX, y: event.clientY };
 // The way from the innermost thing out, into the app's own elements too (their insides are apart from the page).
 const path = event.composedPath();
 if (held && path.includes(held.el)) { const inner = path.slice(0, path.indexOf(held.el)).find(el => el instanceof Element && wordsOf(el)); if (!inner) return; }
 // Off the last one: everything has its words back before the next is looked for, which may be what lay round it.
 if (held && !path.includes(held.el)) let_go();
 for (const el of path) {
  if (!(el instanceof Element)) continue;
  const way = wordsOf(el);
  if (way) { if (event.pointerType === 'touch') return; take(el, way, path); return; }
 }
 let_go();
}, true);
document.addEventListener('pointermove', event => { pointer = { x: event.clientX, y: event.clientY }; }, { capture: true, passive: true });
document.documentElement.addEventListener('pointerleave', let_go);
// A press, a key, a scroll: whoever acts has read enough. The words come back to their place with the pointer gone.
const quiet = () => { clearTimeout(timer); if (held?.shown) { held.shown = false; hide(); } };
for (const name of ['pointerdown', 'keydown', 'wheel', 'dragstart']) document.addEventListener(name, quiet, { capture: true, passive: true });
// Another window in front: the words stay taken, for the pointer may still be here when this one is back.
window.addEventListener('blur', quiet);

window.Tips = { hide: quiet, get shown() { return !!held?.shown; } };
})();
