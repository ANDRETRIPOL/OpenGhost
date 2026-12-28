(() => {
'use strict';

const CHAR_DURATION = 0.22;
const RISE = 0.35;
const BLUR = 2;
const GHOST_DURATION = 240;
const GHOST_WAVE = 300;
const MAX_MANUAL_DELETE = 200;
const HOLD_HEIGHT = 150;
const LINK_IN = 420;
const LINK_BOX = { icon: 14, gap: 6, pad: 7, min: 3, size: '14px', weight: 500 };
const FIGURE = '\u2007';
const THIN = '\u202f';
const JOINER = '\u2060';
const QUOTE_MAX = 6000;
// The browser's own editing commands slow down with every line they put in, seconds for a few thousand lines,
// so text longer than this goes straight into the field's value.
const LONG_LINES = 50;
// Past this the decorated mirror costs more than the field itself (by 5,000 lines a keystroke takes twice the frames),
// so so long a text shows in the plain field; the mirror comes back a little below, so the edge doesn't flicker.
const PLAIN = { lines: 3000, chars: 200000, back: 0.8 };
const LINK_OUT = { duration: 260, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'forwards' };
const MANUAL_DELETE = /^delete(Content|Word|SoftLine|HardLine)(Backward|Forward)$/;
const TYPED_URL = /(?:^|\s)((?:https?:\/\/|www\.)\S+)$/i;
// A skill typed as /name, which becomes its chip at the space after it (skills.js).
const TYPED_SKILL = /(?:^|[\s(])(\/[a-z0-9][a-z0-9-]{0,63})$/;

const escapeHtml = text => text.replace(/[&<>]/g, c => c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;');
const escapeAttr = text => escapeHtml(text).replace(/"/g, '&quot;');
const easeOut = t => 1 - (1 - t) ** 3;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isHighSurrogate = code => code >= 0xd800 && code < 0xdc00;
const lineCount = text => { let n = 1; for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) n++; return n; };

class ComposerText {
 static revealDictation(element,text) {
  const prior=element.textContent;
  if(prior===text)return;
  if(reducedMotion()||!text){element.textContent=text;return;}
  const split=value=>typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value)].map(x=>x.segment):Array.from(value);
  const old=split(prior),next=split(text);let common=0;
  while(common<old.length&&common<next.length&&old[common]===next[common])common++;
  const fresh=next.slice(common);
  if(fresh.length>500){element.textContent=text;return;}
  const fragment=document.createDocumentFragment(),nodes=[];
  fragment.append(document.createTextNode(next.slice(0,common).join('')));
  for(const char of fresh){const span=document.createElement('span');span.className='composer-wave';span.textContent=char;fragment.append(span);nodes.push(span);}
  element.replaceChildren(fragment);
  const stagger=Math.min(12,300/Math.max(1,nodes.length));
  for(let i=0;i<nodes.length;i++){
   const node=nodes[i];
   const animation=node.animate([{opacity:0,top:RISE+'em',filter:'blur('+BLUR+'px)'},{opacity:1,top:'0em',filter:'blur(0px)'}],{duration:CHAR_DURATION*1000,delay:i*stagger,easing:'cubic-bezier(.333,1,.667,1)',fill:'both'});
   animation.finished.then(()=>{if(node.isConnected)node.replaceWith(document.createTextNode(node.textContent));}).catch(()=>{});
  }
 }
 constructor(input, mirror) {
  this.input = input;
  this.mirror = mirror;
  this.lines = mirror.querySelector('.composer-mirror-lines');
  this.ghosts = input.parentElement.querySelector('.composer-ghosts');
  this.value = input.value;
  this.paraStarts = [0];
  this.seg = null;
  this.wave = null;
  this.pending = null;
  this.viewHeight = input.clientHeight;
  this.holdTimer = 0;
  this.clearingTimer = 0;
  this.raf = 0;
  this.links = [];
  this.known = new Map();
  this.removed = [];
  this.incoming = null;
  this.ruler = null;
  this.caret = null;
  this.chips = 0;
  this.plain = false;
  this.placed = null;
  this.placing = false;
  this.tick = this.tick.bind(this);
  this.selection = () => this.onSelection();
  input.addEventListener('keydown', e => this.onKeyDown(e));
  input.addEventListener('beforeinput', e => this.onBeforeInput(e));
  input.addEventListener('input', () => this.onInput());
  input.addEventListener('scroll', () => this.onScroll());
  input.addEventListener('paste', e => this.onPaste(e));
  input.addEventListener('copy', e => this.onCopy(e, false));
  input.addEventListener('cut', e => this.onCopy(e, true));
  document.addEventListener('selectionchange', this.selection);
  new ResizeObserver(() => { this.viewHeight = input.clientHeight; }).observe(input);
  this.refresh();
 }

 refresh() {
  this.value = this.input.value;
  this.seg = null;
  this.placed = null;
  this.links = this.recall(0, this.value.length, []);
  this.index();
  if (!this.syncPlain() && !this.plain) this.renderAll(performance.now());
 }

 text(from = 0, to = this.value.length) {
  let out = '', at = from;
  for (const link of this.links) {
   if (link.to <= at || link.from >= to) continue;
   out += this.value.slice(at, link.from);
   if (link.kind === 'quote') {
    const body = link.url.trim();
    const lead = out && !out.endsWith('\n\n') ? (out.endsWith('\n') ? '\n' : '\n\n') : '';
    const next = this.value.slice(link.to, Math.max(link.to, to));
    const trail = next ? (next.startsWith('\n\n') ? '' : next.startsWith('\n') ? '\n' : '\n\n') : '';
    out += lead + body + trail;
   } else {
    out += link.url;
   }
   at = link.to;
  }
  return out + this.value.slice(at, Math.max(at, to));
 }

 onBeforeInput(e) {
  const input = this.input, start = input.selectionStart, end = input.selectionEnd, type = e.inputType;
  this.pending = { type, collapsed: start === end, start, end };
  if (start !== end || this.incoming) return;
  const link = /^delete(Content|Word)Backward$/.test(type) ? this.links.find(l => l.to === start)
   : /^delete(Content|Word)Forward$/.test(type) ? this.links.find(l => l.from === start) : null;
  if (link) {
   e.preventDefault();
   this.pending = null;
   this.removeLink(link);
   return;
  }
  if (type !== 'insertText' || e.data !== ' ' || this.plain) return;
  const skill = input.value.slice(0, start).match(TYPED_SKILL);
  if (skill && window.Skills?.find(skill[1].slice(1), Skills.folder) && !this.links.some(link => link.to > start - skill[1].length && link.from < start)) {
   e.preventDefault();
   this.pending = null;
   this.insertLinks(`${skill[1]} `, start - skill[1].length, start);
   return;
  }
  const m = input.value.slice(0, start).match(TYPED_URL);
  if (!m || !LinkChip.find(m[1]).length) return;
  e.preventDefault();
  this.pending = null;
  this.insertLinks(`${m[1]} `, start - m[1].length, start);
 }

 // A long text the attachments did not take as a card goes straight in; a short one with links gets its chips.
 onPaste(e) {
  const text = e.clipboardData?.getData('text/plain');
  if (!text || e.defaultPrevented) return;
  const clean = text.replace(/\r\n?/g, '\n'), long = lineCount(clean) > LONG_LINES;
  if (!long && (this.plain || !LinkChip.find(clean).length)) return;
  e.preventDefault();
  if (long) this.place(clean);
  else this.insertLinks(clean, this.input.selectionStart, this.input.selectionEnd);
 }

 // Ctrl+Z right after text went straight in takes it out again, as the browser's own undo would have, and hands back what it replaced.
 onKeyDown(e) {
  const placed = this.placed;
  if (!placed || e.code !== 'KeyZ' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  this.placed = null;
  if (this.value !== placed.value) return;
  e.preventDefault();
  this.apply(placed.before, placed.from, placed.to);
  this.input.setSelectionRange(placed.from + placed.before.length, placed.from + placed.before.length);
  placed.undo?.();
 }

 measure(text, weight, size) {
  const style = getComputedStyle(this.input);
  this.ruler ||= document.createElement('canvas').getContext('2d');
  this.ruler.font = `${style.fontStyle} ${weight || style.fontWeight} ${size || style.fontSize} ${style.fontFamily}`;
  return this.ruler.measureText(text).width;
 }

 destroy() {
  document.removeEventListener('selectionchange', this.selection);
  cancelAnimationFrame(this.raf);
 }

 // Chips as wide as each other would share a piece, and undo or paste could then hand one chip another's address
 // (every quote has the same label; two links to one site often do), so a run of zero-width joiners unique to each chip keeps it distinct.
 token(url, label = LinkChip.label(url), kind = 'link') {
  const wide = this.measure(FIGURE), thin = this.measure(THIN) || wide;
  const body = LINK_BOX.icon + LINK_BOX.gap + this.measure(label, LINK_BOX.weight, LINK_BOX.size), want = body + LINK_BOX.pad * 2;
  const wides = Math.max(LINK_BOX.min, Math.floor(want / wide)), thins = Math.max(0, Math.ceil((want - wides * wide) / thin));
  const tag = JOINER.repeat(++this.chips);
  return { piece: FIGURE.repeat(wides) + THIN.repeat(thins) + tag, url: kind === 'link' ? LinkChip.href(url) : url, label, kind, pad: (wides * wide + thins * thin - body) / 2 };
 }

 quoteLabel(quote) {
  const flat = String(quote || '').replace(/\s+/g, ' ').trim().replace(/^#+\s+/, '');
  if (!flat) return I18n.t('quote.chip');
  const width = this.input.clientWidth || this.input.parentElement?.clientWidth || 440;
  const maxChip = Math.min(460, Math.max(170, Math.floor(width - 36)));
  const maxText = Math.max(60, maxChip - LINK_BOX.icon - LINK_BOX.gap - LINK_BOX.pad * 2);
  if (this.measure(flat, LINK_BOX.weight, LINK_BOX.size) <= maxText) return flat;
  let lo = 1, hi = Math.min(flat.length, 140);
  while (lo < hi) {
   const mid = (lo + hi + 1) >> 1;
   if (this.measure(`${flat.slice(0, mid).trimEnd()}…`, LINK_BOX.weight, LINK_BOX.size) <= maxText) lo = mid;
   else hi = mid - 1;
  }
  let cut = flat.slice(0, lo).trimEnd();
  const space = cut.lastIndexOf(' ');
  if (space > Math.floor(cut.length * 0.6)) cut = cut.slice(0, space).trimEnd();
  return cut ? `${cut}…` : I18n.t('quote.chip');
 }

 insertQuote(text) {
  const quote = text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, QUOTE_MAX);
  if (!quote) return;
  const markdown = quote.split('\n').map(line => `> ${line}`.trimEnd()).join('\n');
  const input = this.input;
  input.focus({ preventScroll: true });
  // The plain field has no chips to show, so there the quote goes in as the Markdown it stands for.
  if (this.plain) {
   const end = input.value.length;
   const lead = this.value.trim() ? (this.value.endsWith('\n\n') ? '' : this.value.endsWith('\n') ? '\n' : '\n\n') : '';
   input.setSelectionRange(end, end);
   this.place(`${lead}${markdown}\n\n`);
   return;
  }
  const token = this.token(markdown, this.quoteLabel(quote), 'quote');
  this.known.set(token.piece, token);
  const end = this.value.length;
  // Stack consecutive quotes one per line; after written text, leave a blank line before the next quote block.
  const afterQuote = this.links.find(link => link.kind === 'quote' && /^[ \t]*\n?$/.test(this.value.slice(link.to)));
  let lead = '';
  if (end > 0 && this.value.trim()) {
   if (afterQuote) lead = this.value.slice(afterQuote.to).includes('\n') ? '' : '\n';
   else if (this.value.endsWith('\n\n')) lead = '';
   else if (this.value.endsWith('\n')) lead = '\n';
   else lead = '\n\n';
  }
  input.setSelectionRange(end, end);
  this.incoming = [{ ...token, offset: lead.length }];
  this.insertText(`${lead}${token.piece}\n`);
  this.incoming = null;
  input.setSelectionRange(input.value.length, input.value.length);
 }

 // Splits interleaved Markdown blockquotes out of body text (ignoring fenced code) so restore keeps every quote chip in place.
 parseRestored(text, quotes = []) {
  const parts = [];
  for (const quote of quotes) {
   const clean = String(quote || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
   if (clean) parts.push({ kind: 'quote', text: clean });
  }
  const body = String(text || '').replace(/\r\n?/g, '\n');
  if (!body) return parts;
  let buf = [], fence = '', kind = '';
  const flush = () => {
   if (!buf.length) return;
   const joined = kind === 'quote'
    ? buf.map(line => line.replace(/^> ?/, '')).join('\n').trim()
    : buf.join('\n').replace(/^\n+|\n+$/g, '');
   if (joined) parts.push({ kind, text: joined });
   buf = [];
   kind = '';
  };
  for (const line of body.split('\n')) {
   const f = line.match(/^\s*(`{3,}|~{3,})/);
   if (f) {
    if (kind === 'quote') flush();
    if (!fence) fence = f[1][0];
    else if (f[1][0] === fence) fence = '';
    kind = 'text';
    buf.push(line);
    continue;
   }
   const isQuote = !fence && /^>/.test(line);
   if (isQuote) {
    if (kind && kind !== 'quote') flush();
    kind = 'quote';
    buf.push(line);
   } else {
    if (kind === 'quote') flush();
    kind = 'text';
    buf.push(line);
   }
  }
  flush();
  return parts;
 }

 // A message taken back to be rewritten goes in as it was written, its quotes and links as chips again, ahead of whatever
 // the field holds by now, and the caret stands at the end of it.
 restore(text, quotes = []) {
  const input = this.input;
  input.focus({ preventScroll: true });
  const whole = [...quotes.map(quote => quote.split('\n').map(line => `> ${line}`.trimEnd()).join('\n')), text].filter(Boolean).join('\n\n');
  if (!whole) return;
  if (this.plain || this.tooLong(this.value.length + whole.length, this.paraStarts.length + lineCount(whole) - 1)) {
   // The plain field has no chips, so there a quote goes in as the Markdown it stands for.
   input.setSelectionRange(0, 0);
   this.place(this.value.trim() ? `${whole}\n\n` : whole);
   return;
  }
  const parts = this.parseRestored(text, quotes);
  if (!parts.length) return;
  const tokens = [];
  let out = '', prev = '';
  for (const part of parts) {
   if (out) out += prev === 'text' && part.kind === 'quote' ? '\n\n' : '\n';
   if (part.kind === 'quote') {
    const markdown = part.text.split('\n').map(line => `> ${line}`.trimEnd()).join('\n');
    const token = this.token(markdown, this.quoteLabel(part.text), 'quote');
    this.known.set(token.piece, token);
    tokens.push({ ...token, offset: out.length });
    out += token.piece;
   } else {
    const chunk = this.chipped(part.text);
    for (const t of chunk.tokens) tokens.push({ ...t, offset: out.length + t.offset });
    out += chunk.out;
   }
   prev = part.kind;
  }
  const hasExisting = !!this.value.trim();
  const suffix = hasExisting ? '\n\n' : prev === 'quote' ? '\n' : '';
  const caret = hasExisting ? out.length : out.length + suffix.length;
  input.setSelectionRange(0, 0);
  this.incoming = tokens;
  if (lineCount(out) > LONG_LINES) this.apply(out + suffix, 0, 0);
  else this.insertText(out + suffix);
  this.incoming = null;
  input.setSelectionRange(caret, caret);
 }

 // A skill picked from the list over the field or from the search: its chip goes where `from`…`to` was (the /name
 // typed so far), or where the caret is, with a space after it.
 insertSkill(name, from = this.input.selectionStart, to = this.input.selectionEnd) {
  const input = this.input;
  input.focus({ preventScroll: true });
  if (this.plain) {
   input.setSelectionRange(from, to);
   this.place(`/${name} `);
   return;
  }
  const before = from > 0 && !/\s/.test(this.value[from - 1]) ? ' ' : '';
  this.insertLinks(`${before}/${name} `, from, to);
 }

 // The text with every link and every skill named in it swapped for a chip's piece, and the chips with where they sit in it.
 chipped(text) {
  const tokens = [];
  let out = '', last = 0;
  const skills = window.Skills ? Skills.spans(text, Skills.folder).map(span => ({ index: span.index, url: `/${span.name}`, skill: span.name })) : [];
  const found = [...LinkChip.find(text), ...skills].sort((a, b) => a.index - b.index);
  for (const { index, url, skill } of found) {
   if (index < last) continue;
   out += text.slice(last, index);
   const token = skill ? this.token(url, skill, 'skill') : this.token(url);
   tokens.push({ ...token, offset: out.length });
   this.known.set(token.piece, token);
   out += token.piece;
   last = index + url.length;
  }
  return { out: out + text.slice(last), tokens, ends: tokens.length > 0 && last === text.length };
 }

 insertLinks(text, from, to) {
  const { out, tokens, ends } = this.chipped(text);
  this.input.setSelectionRange(from, to);
  this.incoming = tokens;
  this.insertText(ends && to === this.input.value.length ? `${out} ` : out);
  this.incoming = null;
 }

 // Long text goes straight into the field's value, where the caret is, instead of through the browser's editing commands,
 // which slow down with every line. Links become chips as when pasted, unless the text is long enough for the plain field.
 // The browser's undo does not see this edit, so Ctrl+Z right after takes it out and runs `undo`.
 place(text, undo = null) {
  const input = this.input, from = input.selectionStart, to = input.selectionEnd, before = this.value.slice(from, to);
  const plain = this.plain || this.tooLong(this.value.length - before.length + text.length, this.paraStarts.length + lineCount(text) - 1);
  const { out, tokens } = plain ? { out: text, tokens: [] } : this.chipped(text);
  // Turning plain spells out the chips before the caret, which moves the new text along by what they grew.
  const shift = plain && !this.plain ? this.links.filter(link => link.to <= from).reduce((sum, link) => sum + link.url.length - (link.to - link.from), 0) : 0;
  this.incoming = tokens;
  this.apply(out, from, to);
  this.incoming = null;
  this.placed = { from: from + shift, to: from + shift + out.length, before, value: this.value, undo };
 }

 // A hidden or inert pane cannot take focus. Never send its edit into the other pane's active field.
 insertText(text) {
  if (document.activeElement === this.input) document.execCommand('insertText', false, text);
  else this.apply(text, this.input.selectionStart, this.input.selectionEnd);
 }

 // Puts `text` in place of from…to and lets the field catch up as with any edit, knowing exactly what changed.
 apply(text, from, to, { dictated = false } = {}) {
  const input = this.input;
  this.pending = { type: text ? 'insertText' : 'deleteContent', collapsed: false, start: from, end: to, dictated };
  this.placing = true;
  input.setRangeText(text, from, to, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  this.placing = false;
 }

 removeLink(link) {
  this.holdHeight();
  this.ghostLink(link);
  const field = this.input.parentElement;
  field.classList.add('is-clearing');
  clearTimeout(this.clearingTimer);
  this.clearingTimer = setTimeout(() => field.classList.remove('is-clearing'), LINK_OUT.duration);
  this.input.setSelectionRange(link.from, link.to);
  document.execCommand('delete');
 }

 ghostLink(link) {
  const span = this.lines.querySelector(`.composer-link[data-from="${link.from}"]`);
  if (!span || reducedMotion()) return;
  const box = this.ghosts.getBoundingClientRect(), rect = span.getBoundingClientRect(), ghost = span.cloneNode(true);
  ghost.classList.remove('is-new');
  ghost.classList.add('composer-link-ghost');
  ghost.style.animationDelay = '';
  ghost.style.left = `${rect.left - box.left}px`;
  ghost.style.top = `${rect.top - box.top}px`;
  this.ghosts.append(ghost);
  ghost.animate([{ opacity: 1, transform: 'none', filter: 'blur(0px)' }, { opacity: 0, transform: 'scale(0.8)', filter: 'blur(2px)' }], LINK_OUT)
   .finished.then(() => ghost.remove());
 }

 onCopy(e, cut) {
  const { selectionStart: from, selectionEnd: to } = this.input;
  if (from === to || !this.links.some(link => link.from < to && link.to > from)) return;
  e.preventDefault();
  e.clipboardData.setData('text/plain', this.text(from, to));
  if (cut) document.execCommand('delete');
 }

 onSelection() {
  const input = this.input;
  if (document.activeElement !== input) return;
  const prev = this.caret, s = input.selectionStart, t = input.selectionEnd, dir = input.selectionDirection;
  this.caret = { s, t };
  const inside = p => this.links.find(link => p > link.from && p < link.to);
  let ns = s, nt = t;
  if (s === t) {
   const link = inside(s);
   if (link) {
    const was = prev && prev.s === prev.t ? prev.s : -1;
    ns = nt = was === link.from ? link.to : was === link.to ? link.from : s - link.from < link.to - s ? link.from : link.to;
   }
  } else {
   const a = inside(s), b = inside(t);
   if (a) ns = dir === 'backward' && prev && s > prev.s ? a.to : a.from;
   if (b) nt = dir !== 'backward' && prev && t < prev.t ? b.from : b.to;
  }
  if (ns === s && nt === t) return;
  input.setSelectionRange(ns, nt, dir);
  this.caret = { s: ns, t: nt };
 }

 editRange(pending, old, next) {
  if (!pending) return null;
  const deleting = pending.type.startsWith('delete') && pending.collapsed;
  const removed = deleting ? old.length - next.length : pending.end - pending.start;
  const at = deleting && pending.type.endsWith('Backward') ? pending.start - removed : pending.start;
  const inserted = next.length - old.length + removed;
  if (at < 0 || removed < 0 || inserted < 0) return null;
  if (old.slice(0, at) !== next.slice(0, at) || old.slice(at + removed) !== next.slice(at + inserted)) return null;
  return { at, removed, inserted };
 }

 shiftLinks({ at, removed, inserted }, now) {
  const delta = inserted - removed, links = [];
  for (const link of this.links) {
   if (link.to <= at) links.push(link);
   else if (link.from >= at + removed) links.push({ ...link, from: link.from + delta, to: link.to + delta });
   else this.removed.push(link);
  }
  this.removed.splice(0, this.removed.length - 50);
  if (this.incoming) for (const t of this.incoming) links.push({ ...t, from: at + t.offset, to: at + t.offset + t.piece.length, born: now });
  else if (inserted > 2) links.push(...this.recall(at, at + inserted, links));
  this.links = links.sort((a, b) => a.from - b.from);
 }

 recall(from, to, links) {
  const found = [], text = this.value.slice(from, to);
  const pieces = [...new Set([...this.removed.map(link => link.piece), ...this.known.keys()])].sort((a, b) => b.length - a.length);
  for (const piece of pieces) {
   for (let k = text.indexOf(piece); k >= 0; k = text.indexOf(piece, k + piece.length)) {
    const a = from + k, b = a + piece.length;
    if ([...links, ...found].some(link => link.from < b && link.to > a)) continue;
    const back = this.removed.findLastIndex(link => link.piece === piece);
    const source = back >= 0 ? this.removed.splice(back, 1)[0] : this.known.get(piece);
    found.push({ ...source, from: a, to: b, born: 0 });
   }
  }
  return found;
 }

 onScroll() {
  this.mirror.scrollTop = this.input.scrollTop;
 }

 onInput() {
  const pending = this.pending;
  this.pending = null;
  if (!this.placing) this.placed = null;
  const now = performance.now(), old = this.value, next = this.input.value;
  if (old === next) return;
  const min = Math.min(old.length, next.length);
  let at = 0;
  while (at < min && old.charCodeAt(at) === next.charCodeAt(at)) at++;
  let tail = 0;
  while (tail < min - at && old.charCodeAt(old.length - 1 - tail) === next.charCodeAt(next.length - 1 - tail)) tail++;
  const removed = old.length - at - tail, inserted = next.length - at - tail;
  const animate = pending !== null && !reducedMotion() && !this.plain;
  const dictated = animate && pending.dictated && inserted > 0 && inserted <= 2000; const typed = animate && pending.type === 'insertText' && inserted > 0 && (inserted <= 2 || dictated);
  const erased = animate && !inserted && pending.collapsed && MANUAL_DELETE.test(pending.type) && removed <= MAX_MANUAL_DELETE;
  if (erased) {
   this.holdHeight();
   this.spawnGhosts(old, at, at + removed);
  }
  const first = this.paraAt(at), oldLast = this.paraAt(at + removed);
  this.value = next;
  this.shiftLinks(this.editRange(pending, old, next) || { at, removed, inserted }, now);
  const full = this.applyEdit(at, removed, inserted, now, typed, dictated ? Math.min(12, 300 / inserted) / 1000 : 0);
  this.index();
  if (this.syncPlain() || this.plain) return;
  if (full) this.renderAll(now);
  else this.replaceParagraphs(first, oldLast, this.paraAt(at + inserted), now);
  this.wake();
 }

 tooLong(chars, lines) {
  const k = this.plain ? PLAIN.back : 1;
  return chars > PLAIN.chars * k || lines > PLAIN.lines * k;
 }

 // A text past the budget shows in the plain field: the mirror empties, the field shows its own letters, and links there
 // read as their addresses. The mirror comes back once the text is short again. Answers whether the field changed over.
 syncPlain() {
  const plain = this.tooLong(this.value.length, this.paraStarts.length);
  if (plain === this.plain) return false;
  this.plain = plain;
  this.input.parentElement.classList.toggle('is-plain', plain);
  if (plain) {
   this.seg = null;
   this.wave = null;
   this.flatten();
   this.lines.replaceChildren();
  } else this.renderAll(performance.now());
  return true;
 }

 flatten() {
  if (!this.links.length) return;
  for (const link of [...this.links].reverse()) this.input.setRangeText(link.url, link.from, link.to, 'preserve');
  this.links = [];
  this.value = this.input.value;
  this.index();
 }

 applyEdit(at, removed, inserted, now, typed, stagger = 0) {
  const seg = this.seg;
  if (seg) {
   const end = seg.from + seg.starts.length;
   if (typed && !removed && at === end) { this.extend(inserted, now, stagger); return false; }
   if (!inserted && at >= end) return false;
   if (!inserted && at >= seg.from && at + removed === end) {
    seg.starts.length -= removed;
    if (!seg.starts.length) this.seg = null;
    return false;
   }
   if (!inserted && at + removed <= seg.from) {
    seg.from -= removed;
    if (this.wave) { this.wave.a -= removed; this.wave.b -= removed; this.wave.end -= removed; }
    return false;
   }
   this.seg = null;
   if (!typed) return true;
  }
  if (typed) {
   this.seg = { from: at, starts: [] };
   this.extend(inserted, now, stagger);
  }
  return !!seg;
 }

 extend(count, now, stagger = 0) {
  const seg = this.seg;
  const t0 = Math.max(now / 1000, seg.starts.length ? seg.starts[seg.starts.length - 1] : 0);
  for (let i = 0; i < count; i++) seg.starts.push(t0 + i * stagger);
 }

 index() {
  const starts = [0];
  for (let i = this.value.indexOf('\n'); i !== -1; i = this.value.indexOf('\n', i + 1)) starts.push(i + 1);
  this.paraStarts = starts;
 }

 paraEnd(i) {
  return i + 1 < this.paraStarts.length ? this.paraStarts[i + 1] - 1 : this.value.length;
 }

 paraAt(index) {
  const starts = this.paraStarts;
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= index) lo = mid; else hi = mid - 1; }
  return lo;
 }

 currentWave(now) {
  const seg = this.seg;
  if (!seg) return null;
  const t = now / 1000, s = seg.starts, n = s.length;
  let lo = 0, hi = n;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (t - s[mid] >= CHAR_DURATION) lo = mid + 1; else hi = mid; }
  if (lo >= n) { this.seg = null; return null; }
  const a = lo;
  hi = n;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (s[mid] <= t) lo = mid + 1; else hi = mid; }
  return { a: seg.from + a, b: seg.from + lo, end: seg.from + n, t };
 }

 paragraphHtml(i, w) {
  const start = this.paraStarts[i], end = this.paraEnd(i);
  if (start === end) return '<div>\u200b</div>';
  let html = '', at = start;
  for (const link of this.links) {
   if (link.from < start || link.to > end) continue;
   html += this.rangeHtml(at, link.from, w) + this.linkHtml(link, w);
   at = link.to;
  }
  return `<div>${html}${this.rangeHtml(at, end, w)}</div>`;
 }

 linkHtml(link, w) {
  const age = performance.now() - link.born, fresh = link.born && age < LINK_IN && !reducedMotion();
  const style = `--pad:${link.pad.toFixed(2)}px${fresh ? `;animation-delay:${-Math.round(age)}ms` : ''}`;
  const icon = link.kind === 'quote' ? `<span class="composer-quote-icon">${Glyphs.quote}</span>` : link.kind === 'skill' ? `<span class="composer-quote-icon composer-skill-icon">${Glyphs.skill}</span>` : `<span class="link-chip-icon" data-host="${escapeAttr(LinkChip.host(link.url))}"></span>`;
  return `<span class="composer-link${link.kind === 'quote' ? ' is-quote' : link.kind === 'skill' ? ' is-skill' : ''}${fresh ? ' is-new' : ''}" data-from="${link.from}" data-label="${escapeAttr(link.label)}" style="${style}">`
   + `${icon}${this.rangeHtml(link.from, link.to, w)}</span>`;
 }

 rangeHtml(start, end, w) {
  if (start >= end) return '';
  if (!w || w.end <= start || w.a >= end) return escapeHtml(this.value.slice(start, end));
  let html = '';
  const plain = (x, y) => { if (x < y) html += escapeHtml(this.value.slice(x, y)); };
  plain(start, Math.min(end, w.a));
  for (let i2 = Math.max(start, w.a), stop = Math.min(end, w.b); i2 < stop; i2++) {
   const width = isHighSurrogate(this.value.charCodeAt(i2)) && i2 + 1 < end ? 2 : 1;
   const p = easeOut(Math.min(1, Math.max(0, (w.t - this.seg.starts[i2 - this.seg.from]) / CHAR_DURATION)));
   html += `<span class="composer-wave" style="opacity:${p.toFixed(3)};top:${((1 - p) * RISE).toFixed(3)}em;filter:blur(${((1 - p) * BLUR).toFixed(2)}px)">${escapeHtml(this.value.slice(i2, i2 + width))}</span>`;
   i2 += width - 1;
  }
  const ha = Math.max(start, w.b), hb = Math.min(end, w.end);
  if (ha < hb) html += `<span class="composer-hidden">${escapeHtml(this.value.slice(ha, hb))}</span>`;
  plain(Math.max(start, w.end), end);
  return html;
 }

 renderAll(now) {
  const w = this.currentWave(now);
  let html = '';
  for (let i = 0; i < this.paraStarts.length; i++) html += this.paragraphHtml(i, w);
  this.lines.innerHTML = html;
  this.wave = w;
  this.mirror.scrollTop = this.input.scrollTop;
 }

 replaceParagraphs(first, oldLast, newLast, now) {
  const w = this.currentWave(now), kids = this.lines.children;
  let html = '';
  for (let i = first; i <= newLast; i++) html += this.paragraphHtml(i, w);
  const template = document.createElement('template');
  template.innerHTML = html;
  const ref = kids[oldLast + 1] || null;
  for (let i = Math.min(oldLast, kids.length - 1); i >= first; i--) kids[i].remove();
  this.lines.insertBefore(template.content, ref);
  this.wave = w;
  this.mirror.scrollTop = this.input.scrollTop;
 }

 renderFrame(now) {
  const prev = this.wave, w = this.currentWave(now);
  this.wave = w;
  const from = Math.min(prev ? prev.a : Infinity, w ? w.a : Infinity);
  const to = Math.max(prev ? prev.end : -Infinity, w ? w.end : -Infinity);
  if (from > to) return;
  const first = this.paraAt(from), last = this.paraAt(Math.min(this.value.length, to));
  for (let i = first; i <= last; i++) {
   const el = this.lines.children[i];
   if (el) el.outerHTML = this.paragraphHtml(i, w);
  }
 }

 charNode(index) {
  const i = this.paraAt(index), el = this.lines.children[i];
  if (!el || index >= this.paraEnd(i)) return null;
  let local = index - this.paraStarts[i];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
   if (local < node.length) return { node, offset: local };
   local -= node.length;
  }
  return null;
 }

 // While erased letters fly off, the field keeps the height it had; then it lets go down to its floor, the height a
 // prediction in the empty field asks for (predictions.js), not past it: let go to nothing, the field fell to one line
 // under a prediction of three and jumped back up, a jerk each time the words were wiped out.
 holdHeight() {
  const input = this.input, floor = () => parseFloat(input.dataset.floor) || 0;
  clearTimeout(this.holdTimer);
  if (input.clientHeight < this.viewHeight) input.style.minHeight = `${Math.max(this.viewHeight, floor())}px`;
  this.holdTimer = setTimeout(() => { input.style.minHeight = floor() ? `${floor()}px` : ''; }, HOLD_HEIGHT);
 }

 firstVisibleIndex(viewTop) {
  const kids = this.lines.children;
  let lo = 0, hi = kids.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1, el = kids[mid]; if (el.offsetTop + el.offsetHeight <= viewTop) lo = mid + 1; else hi = mid; }
  return this.paraStarts[lo] || 0;
 }

 spawnGhosts(old, from, to) {
  const box = this.ghosts.getBoundingClientRect();
  const range = document.createRange(), ghosts = [];
  for (let i = Math.max(from, this.firstVisibleIndex(this.mirror.scrollTop)); i < to; i++) {
   const ch = old[i];
   if (ch === '\n' || ch === ' ' || ch === '\t') continue;
   if (this.wave && i >= this.wave.b && i < this.wave.end) continue;
   const pos = this.charNode(i);
   if (!pos) continue;
   const width = isHighSurrogate(old.charCodeAt(i)) ? 2 : 1;
   range.setStart(pos.node, pos.offset);
   range.setEnd(pos.node, Math.min(pos.node.length, pos.offset + width));
   const r = range.getBoundingClientRect(), top = r.top - box.top;
   if (top > this.viewHeight) break;
   if (top + r.height >= 0 && r.width) ghosts.push({ text: old.slice(i, i + width), left: r.left - box.left, top });
   i += width - 1;
  }
  if (!ghosts.length) return;
  const n = ghosts.length, stagger = n > 1 ? Math.min(12, GHOST_WAVE / n) : 0;
  const batch = document.createElement('div');
  batch.innerHTML = ghosts.map((g, k) => `<span class="composer-ghost" style="left:${g.left}px;top:${g.top}px;animation-delay:${Math.round((n - 1 - k) * stagger)}ms">${escapeHtml(g.text)}</span>`).join('');
  this.ghosts.appendChild(batch);
  const field = this.input.parentElement, total = GHOST_DURATION + n * stagger;
  field.classList.add('is-clearing');
  clearTimeout(this.clearingTimer);
  this.clearingTimer = setTimeout(() => field.classList.remove('is-clearing'), total);
  setTimeout(() => batch.remove(), total + 100);
 }

 wake() {
  if (this.raf || !this.seg) return;
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  this.raf = 0;
  if (this.seg || this.wave) this.renderFrame(now);
  if (this.seg) this.raf = requestAnimationFrame(this.tick);
 }
}

window.ComposerText = ComposerText;
})();
