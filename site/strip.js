(() => {
'use strict';
const lang = document.documentElement.lang, answers = window.SITE_ANSWERS, row = document.getElementById('row'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const GAP = 16, SHAPE = 1.6;
let at = 0, goal = 0, raf = 0, high = 1, wide = 1, pitch = 1;

const cards = answers.names.map(name => {
 const card = document.createElement('div'), answer = document.createElement('div');
 card.className = 'card';
 answer.className = 'answer markdown';
 card.append(answer);
 row.append(card);
 const item = { name, card, answer, touched: false };
 card.addEventListener('pointerdown', () => { item.touched = true; parent.postMessage({ type: 'openghost-strip', touched: true }, '*'); });
 new ResizeObserver(() => fit(item)).observe(answer);
 return item;
});
const write = item => { item.answer.replaceChildren(); StreamView.render(item.answer, answers.make(item.name, lang)); setTimeout(() => fit(item), 60); setTimeout(() => fit(item), 900); };
// As large as the card holds, with some air round it. Drawn at its own size and scaled as text is, it stays sharp.
function fit(item) {
 const { answer } = item, box = answer.offsetHeight;
 if (!box) return;
 // A drawing may be wider than the column it was given: then its own width counts.
 const drawn = answer.querySelector('.diagram svg')?.getBoundingClientRect().width / (item.scale || 1) || 0, width = Math.max(drawn, answer.querySelector('og-block') ? answer.offsetWidth : 0) || answer.offsetWidth;
 item.scale = Math.min(1.12 * high / 400, (high - 44) / box, (wide - 48) / width);
 answer.style.transform = `translate(-50%, -50%) scale(${item.scale.toFixed(4)})`;
}
// The cards stand in a ring: what leaves on one side comes in on the other.
function place() {
 const all = cards.length, middle = (innerWidth - wide) / 2;
 cards.forEach(({ card }, k) => {
  const off = ((k - at) % all + all * 1.5) % all - all / 2, x = middle + off * pitch;
  card.style.visibility = x > -wide - 40 && x < innerWidth + 40 ? '' : 'hidden';
  card.style.transform = `translateX(${x.toFixed(2)}px)`;
 });
}
function measure() {
 high = innerHeight; wide = Math.round(high * SHAPE); pitch = wide + GAP;
 for (const { card } of cards) { card.style.width = `${wide}px`; card.style.height = `${high}px`; }
 cards.forEach(fit);
 place();
}
function go(n, now) {
 const all = cards.length;
 goal = at + ((n - at) % all + all * 1.5) % all - all / 2;
 cancelAnimationFrame(raf);
 if (now || still) { at = goal; place(); return; }
 const from = at, start = performance.now(), ms = 1150;
 const step = time => { const p = Math.min(1, (time - start) / ms), e = p * p * p * (p * (6 * p - 15) + 10); at = from + (goal - from) * e; place(); if (p < 1) raf = requestAnimationFrame(step); };
 raf = requestAnimationFrame(step);
 // The one asked for draws itself while it comes to the middle, unless the visitor has already had a hand in it.
 const item = cards[(n % all + all) % all];
 setTimeout(() => { if (!item.touched) write(item); }, 330);
}
addEventListener('message', event => { if (event.source === parent && event.data?.type === 'openghost-strip') go(event.data.go, event.data.now); });
addEventListener('resize', measure);
document.fonts.load('600 16px Allo', 'Aя').catch(() => {}).then(() => { cards.forEach(write); measure(); parent.postMessage({ type: 'openghost-strip', ready: true }, '*'); });
})();
