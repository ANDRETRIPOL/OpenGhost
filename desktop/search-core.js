'use strict';

// The search in the chats, the part that only counts (desktop/search-worker.js reads the chats and runs the model).
//
// Two ways of finding are laid over each other. By words: BM25 over stems, with the word being typed taken as a
// beginning and a misspelt one mended; it answers in a millisecond or two, and nothing beats it for names, numbers and
// errors. By meaning: each passage is a point (384 whole numbers from -127 to 127), and the nearest to the question are
// the closest in sense, whatever their words or language. A passage found both ways comes first.

const DIM = 384;
const BM = { k: 1.2, b: 0.6 };
// How long a passage is, in letters: about what the model reads as one thought.
const PASSAGE = { want: 700, most: 950, least: 12, code: 4000 };
// Of one long answer the model reads this many passages: what it is about is said by then, and all of it is found by words.
const DEEP = 6;
// A word as it was typed is worth more than another form of it: «склад» before «складываю». Kept beside its stem, marked.
const FORM = '=', KIN = 0.72;
const FUZZY = { least: 4, two: 8, most: 12, weight: 0.55 };
const PREFIX = { least: 2, most: 60, weight: 0.8 };
// A distance says little by itself: this model finds any two texts 0.6 or 0.7 alike. What counts is how far a passage
// stands out from all the others, in standard deviations: `from` begins to count, `full` counts whole.
const SENSE = { from: 2.2, full: 5, alone: 2.9, weight: 1.05, most: 240 };

const CYRILLIC = /[\u0400-\u04ff]/, HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
// Endings, the longest first: one list for Russian and Ukrainian, so a word is cut the same way in the question and in
// the text, whichever of the two it is from. A stem is for comparing, not for reading.
const CYR_ENDS = ['ировавшийся', 'ировавшись', 'ированными', 'ированного', 'ированному', 'ироваться', 'ированный', 'ированная', 'ированные', 'ированных', 'ировать', 'ирование', 'ирования', 'увавшись', 'уватися', 'ившимися', 'авшимися', 'ывались', 'ивались', 'оваться', 'уватись', 'ывать', 'ивать', 'ывала', 'ивала', 'ывали', 'ивали', 'ывает', 'ивает', 'увати', 'ували', 'увала', 'ується', 'юється', 'ався', 'алась', 'алися', 'илась', 'ились', 'илися', 'ается', 'яется', 'аются', 'яются', 'ються', 'уться', 'иться', 'аться', 'яться', 'еться', 'етесь', 'итесь', 'ишься', 'ешься', 'овать', 'ывая', 'ующий', 'ующая', 'ующие', 'ующих', 'ающий', 'ающая', 'ающие', 'ающих', 'ениями', 'аниями', 'ностями', 'ениях', 'аниях', 'ностях', 'ность', 'ности', 'ностью', 'ність', 'ністю', 'ением', 'анием', 'ения', 'ания', 'ений', 'аний', 'ению', 'анию', 'ение', 'ание', 'ення', 'ання', 'енням', 'анням', 'нями', 'иями', 'иях', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ими', 'ыми', 'ими', 'ових', 'овий', 'ової', 'ів', 'їв', 'ові', 'еві', 'ой', 'ей', 'ий', 'ый', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ых', 'их', 'ым', 'им', 'ом', 'ем', 'ам', 'ям', 'ах', 'ях', 'ов', 'ев', 'ью', 'ья', 'ье', 'ьи', 'ія', 'ії', 'ію', 'ій', 'ешь', 'ишь', 'ете', 'ите', 'уть', 'ют', 'ут', 'ят', 'ат', 'ет', 'ит', 'ть', 'ти', 'ала', 'яла', 'ила', 'ела', 'али', 'яли', 'или', 'ели', 'ало', 'яло', 'ило', 'ело', 'ал', 'ял', 'ил', 'ел', 'ав', 'яв', 'ив', 'ів', 'ла', 'ло', 'ли', 'на', 'но', 'ны', 'ен', 'ся', 'сь', 'а', 'я', 'о', 'е', 'и', 'ы', 'у', 'ю', 'ь', 'й', 'і', 'ї', 'є', 'л', 'в', 'н'].sort((a, b) => b.length - a.length);
// English, French, Italian and Portuguese alike.
const LAT_ENDS = ['issements', 'issement', 'izations', 'ization', 'ational', 'azioni', 'azione', 'amento', 'amenti', 'ements', 'ement', 'ments', 'ment', 'ations', 'ation', 'icoes', 'acao', 'acoes', 'mente', 'ities', 'ite', 'ites', 'idade', 'ness', 'ingly', 'edly', 'ings', 'ing', 'ies', 'ied', 'ers', 'ed', 'er', 'es', 'ly', 'aient', 'ais', 'ait', 'ons', 'ez', 'ees', 'ee', 'ir', 'are', 'ere', 'ire', 'ato', 'ata', 'ati', 'ate', 'ando', 'endo', 'ado', 'ada', 'ados', 'adas', 'ar', 'eux', 'euse', 'aux', 's', 'e', 'a', 'o', 'i', 'y'].sort((a, b) => b.length - a.length);

function stem(word) {
 if (word.length < 4) return word;
 if (CYRILLIC.test(word)) {
  for (const end of CYR_ENDS) if (word.length - end.length >= 3 && word.endsWith(end)) { word = word.slice(0, -end.length); break; }
  // «Ошибка», «ошибок»; «настройка», «настроить»; «поезд», «поездка»: one stem each.
  if (word.length > 4) word = word.replace(/(?:ок|ек|єк|к)$/, '');
  while (word.length > 3 && /[аеєиіїоуыэюяьй]$/.test(word)) word = word.slice(0, -1);
 } else if (/^[a-z\u00c0-\u024f']+$/.test(word)) {
  word = word.normalize('NFD').replace(/[\u0300-\u036f']/g, '');
  for (const end of LAT_ENDS) if (word.length - end.length >= (end.length > 3 ? 5 : 3) && word.endsWith(end)) { word = word.slice(0, -end.length); break; }
  while (word.length > 3 && /[aeiouy]$/.test(word)) word = word.slice(0, -1);
 } else return word;
 // A doubled last letter goes too: planned, plan.
 return word.length > 3 && word.at(-1) === word.at(-2) ? word.slice(0, -1) : word;
}

const plain = text => String(text ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[’ʼ`´]/g, '\'');

// The words of a text as they stand in it: { word, stem, at, end }. Chinese has no spaces: every two signs make a word.
function words(text) {
 const out = [];
 for (const m of plain(text).matchAll(/[\p{L}\p{M}\p{N}]+(?:'[\p{L}]+)?/gu)) {
  const word = m[0];
  if (HAN.test(word)) {
   const signs = [...word];
   if (signs.length === 1) out.push({ word, stem: word, at: m.index, end: m.index + word.length });
   for (let k = 0, at = m.index; k + 1 < signs.length; at += signs[k].length, k++) out.push({ word: signs[k] + signs[k + 1], stem: signs[k] + signs[k + 1], at, end: at + signs[k].length + signs[k + 1].length });
   continue;
  }
  out.push({ word, stem: stem(word), at: m.index, end: m.index + word.length });
 }
 return out;
}

// ---- A chat cut into passages

// Drawings, widgets and pictures say nothing when read as text; code is kept to be found by its words, not its sense.
const DRAWN = new Set(['mermaid', 'widget']);
function cleaned(text) {
 const code = [];
 const prose = String(text || '').replace(/```([\w-]*)[^\n]*\n([\s\S]*?)(?:```|$)/g, (_, lang, body) => { if (!DRAWN.has(lang.toLowerCase()) && body.trim()) code.push(body.slice(0, PASSAGE.code)); return '\n'; })
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, '$1').replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, '')
  .replace(/[*_~`#>]+/g, ' ').replace(/[ \t]*\|[ \t]*/g, ' · ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
 return { prose, code };
}

function cut(text) {
 const out = [];
 let now = '';
 const put = () => { if (now.trim()) out.push(now.trim()); now = ''; };
 for (const part of text.split(/\n+/)) {
  if (now && now.length + part.length > PASSAGE.most) put();
  if (part.length <= PASSAGE.most) { now += (now ? '\n' : '') + part; if (now.length >= PASSAGE.want) put(); continue; }
  for (const sentence of part.match(/[^.!?…。！？]+[.!?…。！？]*\s*/gu) || [part]) {
   if (now && now.length + sentence.length > PASSAGE.most) put();
   for (let k = 0; k < sentence.length; k += PASSAGE.most) { now += sentence.slice(k, k + PASSAGE.most); if (now.length >= PASSAGE.want) put(); }
  }
 }
 put();
 return out;
}

// What was said in a chat, by the user (`u`) and in answer (`a`): each passage with its message and its time. The work
// between, commands and pages read, is not what a person remembers of a chat, so it stays out.
function passages(messages) {
 const out = [];
 (Array.isArray(messages) ? messages : []).forEach((entry, m) => {
  let who = '', text = '';
  if (entry?.role === 'user' && !entry.routine) { who = 'u'; text = entry.text || (typeof entry.content === 'string' ? entry.content : ''); }
  else if (entry?.role === 'assistant') { who = 'a'; text = typeof entry.content === 'string' ? entry.content.slice(Number(entry.finalAt) || 0) : ''; }
  else if (entry?.role === 'multi') { who = 'a'; text = (entry.responses || []).filter(one => !entry.picked || one.slot === entry.picked).map(one => one.content || '').join('\n\n'); }
  if (!text) return;
  const { prose, code } = cleaned(text), at = Number(entry.at) || 0;
  cut(prose).forEach((t, k) => out.push({ m, at, w: who, t, ...(t.length < PASSAGE.least || k >= DEEP ? { x: 1 } : {}) }));
  for (const t of code) out.push({ m, at, w: who, t, x: 1 });
 });
 return out;
}

// ---- By words

class Words {
 constructor() {
  this.docs = new Map();
  this.posts = new Map();
  this.long = 0;
  this.list = null;
 }

 add(id, text) {
  const seen = new Map();
  let long = 0;
  for (const { word, stem } of words(text)) { for (const term of [stem, FORM + word]) seen.set(term, (seen.get(term) || 0) + 1); long++; }
  this.docs.set(id, { long, terms: [...seen.keys()] });
  this.long += long;
  for (const [term, n] of seen) {
   let post = this.posts.get(term);
   if (!post) { this.posts.set(term, post = new Map()); this.list = null; }
   post.set(id, n);
  }
 }

 remove(id) {
  const doc = this.docs.get(id);
  if (!doc) return;
  this.docs.delete(id);
  this.long -= doc.long;
  for (const term of doc.terms) {
   const post = this.posts.get(term);
   post?.delete(id);
   if (post && !post.size) { this.posts.delete(term); this.list = null; }
  }
 }

 // The words there are, in order: those with one beginning stand together.
 get terms() {
  return this.list ||= [...this.posts.keys()].sort();
 }

 begun(start) {
  const list = this.terms, out = [];
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < start) lo = mid + 1; else hi = mid; }
  for (; lo < list.length && list[lo].startsWith(start) && out.length < PREFIX.most; lo++) out.push(list[lo]);
  return out;
 }

 // A word nobody wrote is taken for a slip: the words one letter off (two, in a long one) stand in for it.
 near(term) {
  const most = term.length >= FUZZY.two ? 2 : 1, out = [];
  for (const other of this.terms) {
   if (other[0] === FORM) continue;
   if (Math.abs(other.length - term.length) > most) continue;
   const d = distance(term, other, most);
   if (d <= most) out.push([other, d]);
  }
  return out.sort((a, b) => a[1] - b[1] || this.posts.get(b[0]).size - this.posts.get(a[0]).size).slice(0, FUZZY.most).map(([other, d]) => [other, FUZZY.weight / d]);
 }

 // What each word of the question stands for: [[term, weight]…] for each. The last word may be still being typed.
 expand(query, typing = true) {
  const asked = words(query);
  return asked.map(({ word, stem }, k) => {
   const own = new Map();
   if (this.posts.has(FORM + word)) own.set(FORM + word, 1);
   if (this.posts.has(stem)) own.set(stem, KIN);
   if (typing && k === asked.length - 1 && word.length >= PREFIX.least && !HAN.test(word)) for (const term of this.begun(FORM + word)) if (!own.has(term)) own.set(term, PREFIX.weight);
   if (!own.size && word.length >= FUZZY.least && !HAN.test(word) && !/\d/.test(word)) for (const [term, weight] of this.near(stem)) own.set(term, weight);
   return own;
  });
 }

 // → Map(id → { score, hits }): `hits` is how many of the question's words the passage holds.
 find(query, typing = true, light = null) {
  const out = new Map(), count = this.docs.size, usual = count ? this.long / count || 1 : 1, groups = this.expand(query, typing);
  // What a passage with every word of the question would come to: against that each is measured, so «от» found alone, for
  // want of anything better, is no answer.
  let ideal = 0;
  groups.forEach((group, k) => {
   const best = new Map(), own = light?.has(k) ? 0.35 : 1;
   ideal += own * 1.5 * (group.size ? Math.max(...[...group].map(([term]) => Math.log(1 + (count - this.posts.get(term).size + 0.5) / (this.posts.get(term).size + 0.5)))) : Math.log(1 + (count + 0.5) / 0.5) * 0.7);
   for (const [term, weight] of group) {
    const post = this.posts.get(term), idf = Math.log(1 + (count - post.size + 0.5) / (post.size + 0.5));
    for (const [id, n] of post) {
     const score = own * weight * idf * (n * (BM.k + 1)) / (n + BM.k * (1 - BM.b + BM.b * this.docs.get(id).long / usual));
     if (score > (best.get(id) || 0)) best.set(id, score);
    }
   }
   for (const [id, score] of best) { const was = out.get(id); if (was) { was.score += score; was.hits++; } else out.set(id, { score, hits: 1 }); }
  });
  return { found: out, groups, ideal };
 }
}

// How many letters two words differ by, given up past `most`; two letters swapped are one slip.
function distance(a, b, most) {
 if (a === b) return 0;
 let before = null, last = Array.from({ length: b.length + 1 }, (_, k) => k);
 for (let i = 1; i <= a.length; i++) {
  const now = [i];
  let least = i;
  for (let j = 1; j <= b.length; j++) {
   let d = Math.min(last[j] + 1, now[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
   if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
   now.push(d);
   if (d < least) least = d;
  }
  if (least > most) return most + 1;
  before = last;
  last = now;
 }
 return last[b.length];
}

// ---- By meaning

// A point as whole numbers: a quarter of the room, and as good for finding.
function small(vector) {
 const out = new Int8Array(DIM);
 for (let k = 0; k < DIM; k++) out[k] = Math.max(-127, Math.min(127, Math.round(vector[k] * 400)));
 let sum = 0;
 for (const v of out) sum += v * v;
 return { point: out, size: Math.sqrt(sum) || 1 };
}

// How far each passage stands out from the rest: → Map(id → deviations), the farthest `most`.
function nearest(question, points) {
 const list = [];
 let sum = 0, square = 0;
 for (const [id, { point, size }] of points) {
  let dot = 0;
  for (let k = 0; k < DIM; k++) dot += point[k] * question.point[k];
  const like = dot / (size * question.size);
  list.push([id, like]);
  sum += like;
  square += like * like;
 }
 const n = list.length, mean = sum / (n || 1), spread = Math.sqrt(Math.max(1e-6, square / (n || 1) - mean * mean));
 // With a few passages there is nothing to stand out from: they are measured by how this model usually spreads.
 const usual = n < 40 ? { mean: 0.66, spread: 0.045 } : { mean, spread };
 return new Map(list.sort((a, b) => b[1] - a[1]).slice(0, SENSE.most).map(([id, like]) => [id, (like - usual.mean) / usual.spread]));
}

// The best of a thousand passages stands out by chance alone more than the best of twenty: so much is taken off for the
// size of a chat, or the longest one would come up for everything.
const luck = n => Math.max(0, Math.sqrt(2 * Math.log(Math.max(n, 2))) - Math.sqrt(2 * Math.log(16))) * 0.85;

// ---- The two together

// `texts`: id → { chat, at, w }. `titles`: chat → its title and folder. `when`: { from, to } days named in the question.
// → the chats, the best first, each with its best passages.
function together({ texts, by, sizes = null, sense: found = null, asked = 0, ideal = 0, when = null, titles = null, now = Date.now(), most = 40 }) {
 const chats = new Map(), sense = found && new Map([...found].map(([id, s]) => [id, s - luck(sizes?.get(texts.get(id)?.chat) || 0)]));
 let top = 0;
 for (const { score } of by.values()) if (score > top) top = score;
 const whole = Math.max(top, ideal, 1e-9);
 const put = (id, value, how) => {
  const own = texts.get(id);
  if (!own) return;
  const dated = when && own.at >= when.from && own.at < when.to;
  // A few words («а подробнее?») are near by the name of their chat, not by themselves: another passage speaks better.
  if (how !== 'words' && own.t?.length < 60) value *= 0.82;
  // The user's own words are what they remember.
  const score = value * (own.w === 'u' ? 1.08 : 1) * (dated ? 1.6 : 1);
  if (!chats.has(own.chat)) chats.set(own.chat, []);
  chats.get(own.chat).push({ id, score, how });
 };
 for (const [id, { score, hits }] of by) {
  const cover = asked ? hits / asked : 1, s = sense?.get(id) || 0;
  const near = Math.max(0, Math.min(1, (s - SENSE.from) / (SENSE.full - SENSE.from)));
  put(id, (score / whole) * (0.55 + 0.45 * cover) + near * SENSE.weight, near > 0 ? 'both' : 'words');
 }
 if (sense) for (const [id, s] of sense) if (!by.has(id) && s >= SENSE.alone) put(id, Math.min(1, (s - SENSE.from) / (SENSE.full - SENSE.from)) * SENSE.weight, 'sense');
 const out = [];
 for (const [chat, list] of chats) {
  list.sort((a, b) => b.score - a.score);
  // A second and a third passage speak for the chat, less each.
  const score = list[0].score + 0.18 * (list[1]?.score || 0) + 0.08 * (list[2]?.score || 0) + (titles?.get(chat) || 0);
  const age = Math.max(0, now - (texts.get(list[0].id).at || 0)) / 86400000;
  out.push({ chat, score: score * (1 + 0.08 / (1 + age / 30)), passages: list.slice(0, 3) });
 }
 if (titles) for (const [chat, score] of titles) if (!chats.has(chat)) out.push({ chat, score, passages: [] });
 out.sort((a, b) => b.score - a.score);
 // What is far behind the best is not an answer, only noise under it.
 const best = out[0]?.score || 0;
 return out.filter(item => item.score >= Math.max(best * 0.2, 0.09)).slice(0, most);
}

// The piece of a passage to show: round the words that were found, with their places in it.
function snippet(text, groups, room = 150) {
 const flat = text.replace(/\s+/g, ' '), terms = new Set(groups.flatMap(group => [...group.keys()]));
 const hits = words(flat).filter(({ stem, word }) => terms.has(stem) || terms.has(FORM + word));
 let from = 0;
 if (hits.length && hits[0].end > room * 0.7) {
  // Where the most different words found stand close together.
  let best = -1;
  for (const hit of hits) { const kinds = new Set(hits.filter(h => h.at >= hit.at && h.end <= hit.at + room * 0.7).map(h => h.stem)).size; if (kinds > best) { best = kinds; from = hit.at; } }
  from = Math.max(0, from - 28);
  const space = flat.indexOf(' ', from);
  if (from && space > 0 && space - from < 20) from = space + 1;
 }
 let to = Math.min(flat.length, from + room);
 if (to < flat.length) { const space = flat.lastIndexOf(' ', to); if (space > from + room * 0.6) to = space; }
 const lead = from ? '…' : '';
 return { text: lead + flat.slice(from, to) + (to < flat.length ? '…' : ''), marks: hits.filter(h => h.at >= from && h.end <= to).map(h => [h.at - from + lead.length, h.end - from + lead.length]) };
}

module.exports = { DIM, PASSAGE, SENSE, stem, words, cleaned, cut, passages, Words, distance, small, nearest, together, snippet, plain };
