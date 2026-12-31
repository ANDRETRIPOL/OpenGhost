(() => {
'use strict';

// Where the grains of dust stand that make up a word or a sign (voice-dust.js, voice-language.js): it is drawn out of
// sight, and the places are taken from its ink, one in each small square of it, so they are spread evenly and the
// letters can be read from the dust alone.
const SCALE = 2, PAD = 2, INKED = 88;
let sheet = null;
// A word is looked at once: the same ones come again and again, large on the stage and small in the field.
const known = new Map(), KNOWN = 900;

// The places in the ink of anything drawn on a sheet of `w` by `h`, one for each square of `spacing` px.
function drawn(w, h, spacing, draw) {
 const wide = Math.ceil(w * SCALE), tall = Math.ceil(h * SCALE);
 sheet ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
 // The sheet only grows: made anew for every word, it took longer than all the rest.
 if (sheet.canvas.width < wide || sheet.canvas.height < tall) { sheet.canvas.width = Math.max(sheet.canvas.width, wide, 1024); sheet.canvas.height = Math.max(sheet.canvas.height, tall, 192); }
 sheet.setTransform(1, 0, 0, 1, 0, 0);
 sheet.clearRect(0, 0, wide, tall);
 sheet.setTransform(SCALE, 0, 0, SCALE, 0, 0);
 draw(sheet);
 const ink = sheet.getImageData(0, 0, wide, tall).data, step = Math.max(1, spacing * SCALE), points = [];
 for (let y = 0; y < tall; y += step) for (let x = 0; x < wide; x += step) {
  // The darkest place of the square; the search begins at any of its corners, so the dust makes no pattern.
  let best = INKED, u = -1, v = 0;
  const y1 = Math.min(tall, Math.ceil(y + step)), x1 = Math.min(wide, Math.ceil(x + step)), turned = Math.random() < 0.5, over = Math.random() < 0.5;
  for (let r = Math.floor(y); r < y1; r++) {
   const row = over ? y1 - 1 - (r - Math.floor(y)) : r;
   for (let c = Math.floor(x); c < x1; c++) { const col = turned ? x1 - 1 - (c - Math.floor(x)) : c, dark = ink[(row * wide + col) * 4 + 3]; if (dark > best) { best = dark; u = col; v = row; } }
  }
  if (u >= 0) points.push([(u + 0.5) / SCALE, (v + 0.5) / SCALE]);
 }
 return points;
}

// A word's: [x, y] from its left end and the top of its line box.
function places(text, { font, height, spacing = 1, tracking = '0px' }) {
 const key = `${font} ${tracking} ${height || ''} ${spacing} ${text}`, had = known.get(key);
 if (had) return had;
 sheet ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
 const set = pen => { pen.font = font; pen.letterSpacing = tracking; };
 sheet.setTransform(1, 0, 0, 1, 0, 0);
 set(sheet);
 const size = sheet.measureText(text), up = size.fontBoundingBoxAscent, down = size.fontBoundingBoxDescent, tall = height || up + down;
 if (!text.trim() || size.width > 4000) return { points: [], width: size.width, height: tall };
 const points = drawn(size.width + 2 * PAD, tall + 2 * PAD, spacing, pen => { set(pen); pen.fillText(text, PAD, PAD + (tall - up - down) / 2 + up); });
 const found = { points: points.map(([x, y]) => [x - PAD, y - PAD]), width: size.width, height: tall };
 if (known.size >= KNOWN) known.clear();
 known.set(key, found);
 return found;
}

window.DustLetters = { places, drawn };
})();
