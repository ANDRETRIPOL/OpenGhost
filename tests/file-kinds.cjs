'use strict';
// How a file is named and drawn (file-kinds.js): every kind has a sign and a word in every language of the app, and a
// file nobody knows, or one with no extension at all, is a file still.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
let count = 0;
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };

const said = [], c = { window: {}, I18n: { t: (key, values) => { said.push(key); return values?.ext ? `${key} ${values.ext}` : key; } } };
vm.createContext(c);
vm.runInContext(read('file-kinds.js'), c);
const { FileKinds } = c.window, source = read('file-kinds.js');

const odd = ['CNAME', 'notes', 'hosts', 'LICENSE', '.env', '.', '', 'a.', 'a.b.xyz', 'folder/CNAME', 'C:\\work\\hosts', '…', 'photo 1'];
for (const name of odd) {
 const info = FileKinds.describe(name);
 check(`"${name}" has a name, a mark and a sign`, !!info.name && !!info.label && FileKinds.icon(info).includes('<svg') && !!FileKinds.word(info));
}
check('A photo with no extension is known by its type', FileKinds.describe('photo', 'image/png').glyph === 'image');
check('A file nobody knows is named by its extension', FileKinds.word(FileKinds.describe('a.xyz')) === 'filekind.other XYZ');
check('A language keeps its own name', FileKinds.word(FileKinds.describe('a.py')) === 'Python' && FileKinds.word(FileKinds.describe('a.pdf')) === 'PDF');
check('What was kept with an old message is said too', FileKinds.word({ name: 'Document' }) === 'filekind.document' && FileKinds.word(null) === '' && FileKinds.word({}) === '');

const exts = [...source.matchAll(/^define\('([^']+)'/gm)].flatMap(m => m[1].split(' '));
check('Every kind has a sign', exts.length > 150 && exts.every(ext => FileKinds.icon(FileKinds.describe(`a.${ext}`)).includes('<svg')));
said.length = 0;
for (const ext of exts) FileKinds.word(FileKinds.describe(`a.${ext}`));
const keys = [...new Set([...said, 'filekind.file', 'filekind.other'])];
for (const file of ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-fr.js', 'i18n-it.js', 'i18n-pt.js', 'i18n-zh.js']) {
 const text = read(file), missing = keys.filter(key => !text.includes(`'${key}':`));
 check(`Every word of a kind in ${file}`, keys.length > 20 && !missing.length, missing.join(', '));
}
console.log(`File kinds: ${count} checks passed`);
