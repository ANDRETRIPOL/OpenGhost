(() => {
'use strict';

// The time as it goes, each figure on a reel of its own behind a window with soft edges, as the number of stars rolls on
// the website: a figure that changes is rolled up to the next one, a little blurred on its way.
const ROLL = { duration: 640, easing: 'cubic-bezier(0.16, 0.84, 0.2, 1)' };
// From one figure to the next on the reel, as high as the window (voice.css): closer together, the foot of the figure that
// has gone stayed in sight over the new one.
const TALL = 1.6;
// As the clock comes, its figures run a few steps to their zero, each a little longer than the one before.
const COME = { steps: 5, duration: 900, more: 170 };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const one = text => Object.assign(document.createElement('span'), { textContent: text });

class RollingClock {
 constructor(root) {
  this.root = root;
  root.classList.add('clock');
  root.setAttribute('role', 'timer');
  this.text = '';
 }

 // From nothing to 0:00.
 start() {
  this.text = '';
  this.set(0);
  if (reducedMotion()) return;
  this.root.querySelectorAll('.clock-reel').forEach((reel, k) => {
   reel.replaceChildren(...Array.from({ length: COME.steps + 1 }, (_, n) => one(String((10 - COME.steps + n) % 10))));
   this.roll(reel, COME.steps, { ...ROLL, duration: COME.duration + k * COME.more }, 4);
  });
 }

 set(seconds) {
  const text = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`, was = this.text;
  if (text === was) return;
  this.text = text;
  if (was.length !== text.length) {
   this.root.replaceChildren(...[...text].map(figure => {
    if (figure === ':') return Object.assign(one(':'), { className: 'clock-colon' });
    const window_ = Object.assign(document.createElement('span'), { className: 'clock-figure' }), reel = Object.assign(document.createElement('span'), { className: 'clock-reel' });
    reel.append(one(figure));
    window_.append(reel);
    return window_;
   }));
   return;
  }
  [...text].forEach((figure, k) => {
   if (figure === was[k]) return;
   const reel = this.root.children[k].firstChild;
   reel.replaceChildren(one(was[k]), one(figure));
   this.roll(reel, 1, ROLL, 2);
  });
 }

 roll(reel, steps, how, blur) {
  const settle = () => { if (reel.lastChild) reel.replaceChildren(reel.lastChild); };
  if (reducedMotion()) { settle(); return; }
  for (const old of reel.getAnimations()) old.cancel();
  const end = `translateY(${-steps * TALL}em)`;
  reel.animate([{ transform: 'translateY(0)', filter: 'blur(0)' }, { filter: `blur(${blur}px)`, offset: 0.14 }, { filter: 'blur(0)', offset: 0.6 }, { transform: end, filter: 'blur(0)' }], { ...how, fill: 'forwards' })
   .finished.then(roll => { settle(); roll.cancel(); }, () => {});
 }
}

window.RollingClock = RollingClock;
})();
