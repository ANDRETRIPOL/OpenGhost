'use strict';
// The words an empty chat can begin with (scenarios.js), in every language: each line is there, ends in its example, has
// three of them to turn through, and reads as a whole message once one is in it.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), want, name); passed++; };
const c = { console, localStorage: { getItem: () => null, setItem() {}, length: 1 }, navigator: { languages: ['en'] }, document: { documentElement: {}, querySelectorAll: () => [], addEventListener() {} }, addEventListener() {}, matchMedia: () => ({ matches: true }) };
c.window = c;
vm.createContext(c);
const LANGS = ['fr', 'it', 'pt', 'ru', 'uk', 'zh'];
for (const file of [...LANGS.map(lang => `i18n-${lang}.js`), 'i18n.js', 'scenarios.js']) vm.runInContext(read(file), c);
const { LINES, read: line } = c.Scenarios, all = Object.entries(LINES).flatMap(([mode, names]) => names.map(name => [mode, name]));
check('Three whole sets of four for each space', Object.values(LINES).map(names => [names.length, new Set(names).size]), [[12, 12], [12, 12]]);
const english = new Set();
for (const lang of ['en', ...LANGS]) {
 const text = name => vm.runInContext(`(${read(lang === 'en' ? 'i18n.js' : `i18n-${lang}.js`).includes(`'${name}'`)})`, c);
 check(`${lang}: every line is written`, all.filter(([mode, name]) => !text(`scenario.${mode}.${name}`)), []);
 const words = Object.fromEntries([...read(lang === 'en' ? 'i18n.js' : `i18n-${lang}.js`).matchAll(/'(scenario\.[\w.]+)': '((?:[^'\\\\]|\\\\.)*)'/g)].map(([, key, value]) => [key, value]));
 const lines = all.map(([mode, name]) => words[`scenario.${mode}.${name}`]);
 check(`${lang}: the example stands last`, lines.filter(value => !/^[^{}]+\{[^{}]+\}$/.test(value)), []);
 check(`${lang}: three examples, none twice`, lines.filter(value => new Set(value.match(/\{(.*)\}/)[1].split('|').map(one => one.trim()).filter(Boolean)).size !== 3), []);
 check(`${lang}: no two begin alike`, new Set(lines.map(value => value.split('{')[0].trim().toLowerCase())).size, 24);
 check(`${lang}: short enough for one line`, lines.flatMap(value => { const [, lead, list] = value.match(/^(.*)\{(.*)\}$/); return list.split('|').map(one => lead + one); }).filter(value => value.length > 84), []);
 if (lang === 'en') lines.forEach(value => english.add(value));
 else check(`${lang}: in its own words`, lines.filter(value => english.has(value)), []);
 const file = read(lang === 'en' ? 'i18n.js' : `i18n-${lang}.js`), idle = key => file.match(new RegExp(`'${key.replaceAll('.', '\\.')}': '([^']+)'`))[1];
 check(`${lang}: the field names OpenGhost, otherwise in Chat than in Ghost`, [idle('composer.placeholder').includes('OpenGhost'), idle('composer.chat.placeholder').includes('OpenGhost'), idle('composer.placeholder') !== idle('composer.chat.placeholder')], [true, true, true]);
}
check('A line is read into its lead and its examples', line('chat', 'widget').examples.length, 3);
console.log(`scenarios: ${passed} checks passed`);
