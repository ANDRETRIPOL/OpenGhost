(() => {
'use strict';

// The work behind a reply. While the agent works on an answer, its words and the user's messages sent meanwhile stand
// in the chat as they come; when the answer stands, all that work is folded under one small button above it and opens
// again by a press (chat.js). This file holds what tells the answer from the work.

// Where the answer of a finished turn begins in its words: the last step that asked for nothing more (no tool calls)
// is the answer, and the text before it in the same reply was said while the agent worked. -1 when the reply does not
// end with such a step (stopped, failed, or the model asked for a tool last).
function answerStart(entry) {
 const steps = entry?.steps || [], last = steps[steps.length - 1];
 const text = typeof entry?.content === 'string' ? entry.content.trimEnd() : '';
 if (!last || last.role !== 'assistant' || last.tool_calls?.length) return -1;
 const answer = String(last.content || '').trim();
 if (!answer || !text.endsWith(answer)) return -1;
 return text.length - answer.length;
}

// The reply split into the work said on the way and the answer, for an entry whose turn was folded (entry.finalAt).
// The answer is looked for at the end of the text again: a widget's state kept in its fence can change the length of
// the text after the turn, while the saved place still points at the answer.
function split(entry) {
 if (typeof entry?.finalAt !== 'number') return null;
 const text = typeof entry.content === 'string' ? entry.content : '';
 if (!text.trim()) return null;
 const found = answerStart(entry), at = found >= 0 ? found : entry.finalAt;
 if (!Number.isInteger(at) || at < 0 || at >= text.length) return null;
 return { work: text.slice(0, at).trimEnd(), answer: text.slice(at).trim(), at };
}

// Folds the work away before the reader's eyes: it fades and closes up under the button, while the answer (`keep`) stays
// where it stands. `els` are already marked as hidden (is-work-hidden); what is in sight of them is shown until it has
// closed. What is out of sight goes at once, so that no more moves than can be seen. Gives a function that ends it.
// First it fades, then the room it leaves closes, slowly at both ends: closed at full speed from the first frame, it read as
// a jerk.
const CLOSE = { base: 560, perPixel: 0.4, max: 860, wait: 140, fade: 300, easing: 'cubic-bezier(0.5, 0, 0.18, 1)' };
function away(els, { thread, keep, button = null } = {}) {
 if (!thread?.isConnected || !keep?.isConnected || document.hidden || !els.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
 const place = () => keep.getBoundingClientRect().top;
 for (const el of els) el.classList.add('is-folding');
 const stood = place() - (button ? button.offsetHeight + gapOf(button) : 0), field = thread.getBoundingClientRect(), shown = [];
 for (const el of els) {
  const box = el.getBoundingClientRect(), over = Math.max(0, field.top - box.top), under = Math.max(0, box.bottom - field.bottom), tall = box.height - over - under;
  if (tall <= 0) el.classList.remove('is-folding'); else shown.push({ el, over, tall, gap: gapOf(el) });
 }
 const gone = shown.reduce((sum, one) => sum + one.tall, 0);
 if (!shown.length) return null;
 for (const { el, over, tall } of shown) {
  Object.assign(el.style, { height: `${tall}px`, minHeight: '0', overflow: 'hidden' });
  // Of an element that begins above what is seen, the part in sight stays the same.
  if (over) el.scrollTop = over;
 }
 const how = { duration: Math.min(CLOSE.max, CLOSE.base + gone * CLOSE.perPixel), delay: CLOSE.wait, easing: CLOSE.easing, fill: 'both' };
 const motions = shown.flatMap(({ el, tall, gap }) => [
  el.animate([{ height: `${tall}px`, marginTop: '0px' }, { height: '0px', marginTop: `${-gap}px`, paddingTop: '0px', paddingBottom: '0px' }], how),
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE.fade, easing: 'ease-in-out', fill: 'both' }),
 ]);
 if (button) motions.push(button.animate([{ height: '0px', marginBottom: `${-gapOf(button)}px`, opacity: 0 }, { opacity: 0, offset: 0.3 }, { height: `${button.offsetHeight}px`, marginBottom: '0px', opacity: 1 }], how));
 for (const motion of motions) motion.pause();
 thread.scrollTop += place() - stood;
 window.ThreadWindow?.rest(thread);
 let over = false;
 const end = () => {
  if (over) return;
  over = true;
  clearTimeout(late);
  for (const { el } of shown) { el.classList.remove('is-folding'); for (const name of ['height', 'min-height', 'overflow']) el.style.removeProperty(name); }
  for (const motion of motions) motion.cancel();
  window.ThreadWindow?.rest(thread);
 };
 // A window put away in the meantime draws no frames, and the motion would not end by itself.
 const late = setTimeout(end, how.delay + how.duration + 600);
 // The end of a turn is the busiest moment there is. The motion begins once the page has drawn two frames after it, or
 // its first part would be gone before anything is seen.
 requestAnimationFrame(() => requestAnimationFrame(() => { if (!over) for (const motion of motions) motion.play(); }));
 Promise.all(motions.map(motion => motion.finished)).then(end, () => {});
 return end;
}
// The room the chat leaves between an element and its neighbour.
const gapOf = el => el.parentElement?.classList.contains('thread-list') ? parseFloat(getComputedStyle(el.parentElement).rowGap) || 0 : 0;

window.WorkFold = { answerStart, split, away };
})();
