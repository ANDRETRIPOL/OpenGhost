'use strict';
// The search in the chats, what it counts (desktop/search-core.js, desktop/search-dates.js), without its model: points
// are made up here. Run: node tests/chat-search.cjs
const assert = require('node:assert/strict'), Core = require('../desktop/search-core'), { when } = require('../desktop/search-dates');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(got, want, name); passed++; };

// ---- Words
for (const group of [['ехал', 'ехали', 'ехала'], ['документы', 'документов', 'документами'], ['поезд', 'поездка', 'поездку'], ['ошибка', 'ошибки', 'ошибок'], ['склад', 'складу', 'складі'], ['planned', 'plans', 'planning'], ['préfecture', 'prefectures'], ['чат', 'чаты', 'чатов']]) check(`One stem: ${group.join(', ')}`, new Set(group.map(Core.stem)).size, 1);
check('Different words stay different', new Set(['кошка', 'повар', 'налог', 'model', 'memory'].map(Core.stem)).size, 5);
check('Chinese is read by pairs of signs', Core.words('搜索对话').map(one => one.word), ['搜索', '索对', '对话']);

const messages = [
 { role: 'user', text: 'Вчера ехал домой на электричке, устал', at: 1000 },
 { role: 'assistant', content: 'Смотрю.\n\nОтдохните. Вот план:\n```mermaid\nflowchart LR\nСекрет\n```\n```js\nconst parcel = 42;\n```', finalAt: 9, at: 2000 },
 { role: 'stats', stats: {} }, { role: 'user', text: 'Из какого цеха', routine: { id: 1 }, at: 3000 },
 { role: 'assistant', content: `${'Длинное предложение про работу. '.repeat(80)}`, at: 4000 },
];
const list = Core.passages(messages), said = list.map(one => one.t).join('\n');
check('The user and the answers are read, each with its message', [list[0].w, list[0].m, list[1].w, list[1].m], ['u', 0, 'a', 1]);
check('Drawings, the work before an answer and routines are not', [/Секрет/.test(said), /Смотрю/.test(said), /цеха/.test(said)], [false, false, false]);
check('Code is found by its words alone', list.filter(one => /parcel/.test(one.t)).map(one => one.x), [1]);
check('A long answer is cut, and nothing of it is lost', [list.filter(one => one.m === 4).every(one => one.t.length <= Core.PASSAGE.most), list.filter(one => one.m === 4).map(one => one.t.match(/предложение/g).length).reduce((a, b) => a + b)], [true, 80]);

const index = new Core.Words(), docs = ['ехал домой на поезде после смены', 'настройка поиска в приложении', 'борщ со свёклой и чесноком', 'ошибка E4012 при запуске', 'поиск работы на складе', 'домой привезли новый диван'];
docs.forEach((text, k) => index.add(k, text));
const best = (query, typing = false) => [...index.find(query, typing).found].sort((a, b) => b[1].score - a[1].score).map(([id]) => id);
check('All the words together come before one of them', best('ехали домой')[0], 0);
check('ё and е are one letter', best('свекла')[0], 2);
check('A number is found as it is', best('E4012'), [3]);
check('A word not finished is taken for a beginning', best('настр', true), [1]);
check('A slip of the hand is mended', [best('настойка поска')[0], best('борш')[0]], [1, 2]);
check('A slip in a number is not', best('E4013'), []);
index.remove(0);
check('What is gone is not found, the rest is', [best('ехал'), best('диван')], [[], [5]]);

// ---- Meaning
const point = (...own) => Core.small(Array.from({ length: Core.DIM }, (_, k) => (own[k] || 0) + 0.02)), near = Core.nearest(point(0.9, 0.1), new Map([[1, point(0.9, 0.12)], [2, point(0, 0, 0.9)], [3, point(0.5, 0.6)]]));
check('The nearest in sense comes first', [...near.keys()], [1, 3, 2]);
const texts = new Map([[1, { chat: 'a', at: 5e11, w: 'a' }], [2, { chat: 'b', at: 9e11, w: 'a' }], [3, { chat: 'c', at: 9e11, w: 'a' }]]), order = more => Core.together({ texts, by: new Map(), now: 1e12, ...more }).map(item => item.chat);
check('Found both ways, a chat is before one found one way', order({ by: new Map([[1, { score: 5, hits: 1 }], [2, { score: 5, hits: 1 }]]), sense: new Map([[2, 5]]), asked: 1 })[0], 'b');
check('Found by its meaning alone, a chat is found', order({ sense: new Map([[3, 5]]), asked: 2 }), ['c']);
check('What is only a little nearer than the rest is no answer', order({ sense: new Map([[3, 1.5]]), asked: 2 }), []);
check('The best of a very long chat is trusted less than that of a short one', order({ sense: new Map([[1, 4.6], [3, 4.4]]), sizes: new Map([['a', 1500], ['c', 20]]), asked: 2 }), ['c', 'a']);
check('A day named lifts what was said then and hides nothing', order({ by: new Map([[1, { score: 5, hits: 1 }], [2, { score: 5, hits: 1 }]]), asked: 1, when: { from: 4e11, to: 6e11 } }), ['a', 'b']);

// ---- What is shown
const { text, marks } = Core.snippet(`${'Много слов впереди. '.repeat(20)}Потом мы ехали домой через лес.`, index.expand('поиск'));
check('With nothing to mark the beginning is shown', [text.startsWith('Много'), marks], [true, []]);
index.add(9, 'ехали домой');
const shown = Core.snippet(`${'Много слов впереди. '.repeat(20)}Потом мы ехали домой через лес.`, index.expand('ехал домой', false));
check('The piece stands round the words found, and they are marked', shown.marks.map(([from, to]) => shown.text.slice(from, to)), ['ехали', 'домой']);

// The names of the chats: a letter or two is no part of other words.
const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../spotlight.js'), 'utf8'), from = source.indexOf(' static marksIn('), marksIn = new Function(`return class {${source.slice(from, source.indexOf('\n }', from) + 3)}}`)().marksIn;
const lit = (title, query) => marksIn(title, query.toLowerCase().split(' ')).map(([a, b]) => title.slice(a, b));
check('A short word is marked by itself only', [lit('Собеседование в пятницу', 'поезд в работы'), lit('Вечер после смены', 'в после'), lit('Поездка в Альпы', 'поезд в')], [['в'], ['после'], ['Поезд', 'в']]);
check('...the first letters typed are marked where a word begins, and a longer piece anywhere', [lit('Вечер в Лионе', 'в'), lit('Фотография', 'граф'), lit('学习西班牙语', '牙')], [['В', 'в'], ['граф'], ['牙']]);

// ---- Days
const now = new Date(2026, 11, 26, 4).getTime(), day = time => { const d = new Date(time); return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`; }, span = query => { const got = when(query, now); return got && [day(got.from), day(got.to - 1)]; };
for (const [query, from, to = from] of [['ехал домой вчера', '25.12.2026'], ['на прошлой неделе', '14.12.2026', '20.12.2026'], ['3 дня назад', '23.12.2026'], ['в ноябре', '1.11.2026', '30.11.2026'], ['5 декабря', '5.12.2026'], ['last week report', '14.12.2026', '20.12.2026'], ['il y a deux jours', '24.12.2026'], ['у п’ятницю', '25.12.2026'], ['昨天的会议', '25.12.2026'], ['ieri', '25.12.2026'], ['mês passado', '1.11.2026', '30.11.2026'], ['марта', '1.3.2026', '31.3.2026']]) check(`The days of «${query}»`, span(query), [from, to]);
for (const query of ['маяк', 'мартышка', 'средство', 'may I ask', 'груди', 'домой']) check(`No day in «${query}»`, span(query), null);
console.log(`All ${passed} checks of the search in the chats passed`);
