'use strict';
// The app's own font (fonts/Allo.woff2, styles.css): it has every letter the app's words are written with in each
// language that shows it, the languages it lacks keep the system's font, and its licence goes with it. The font file
// itself is read, not what its maker says of it.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(got, want, name); passed++; };

// The characters of a WOFF2 file: its tables lie one after another in one Brotli stream, `cmap` as it is.
const TAGS = 'cmap head hhea hmtx maxp name OS/2 post cvt fpgm glyf loca prep CFF VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'.split(' ');
function characters(file) {
 const data = fs.readFileSync(path.join(root, file));
 assert.equal(data.toString('latin1', 0, 4), 'wOF2');
 let at = 48, start = 0, table = null;
 const number = () => { let value = 0; for (;;) { const byte = data[at++]; value = value * 128 + (byte & 127); if (!(byte & 128)) return value; } };
 for (let k = data.readUInt16BE(12); k > 0; k--) {
  const flags = data[at++], index = flags & 63, tag = index === 63 ? data.toString('latin1', at, at += 4) : TAGS[index], length = number();
  const turned = tag === 'glyf' || tag === 'loca' ? flags >> 6 !== 3 : flags >> 6 !== 0, size = turned ? number() : length;
  if (tag === 'cmap') table = [start, size];
  start += size;
 }
 const all = zlib.brotliDecompressSync(data.subarray(at, at + data.readUInt32BE(20))), cmap = all.subarray(table[0], table[0] + table[1]), found = new Set();
 for (let k = 0; k < cmap.readUInt16BE(2); k++) {
  const o = cmap.readUInt32BE(8 + k * 8), format = cmap.readUInt16BE(o);
  if (format === 12) for (let g = 0; g < cmap.readUInt32BE(o + 12); g++) for (let c = cmap.readUInt32BE(o + 16 + g * 12); c <= cmap.readUInt32BE(o + 20 + g * 12); c++) found.add(c);
  if (format === 4) {
   const n = cmap.readUInt16BE(o + 6) / 2;
   for (let s = 0; s < n; s++) {
    const from = cmap.readUInt16BE(o + 16 + n * 2 + s * 2), to = cmap.readUInt16BE(o + 14 + s * 2), delta = cmap.readUInt16BE(o + 16 + n * 4 + s * 2), slot = o + 16 + n * 6 + s * 2, range = cmap.readUInt16BE(slot);
    for (let c = from; c <= to && c < 0xffff; c++) if (range ? cmap.readUInt16BE(slot + range + (c - from) * 2) : (c + delta) & 0xffff) found.add(c);
   }
  }
 }
 return found;
}

const FILES = { en: 'i18n.js', ru: 'i18n-ru.js', uk: 'i18n-uk.js', fr: 'i18n-fr.js', it: 'i18n-it.js', pt: 'i18n-pt.js', zh: 'i18n-zh.js' };
const ALPHABETS = { en: 'abcdefghijklmnopqrstuvwxyz', ru: 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя', uk: 'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя', fr: 'àâæçéèêëîïôœùûüÿ', it: 'àèéìíîòóùú', pt: 'áâãàçéêíóôõúü', zh: '' };
const has = characters('fonts/Allo.woff2'), styles = read('styles.css');
const words = file => [...read(file).matchAll(/^\s+'[^']+': '((?:\\.|[^'\\])*)'/gm)].map(match => match[1]).join('');
const lacks = lang => [...new Set([...words(FILES[lang]) + ALPHABETS[lang] + ALPHABETS[lang].toUpperCase()].filter(letter => /\p{L}/u.test(letter) && !has.has(letter.codePointAt(0))))];
const stock = [...styles.matchAll(/:root:lang\((\w+)\)[^{]*\{\s*--font: var\(--font-stock\)/g)].map(match => match[1]);
// The names of the languages stand in every list of them, each in its own letters: not counted against a language.
const names = new Set([...'中文简体繁體']);
check('Every language of the app is looked at', Object.keys(FILES).sort(), fs.readdirSync(root).filter(file => /^i18n.*\.js$/.test(file)).map(file => file === 'i18n.js' ? 'en' : file.slice(5, -3)).sort());
for (const lang of Object.keys(FILES)) {
 const missing = lacks(lang).filter(letter => !names.has(letter));
 if (stock.includes(lang)) check(`${lang} is not in the font, and keeps the system's`, missing.length > 0);
 else check(`${lang} is written in the font whole`, missing, []);
}
check('The obliques have the same letters', ['fonts/Allo-Oblique.woff2', 'fonts/Allo-SemiBoldOblique.woff2'].map(file => { const own = characters(file); return [...ALPHABETS.en + ALPHABETS.ru + ALPHABETS.uk + ALPHABETS.fr].filter(letter => !own.has(letter.codePointAt(0))); }), [[], []]);
// Set on the whole page they leave an element's `font` empty, and the End button was drawn in a font of 10 px.
check('The features of the font are set on the texts alone', [...styles.matchAll(/([^{}]*)\{[^{}]*font-(?:feature-settings|variant-ligatures):/g)].map(match => match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim()), ['.composer-field', '.thread-list'].sort().reverse());
check('Every font file named in the styles is there', [...styles.matchAll(/url\("(fonts\/[^"]+)"\)/g)].map(match => match[1]).filter(file => !fs.existsSync(path.join(root, file))), []);
check('Its licence goes with it', /SIL OPEN FONT LICENSE/.test(read('fonts/OFL.txt')) && /Josh Puckett/.test(read('fonts/OFL.txt')));
console.log(`font: ${passed} checks passed`);
