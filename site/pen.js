(() => {
'use strict';

// A handwriting drawn for the website: how a feather writes the letters of the demo's last words (words.js, `end`), joined
// as a hand joins them. Each letter is the way of the pen through a few points, on a line of its own: small letters are
// 100 tall, the tall ones 220, y grows upwards. A third number 1 is a point where the pen turns back sharply.
//   s  its strokes: the first goes on from the letter before, the last leads into the next
//   w  how far the next letter stands
//   up the pen is lifted before it;  off  and after it;  low  it begins on the line, and the letter before ends there
//   x  what is added once the word is written: a dot, a cross-stroke
const C = 1;
const A = { up: 1, w: 126, s: [[[64, 84], [42, 100], [14, 72], [8, 28], [28, 0], [54, 26], [72, 100, C], [68, 45], [78, 6], [98, 2], [122, 42]]] };
const O = { up: 1, w: 88, s: [[[58, 88], [38, 100], [12, 72], [8, 28], [32, 0], [60, 26], [66, 66], [50, 98], [56, 80], [84, 82]]] };
const BIG_O = { up: 1, off: 1, w: 148, s: [[[92, 212], [54, 224], [14, 160], [12, 66], [54, 2], [108, 40], [126, 128], [98, 206], [66, 204], [84, 176], [136, 196]]] };
const LETTERS = {
 // Cyrillic
 'В': { up: 1, off: 1, w: 134, s: [[[44, 212, C], [38, 120], [28, 24], [8, 2], [-10, 18]], [[6, 176], [34, 214], [82, 222], [108, 186], [88, 134], [50, 118, C], [100, 108], [122, 62], [94, 10], [50, 0], [26, 20]]] },
 'О': BIG_O,
 'а': A, 'о': O,
 'б': { up: 1, off: 1, w: 84, s: [[[56, 86], [38, 98], [12, 68], [8, 26], [32, 0], [60, 24], [62, 62], [40, 102], [28, 144], [42, 188], [72, 206], [100, 212]]] },
 'в': { w: 92, s: [[[26, 110], [50, 190], [44, 226], [24, 212], [12, 140], [8, 40], [28, 2], [56, 16], [66, 54], [54, 88], [36, 92], [46, 74], [88, 82]]] },
 'г': { w: 84, s: [[[6, 78], [22, 100], [42, 88], [38, 54], [22, 20], [34, 0], [56, 6], [80, 42]]] },
 'д': { up: 1, w: 116, s: [[[62, 86], [40, 100], [12, 70], [8, 28], [28, 0], [54, 26], [72, 100, C], [68, 20], [58, -70], [34, -104], [12, -84], [32, -44], [74, -4], [112, 42]]] },
 'з': { up: 1, w: 90, s: [[[8, 80], [28, 100], [50, 84], [40, 58], [20, 50, C], [48, 38], [54, 0], [44, -66], [24, -96], [6, -76], [28, -36], [82, 30]]] },
 'и': { w: 122, s: [[[8, 100, C], [4, 45], [14, 6], [34, 2], [58, 45], [70, 100, C], [66, 45], [76, 6], [96, 2], [118, 42]]] },
 'к': { w: 106, s: [[[8, 100, C], [6, 50], [4, 0]], [[66, 94], [48, 94], [28, 66], [10, 50, C], [34, 50], [48, 24], [62, 2], [80, 6], [102, 42]]] },
 'л': { low: 1, w: 112, s: [[[-4, 20], [2, 3], [16, 6], [32, 42], [48, 82], [60, 100, C], [56, 45], [66, 6], [86, 2], [108, 42]]] },
 'р': { w: 110, s: [[[8, 100, C], [4, 20], [0, -100, C], [6, 20], [24, 86], [44, 100], [58, 80], [56, 24], [68, 2], [86, 6], [106, 42]]] },
 'с': { up: 1, w: 82, s: [[[62, 80], [46, 100], [16, 76], [8, 34], [30, 0], [58, 8], [78, 34]]] },
 'т': { w: 150, s: [[[6, 98, C], [4, 50], [2, 0, C], [6, 46], [26, 92], [42, 98], [50, 70], [48, 0, C], [52, 46], [72, 92], [90, 98], [98, 70], [96, 22], [108, 2], [126, 6], [146, 42]]] },
 'ы': { w: 140, s: [[[8, 100, C], [4, 45], [10, 10], [30, 0], [54, 14], [58, 44], [38, 60], [10, 46]], [[88, 100, C], [84, 45], [94, 6], [114, 2], [136, 42]]] },
 'ь': { off: 1, w: 70, s: [[[8, 100, C], [4, 45], [10, 10], [30, 0], [54, 14], [58, 44], [38, 60], [10, 46]]] },
 'є': { up: 1, w: 84, s: [[[62, 80], [46, 100], [16, 76], [8, 34], [30, 0], [58, 8], [80, 38]]], x: [[[12, 52], [46, 55]]] },
 'я': { low: 1, w: 120, s: [[[-2, 18], [4, 3], [18, 8], [34, 32], [48, 52], [22, 56], [12, 80], [32, 99], [68, 100, C], [64, 45], [74, 6], [94, 2], [116, 42]]] },
 // Latin
 a: A, o: O, O: BIG_O,
 T: { up: 1, off: 1, w: 122, s: [[[2, 188], [18, 216], [62, 212], [112, 202], [140, 220]], [[88, 206, C], [76, 120], [60, 30], [36, 0], [10, 12]]] },
 G: { up: 1, w: 150, s: [[[116, 180], [94, 220], [52, 204], [16, 130], [16, 48], [52, 2], [92, 28], [112, 100, C], [108, 30], [92, -56], [58, -90], [36, -66], [66, -26], [146, 42]]] },
 e: { w: 82, s: [[[30, 50], [52, 82], [38, 102], [14, 76], [8, 32], [28, 0], [54, 8], [78, 42]]] },
 h: { w: 114, s: [[[24, 110], [48, 196], [40, 226], [22, 206], [12, 130], [6, 0, C], [12, 46], [34, 92], [52, 96], [62, 64], [60, 22], [72, 2], [90, 6], [110, 42]]] },
 i: { w: 60, s: [[[8, 100, C], [4, 45], [14, 6], [34, 2], [56, 42]]], x: [[[8, 152], [11, 149]]] },
 k: { w: 104, s: [[[24, 110], [48, 196], [40, 226], [22, 206], [12, 130], [6, 0, C], [14, 48], [36, 90], [56, 90], [52, 62], [24, 50, C], [46, 34], [60, 6], [78, 2], [100, 42]]] },
 l: { w: 62, s: [[[24, 110], [46, 196], [38, 226], [20, 206], [10, 130], [6, 40], [18, 4], [36, 4], [58, 42]]] },
 n: { w: 106, s: [[[6, 98, C], [4, 50], [2, 0, C], [6, 46], [28, 92], [46, 98], [54, 70], [52, 22], [64, 2], [82, 6], [102, 42]]] },
 p: { w: 100, s: [[[8, 104, C], [4, 20], [0, -104, C], [6, 10], [22, 78], [46, 100], [66, 74], [62, 24], [38, 0], [16, 12, C], [46, 1], [74, 10], [96, 42]]] },
 r: { w: 102, s: [[[10, 108, C], [22, 90], [50, 92], [54, 74], [46, 30], [58, 3], [76, 6], [98, 42]]] },
 s: { w: 92, s: [[[34, 108, C], [40, 76], [58, 40], [48, 6], [22, 0], [6, 16, C], [32, 0], [64, 8], [88, 42]]] },
 t: { w: 62, s: [[[10, 170, C], [6, 100], [4, 40], [14, 6], [34, 2], [58, 42]]], x: [[[-22, 108], [46, 116]]] },
 w: { w: 146, s: [[[8, 100, C], [4, 45], [14, 6], [34, 2], [56, 45], [66, 100, C], [62, 45], [72, 6], [92, 2], [114, 46], [112, 96], [118, 78], [142, 84]]] },
};
const SPACE = 78, SLANT = 0.32, THIN = 5.4, THICK = 16;

// A smooth way through the points: a cubic spline of its own between any two sharp turns.
function smooth(points) {
 const out = [];
 for (let a = 0; a < points.length - 1;) {
  let b = a + 1;
  while (b < points.length - 1 && !points[b][2]) b++;
  const P = points.slice(a, b + 1), n = P.length, at = [0];
  for (let k = 1; k < n; k++) at.push(at[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) ** 0.62);
  const bend = [0, 1].map(axis => {
   const h = k => at[k + 1] - at[k], d = k => (P[k + 1][axis] - P[k][axis]) / h(k), m = Array(n).fill(0), c = [], r = [];
   for (let k = 1; k < n - 1; k++) {
    const down = 2 * (h(k - 1) + h(k)) - (k > 1 ? h(k - 1) * c[k - 1] : 0);
    c[k] = h(k) / down;
    r[k] = (6 * (d(k) - d(k - 1)) - (k > 1 ? h(k - 1) * r[k - 1] : 0)) / down;
   }
   for (let k = n - 2; k > 0; k--) m[k] = r[k] - (c[k] || 0) * m[k + 1];
   return m;
  });
  for (let k = 0; k < n - 1; k++) {
   const h = at[k + 1] - at[k], steps = Math.max(2, Math.ceil(Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]) / 3));
   for (let i = out.length && !k ? 1 : k ? 1 : 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push([0, 1].map(axis => u * P[k][axis] + t * P[k + 1][axis] + h * h / 6 * ((u ** 3 - u) * bend[axis][k] + (t ** 3 - t) * bend[axis][k + 1])));
   }
  }
  a = b;
 }
 return out;
}

// The strokes of a line of words in the order they are written: [x, y, width], y downwards from the line it stands on.
function lay(line) {
 const strokes = [];
 let x = 0, word = 0, open = null, later = [];
 const close = () => { if (open) strokes.push(Object.assign(open, { word })); open = null; };
 // Where no letter follows on, the way up to the next one is cut short.
 const shorten = () => { if (!open) return; const [a, b] = open.slice(-2); if (b[1] === 42) open.splice(-1, 1, [a[0] + (b[0] - a[0]) * 0.7, 16]); };
 for (const letter of `${line} `) {
  if (letter === ' ') {
   shorten(); close();
   strokes.push(...later); later = []; word++; x += SPACE; continue;
  }
  const { s, w, x: extra = [], up, off, low } = LETTERS[letter], put = points => points.map(([px, py, turn]) => [px + x, py, turn]);
  s.forEach((points, k) => {
   const mine = put(points);
   if (low && !k) shorten();
   if (k || up || low) close();
   // A word begins with a short way up to its first letter.
   open ||= !k && !up && !low ? [[mine[0][0] - 22, mine[0][1] - 34]] : [];
   open.push(...mine);
  });
  later.push(...extra.map(points => Object.assign(put(points), { word })));
  if (off) close();
  x += w;
 }
 const inked = strokes.map(points => Object.assign(ink(points), { word: points.word })), all = inked.flat().map(p => p[0]), left = Math.min(...all), wide = Math.max(...all) - left;
 for (const stroke of inked) for (const p of stroke) p[0] -= left;
 return { strokes: inked, wide };
}

// What the nib leaves on the way through these points. A stroke down is pressed, one up is not; the change comes
// gradually, and the ends are fine.
function ink(points, slant = SLANT) {
 const way = smooth(points).map(([px, py]) => [px + py * slant, -py]), n = way.length;
 let press = way.map((p, k) => { const a = way[Math.max(0, k - 1)], b = way[Math.min(n - 1, k + 1)], far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return Math.max(0, (b[1] - a[1]) / far) ** 1.5; });
 for (let turn = 0; turn < 3; turn++) press = press.map((_, k) => { let sum = 0, count = 0; for (let i = Math.max(0, k - 3); i <= Math.min(n - 1, k + 3); i++) { sum += press[i]; count++; } return sum / count; });
 return way.map((p, k) => [p[0], p[1], n < 6 ? 15 : (THIN + (THICK - THIN) * press[k]) * Math.min(1, 0.55 + Math.min(k, n - 1 - k) * 0.08)]);
}

window.SITE_PEN = { lay, ink, knows: letter => letter === ' ' || letter in LETTERS };
})();
