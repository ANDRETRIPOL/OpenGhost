'use strict';
// The language the page speaks before one is picked (i18n.js): the computer's own on the very first start, English
// for a language the app does not know, and nothing changed for someone who used the app before. Real source in VMs.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const results = [];
const check = (name, actual, expected) => results.push({ name, pass: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });

// The page as it starts: what the app passed of the computer's languages and what localStorage holds already.
function start({ languages, kept = {}, desktop = true, browser = [] }) {
 const store = new Map(Object.entries(kept));
 const localStorage = {
  get length() { return store.size; },
  getItem: key => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => store.set(key, String(value)),
 };
 const window = desktop ? { openghost: { languages } } : {};
 const context = { window, localStorage, navigator: { languages: browser }, document: { querySelectorAll: () => [], documentElement: {} } };
 vm.createContext(context);
 for (const file of ['i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-zh.js', 'i18n.js']) vm.runInContext(read(file), context);
 return { lang: context.window.I18n.lang, kept: store.get('openghost.lang') ?? null };
}

check('The first start on a Russian computer speaks Russian and keeps it', start({ languages: ['ru-UA', 'en-US'] }), { lang: 'ru', kept: 'ru' });
check('The first start on a Ukrainian computer speaks Ukrainian and keeps it', start({ languages: ['uk-UA', 'en-US'] }), { lang: 'uk', kept: 'uk' });
check('Ukrainian before Russian picks Ukrainian', start({ languages: ['uk', 'ru-RU'] }), { lang: 'uk', kept: 'uk' });
check('The first start on a Portuguese computer speaks Portuguese and keeps it', start({ languages: ['pt-BR', 'en-US'] }), { lang: 'pt', kept: 'pt' });
check('European Portuguese selects Portuguese too', start({ languages: ['pt-PT'] }), { lang: 'pt', kept: 'pt' });
check('The first start on a Chinese computer speaks Chinese and keeps it', start({ languages: ['zh-CN', 'en-US'] }), { lang: 'zh', kept: 'zh' });
check('Traditional Chinese tag selects Chinese too', start({ languages: ['zh-Hans-SG'] }), { lang: 'zh', kept: 'zh' });
check('The first language the app knows wins, in the computer\'s order', start({ languages: ['de-DE', 'fr-CA', 'it-IT'] }), { lang: 'fr', kept: 'fr' });
check('English before a language it knows stays English', start({ languages: ['en-GB', 'ru-RU'] }), { lang: 'en', kept: 'en' });
check('A computer in a language the app lacks gets English', start({ languages: ['de-DE', 'ja-JP'] }), { lang: 'en', kept: 'en' });
check('Someone who used the app before and never picked one keeps English', start({ languages: ['ru-RU'], kept: { 'openghost.theme': 'dark' } }), { lang: 'en', kept: null });
check('A language picked in the settings stands', start({ languages: ['ru-RU'], kept: { 'openghost.lang': 'it' } }), { lang: 'it', kept: 'it' });
check('No languages passed (a harness window) is English', start({ languages: [] }), { lang: 'en', kept: 'en' });
check('Outside the app the browser\'s languages are asked', start({ desktop: false, browser: ['it-IT', 'en'] }), { lang: 'it', kept: 'it' });

// Ukrainian says every word Russian says, with the same {names} filled in as the English.
{
 const context = { window: {} };
 vm.createContext(context);
 for (const file of ['i18n-ru.js', 'i18n-uk.js']) vm.runInContext(read(file), context);
 const { ru, uk } = context.window.I18nMore;
 // The English words as the page says them: a page that speaks English, asked for each word with nothing filled in.
 const page = { window: { openghost: { languages: [] } }, localStorage: { length: 0, getItem: () => null, setItem() {} }, navigator: { languages: [] }, document: { querySelectorAll: () => [], documentElement: {} } };
 vm.createContext(page);
 vm.runInContext(read('i18n.js'), page);
 const english = page.window.I18n;
 const names = text => (String(text).match(/\{\w+\}/g) || []).sort().join();
 check('Ukrainian has every word Russian has', Object.keys(ru).filter(key => !(key in uk)), []);
 // A count's «one» form is 21 and 31 too in Ukrainian, so it may say {n} where the English says «1».
 const oneForm = key => key.endsWith('.one') && names(uk[key]) === '{n}' && !names(english.t(key));
 check('Ukrainian fills in the same names as English', Object.keys(uk).filter(key => english.has(key) && names(uk[key]) !== names(english.t(key)) && !oneForm(key)), []);
 check('Ukrainian words have no Russian-only letters', Object.keys(uk).filter(key => /[ыэъё]/i.test(uk[key])), []);
}

const failed = results.filter(item => !item.pass);
for (const item of results) console.log(`${item.pass ? 'ok  ' : 'FAIL'} ${item.name}${item.pass ? '' : `\n     got      ${JSON.stringify(item.actual)}\n     expected ${JSON.stringify(item.expected)}`}`);
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
