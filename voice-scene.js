(() => {
'use strict';

// The scene of a voice (voice-input.js). The message field, with all it holds, steps out; the chat behind goes soft, as
// behind the effort's name; the microphone leaps out as dust and becomes the ribbon (voice-dust.js), and over it the
// words are gathered, large, as they are heard. Then all of it goes back into the field.
//
// The words stand in the middle and the last line keeps its place: a word that comes has the others make room for it,
// each gliding to its new place, and a line that is full goes up into the soft edge, where it can be scrolled back to.
// In a pause nothing is heard, and there is time to think.
const GLIDE = { duration: 460, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
// Words that come together come one after another: this far apart, and closer when there are many, so that they come within
// `whole` if they can (ms).
const WAVE = { apart: 62, least: 26, whole: 1000 };
// Only the last words are watched for their places; those before them stand higher, where nothing changes any more.
const WATCHED = 48;
// How many words fall to dust when the talk is thrown away, and how many fly down into the field when it is kept.
const ASH = 26, FLOWN = 220;
// Scrolled this near the last line, the words are followed again (px).
const NEAR = 36;
// The words' size by the width of the stage (px): the smallest, the largest, and the part of the width.
const SIZE = [19, 33, 0.043];
// The room kept over the words, and how far the foot of the scene stands over the foot of the field.
const TOP = 58;
// In the field itself: the room over it for the dust to fly in (px; voice.css, .is-inside), and how long the last words are
// waited for (ms).
const HEAD = 64, SETTLED = 1600;
const CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const HOLD = '<svg class="voice-hold-sign" viewBox="0 0 24 24" aria-hidden="true"><path class="bar-a" d="M7.4 6h3.4v12H7.4z"/><path class="bar-b" d="M13.2 6h3.4v12h-3.4z"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="M5.8 12.6l4.1 4.1L18.2 8"/></svg>';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// A word as it is compared with the one that stood there before: its letters alone.
const bare = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') || text;

// This many of the last words are laid out with every new one; the lines before them are set aside (see `fold`).
const FOLD = 160;

// Which of the words that stand there go on standing, by the places of the new ones: those alike at the beginning (`head`
// of them) and at the end, and between them the longest run of the same in the same order. A talk may be a thousand words
// long and only its last ones change, so the letters are compared only where the words are not the very same.
function same(old, list) {
 const names = [], name = b => names[b] ??= bare(list[b][0]), kept = Array(list.length).fill(null);
 const alike = (a, b) => old[a].said === list[b][0] || (old[a].name ??= bare(old[a].said)) === name(b) && old[a].breaks === list[b][0].startsWith('\n');
 let head = 0, oldEnd = old.length, end = list.length;
 while (head < oldEnd && head < end && alike(head, head)) { kept[head] = old[head]; head++; }
 while (oldEnd > head && end > head && alike(oldEnd - 1, end - 1)) kept[--end] = old[--oldEnd];
 const rows = oldEnd - head, columns = end - head;
 if (!rows || !columns || rows * columns > 6000) return { kept, head };
 const run = Array.from({ length: rows + 1 }, () => new Uint16Array(columns + 1));
 for (let a = rows - 1; a >= 0; a--) for (let b = columns - 1; b >= 0; b--) run[a][b] = alike(head + a, head + b) ? run[a + 1][b + 1] + 1 : Math.max(run[a + 1][b], run[a][b + 1]);
 for (let a = 0, b = 0; a < rows && b < columns;) if (alike(head + a, head + b)) { kept[head + b] = old[head + a]; a++; b++; } else if (run[a + 1][b] >= run[a][b + 1]) a++; else b++;
 return { kept, head };
}

class VoiceScene {
 constructor({ composer, button, level, onKeep, onDrop, onHold, onSystem }) {
  const t = key => escapeHtml(I18n.t(key)), el = this.el = document.createElement('div');
  Object.assign(this, { composer, onKeep, inside: null, words: [], past: 0, count: 0, leaving: 0 });
  el.className = 'voice-scene';
  el.hidden = true;
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', I18n.t('settings.voice'));
  el.innerHTML = `
   <div class="voice-veil"></div>
   <div class="voice-said"><p class="voice-text" aria-live="polite"></p></div>
   <p class="voice-hint" aria-hidden="true">${t('voice.hint')}</p>
   <div class="voice-foot">
    <div class="voice-line"></div>
    <div class="voice-tools">
     <button type="button" class="voice-cross" aria-label="${t('voice.cancel')}" title="${t('voice.cancel')}">${CROSS}</button>
     <button type="button" class="voice-hold">${HOLD}<span class="voice-clock"></span></button>
     <button type="button" class="voice-check" aria-label="${t('voice.done')}" title="${t('voice.done')}">${CHECK}</button>
    </div>
   </div>
   <p class="voice-note" role="status"></p>`;
  const $ = name => el.querySelector(name);
  Object.assign(this, { said: $('.voice-said'), hold: $('.voice-hold'), text: $('.voice-text'), note: $('.voice-note'), clock: new RollingClock($('.voice-clock')) });
  this.dust = new VoiceDust({ stage: el, line: $('.voice-line'), button, level, landed: () => this.landed(), arrived: () => composer.classList.remove('is-landing') });
  $('.voice-cross').addEventListener('click', onDrop);
  $('.voice-check').addEventListener('click', onKeep);
  this.hold.addEventListener('click', onHold);
  // Pressed by the pointer a button does not take the keyboard: Enter still keeps the words, the space bar still pauses.
  el.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });
  this.said.addEventListener('scroll', () => this.edges(), { passive: true });
  // Only the hand that scrolls back stops the words from being followed; back at the last line they are followed again.
  for (const by of ['wheel', 'touchmove']) this.said.addEventListener(by, event => { if (by === 'touchmove' || event.deltaY < 0) this.followed = this.said.scrollTop <= 0; }, { passive: true });
  this.note.addEventListener('click', event => { if (event.target.closest('button')) onSystem(); });
  this.sized = new ResizeObserver(() => this.place());
 }

 // The scene fills the chat it is in: the main one, a half of the split window, the mini chat's card. While the agent works
 // that chat has to stay in sight: then the scene is the message field itself (`inside`: what stands there before the words
 // and after them), the words come where they will stand, and the ribbon lies in the row of its buttons.
 open(inside = null) {
  const { el, composer } = this, pane = this.pane = inside ? composer : composer.closest('.mini, .main') || composer.parentElement;
  this.settled();
  this.sized.disconnect();
  if (this.inside) this.leaveField();
  this.inside = inside;
  clearTimeout(this.leaving);
  this.clear();
  this.say('');
  pane.append(el);
  el.hidden = false;
  el.classList.remove('is-reading', 'is-leaving', 'has-words');
  el.classList.toggle('is-inside', !!inside);
  el.classList.toggle('has-old', !!inside && !!(inside.ahead || inside.behind));
  if (inside) this.enterField();
  this.pause(false, true);
  this.place();
  this.sized.observe(pane);
  if (inside) this.sized.observe(this.field);
  void el.offsetWidth;
  el.classList.add('is-open');
  composer.classList.remove('is-gathering', 'is-landing');
  if (!inside) { composer.classList.add('is-hearing'); composer.inert = true; }
  this.clock.start();
  this.dust.start(!!inside);
  el.focus({ preventScroll: true });
 }

 enterField() {
  const { composer, text, inside } = this;
  this.field = composer.querySelector('.composer-field');
  this.stilled = [...composer.children].filter(one => one !== this.el && !one.inert);
  for (const one of this.stilled) one.inert = true;
  composer.classList.add('is-dictating');
  composer.__syncChatMultiline?.(true);
  const old = said => said ? Object.assign(document.createElement('span'), { className: 'voice-old', textContent: said }) : null;
  this.ahead = old(inside.ahead);
  this.behind = old(inside.behind);
  text.append(...[this.ahead, this.behind].filter(Boolean));
  // The agent asks something in the field's place: what was said is kept.
  this.asked = new MutationObserver(() => { if (composer.classList.contains('is-asking')) this.onKeep(); });
  this.asked.observe(composer, { attributes: true, attributeFilter: ['class'] });
 }

 // The field is the person's again; its words are seen there once the last of them is no more dust.
 leaveField() {
  this.asked?.disconnect();
  for (const one of this.stilled || []) one.inert = false;
  this.stilled = null;
  if (!this.composer.classList.contains('is-dictating')) return;
  this.composer.classList.remove('is-dictating');
  this.composer.__syncChatMultiline?.(true);
 }

 // The foot of the scene stands where the foot of the field stood.
 place() {
  const { el, pane, composer } = this;
  if (this.inside) { this.placeInside(); return; }
  let foot = composer.offsetHeight;
  for (let at = composer; at && at !== pane; at = at.offsetParent) foot += at.offsetTop + (at === composer ? 0 : at.clientTop);
  el.style.setProperty('--foot', `${Math.max(10, Math.round(pane.offsetHeight - foot))}px`);
  this.dust.type = null;
  el.style.setProperty('--top', `${TOP}px`);
  el.style.setProperty('--size', `${Math.round(Math.max(SIZE[0], Math.min(SIZE[1], pane.offsetWidth * SIZE[2])))}px`);
  if (this.past) this.unfold();
  if (this.followed) this.said.scrollTop += this.below();
  this.edges();
 }

 // Over the field's own text, and over the row of its buttons.
 placeInside() {
  const { el, composer, field } = this, row = composer.querySelector('.composer-actions');
  const from = one => { let x = 0, y = 0; for (let at = one; at && at !== composer; at = at.offsetParent) { x += at.offsetLeft; y += at.offsetTop; } return [x, y]; };
  const [x, y] = from(field), [rowX, rowY] = from(row), set = (name, value) => el.style.setProperty(name, `${value}px`);
  if (this.width && this.width !== field.offsetWidth && this.past) this.unfold();
  this.width = field.offsetWidth;
  set('--field-x', x);
  set('--field-y', y + HEAD);
  set('--field-w', field.offsetWidth);
  set('--field-h', field.offsetHeight);
  set('--row-y', rowY + HEAD);
  set('--row-h', row.offsetHeight);
  set('--row-x', composer.clientWidth - rowX - row.offsetWidth);
  this.dust.type = null;
  if (this.followed) this.said.scrollTop += this.below();
  this.edges();
 }

 // Its name is there again once the pointer itself has moved off it: the button moves under it as it comes.
 nameLater() {
  this.unnamed?.abort();
  const { signal } = this.unnamed = new AbortController();
  this.hold.removeAttribute('title');
  document.addEventListener('pointermove', event => {
   if (this.hold.contains(event.target) || (!event.movementX && !event.movementY)) return;
   this.unnamed.abort();
   this.unnamed = null;
   this.hold.title = this.hold.getAttribute('aria-label');
  }, { signal, passive: true });
 }

 pause(on, quietly = false) {
  this.el.classList.toggle('is-paused', on);
  const name = I18n.t(on ? 'voice.resume' : 'voice.pause');
  this.hold.setAttribute('aria-label', name);
  // In the field it comes up right under the pointer that pressed the microphone, and nobody has asked what it is.
  if (quietly) { this.unnamed?.abort(); this.unnamed = null; }
  if (this.inside && quietly) this.nameLater(); else if (!this.unnamed) this.hold.title = name;
  if (!quietly) this.dust.pause(on);
 }

 // How far the last line is below the view. By the layout and not by what can be scrolled: lines on their way up count
 // into that, and the scene took it for somebody scrolling back.
 below() { const { said, text } = this; return Math.max(0, text.offsetTop + text.offsetHeight - said.clientHeight) - said.scrollTop; }

 // The words fade into an edge while there are more of them past it. They are followed again by who comes down to the last
 // line, not by who has only begun to leave it: a wheel scrolls smoothly, and its first step is a small one.
 edges() {
  const left = this.below(), top = this.said.scrollTop;
  if (left < NEAR && top > this.stood || left + top <= 0) this.followed = true;
  this.stood = top;
  this.el.classList.toggle('has-up', top > 2);
  this.el.classList.toggle('has-down', left > 2);
 }

 // ---- The words: [text, tight (no space before it), how open it is (0 settled, 1 open, 2 the last)].
 show(list) {
  const { words, text, said: view } = this, still = reducedMotion(), first = Math.max(0, words.length - WATCHED), before = new Map();
  if (!still) for (const word of words.slice(first)) before.set(word, word.span.getBoundingClientRect());
  // The words that stay are found first: one put in or taken out in the middle leaves all those after it as they are.
  const { kept, head } = same(words, list);
  if (head < this.past) this.unfold();
  const fresh = [], next = list.map(([said, , soft], k) => {
   const breaks = said.startsWith('\n'), word = kept[k] || { span: document.createElement(breaks ? 'br' : 'span'), gap: document.createTextNode(''), space: '', breaks, key: ++this.count, said: '' };
   if (!kept[k] && !breaks) { word.span.className = 'voice-word'; fresh.push(word); }
   if (word.said !== said) { word.said = said; word.name = null; if (!breaks) word.span.textContent = said; }
   if (word.soft !== soft) word.span.dataset.soft = word.soft = soft;
   return word;
  }), stay = new Set(next.slice(head));
  for (const word of words.slice(head)) if (!stay.has(word)) { this.dust.lose(word.key); word.gap.remove(); word.span.remove(); before.delete(word); }
  let at = head > this.past ? next[head - 1].span.nextSibling : this.set ? this.set.nextSibling : this.ahead ? this.ahead.nextSibling : text.firstChild;
  for (let k = head; k < next.length; k++) {
   const word = next[k], space = k && !list[k][1] ? ' ' : '';
   if (word.space !== space) word.gap.data = word.space = space;
   if (at === word.gap) at = word.span.nextSibling;
   else at ? at.before(word.gap, word.span) : text.append(word.gap, word.span);
  }
  words.splice(0, words.length, ...next);
  this.el.classList.toggle('has-words', words.length > 0);
  if (this.followed) view.scrollTop += this.below();
  this.edges();
  if (still) { for (const word of fresh) word.span.classList.add('is-in'); return; }
  // The new words are where they will stand; the others come from where they were seen last. Whole lines go up together,
  // moved with the text as one; only the words that changed their place in the line go each its own way.
  this.lift?.cancel();
  for (const word of before.keys()) { word.glide?.cancel(); word.glide = null; }
  const scale = this.dust.scale || 1, moves = [...before].map(([word, was]) => { const is = word.span.getBoundingClientRect(); return [word, (was.left - is.left) / scale, (was.top - is.top) / scale]; });
  // So are the new ones, before anything is set in motion: in the middle of it many seemed out of sight, and came bare.
  const seen = view.getBoundingClientRect(), places = fresh.map(word => word.span.getBoundingClientRect());
  // The field grows for its words only after they have come, up to its highest (styles.css, .composer-input): what will be
  // seen in it then is in sight now.
  const from = this.inside ? Math.min(seen.top, seen.bottom - window.innerHeight * 0.4) : seen.top, sight = ({ top, bottom }) => bottom > from - 60 && top < seen.bottom + 60;
  let late = this.dust.skim(span => sight(span.getBoundingClientRect()), WAVE.least);
  const up = moves.find(([, dx]) => Math.abs(dx) < 0.5)?.[2] || 0;
  if (Math.abs(up) > 0.5) this.lift = text.animate([{ transform: `translateY(${up}px)` }, { transform: 'none' }], GLIDE);
  for (const [word, dx, dy] of moves) if (Math.abs(dx) > 0.5 || Math.abs(dy - up) > 0.5) word.glide = word.span.animate([{ transform: `translate(${dx}px, ${dy - up}px)` }, { transform: 'none' }], GLIDE);
  const apart = Math.max(WAVE.least, Math.min(WAVE.apart, WAVE.whole / fresh.length));
  for (const [k, word] of fresh.entries()) {
   // Far out of sight nobody would see it come.
   if (!sight(places[k])) { word.span.classList.add('is-in'); continue; }
   this.dust.later(word.key, word.span, late);
   late += apart;
  }
  this.fold();
 }

 // A talk of many minutes: whole lines long gone by are put in a block of their own, where they stand as they stood, and a
 // new word does not have all of them laid out again.
 fold() {
  const { words, text, past } = this;
  if (words.length - past < 2 * FOLD) return;
  let k = words.length - FOLD;
  while (k > past && (words[k].breaks || words[k - 1].breaks || words[k].span.offsetTop <= words[k - 1].span.offsetTop)) k--;
  const gone = words.slice(past, k);
  if (!gone.length || gone.some(word => word.soft)) return;
  const block = this.set = document.createElement('span');
  block.className = 'voice-past';
  // They were read out once already.
  block.setAttribute('aria-live', 'off');
  if (!past && this.ahead) block.append(this.ahead);
  for (const { gap, span } of gone) block.append(gap, span);
  text.insertBefore(block, words[k].gap);
  this.past = k;
 }

 // Of another width the lines break elsewhere, and a word may still change among them.
 unfold() {
  for (const block of this.text.querySelectorAll('.voice-past')) block.replaceWith(...block.childNodes);
  this.past = 0;
  this.set = null;
 }

 clear() {
  this.text.style.opacity = '';
  this.followed = true;
  this.lift?.cancel();
  this.lift = null;
  this.words = [];
  this.past = 0;
  this.set = null;
  this.ahead = this.behind = null;
  this.text.replaceChildren();
 }

 // What stands in the way, said where the ribbon was.
 say(what) {
  this.el.classList.toggle('has-note', !!what);
  if (!what) return;
  const way = (what === 'denied' || what === 'mute') && window.openghost.platform !== 'linux';
  this.note.innerHTML = `<span>${escapeHtml(I18n.t(`voice.${what}`))}</span>${way ? `<button type="button">${escapeHtml(I18n.t('voice.system'))}</button>` : ''}`;
 }

 // `kept`: the words are in the field; `where`: their places in it (ComposerText.where), and they fly down into them. Thrown
 // away, they fall to dust where they stand.
 close(kept, where = null) {
  const { el, composer, text, words } = this;
  if (el.hidden || el.classList.contains('is-leaving')) return;
  if (this.inside) { this.closeInside(kept); return; }
  // Where the words are is read first: read after the field is let in again, it had the whole page laid out twice.
  const view = this.said.getBoundingClientRect(), to = kept ? where?.words || [] : [], shown = new Map();
  for (const word of words.slice(-Math.max(ASH, FLOWN))) if (!word.breaks) { const box = word.span.getBoundingClientRect(); if (box.top > view.top - 6 && box.bottom < view.bottom + 6) shown.set(word, box); }
  el.classList.add('is-leaving');
  el.classList.remove('is-open', 'is-reading', 'is-paused');
  this.sized.disconnect();
  composer.inert = false;
  composer.classList.remove('is-hearing');
  composer.classList.add('is-gathering');
  this.dust.loseAll();
  if (to.length) {
   composer.classList.add('is-landing');
   this.dust.land({ ...where, to, from: to.map(one => { const word = words[one.at], box = shown.get(word); return box && { text: word.said, box }; }) });
  } else if (!kept) this.dust.crumble([...shown].slice(-ASH).map(([word, box]) => ({ text: word.said, box })));
  if (words.length) {
   if (kept && !to.length && !reducedMotion()) text.animate([{ opacity: 1 }, { opacity: 0 }], 220);
   text.style.opacity = '0';
  }
  this.dust.stop();
 }

 // The dust is in the button again.
 // In the field the words stand in their places already: the last of them come, and the field's own take over. Thrown away,
 // they fall to dust there.
 closeInside(kept) {
  const { el, composer, text, words } = this, view = this.said.getBoundingClientRect();
  const shown = kept ? [] : words.slice(-ASH).filter(word => !word.breaks && word.span.classList.contains('is-in')).map(word => ({ text: word.said, box: word.span.getBoundingClientRect() })).filter(({ box }) => box.top > view.top - 6 && box.bottom < view.bottom + 6);
  el.classList.add('is-leaving');
  el.classList.remove('is-open', 'is-reading', 'is-paused');
  this.leaveField();
  composer.classList.add('is-gathering');
  if (kept && words.length && !reducedMotion()) {
   composer.classList.add('is-landing');
   this.dust.hurry();
   const from = performance.now(), look = () => { if (this.dust.still || performance.now() - from > SETTLED) this.settled(); else this.looking = requestAnimationFrame(look); };
   // Typed into before that, it is shown at once.
   this.typed = new AbortController();
   composer.addEventListener('beforeinput', () => this.settled(), { capture: true, signal: this.typed.signal });
   this.looking = requestAnimationFrame(look);
  } else {
   this.dust.loseAll();
   if (shown.length) this.dust.crumble(shown);
   text.style.opacity = '0';
  }
  this.dust.stop();
 }

 settled() {
  cancelAnimationFrame(this.looking);
  this.typed?.abort();
  this.typed = null;
  if (!this.inside || !this.el.classList.contains('is-leaving')) return;
  this.text.style.opacity = '0';
  this.composer.classList.remove('is-landing');
 }

 landed() {
  this.composer.classList.remove('is-gathering');
  this.leaving = setTimeout(() => { if (!this.el.classList.contains('is-leaving')) return; this.settled(); this.sized.disconnect(); this.composer.classList.remove('is-landing'); this.el.hidden = true; this.el.classList.remove('is-leaving'); this.el.remove(); this.clear(); this.inside = null; }, this.inside ? 700 : 420);
 }

 destroy() {
  clearTimeout(this.leaving);
  cancelAnimationFrame(this.looking);
  this.typed?.abort();
  this.unnamed?.abort();
  this.asked?.disconnect();
  this.sized.disconnect();
  this.dust.quit();
  this.el.remove();
 }
}

window.VoiceScene = VoiceScene;
})();
