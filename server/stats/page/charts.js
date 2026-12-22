(() => {
'use strict';

// Three plain charts in SVG: a line over days, bars (one series or a stack) over days or hours. The pointer, or the
// arrow keys once a chart has the focus, picks a day and shows its numbers.
const NS = 'http://www.w3.org/2000/svg';
const PAD = { top: 8, right: 4, bottom: 24, left: 46 };
const make = (name, attributes = {}, text) => {
 const el = document.createElementNS(NS, name);
 for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
 if (text != null) el.textContent = text;
 return el;
};
// A round top for the axis, and the step of its lines.
function scale(most) {
 if (!(most > 0)) return { top: 1, step: 1 };
 const raw = most / 4, unit = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(n => n * unit >= raw) * unit;
 return { top: Math.ceil(most / step) * step, step };
}

// rows: [{ label, short, values: [n...], tip: [[class, name, text]...] }]
function draw(box, { kind, rows, format, label }) {
 box.__stop?.();
 box.replaceChildren();
 if (!rows.length || !rows.some(row => row.values.some(Boolean))) { box.innerHTML = '<p class="empty">Nothing in this period yet.</p>'; return; }
 const svg = make('svg', { role: 'img', 'aria-label': label, tabindex: '0' }), tip = Object.assign(document.createElement('div'), { className: 'tip', hidden: true });
 box.append(svg, tip);
 let at = -1, step = 1;
 const sum = row => row.values.reduce((a, b) => a + b, 0), { top, step: tick } = scale(Math.max(...rows.map(sum)));
 const paint = () => {
  const width = box.clientWidth, height = box.clientHeight, inner = height - PAD.top - PAD.bottom, y = value => PAD.top + inner * (1 - value / top);
  step = (width - PAD.left - PAD.right) / rows.length;
  const middle = k => PAD.left + step * (k + 0.5);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.replaceChildren();
  for (let value = 0; value <= top + tick / 2; value += tick) {
   svg.append(make('line', { class: value ? 'grid' : 'base', x1: PAD.left, x2: width - PAD.right, y1: y(value), y2: y(value) }), make('text', { x: PAD.left - 8, y: y(value) + 4, 'text-anchor': 'end' }, format(value)));
  }
  const every = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor((width - PAD.left) / 64))));
  rows.forEach((row, k) => { if (k % every === 0) svg.append(make('text', { x: middle(k), y: height - 5, 'text-anchor': 'middle' }, row.short)); });
  if (at >= 0) svg.append(kind === 'line' ? make('line', { class: 'cross', x1: middle(at), x2: middle(at), y1: PAD.top, y2: y(0) }) : make('rect', { class: 'band', x: PAD.left + step * at, y: PAD.top, width: step, height: inner }));
  if (kind === 'line') {
   const path = rows.map((row, k) => `${k ? 'L' : 'M'}${middle(k).toFixed(1)} ${y(row.values[0]).toFixed(1)}`).join('');
   svg.append(make('path', { class: 'area', d: `${path}L${middle(rows.length - 1)} ${y(0)}L${middle(0)} ${y(0)}Z` }), make('path', { class: 'line', d: path }));
   const dot = at >= 0 ? at : rows.length - 1;
   svg.append(make('circle', { class: 'dot', cx: middle(dot), cy: y(rows[dot].values[0]), r: 5 }));
  } else {
   const wide = Math.min(24, Math.max(1.5, step * 0.68));
   rows.forEach((row, k) => {
    let low = 0;
    const last = row.values.findLastIndex(Boolean);
    row.values.forEach((value, n) => {
     if (!value) return;
     // Two pixels of the card between the pieces of a stack; only the end of the bar is round.
     const y0 = y(low) - (low ? 2 : 0), y1 = Math.min(y(low + value), y0 - 0.5), r = n === last ? Math.min(4, wide / 2, y0 - y1) : 0, x = middle(k) - wide / 2;
     svg.append(make('path', { class: `s${n}`, d: `M${x} ${y0}V${y1 + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${y0}Z` }));
     low += value;
    });
   });
  }
 };
 const show = k => {
  at = k;
  paint();
  tip.hidden = k < 0;
  if (k < 0) return;
  const title = document.createElement('b');
  title.textContent = rows[k].label;
  tip.replaceChildren(title, ...rows[k].tip.map(([mark, name, text]) => {
   const line = document.createElement('div'), words = [name, text].map(value => Object.assign(document.createElement('span'), { textContent: value }));
   line.append(...(mark ? [Object.assign(document.createElement('i'), { className: mark })] : []), ...words);
   return line;
  }));
  const x = PAD.left + step * (k + 0.5), left = x + tip.offsetWidth + 18 > box.clientWidth ? x - tip.offsetWidth - 12 : x + 12;
  tip.style.transform = `translate(${Math.max(0, left)}px, 6px)`;
 };
 svg.addEventListener('pointermove', event => { const k = Math.floor((event.clientX - svg.getBoundingClientRect().left - PAD.left) / step); show(Math.min(rows.length - 1, Math.max(0, k))); });
 svg.addEventListener('pointerleave', () => show(-1));
 svg.addEventListener('blur', () => show(-1));
 svg.addEventListener('keydown', event => {
  const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!move) return;
  event.preventDefault();
  show(Math.min(rows.length - 1, Math.max(0, (at < 0 ? (move > 0 ? -1 : rows.length) : at) + move)));
 });
 const watch = new ResizeObserver(() => paint());
 watch.observe(box);
 // On paper the page has another width, and nothing tells the observer before it is printed.
 const print = () => { at = -1; tip.hidden = true; paint(); };
 const media = matchMedia('print');
 media.addEventListener('change', print);
 box.__stop = () => { watch.disconnect(); media.removeEventListener('change', print); };
 paint();
}

window.Charts = { draw };
})();
