'use strict';
// The empty chat's lines made for this user (scenarios-own.js): when a model is asked and which, what of its answer is
// taken, that no line comes twice, and that the memory's switch is theirs too.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), want, name); passed++; };
const c = { console, setTimeout, clearTimeout, AbortController, MutationObserver: class { observe() {} }, addEventListener() {}, document: { documentElement: { classList: { contains: () => false } } }, matchMedia: () => ({ matches: true }), localStorage: { getItem: () => null, setItem() {} } };
c.window = c;
vm.createContext(c);
for (const file of ['scenarios-own.js']) vm.runInContext(read(file), c);
const { parse, PACE } = c.OwnScenarios;
const good = (tag, n = 3) => ({ chat: Array.from({ length: n }, (_, k) => [`Chat ${tag}${k} about`, ['one thing', 'another', 'a third']]), ghost: Array.from({ length: n }, (_, k) => [`Ghost ${tag}${k} makes`, ['a page', 'a table', 'a report']]) });

function world({ items = ['Builds a desktop app', 'Likes jazz'], on = true, models = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], answers = [] } = {}) {
 const w = { disk: null, clock: 1e12, asked: [], lang: 'en', heard: null, locked: false };
 w.memory = { on, items: items.map(text => ({ text })), onChange: fn => { w.heard = fn; } };
 w.own = new c.OwnScenarios({
  store: { read: async () => w.disk, write: async (key, value) => { w.disk = JSON.parse(JSON.stringify(value)); } }, memory: w.memory, models: () => models, lang: () => w.lang, guarded: () => w.locked, now: () => w.clock,
  complete: async (model, options) => { w.asked.push({ model: model.id, text: options.messages.map(message => message.content).join('\n') }); const answer = answers.shift(); if (answer instanceof Error) throw answer; return typeof answer === 'string' ? answer : JSON.stringify(answer ?? {}); },
 });
 return w;
}

(async () => {
 // ---- What is taken of an answer
 check('A plain answer is read', parse(JSON.stringify(good('a', 1))), { chat: [{ lead: 'Chat a0 about ', examples: ['one thing', 'another', 'a third'] }], ghost: [{ lead: 'Ghost a0 makes ', examples: ['a page', 'a table', 'a report'] }] });
 check('also with words and a fence round it', parse('Here:\n```json\n' + JSON.stringify(good('a', 1)) + '\n```').chat.length, 1);
 check('What is no answer gives none', [parse('I cannot'), parse(''), parse('{"chat": 5}'), parse('{"chat": [["x"]]}')], Array(4).fill({ chat: [], ghost: [] }));
 check('Too long, with one example only, or said twice: left out', parse(JSON.stringify({ chat: [['Write a very long beginning that never seems to come to its end at all', ['x y', 'z w']], ['Short one', ['alone']], ['Do this for', ['me now', 'you now']], ['do THIS for…', ['them', 'us all']]] })).chat.map(line => line.lead), ['Do this for ']);
 check('A brace or a bar cannot break the line', parse(JSON.stringify({ chat: [['Make {a} plan for', ['a|b day', 'week…', 'year.']]] })).chat, [{ lead: 'Make a plan for ', examples: ['ab day', 'week', 'year'] }]);
 check('Chinese stands with no space between', parse(JSON.stringify({ chat: [['帮我整理：', ['会议记录', '旅行照片']]] })).chat[0].lead, '帮我整理：');
 check('What was shown before does not come again', parse(JSON.stringify(good('a', 2)), ['Chat a0 about one thing', 'chat A1 about']).chat.length, 1);

 // ---- When, and whom
 let w = world({ answers: [good('a')] });
 check('The first time a model is asked', [await w.own.make(), w.asked.length, w.asked[0].model], [true, 1, 'a']);
 check('with the records and in the app\'s language', [w.asked[0].text.includes('- Likes jazz'), w.asked[0].text.includes('in English')], [true, true]);
 check('Once a day at most', [await w.own.make(), w.asked.length], [false, 1]);
 check('The lines come two by two, and none twice', [w.own.take('chat', 2), w.own.take('chat', 2), w.own.take('chat', 2)].map(lines => lines.map(line => line.lead)), [['Chat a0 about ', 'Chat a1 about '], ['Chat a2 about '], []]);
 w.clock += PACE.fresh + 1;
 check('Seen, they are made anew the next day, told what has been', [w.own.due, (await w.own.make(), w.asked.at(-1).text.includes('- Chat a0 about one thing'))], [true, true]);
 w = world({ answers: [good('a')] }); await w.own.make(); w.clock += PACE.fresh + 1;
 check('Unseen and with nothing new remembered, they are left as they are', w.own.due, false);
 w.memory.items.push({ text: 'Learns Italian' });
 check('Something new remembered makes them due', w.own.due);
 w = world({ answers: [new Error('no quota'), 'nonsense', good('c')] });
 check('One that cannot, or answers nonsense, gives way to the next', [await w.own.make(), w.asked.map(one => one.model)], [true, ['a', 'b', 'c']]);
 w = world({ answers: [new Error('1'), new Error('2'), new Error('3')], models: ['a', 'b', 'c', 'd'].map(id => ({ id })) });
 check('Three at most, then it is let be', [await w.own.make(), w.asked.length, w.own.due], [false, 3, false]);
 w.clock += PACE.failed + 1;
 check('and tried again some hours later', w.own.due);
 w = world({ models: [] });
 check('With no model there are none', [await w.own.make(), w.asked.length], [false, 0]);

 // ---- The memory's own switch
 for (const [name, change] of [['switched off', { on: false }], ['nearly empty', { items: ['One thing'] }]]) {
  w = world({ ...change, answers: [good('a')] });
  check(`A memory ${name}: nobody is asked`, [await w.own.make(), w.asked.length], [false, 0]);
 }
 w = world({ answers: [good('a')] }); w.locked = true;
 check('Nor while the chats are under a password', [await w.own.make(), w.asked.length], [false, 0]);
 w = world({ answers: [good('a')] }); await w.own.make(); w.memory.on = false; w.heard();
 check('Switched off later, what was made from it is gone from the disk too', [w.own.take('chat', 2), w.disk], [[], {}]);
 w = world({ answers: [good('a')] }); await w.own.make(); w.lang = 'fr';
 check('In another language the lines of the first are not shown', w.own.take('chat', 2), []);

 // ---- Whose a model is, for its mark: as the service says, never by the model's name
 const source = read('multi-chat.js').replace(/\r\n/g, '\n');
 vm.runInContext(source.slice(source.indexOf('const COMPANY = '), source.indexOf("// The company's mark where")) + 'window.makerOf = makerOf;', c);
 check('The company it stands under, the author in its id, or the service', [c.makerOf({ provider: 'openrouter', group: 'Z.AI' }), c.makerOf({ provider: 'custom:1', api: 'nyx/ember' }), c.makerOf({ provider: 'chatgpt', api: 'slate' }), c.makerOf({ provider: 'local', api: 'ember' })], ['zai', 'nyx', 'openai', 'local']);
 console.log(`scenarios-own: ${passed} checks passed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
