(() => {
// A widget that teaches code, added to the live widgets of blocks.js. The agent writes a short program and its steps;
// the app draws what the program does to memory and plays it, step by step:
//   - the line that runs is lit, how it reads in words is under it, and its right side is worked out in front of the
//     reader (names → their values → the result) before the result goes where the line puts it;
//   - memory is drawn once and kept from step to step: names and what each holds (one value at a time: an old value
//     drops out when a new one comes), lists with the item a loop is on, addresses, things in the heap with what
//     points at them, a call of a function as a frame of its own that goes when the function returns, the screen;
//   - a question before a step that matters ("what will be in total?"), with why each wrong answer is wrong;
//   - a first step with the idea alone, before any code.
// Built on what beginners trip over: `=` read as "equals", a name thought to hold two values or to add them up, the
// jump back of a loop and its end unseen, `*` and `&` meaning two things, references and moves unexplained.
const Blocks = window.Blocks;
if (!Blocks?.add) return;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const SLOW = () => window.__codeSlow || 1;
const wait = ms => new Promise(r => setTimeout(r, ms * SLOW()));
let seq = 0;
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
// The agent's light marks in its words: **bold**, `code`, and a name in its colour as [[name]].
const rich = text => esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');

const WORDS = {
 ru: { idea: 'идея', step: 'шаг {n} из {m}', guess: 'Угадай', screen: 'экран', names: 'имена и что в них лежит', heap: 'куча', objects: 'объекты', empty: 'пусто', program: 'программа', returns: 'вернёт {v}', error: 'ошибка', play: 'Проиграть', pause: 'Пауза', back: 'Назад', next: 'Дальше', again: 'ещё раз', skip: 'пропуск', reads: 'читается так' },
 uk: { idea: 'ідея', step: 'крок {n} з {m}', guess: 'Вгадай', screen: 'екран', names: 'імена і що в них лежить', heap: 'купа', objects: 'об’єкти', empty: 'порожньо', program: 'програма', returns: 'поверне {v}', error: 'помилка', play: 'Програти', pause: 'Пауза', back: 'Назад', next: 'Далі', again: 'ще раз', skip: 'пропуск', reads: 'читається так' },
 en: { idea: 'idea', step: 'step {n} of {m}', guess: 'Guess', screen: 'screen', names: 'names and what they hold', heap: 'heap', objects: 'objects', empty: 'empty', program: 'program', returns: 'returns {v}', error: 'error', play: 'Play', pause: 'Pause', back: 'Back', next: 'Next', again: 'again', skip: 'skipped', reads: 'reads as' },
 it: { idea: 'idea', step: 'passo {n} di {m}', guess: 'Indovina', screen: 'schermo', names: 'nomi e cosa contengono', heap: 'heap', objects: 'oggetti', empty: 'vuoto', program: 'programma', returns: 'restituisce {v}', error: 'errore', play: 'Riproduci', pause: 'Pausa', back: 'Indietro', next: 'Avanti', again: 'di nuovo', skip: 'saltato', reads: 'si legge' },
 fr: { idea: 'idée', step: 'étape {n} sur {m}', guess: 'Devine', screen: 'écran', names: 'noms et leur contenu', heap: 'tas', objects: 'objets', empty: 'vide', program: 'programme', returns: 'renvoie {v}', error: 'erreur', play: 'Lire', pause: 'Pause', back: 'Retour', next: 'Suivant', again: 'encore', skip: 'sauté', reads: 'se lit' },
 pt: { idea: 'ideia', step: 'passo {n} de {m}', guess: 'Adivinhe', screen: 'tela', names: 'nomes e o que guardam', heap: 'heap', objects: 'objetos', empty: 'vazio', program: 'programa', returns: 'retorna {v}', error: 'erro', play: 'Reproduzir', pause: 'Pausar', back: 'Voltar', next: 'Avançar', again: 'de novo', skip: 'pulado', reads: 'lê-se' },
 zh: { idea: '思路', step: '第 {n} / {m} 步', guess: '猜一猜', screen: '输出', names: '变量与当前值', heap: '堆内存', objects: '对象', empty: '空', program: '程序', returns: '返回 {v}', error: '错误', play: '播放', pause: '暂停', back: '上一步', next: '下一步', again: '重播', skip: '已跳过', reads: '含义' },
};
const lang = () => (window.I18n?.lang && WORDS[I18n.lang] ? I18n.lang : 'en');
const word = (key, vars = {}) => String(WORDS[lang()][key] ?? WORDS.en[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
const HEAPY = /^(c|cpp|c\+\+|rust|rs|go|zig|swift)$/i;
const HL = { 'c++': 'cpp', rs: 'rust', py: 'python', js: 'javascript', ts: 'typescript' };
const ICON = {
 play: '<svg viewBox="0 0 16 16"><path d="M5 3.2v9.6c0 .5.5.8.9.5l7.2-4.8a.6.6 0 0 0 0-1L5.9 2.7c-.4-.3-.9 0-.9.5Z"/></svg>',
 pause: '<svg viewBox="0 0 16 16"><rect x="4" y="3" width="2.6" height="10" rx="1"/><rect x="9.4" y="3" width="2.6" height="10" rx="1"/></svg>',
 back: '<svg viewBox="0 0 16 16"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>',
 next: '<svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>',
};

// How the agent counted its lines. It is told to count from 1, blank lines too, but a model may skip the blank ones
// (seen on DeepSeek: from the blank line on, every step lit the line above its own) or count from 0. Each way of
// counting is tried against what the steps say: the words of a step (`return`, `scanf`, the names it sets) are found
// on its line. Another way is taken only when it fits the steps better than the plain one.
function countLines(code, raw) {
 const words = text => new Set(String(text || '').match(/[A-Za-z_]\w*/g) || []);
 const onLine = code.map(words), filled = code.map((l, i) => i).filter(i => code[i].trim());
 const ways = [n => n - 1, n => filled[n - 1] ?? -1, n => n];
 const said = raw.map(s => new Set([...words(s?.read), ...words([].concat(s?.calc || []).join(' ')), ...Object.keys(s?.set || {}).map(k => k.replace(/[\[.].*$/, ''))]));
 const fit = way => raw.reduce((sum, s, k) => {
  const n = Number(s?.line);
  if (!Number.isFinite(n)) return sum;
  const i = way(Math.round(n));
  if (i < 0 || i >= code.length) return sum - 3;
  return sum + [...said[k]].filter(w => onLine[i].has(w)).length - (/\w/.test(code[i]) ? 0 : 1);
 }, 0);
 const scores = ways.map(fit), best = scores.indexOf(Math.max(...scores));
 const way = scores[best] > scores[0] ? ways[best] : ways[0];
 return line => { const n = Number(line); if (!Number.isFinite(n)) return -1; const i = way(Math.round(n)); return i >= 0 && i < code.length ? i : -1; };
}

// ── What the agent wrote, made safe and plain. Lines are counted from 1, as people count them.
function normalize(d) {
 const code = (Array.isArray(d.code) ? d.code : String(d.code || '').split('\n')).map(l => String(l ?? '').replace(/\t/g, '    ')).slice(0, 40);
 while (code.length && !code.at(-1).trim()) code.pop();
 const calcOf = c => (Array.isArray(c) ? c : typeof c === 'string' && c.trim() ? c.split(/\s*(?:→|->|=>)\s*/) : []).map(x => String(x)).filter(x => x.trim()).slice(0, 5);
 const askOf = a => {
  if (!a || typeof a !== 'object') return null;
  const opts = (Array.isArray(a.options) ? a.options : []).slice(0, 4).map((o, i) => typeof o === 'object' && o ? { t: String(o.t ?? o.text ?? o.answer ?? ''), ok: !!(o.ok ?? o.right ?? o.correct), why: String(o.why ?? '') } : { t: String(o), ok: i === Number(a.answer), why: '' });
  if (opts.length < 2) return null;
  if (!opts.some(o => o.ok)) { const k = Number(a.answer); if (opts[k]) opts[k].ok = true; else return null; }
  return { q: String(a.q ?? a.question ?? ''), options: opts };
 };
 const raw = (Array.isArray(d.steps) ? d.steps : []).slice(0, 30);
 const lineOf = countLines(code, raw);
 const steps = raw.map(s => {
  return {
   line: lineOf(s?.line),
   read: String(s?.read ?? ''), calc: calcOf(s?.calc), say: String(s?.say ?? ''),
   set: s?.set && typeof s.set === 'object' && !Array.isArray(s.set) ? s.set : null,
   at: s?.at && typeof s.at === 'object' ? s.at : null,
   heap: s?.heap && typeof s.heap === 'object' ? s.heap : null,
   call: s?.call != null && s.call !== '' ? String(s.call) : null,
   ret: s && 'ret' in s ? s.ret : undefined,
   out: s?.out != null && s.out !== '' ? String(s.out) : null,
   error: s?.error ? String(s.error) : null,
   drop: Array.isArray(s?.drop) ? s.drop.map(String) : null,
   ask: askOf(s?.ask),
  };
 });
 // A question written beside the steps instead of in one (seen on DeepSeek) closes the lesson: a last step on the
 // last line asks it, and the right answer's why is said after.
 const loose = askOf(d.ask);
 if (loose && steps.length) { const last = steps.at(-1); steps.push({ ...last, read: '', calc: [], set: null, at: null, heap: null, call: null, ret: undefined, out: null, drop: null, ask: loose, say: loose.options.find(o => o.ok).why || last.say }); }
 if (d.idea) steps.unshift({ line: -1, read: '', calc: [], say: String(d.idea), set: null, at: null, heap: null, call: null, ret: undefined, out: null, error: null, drop: null, ask: null, idea: true });
 const addr = d.addr && typeof d.addr === 'object' ? Object.fromEntries(Object.entries(d.addr).map(([k, v]) => [k, String(v)])) : {};
 return { lang: String(d.lang || ''), title: String(d.title || ''), code, steps, addr, main: String(d.main || '') };
}

// ── Memory after each step: frames of names (the last is the one running), the heap, where each list is, the screen.
const clone = v => v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v));
function states(spec) {
 const out = [];
 let st = { frames: [{ name: spec.main, vars: {}, order: [] }], heap: {}, at: {}, out: [], error: null, ret: null };
 for (const s of spec.steps) {
  st = clone(st);
  st.ret = null; st.error = null;
  if (st.popNext) { st.frames.pop(); delete st.popNext; }
  if (s.call) st.frames.push({ name: s.call, vars: {}, order: [] });
  if (s.heap) for (const [k, v] of Object.entries(s.heap)) st.heap[k] = clone(v);
  const top = st.frames.at(-1);
  if (s.set) for (const [key, value] of Object.entries(s.set)) {
   const item = key.match(/^([A-Za-z_]\w*)\s*\[\s*(-?\d+)\s*\]$/), field = key.match(/^([A-Za-z_]\w*)\.([A-Za-z_]\w*)$/);
   if (item || field) {
    const name = (item || field)[1], at = item ? Number(item[2]) : field[2];
    const holder = findVar(st, name);
    let target = holder ? holder.vars[name] : st.heap[name];
    if (typeof target === 'string' && target.startsWith('@')) target = st.heap[target.slice(1)];
    if (target && typeof target === 'object') { if (Array.isArray(target) && typeof at === 'number' && at < 0) target[target.length + at] = clone(value); else target[at] = clone(value); }
    continue;
   }
   if (!(key in top.vars)) top.order.push(key);
   top.vars[key] = clone(value);
  }
  if (s.drop) for (const name of s.drop) { delete top.vars[name]; top.order = top.order.filter(n => n !== name); }
  if (s.at) for (const [k, v] of Object.entries(s.at)) st.at[k] = v == null ? null : Number(v);
  else {
   // Where a loop is in its list, when the agent left it out (seen on Haiku and DeepSeek): a `for x in nums` line
   // that sets x is on the next item; reached without setting it, the list has ended.
   const loop = (spec.code[s.line] || '').match(/\bfor\b\s*\(?\s*(?:const |let |var |auto |int |mut )?&?(\w+)\s*(?:\bin\b|\bof\b|:)\s*&?(?:self\.)?(\w+)\s*\)?\s*[:{]?\s*$/);
   const list = loop && findVar(st, loop[2])?.vars[loop[2]];
   const items = Array.isArray(list) ? list : typeof list === 'string' && list.startsWith('@') && Array.isArray(st.heap[list.slice(1)]) ? st.heap[list.slice(1)] : null;
   if (items) {
    const key = `${s.line}:${loop[2]}`, passes = st.passes || (st.passes = {});
    if (s.set && loop[1] in s.set) st.at[loop[2]] = passes[key] = (passes[key] ?? -1) + 1;
    else { st.at[loop[2]] = items.length; delete passes[key]; }
   }
  }
  if (s.out != null) st.out.push(s.out);
  if (s.error) st.error = s.error;
  if (s.ret !== undefined && st.frames.length > 1) { st.ret = s.ret; st.popNext = true; }
  out.push(st);
 }
 return out;
}
function findVar(st, name) { for (let i = st.frames.length - 1; i >= 0; i--) if (name in st.frames[i].vars) return st.frames[i]; return null; }

// What a value is: a list, fields, a pointer to a name (&a), a thing in the heap (@id), nothing (null), or a plain value.
function kindOf(v) {
 if (v === null) return 'empty';
 if (Array.isArray(v)) return 'list';
 if (typeof v === 'object') return 'fields';
 if (typeof v === 'string' && /^&[A-Za-z_]\w*$/.test(v)) return 'ptr';
 if (typeof v === 'string' && /^@[\w-]+$/.test(v)) return 'ref';
 return 'plain';
}
const show = v => typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v);

// Where the words of a node stand: the node itself may be as wide as its row, and its middle is then nowhere near them.
function spot(node) {
 const range = document.createRange();
 range.selectNodeContents(node);
 const text = range.getBoundingClientRect();
 return text.width ? text : node.getBoundingClientRect();
}

// ── Flights: a value goes along a soft arc, by transform (it glides between pixels), eased in and out as one motion. The
// place it goes to is looked at again on every frame: the widget grows and its rows move while the value is on its way.
function fly(card, from, to, text, tone, ms = 680) {
 if (!from || !to || reduced()) return Promise.resolve();
 const c = card.getBoundingClientRect(), a = spot(from), b = spot(to);
 if (!a.width || !b.width) return Promise.resolve();
 const g = el('div', `cd-ghost tone-${tone}`, esc(text));
 card.append(g);
 const w = g.offsetWidth, h = g.offsetHeight;
 const x0 = a.left - c.left + a.width / 2 - w / 2, y0 = a.top - c.top + a.height / 2 - h / 2;
 const end = () => { const c = card.getBoundingClientRect(), b = spot(to); return [b.left - c.left + b.width / 2 - w / 2, b.top - c.top + b.height / 2 - h / 2]; };
 return new Promise(res => {
  const t0 = performance.now();
  const frame = () => {
   const k = Math.min(1, (performance.now() - t0) / (ms * SLOW())), e = ease(k), u = 1 - e, [x1, y1] = end();
   const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - Math.min(70, 24 + Math.hypot(x1 - x0, y1 - y0) * 0.18);
   const x = u * u * x0 + 2 * u * e * cx + e * e * x1, y = u * u * y0 + 2 * u * e * cy + e * e * y1;
   g.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${1 + 0.08 * Math.sin(Math.PI * e)})`;
   g.style.opacity = k > 0.88 ? String(1 - (k - 0.88) / 0.12) : '1';
   if (k < 1 && g.isConnected) requestAnimationFrame(frame); else { g.remove(); res(); }
  };
  requestAnimationFrame(frame);
 });
}
// The old value drops out struck through, so it is plain the name holds only the new one.
function dropOld(card, node) {
 const old = node.textContent;
 if (!old || reduced()) return;
 const c = card.getBoundingClientRect(), r = node.getBoundingClientRect();
 if (!r.width) return;
 const g = el('div', 'cd-old', esc(old));
 const cs = getComputedStyle(node);
 g.style.cssText = `left:${r.left - c.left}px;top:${r.top - c.top}px;font:${cs.fontWeight} ${cs.fontSize} / ${cs.lineHeight} ${cs.fontFamily};letter-spacing:${cs.letterSpacing}`;
 card.append(g);
 g.animate([{ transform: 'translate3d(0,0,0)', opacity: 1 }, { transform: 'translate3d(0,18px,0)', opacity: 0 }], { duration: 520 * SLOW(), easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove());
}
const flash = n => { if (!n) return; n.classList.remove('is-flash'); void n.offsetWidth; n.classList.add('is-flash'); };

// ── The stage: memory drawn from a state, kept in place from step to step (each part found again by its name).
function stage(root, spec) {
 const box = el('div', 'cd-stage');
 const uid = `cd${++seq}`, isRust = /^(rust|rs)$/i.test(spec.lang);
 const cols = el('div', 'cd-cols');
 const mem = el('div', 'cd-mem');
 const heapCol = el('div', 'cd-heapcol', `<div class="cd-label">${esc(word(HEAPY.test(spec.lang) ? 'heap' : 'objects'))}</div><div class="cd-heap"></div>`);
 cols.append(mem, heapCol);
 const wires = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
 wires.setAttribute('class', 'cd-wires');
 // A head for each tone, in this card's own names (two cards in a chat would share an id otherwise).
 wires.innerHTML = `<defs>${'abcde'.split('').map(t => `<marker id="${uid}-${t}" class="tone-${t}" viewBox="0 0 10 10" refX="6.5" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M1.5 1.5 8 5 1.5 8.5"/></marker>`).join('')}</defs>`;
 const out = el('div', 'cd-out', `<div class="cd-out-k">${esc(word('screen'))}</div><div class="cd-out-v"></div>`);
 box.append(cols, wires, out);
 const anyHeap = spec.steps.some(s => s.heap) || false;
 const anyCall = spec.steps.some(s => s.call);
 heapCol.hidden = !anyHeap;
 cols.classList.toggle('has-heap', anyHeap);
 const heapEl = heapCol.querySelector('.cd-heap');

 const frameEl = i => {
  let f = mem.querySelector(`.cd-frame[data-f="${i}"]`);
  if (!f) {
   f = el('div', 'cd-frame', `<div class="cd-fh"><span class="cd-fn"></span><span class="cd-fret"></span></div><div class="cd-label cd-vl">${esc(word('names'))}</div><div class="cd-vars"></div>`);
   f.dataset.f = i;
   mem.append(f);
  }
  return f;
 };
 const valueHtml = (v, name) => {
  const k = kindOf(v);
  if (k === 'empty') return `<span class="cd-empty">${esc(word('empty'))}</span>`;
  if (k === 'list') return `<div class="cd-items">${v.map((x, i) => `<div class="cd-item" data-i="${i}"><span class="cd-iv">${esc(kindOf(x) === 'plain' ? show(x) : kindOf(x) === 'ptr' ? x : JSON.stringify(x))}</span><span class="cd-ii">${i}</span></div>`).join('')}<div class="cd-mark"></div></div>`;
  if (k === 'fields') return `<div class="cd-fields">${Object.entries(v).map(([f, x]) => `<div class="cd-field" data-k="${esc(f)}"><span class="cd-fk">${esc(f)}</span><span class="cd-fv">${esc(kindOf(x) === 'plain' ? show(x) : String(x))}</span></div>`).join('')}</div>`;
  if (k === 'ptr') { const target = v.slice(1); return `<span class="cd-vv is-ptr">${esc(spec.addr[target] ? spec.addr[target] : '→ ' + target)}</span>`; }
  if (k === 'ref') return `<span class="cd-refdot"></span>`;
  return `<span class="cd-vv">${esc(show(v))}</span>`;
 };
 // One name's card: made once, its value redrawn; a list or fields get the card's full width.
 const varEl = (f, name, v) => {
  const vars = f.querySelector('.cd-vars');
  let n = vars.querySelector(`.cd-var[data-n="${CSS.escape(name)}"]`);
  const k = kindOf(v);
  if (!n) {
   n = el('div', 'cd-var is-new', `<div class="cd-vtop"><span class="cd-vn">${esc(name)}</span>${spec.addr[name] ? `<span class="cd-addr">${esc(spec.addr[name])}</span>` : ''}</div><div class="cd-vbody"></div>`);
   n.dataset.n = name;
   vars.append(n);
  }
  n.dataset.k = k;
  n.classList.toggle('is-wide', k === 'list' || k === 'fields');
  n.classList.toggle('is-empty', k === 'empty');
  return n;
 };
 const tone = name => { const all = []; for (const s of spec.steps) if (s.set) for (const k of Object.keys(s.set)) { const b = k.replace(/[\[.].*$/, ''); if (!all.includes(b)) all.push(b); } const i = all.indexOf(name); return ['a', 'b', 'c', 'd', 'e'][(i < 0 ? 0 : i) % 5]; };

 // Wires: a pointer from its name to the name it points at; a reference from its name to the thing in the heap.
 const drawWires = (st, fresh = new Set()) => {
  const b = box.getBoundingClientRect();
  wires.setAttribute('width', box.clientWidth); wires.setAttribute('height', box.clientHeight);
  const keep = new Set();
  // Room under the names is kept before anything is measured, so a wire drawn there has it.
  cols.classList.toggle('has-under', st.frames.some(fr => fr.order.some(n => kindOf(fr.vars[n]) === 'ptr')) && !anyHeap);
  for (let fi = 0; fi < st.frames.length; fi++) for (const name of st.frames[fi].order) {
   const v = st.frames[fi].vars[name], k = kindOf(v);
   if (k !== 'ptr' && k !== 'ref') continue;
   const from = mem.querySelector(`.cd-frame[data-f="${fi}"] .cd-var[data-n="${CSS.escape(name)}"]`);
   let to = null;
   if (k === 'ptr') { const t = v.slice(1); for (let i = st.frames.length - 1; i >= 0; i--) { to = mem.querySelector(`.cd-frame[data-f="${i}"] .cd-var[data-n="${CSS.escape(t)}"]`); if (to && t in st.frames[i].vars) break; to = null; } }
   else to = heapEl.querySelector(`.cd-obj[data-id="${CSS.escape(v.slice(1))}"]`);
   if (!from || !to) continue;
   const a = from.getBoundingClientRect(), z = to.getBoundingClientRect();
   let d;
   if (k === 'ref') {
    // To the heap: out of the name's right edge, into the thing's left edge.
    const x0 = a.right - b.left, y0 = a.top - b.top + a.height / 2, x1 = z.left - b.left - 3, y1 = z.top - b.top + Math.min(z.height / 2, 30);
    d = `M${x0} ${y0} C ${x0 + 40} ${y0}, ${x1 - 40} ${y1}, ${x1} ${y1}`;
   } else if (Math.abs(a.top - z.top) < 4) {
    // Names side by side: under them, from the pointer's bottom to the target's bottom (the stage keeps room for it).
    const x0 = a.left - b.left + a.width / 2, y0 = a.bottom - b.top + 2, x1 = z.left - b.left + z.width / 2, y1 = z.bottom - b.top + 3;
    const dip = Math.max(y0, y1) + 30;
    d = `M${x0} ${y0} C ${x0} ${dip}, ${x1} ${dip}, ${x1} ${y1}`;
   } else {
    // Names one above the other: round their right side, from the pointer's edge back into the target's.
    const x0 = a.right - b.left, y0 = a.top - b.top + a.height / 2, x1 = z.right - b.left + 3, y1 = z.top - b.top + z.height * (z.top < a.top ? 0.72 : 0.28);
    const out = Math.max(x0, x1) + 30;
    d = `M${x0} ${y0} C ${out} ${y0}, ${out} ${y1}, ${x1} ${y1}`;
   }
   const id = `${fi}:${name}`;
   keep.add(id);
   let p = wires.querySelector(`path[data-id="${CSS.escape(id)}"]`);
   const isNew = !p;
   if (!p) { p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.dataset.id = id; wires.append(p); }
   // A borrow in Rust is dashed: the name may look, the owner stays the owner.
   const borrow = k === 'ptr' && isRust;
   p.setAttribute('class', `cd-wire tone-${tone(name)}${borrow ? ' is-borrow' : ''}`);
   p.setAttribute('marker-end', `url(#${uid}-${tone(name)})`);
   p.setAttribute('d', d);
   const drawIn = isNew && fresh.has(id) && !reduced();
   if (borrow) { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; if (drawIn) p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 * SLOW() }); continue; }
   const L = p.getTotalLength();
   p.style.strokeDasharray = `${L}`;
   if (drawIn) { p.style.transition = 'none'; p.style.strokeDashoffset = `${L}`; void p.getBoundingClientRect(); p.style.transition = ''; requestAnimationFrame(() => { p.style.strokeDashoffset = '0'; }); }
   else p.style.strokeDashoffset = '0';
  }
  wires.querySelectorAll('path.cd-wire').forEach(p => { if (!keep.has(p.dataset.id)) p.remove(); });
 };

 // Draws a state; with `motion` it moves there from the one before: new frames open, values fly in from `result`
 // (the worked-out right side), old values drop out, list marks slide, wires draw, the screen gets its line.
 const render = async (st, prev, motion = null) => {
  const anim = !!motion && !reduced();
  const freshWires = new Set();
  // Frames.
  const frames = [...mem.querySelectorAll('.cd-frame')];
  for (const f of frames) if (Number(f.dataset.f) >= st.frames.length) {
   if (anim) { f.classList.add('is-going'); await wait(420); }
   f.remove();
  }
  mem.classList.toggle('has-frames', anyCall);
  for (let fi = 0; fi < st.frames.length; fi++) {
   const fr = st.frames[fi], f = frameEl(fi), isNew = f.classList.contains('cd-frame') && !f.dataset.shown;
   f.dataset.shown = '1';
   f.querySelector('.cd-fn').textContent = fr.name || word('program');
   f.classList.toggle('is-top', fi === st.frames.length - 1); f.classList.toggle('is-blank', fi === 0 && !fr.order.length);
   if (isNew && anim && fi > 0) { f.classList.add('is-coming'); void f.offsetWidth; f.classList.remove('is-coming'); await wait(380); }
   const ret = f.querySelector('.cd-fret');
   const r = fi === st.frames.length - 1 && st.ret != null ? st.ret : null;
   ret.textContent = r != null ? word('returns', { v: show(r) }) : '';
   ret.classList.toggle('is-on', r != null);
   const vars = f.querySelector('.cd-vars');
   vars.querySelectorAll('.cd-var').forEach(n => { if (!(n.dataset.n in fr.vars)) n.remove(); });
   for (const name of fr.order) {
    const v = fr.vars[name], was = prev?.frames[fi]?.vars?.[name];
    const n = varEl(f, name, v);
    n.className = n.className.replace(/\btone-\w+/g, '') + ` tone-${tone(name)}`;
    const body = n.querySelector('.cd-vbody'), k = kindOf(v), wk = kindOf(was);
    const same = JSON.stringify(v) === JSON.stringify(was) && body.dataset.v !== undefined;
    if (same) { n.classList.remove('is-new'); continue; }
    const changedName = motion?.set && (name in motion.set);
    if (k === 'list' && wk === 'list' && was.length === v.length && body.dataset.v !== undefined) {
     // A list keeps its items: the ones that changed are replaced in place.
     for (let i = 0; i < v.length; i++) if (JSON.stringify(v[i]) !== JSON.stringify(was[i])) {
      const iv = body.querySelector(`.cd-item[data-i="${i}"] .cd-iv`);
      if (iv) { if (anim && motion?.result && !motion.used) { motion.used = true; await fly(motion.card, motion.result, iv, motion.result.textContent, tone(name)); } if (anim) dropOld(motion.card, iv); iv.textContent = show(v[i]); flash(iv.parentNode); }
     }
    } else if (k === 'plain' && (wk === 'plain' || wk === 'empty' || was === undefined) && body.dataset.v !== undefined && anim) {
     let vv = body.querySelector('.cd-vv');
     if (!vv) { body.innerHTML = '<span class="cd-vv"></span>'; vv = body.querySelector('.cd-vv'); }
     n.classList.remove('is-empty');
     const bare = !vv.textContent;
     // With nothing in it yet, the new value already stands there unseen, so that there is a place to fly to.
     if (bare) { vv.textContent = show(v); vv.style.visibility = 'hidden'; }
     if (changedName && motion.result && !motion.used) { motion.used = true; await fly(motion.card, motion.result, vv, motion.result.textContent, tone(name)); }
     vv.style.visibility = '';
     if (!bare) dropOld(motion.card, vv);
     vv.textContent = show(v);
     flash(n);
    } else {
     const born = anim && body.dataset.v === undefined;
     if (born) { n.classList.add('is-born'); n.addEventListener('animationend', () => n.classList.remove('is-born'), { once: true }); }
     body.innerHTML = valueHtml(v, name);
     n.classList.toggle('is-empty', k === 'empty');
     const target = body.firstElementChild || n;
     if (anim && changedName && motion.result && !motion.used && k !== 'empty') { 
      motion.used = true;
      // Of a list, the result is one item: it goes to that one, and the others wait for it.
      const said = motion.result.textContent.trim(), items = [...target.querySelectorAll('.cd-iv')], goal = items.find(item => item.textContent.trim() === said) || items[0] || target;
      target.style.visibility = 'hidden';
      await fly(motion.card, motion.result, goal, motion.result.textContent, tone(name));
      target.style.visibility = '';
     }
     if (anim && !born) flash(n);
     if (k === 'ptr' || k === 'ref') freshWires.add(`${fi}:${name}`);
    }
    body.dataset.v = JSON.stringify(v);
    if (anim && n.classList.contains('is-new')) { void n.offsetWidth; }
    n.classList.remove('is-new');
   }
   // Lists show where the loop is.
   vars.querySelectorAll('.cd-var[data-k="list"]').forEach(n => {
    const at = st.at[n.dataset.n], items = [...n.querySelectorAll('.cd-item')], mark = n.querySelector('.cd-mark');
    items.forEach((it, i) => { it.classList.toggle('is-on', at === i); it.classList.toggle('is-past', at != null && i < at); });
    const on = at != null && at >= 0 && items[at] ? items[at] : null;
    if (mark) { if (on) { mark.style.left = `${on.offsetLeft}px`; mark.style.width = `${on.offsetWidth}px`; mark.classList.add('is-on'); } else if (at != null && at >= items.length && items.length) { const last = items.at(-1); mark.style.left = `${last.offsetLeft + last.offsetWidth + 6}px`; mark.style.width = '22px'; mark.classList.add('is-on', 'is-end'); } else mark.classList.remove('is-on'); if (on) mark.classList.remove('is-end'); }
   });
  }
  // The heap.
  heapEl.querySelectorAll('.cd-obj').forEach(o => { if (!(o.dataset.id in st.heap)) o.remove(); });
  for (const [id, v] of Object.entries(st.heap)) {
   let o = heapEl.querySelector(`.cd-obj[data-id="${CSS.escape(id)}"]`);
   const json = JSON.stringify(v);
   if (!o) { o = el('div', 'cd-obj'); o.dataset.id = id; heapEl.append(o); }
   if (o.dataset.v !== json) {
    // One item of a list in the heap changed: the result flies into it before it is redrawn.
    const before = o.dataset.v ? JSON.parse(o.dataset.v) : null;
    if (anim && motion?.result && !motion.used && Array.isArray(before) && Array.isArray(v) && before.length === v.length) {
     const i = v.findIndex((z, j) => JSON.stringify(z) !== JSON.stringify(before[j])), iv = o.querySelector(`.cd-item[data-i="${i}"] .cd-iv`);
     if (iv) { motion.used = true; await fly(motion.card, motion.result, iv, motion.result.textContent, 'a'); dropOld(motion.card, iv); }
    }
    o.innerHTML = Array.isArray(v) ? `<div class="cd-items">${v.map((x, i) => `<div class="cd-item" data-i="${i}"><span class="cd-iv">${esc(show(x))}</span><span class="cd-ii">${i}</span></div>`).join('')}</div>` : v && typeof v === 'object' ? `<div class="cd-fields">${Object.entries(v).map(([f, x]) => `<div class="cd-field"><span class="cd-fk">${esc(f)}</span><span class="cd-fv">${esc(show(x))}</span></div>`).join('')}</div>` : `<span class="cd-ov">${esc(show(v))}</span>`;
    if (anim && o.dataset.v) flash(o);
    o.dataset.v = json;
   }
  }
  // Wires, once everything stands where it will.
  drawWires(st, anim ? freshWires : new Set());
  if (anim) setTimeout(() => { if (box.isConnected) drawWires(st); }, 560 * SLOW());
  // The screen.
  const ov = out.querySelector('.cd-out-v'), lines = st.out;
  out.classList.toggle('is-bad', !!st.error);
  out.querySelector('.cd-out-k').textContent = st.error ? word('error') : word('screen');
  if (st.error) { ov.innerHTML = `<div class="cd-ol is-bad">${rich(st.error)}</div>`; out.classList.add('is-on'); }
  else {
   const have = [...ov.querySelectorAll('.cd-ol:not(.is-bad)')].map(n => n.textContent);
   if (have.length > lines.length || have.some((t, i) => t !== lines[i])) { ov.innerHTML = ''; }
   ov.querySelectorAll('.cd-ol.is-bad').forEach(n => n.remove());
   for (let i = ov.children.length; i < lines.length; i++) {
    const row = el('div', 'cd-ol', esc(lines[i]));
    if (anim && motion?.result && !motion.used && i === lines.length - 1) { row.style.visibility = 'hidden'; ov.append(row); motion.used = true; await fly(motion.card, motion.result, row, lines[i], 'out', 620); row.style.visibility = ''; }
    else ov.append(row);
   }
   out.classList.toggle('is-on', lines.length > 0);
  }
  if (anim && st.ret != null) await wait(700);
 };
 return { box, render, relayout: st => drawWires(st) };
}

// ── The card.
Blocks.add('code', (card, d, x) => {
 const spec = normalize(d);
 if (!spec.code.length || !spec.steps.length) throw new Error('no code');
 const all = states(spec);
 const hl = (HL[spec.lang.toLowerCase()] || spec.lang).toLowerCase();
 card.classList.add('cd-card');
 const head = el('div', 'bk-head', `<div class="cd-title"><span class="cd-lang">${esc(spec.lang || 'code')}</span><span class="bk-title">${esc(spec.title)}</span></div><div class="cd-count"></div>`);
 const code = el('div', 'cd-code');
 const lit = el('div', 'cd-lit'), jump = el('div', 'cd-jump', '<svg><path/></svg>');
 code.append(lit, jump);
 spec.code.forEach((line, i) => {
  code.append(el('div', 'cd-ln', `<div class="cd-row"><span class="cd-no">${i + 1}</span><span class="cd-src">${window.Highlight ? Highlight.code(line, hl) : esc(line)}</span></div><div class="cd-fold"><div class="cd-under"><div class="cd-read"></div><div class="cd-calc"></div></div></div>`));
 });
 const say = el('div', 'cd-say');
 const st = stage(card, spec);
 const ctl = el('div', 'cd-ctl', `<button class="cd-round" data-go="back" aria-label="${esc(word('back'))}">${ICON.back}</button><button class="cd-play" aria-label="${esc(word('play'))}">${ICON.play}</button><button class="cd-round" data-go="next" aria-label="${esc(word('next'))}">${ICON.next}</button><div class="cd-dots">${spec.steps.map((_, i) => `<button class="cd-dot" data-i="${i}" aria-label="${i + 1}"></button>`).join('')}</div>`);
 card.append(head, code, say, st.box, ctl);
 const lines = [...code.querySelectorAll('.cd-ln')];
 const count = head.querySelector('.cd-count'), back = ctl.querySelector('[data-go="back"]'), next = ctl.querySelector('[data-go="next"]'), play = ctl.querySelector('.cd-play');
 let step = 0, timer = null, busy = Promise.resolve(), answer = null, cancel = null, follow = () => {};

 const placeLit = () => {
  const s = spec.steps[step], on = lines[s.line];
  if (on) { const r = on.querySelector('.cd-row'); lit.style.top = `${on.offsetTop}px`; lit.style.height = `${r.offsetHeight}px`; lit.classList.add('is-on'); lit.classList.toggle('is-bad', !!s.error); }
  else lit.classList.remove('is-on');
 };
 const track = () => { const t0 = performance.now(); const f = () => { follow(); if (performance.now() - t0 < 700 * SLOW()) requestAnimationFrame(f); }; f(); };
 // The line's fold: how it reads, then its right side worked out, stage by stage; the last stage is what moves on.
 const unfold = async (s, motion) => {
  lines.forEach((n, i) => { n.classList.toggle('is-on', i === s.line); n.classList.toggle('is-open', i === s.line && !!(s.read || s.calc.length)); });
  const on = lines[s.line];
  if (!on) return null;
  on.querySelector('.cd-read').innerHTML = rich(s.read);
  const calc = on.querySelector('.cd-calc');
  calc.innerHTML = '';
  const parts = s.calc.map((text, k) => { if (k) calc.append(el('span', 'cd-arrow', '→')); const p = el('span', `cd-c${k === s.calc.length - 1 ? ' is-last' : ''}`, esc(text)); calc.append(p); return p; });
  track();
  if (!motion || reduced()) { calc.querySelectorAll('.cd-c, .cd-arrow').forEach(n => n.classList.add('is-in')); return parts.at(-1) || null; }
  await wait(360);
  const arrows = [...calc.querySelectorAll('.cd-arrow')];
  for (let k = 0; k < parts.length; k++) { if (k) { arrows[k - 1].classList.add('is-in'); await wait(150); } parts[k].classList.add('is-in'); await wait(k === parts.length - 1 ? 340 : 500); }
  return parts.at(-1) || null;
 };
 const ask = q => new Promise(res => {
  cancel = () => res(false);
  say.classList.add('is-ask');
  say.innerHTML = `<div class="cd-q"><div class="cd-q-t"><span class="cd-q-k">${esc(word('guess'))}</span>${rich(q.q)}</div><div class="cd-q-opts">${q.options.map((o, i) => `<button class="cd-opt" data-i="${i}">${rich(o.t)}</button>`).join('')}</div><div class="cd-q-why"><div></div></div></div>`;
  const why = say.querySelector('.cd-q-why');
  say.querySelectorAll('.cd-opt').forEach(b => b.addEventListener('click', () => {
   const o = q.options[+b.dataset.i];
   b.classList.add(o.ok ? 'is-ok' : 'is-no');
   why.firstElementChild.innerHTML = rich(o.why || '');
   why.classList.toggle('is-ok', o.ok); why.classList.toggle('is-shown', !!o.why);
   if (o.ok) { say.querySelectorAll('.cd-opt').forEach(n => { n.disabled = true; }); setTimeout(() => res(true), (o.why ? 1300 : 500) * SLOW()); }
  }));
  answer = () => say.querySelector(`.cd-opt[data-i="${q.options.findIndex(o => o.ok)}"]`)?.click();
 });
 const showStep = async motion => {
  const s = spec.steps[step], prev = step > 0 ? spec.steps[step - 1] : null;
  const real = spec.steps.filter(z => !z.idea).length, n = spec.steps.slice(0, step + 1).filter(z => !z.idea).length;
  count.textContent = s.idea ? word('idea') : word('step', { n, m: real });
  card.classList.toggle('is-idea', !!s.idea);
  ctl.querySelectorAll('.cd-dot').forEach((dEl, i) => { dEl.classList.toggle('is-on', i === step); dEl.classList.toggle('is-past', i < step); });
  back.disabled = step === 0; next.disabled = step === spec.steps.length - 1;
  // A jump: back up (a loop starting again) or down over lines that do not run (a condition that is false).
  // A call or a return moves to another function's lines: that is no loop and no skip.
  const from = prev && prev.line >= 0 && s.line >= 0 && !s.call && !prev.call && prev.ret === undefined ? prev.line : null;
  const up = from != null && s.line < from, down = from != null && s.line > from + 1;
  jump.classList.toggle('is-down', down);
  if ((up || down) && motion) { jump.classList.remove('is-on'); void jump.offsetWidth; jump.classList.add('is-on'); }
  else if (!(up || down)) jump.classList.remove('is-on');
  lines.forEach((ln, i) => ln.classList.toggle('is-skip', down && i > from && i < s.line));
  follow = () => {
   placeLit();
   if (up || down) {
    const a = lines[from], b = lines[s.line];
    const y0 = a.offsetTop + 14, y1 = b.offsetTop + 14, top = Math.min(y0, y1), h = Math.max(8, Math.abs(y1 - y0));
    jump.style.top = `${top}px`; jump.style.height = `${h}px`;
    jump.querySelector('svg').setAttribute('height', h + 2);
    jump.querySelector('path').setAttribute('d', up ? `M 15 ${h} C 3 ${h}, 3 1, 15 1` : `M 15 1 C 3 1, 3 ${h}, 15 ${h}`);
   }
  };
  track();
  say.classList.remove('is-ask');
  if (s.ask && motion) {
   await unfold({ ...s, calc: [] }, null);
   const done = ask(s.ask);
   if (timer) setTimeout(() => answer?.(), 2800 * SLOW());
   const went = await done;
   answer = null; cancel = null;
   say.classList.remove('is-ask');
   if (!went) return;
  }
  say.innerHTML = `<div class="cd-say-t">${rich(s.say)}</div>`;
  const result = await unfold(s, motion);
  track();
  await st.render(all[step], step > 0 ? all[step - 1] : null, motion ? { card, result, set: s.set || {}, used: false } : null);
 };
 const go = i => {
  const n = Math.max(0, Math.min(spec.steps.length - 1, i)), forward = n === step + 1;
  busy = busy.then(async () => {
   if (!forward) { step = n; await st.render(all[n], null, null); }
   step = n;
   await showStep(forward ? true : null);
  }).catch(() => {});
  return busy;
 };
 const stop = () => { clearTimeout(timer); timer = null; play.innerHTML = ICON.play; play.setAttribute('aria-label', word('play')); card.classList.remove('is-playing'); };
 const run = () => {
  if (timer) return stop();
  play.innerHTML = ICON.pause; play.setAttribute('aria-label', word('pause')); card.classList.add('is-playing');
  const tick = async () => {
   if (!timer) return;
   await go(step + 1);
   if (step < spec.steps.length - 1 && timer) timer = setTimeout(tick, (spec.steps[step].idea ? 3200 : 2300 + Math.min(2400, spec.steps[step].say.length * 18)) * SLOW());
   else stop();
  };
  if (step === spec.steps.length - 1) { go(0).then(() => { timer = setTimeout(tick, 1400 * SLOW()); }); timer = -1; }
  else timer = setTimeout(tick, 500 * SLOW());
 };
 // While a question waits for its answer, Next waits too; Back or a dot leaves the question.
 back.addEventListener('click', () => { stop(); const to = step - 1; cancel?.(); go(to); });
 next.addEventListener('click', () => { if (cancel) return; stop(); go(step + 1); });
 play.addEventListener('click', run);
 ctl.querySelectorAll('.cd-dot').forEach(dEl => dEl.addEventListener('click', () => { stop(); cancel?.(); go(Number(dEl.dataset.i)); }));
 // A new width: the lit line and the wires are put again on the next frame, never inside the size watcher (a wire
 // drawn there can change the card's height, and the watcher would be called again in the same frame).
 let again = 0;
 x.relayout(() => { cancelAnimationFrame(again); again = requestAnimationFrame(() => { follow(); st.relayout(all[step]); }); });
 card._code = { go, run, stop, answer: i => say.querySelector(`.cd-opt[data-i="${i}"]`)?.click(), get step() { return step; }, steps: spec.steps.length };
 x.after(() => { busy = busy.then(() => st.render(all[0], null, null)).then(() => showStep(null)); });
});

window.CodeWidget = { normalize, states, kindOf };
})();
