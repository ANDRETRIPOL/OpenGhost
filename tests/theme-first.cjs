'use strict';
// Which look one meets (theme.js): the app's own, Ghost, on the very first start; what one had, after an update. The
// real theme.js, with the language chosen after it as on the page (i18n.js).
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), want, name); passed++; console.log('ok  ' + name); };

function start(kept = {}, dark = true) {
 const store = new Map(Object.entries(kept)), heard = {}, told = [], media = {};
 const localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), get length() { return store.size; } };
 const names = new Set(), root = { dataset: {}, classList: { toggle() {}, contains: name => names.has(name), add: name => names.add(name), remove() {} }, animate() {} };
 const c = { localStorage, document: { documentElement: root, querySelectorAll: () => [], querySelector: () => null }, navigator: { languages: [] }, getComputedStyle: () => ({ getPropertyValue: () => '' }), console,
  matchMedia: what => /reduced/.test(what) ? { matches: true } : Object.assign(media, { matches: dark, addEventListener: (_, fn) => { media.turn = fn; } }),
  openghost: { languages: ['ru-RU'], setTheme: async choice => { told.push(choice); return dark; } }, addEventListener: (name, fn) => { heard[name] = fn; } };
 c.window = c;
 vm.createContext(c);
 vm.runInContext(read('theme.js'), c);
 for (const file of ['i18n-ru.js', 'i18n.js']) vm.runInContext(read(file), c);
 heard.load?.();
 return { Theme: c.Theme, I18n: c.I18n, root, store, told, turn: to => media.turn({ matches: to }) };
}

(async () => {
 let p = start();
 check('The first start is in Ghost, dark on a dark computer', [p.Theme.choice, p.root.dataset.theme, p.Theme.slot()], ['brand', 'dark', 'brand-dark']);
 check('and speaks the computer\'s language all the same', [p.I18n.lang, p.store.get('openghost.theme')], ['ru', 'brand']);
 check('The computer is told to go by itself', p.told, ['system']);
 p.turn(false);
 check('It turns with the computer', [p.root.dataset.theme, p.Theme.slot()], ['light', 'brand-light']);
 p = start({}, false);
 check('On a light computer it is light', [p.Theme.choice, p.root.dataset.theme], ['brand', 'light']);
 p = start({ 'openghost.lang': 'en', 'openghost.model': 'x' });
 check('Someone who never picked a theme keeps the dark one after an update', [p.Theme.choice, p.Theme.slot(), p.store.has('openghost.theme')], ['dark', 'dark', false]);
 p = start({ 'openghost.theme': 'light' });
 check('A picked theme stays', [p.Theme.choice, p.Theme.slot()], ['light', 'light']);
 let heard = 0;
 p = start({ 'openghost.theme': 'dark' });
 p.Theme.onChange(() => heard++);
 await p.Theme.set('brand');
 check('From dark to Ghost the looks change, though both are dark', [heard, p.root.dataset.theme, p.Theme.slot()], [1, 'dark', 'brand-dark']);
 await p.Theme.set('dark');
 check('and back', [heard, p.Theme.slot(), p.store.get('openghost.theme')], [2, 'dark', 'dark']);
 p = start({}, true);
 let went = [];
 p.Theme.onSettle(name => went.push([name, p.Theme.choice]));
 p.Theme.settle();
 check('Changed, Ghost gives way to the plain theme on screen, its look handed over first', [went, p.Theme.choice, p.Theme.slot(), p.store.get('openghost.theme'), p.told.at(-1)], [[['dark', 'brand']], 'dark', 'dark', 'dark', 'dark']);
 p.Theme.settle();
 check('once', went.length, 1);
 await p.Theme.set('brand');
 check('and can be come back to', [p.Theme.choice, p.Theme.slot()], ['brand', 'brand-dark']);
 console.log(`theme-first: ${passed} checks passed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
