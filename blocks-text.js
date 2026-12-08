(() => {
// A text the user will send or use (a letter, a message, a translation), added to the live widgets of blocks.js. The
// text stands on the black card to be read, selected and copied whole; three buttons rewrite it — «more natural»
// first, then two the agent picked for this text (politer, shorter, warmer, for a friend…). The agent writes every
// variant in the fence, so a press changes the text at once, with no new reply:
//   - the card's insides sink a hair and the words take on Apple Intelligence's colours, which flow through them;
//   - the old words go and the new ones come in word by word, already in colour, the text's height following;
//   - the colour leaves the words the same way, back to white; the button of the variant shown turns white.
// The first button is always named here («More natural» in the app's language), whatever the agent called it.
// The lit button pressed again brings the first text back. The variant shown is kept in the message.
const Blocks = window.Blocks;
if (!Blocks?.add) return;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lab = text => `<span class="bk-t">${esc(text)}</span>`;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// A test may slow the frames' clock (window.__textSlow) and, apart, the page's own animations (window.__textAnimSlow,
// 1 while a slowed page timeline already slows them).
const SLOW = () => window.__textSlow || 1;
const ASLOW = () => window.__textAnimSlow ?? SLOW();
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const outCubic = k => 1 - Math.pow(1 - k, 3);
const inOut = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;

const WORDS = {
 ru: { copy: 'Скопировать', copied: 'Скопировано', from: 'оригинал', natural: 'Естественнее' },
 uk: { copy: 'Скопіювати', copied: 'Скопійовано', from: 'оригінал', natural: 'Природніше' },
 en: { copy: 'Copy', copied: 'Copied', from: 'original', natural: 'More natural' },
 it: { copy: 'Copia', copied: 'Copiato', from: 'originale', natural: 'Più naturale' },
 fr: { copy: 'Copier', copied: 'Copié', from: 'original', natural: 'Plus naturel' },
 pt: { copy: 'Copiar', copied: 'Copiado', from: 'original', natural: 'Mais natural' },
 zh: { copy: '复制', copied: '已复制', from: '原文', natural: '更自然' },
};
const word = key => (WORDS[window.I18n?.lang] || WORDS.en)[key];

// What the agent wrote, made safe: the text and up to three variants that are whole and differ from it; the variant
// shown (on) only when there is one.
function normalize(d) {
 const text = String(d?.text ?? '').replace(/\r\n?/g, '\n').trim();
 const variants = (Array.isArray(d?.variants) ? d.variants : [])
  .map(v => ({ label: String(v?.label ?? '').trim(), text: String(v?.text ?? '').replace(/\r\n?/g, '\n').trim() }))
  .filter(v => v.label && v.text && v.text !== text).slice(0, 3);
 const on = Number.isInteger(d?.on) && d.on >= 0 && d.on < variants.length ? d.on : -1;
 return { title: String(d?.title ?? '').trim(), meta: String(d?.meta ?? '').trim(), from: String(d?.from ?? '').trim(), text, variants, on };
}
// Paragraphs split by a blank line, lines by a line break.
const paras = text => String(text || '').split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
// The same text with every word in a span of its own (the spaces between stay text), for words that come one by one.
const wordy = text => String(text || '').split(/\n{2,}/).map(p => `<p>${p.split('\n').map(line => line.split(/(\s+)/).map(w => /\S/.test(w) ? `<span class="tx-w">${esc(w)}</span>` : esc(w)).join('')).join('<br>')}</p>`).join('');

Blocks.add('text', (card, raw, x) => {
 const d = normalize(raw);
 let on = d.on, busy = false, copyTimer = 0;
 const textOf = k => (k < 0 ? d.text : d.variants[k].text);
 card.innerHTML = `
  <div class="tx-in">
   <div class="bk-head"><div class="tx-head"><div class="bk-title">${esc(d.title)}</div>${d.meta ? `<div class="bk-meta">${esc(d.meta)}</div>` : ''}</div>
    <button class="bk-btn is-soft is-small tx-copy">${lab(word('copy'))}</button></div>
   ${d.from ? `<div class="tx-from"><span class="tx-from-l">${esc(word('from'))}</span><span class="tx-from-t">${esc(d.from)}</span></div>` : ''}
   <div class="tx-body"><div class="tx-text">${paras(textOf(on))}</div></div>
   ${d.variants.length ? `<div class="tx-acts">${d.variants.map((v, k) => `<button class="bk-btn is-soft tx-alt${k === on ? ' is-on' : ''}" data-alt="${k}">${lab(k ? v.label : word('natural'))}</button>`).join('')}</div>` : ''}
  </div>`;
 const inner = card.querySelector('.tx-in'), body = card.querySelector('.tx-body'), copy = card.querySelector('.tx-copy');
 copy.addEventListener('click', () => {
  navigator.clipboard?.writeText(textOf(on)).catch(() => {});
  copy.querySelector('.bk-t').textContent = word('copied');
  copy.classList.add('is-done');
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copy.querySelector('.bk-t').textContent = word('copy'); copy.classList.remove('is-done'); }, 1600);
 });
 // fn(k) on every frame of ms, k from 0 to 1, by the clock read in each frame (a slowed page timeline holds the
 // frame's own time back).
 const run = (ms, fn) => new Promise(resolve => {
  const t0 = performance.now(), total = ms * SLOW();
  const step = () => { const k = Math.min(1, (performance.now() - t0) / total); fn(k); if (k < 1) requestAnimationFrame(step); else resolve(); };
  requestAnimationFrame(step);
 });
 const fade = (node, from, to, ms, delay = 0, easing = EASE) => node.animate([{ opacity: from }, { opacity: to }], { duration: ms * ASLOW(), delay: delay * ASLOW(), easing, fill: 'both' }).finished;
 const later = ms => new Promise(r => setTimeout(r, ms * SLOW()));
 // The new words' one wave (blocks-text.css tx-word): one after another in reading order, the whole run kept within
 // `span` ms however many words there are, each over `ms`. Resolves when the last has settled into white.
 const wave = (layer, nodes, ms, span) => {
  const step = Math.min(26, span / Math.max(1, nodes.length));
  nodes.forEach((n, i) => n.style.setProperty('--tx-d', `${(i * step * ASLOW()).toFixed(1)}ms`));
  layer.style.setProperty('--tx-dur', `${Math.round(ms * ASLOW())}ms`);
  layer.classList.add('is-one-wave');
  return Promise.all(layer.getAnimations({ subtree: true }).filter(a => a.animationName === 'tx-word').map(a => a.finished.catch(() => {})));
 };
 // A height as laid out, without the card's breath (its scale) in it and not rounded to a whole pixel: either would
 // make the text below step a part of a pixel when the motion ends.
 const rest = el => { const t = inner.style.transform; if (t) inner.style.transform = ''; const h = el.getBoundingClientRect().height; if (t) inner.style.transform = t; return h; };
 const swap = async (k, button) => {
  if (busy) return;
  busy = true;
  const next = k === on ? -1 : k;
  card.querySelectorAll('.tx-alt.is-on').forEach(b => b !== button && b.classList.remove('is-on'));
  button.classList.add('is-held');
  try {
   if (reduced()) body.querySelector('.tx-text').innerHTML = paras(textOf(next));
   else await play(textOf(next));
  } finally {
   inner.style.transform = '';
   body.style.height = '';
   body.classList.remove('is-moving');
   body.querySelectorAll('.tx-tint, .tx-words').forEach(n => n.remove());
   const left = body.querySelectorAll('.tx-text');
   left.forEach((n, i) => { if (i < left.length - 1) n.remove(); else n.style.opacity = ''; });
   button.classList.remove('is-held');
   on = next;
   card.querySelectorAll('.tx-alt').forEach((b, i) => b.classList.toggle('is-on', i === on));
   busy = false;
   x.state({ ...raw, on: on < 0 ? undefined : on });
  }
 };
 const play = async next => {
  const old = body.querySelector('.tx-text');
  // The old words take on the colours, which flow through them for a moment.
  const tint = document.createElement('div');
  tint.className = 'tx-text tx-tint';
  tint.setAttribute('aria-hidden', 'true');
  tint.innerHTML = old.innerHTML;
  old.after(tint);
  inner.style.transformOrigin = '50% 50%';
  await Promise.all([run(360, e => { inner.style.transform = `scale(${1 - 0.01 * outCubic(e)})`; }), fade(tint, 0, 1, 480), fade(old, 1, 0, 480)]);
  await later(320);
  // The new words: white underneath (shown once the coloured ones have all settled into white) and the coloured ones.
  const h0 = rest(body);
  const fresh = document.createElement('div');
  fresh.className = 'tx-text';
  fresh.innerHTML = paras(next);
  fresh.style.opacity = '0';
  const words = document.createElement('div');
  words.className = 'tx-text tx-words';
  words.setAttribute('aria-hidden', 'true');
  words.innerHTML = wordy(next);
  const ws = [...words.querySelectorAll('.tx-w')];
  tint.after(fresh, words);
  const h1 = Math.max(rest(fresh), 1);
  // Each word's place in the text, for its piece of the gradient; the flow goes on where the old words' left off.
  const wr = words.getBoundingClientRect();
  ws.forEach(w => { const r = w.getBoundingClientRect(); w.style.setProperty('--x', `${r.left - wr.left}px`); w.style.setProperty('--y', `${r.top - wr.top}px`); });
  const flow = tint.getAnimations().find(a => a.animationName === 'tx-flow');
  if (flow) words.getAnimations().filter(a => a.animationName === 'tx-flow').forEach(a => { a.currentTime = flow.currentTime; });
  body.style.height = `${h0}px`;
  body.classList.add('is-moving');
  // The old words are nearly gone before the first new one comes.
  const gone = fade(tint, 1, 0, 300, 0, 'ease-out').then(() => { tint.remove(); old.remove(); });
  await later(200);
  const grow = run(560, e => { body.style.height = `${h0 + (h1 - h0) * inOut(e)}px`; });
  // At rest the card keeps no transform at all (even scale(1) keeps it on a layer of its own).
  const back = run(900, e => { inner.style.transform = e >= 1 ? '' : `scale(${e < 0.6 ? 0.99 + 0.012 * outCubic(e / 0.6) : 1.002 - 0.002 * inOut((e - 0.6) / 0.4)})`; });
  await Promise.all([wave(words, ws, 1300, 760), grow, back, gone]);
  body.style.height = '';
  body.classList.remove('is-moving');
  inner.style.transform = '';
  // Every word has settled into white: the real text takes their place, the same to the eye.
  fresh.style.opacity = '';
  words.remove();
 };
 card.querySelectorAll('.tx-alt').forEach(b => b.addEventListener('click', () => swap(Number(b.dataset.alt), b)));
 card._text = { swap: k => swap(k, card.querySelector(`.tx-alt[data-alt="${k}"]`)), get busy() { return busy; }, get on() { return on; } };
});

window.TextWidget = { normalize, paras, wordy };
})();
