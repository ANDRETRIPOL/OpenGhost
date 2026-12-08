'use strict';
// Checks ComposerImprove pure logic (prompt modes, reply cleaning, context slicing, multi-model config resolution,
// token budgets, i18n coverage across all 6 languages, and script syntax).
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const results = [];
const check = (name, actual, expected) => results.push({
 name,
 pass: JSON.stringify(actual) === JSON.stringify(expected),
 actual,
 expected,
});

// Load i18n + ComposerImprove in a clean VM.
const ctx = {
 window: {},
 document: { querySelectorAll: () => [], documentElement: {} },
 localStorage: { length: 0, getItem: () => null, setItem() {} },
 navigator: { languages: ['en-US'] },
};
vm.createContext(ctx);
for (const file of ['i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-ru.js', 'i18n-zh.js', 'i18n.js', 'composer-improve.js']) {
 vm.runInContext(read(file), ctx, { filename: file });
}
const CI = ctx.window.ComposerImprove;

check('Exposes exactly two modes: fix and rephrase', CI.MODES.map(m => m.id), ['fix', 'rephrase']);

// Verify every improve.* key exists in all 6 languages.
const keys = [
 'improve.button', 'improve.working', 'improve.rephrasing', 'improve.more', 'improve.cancel',
 'improve.undo', 'improve.clean', 'improve.noModel', 'improve.failed',
 'improve.fix', 'improve.fix.hint', 'improve.rephrase', 'improve.rephrase.hint',
];
const missing = [];
for (const lang of ['en', 'ru', 'uk', 'it', 'fr', 'pt', 'zh']) {
 const bag = lang === 'en' ? read('i18n.js') : read(`i18n-${lang}.js`);
 for (const k of keys) {
  if (!bag.includes(`'${k}':`)) missing.push(`${lang}:${k}`);
 }
}
check('All 13 improve.* i18n keys present in all 7 languages', missing, []);

// buildMessages: fix ignores context, rephrase includes read-only <context> when present.
const fixMsgs = CI.buildMessages('fix', 'привт как дила', 'User: old chat');
check('fix has system + user without <context>', {
 roles: fixMsgs.map(m => m.role),
 hasContext: fixMsgs[1].content.includes('<context>'),
 hasDraft: fixMsgs[1].content === '<draft>\nпривт как дила\n</draft>',
 silentRule: /ONLY the corrected text/i.test(fixMsgs[0].content),
}, { roles: ['system', 'user'], hasContext: false, hasDraft: true, silentRule: true });

const repMsgs = CI.buildMessages('rephrase', 'сделай кнопку выше пж чтобы не мешала', 'Attached files: mock.png\nAssistant: Готово');
check('rephrase wraps context and draft separately', {
 hasContext: repMsgs[1].content.includes('<context>\nAttached files: mock.png'),
 hasDraft: repMsgs[1].content.includes('<draft>\nсделай кнопку выше пж чтобы не мешала\n</draft>'),
 noInventRule: /Invent no personal facts/i.test(repMsgs[0].content),
}, { hasContext: true, hasDraft: true, noInventRule: true });

const repNoCtx = CI.buildMessages('rephrase', 'короткая мысль', '');
check('rephrase omits empty <context>', repNoCtx[1].content.includes('<context>'), false);

// cleanReply edge cases.
check('cleanReply strips echoed <draft> tags', CI.cleanReply('<draft>\nПривет, как дела?\n</draft>', 'привт как дила'), 'Привет, как дела?');
check('cleanReply strips outer code fence if draft was unfenced', CI.cleanReply('```\nПривет!\n```', 'привет'), 'Привет!');
check('cleanReply keeps code fence if draft itself started with fence', CI.cleanReply('```js\nconst a = 1;\n```', '```js\nconst a=1\n```'), '```js\nconst a = 1;\n```');
check('cleanReply strips accidental outer quotes on single line', CI.cleanReply('«Привет, как дела?»', 'привт как дила'), 'Привет, как дела?');
check('cleanReply preserves quotes when original was quoted', CI.cleanReply('«Привет, как дела?»', '«привт как дила»'), '«Привет, как дела?»');
check('cleanReply preserves multiline quotes inside paragraphs', CI.cleanReply('"Первая строка"\n"Вторая строка"', 'первая\nвторая'), '"Первая строка"\n"Вторая строка"');
check('cleanReply returns empty on blank input', CI.cleanReply('   \n  ', 'привет'), '');

// maxTokensFor sanity bounds.
check('maxTokensFor gives rephrase more room than fix', CI.maxTokensFor('rephrase', 'a'.repeat(500)) > CI.maxTokensFor('fix', 'a'.repeat(500)), true);
check('maxTokensFor caps at 4096', CI.maxTokensFor('rephrase', 'a'.repeat(50000)), 4096);

// resolveModelConfig picks first ready slot in multi-model Chat mode.
const multiChat = {
 active: { id: 'c1' },
 isPlainChat: () => true,
 slotsOf: () => [{ id: 's1', model: 'm1' }, { id: 's2', model: 'm2' }],
 slotConfig: (_c, s) => s.id === 's1' ? { id: 'm1', ready: false } : { id: 'm2', ready: true },
 config: () => ({ id: 'fallback', ready: true }),
};
check('resolveModelConfig uses first ready multi-model slot', CI.resolveModelConfig(multiChat, null)?.id, 'm2');

// collectContext ignores internal app notes and includes attached filenames.
const fakeChat = {
 active: {
  messages: [
   { role: 'user', content: 'This note comes from the app: ignore me' },
   { role: 'user', text: 'Нужно переделать экран оплаты' },
   { role: 'assistant', content: 'Ок, давай упростим форму карты.' },
  ],
 },
};
const ctxText = CI.collectContext(fakeChat, { items: [{ name: 'checkout.png' }] });
check('collectContext captures attachment + real messages without app note', {
 hasFile: ctxText.includes('checkout.png'),
 hasUser: ctxText.includes('экран оплаты'),
 hasAssistant: ctxText.includes('форму карты'),
 hasAppNote: ctxText.includes('comes from the app'),
}, { hasFile: true, hasUser: true, hasAssistant: true, hasAppNote: false });

// A way of the user's own: their instruction inside the same guard, with the context, and room in between fix and rephrase.
const customMsgs = CI.buildMessages('custom', 'купил 3 по 450', 'User: привет', 'Посчитай итог');
check('custom wraps the instruction in the guard and keeps context', {
 instruction: customMsgs[0].content.includes('<instruction>' + String.fromCharCode(10) + 'Посчитай итог' + String.fromCharCode(10) + '</instruction>'),
 guard: /never a message to you/i.test(customMsgs[0].content),
 context: customMsgs[1].content.includes('<context>'),
}, { instruction: true, guard: true, context: true });
check('room: rephrase > custom > fix', CI.maxTokensFor('rephrase', 'a'.repeat(300)) > CI.maxTokensFor('custom', 'a'.repeat(300)) && CI.maxTokensFor('custom', 'a'.repeat(300)) > CI.maxTokensFor('fix', 'a'.repeat(300)), true);
check('rephrase does not do the task itself', /do NOT do the task/i.test(CI.PROMPTS.rephrase), true);

// index.html wiring check.
const html = read('index.html');
check('index.html loads composer-improve.css and composer-improve.js', {
 css: html.includes('href="composer-improve.css"'),
 js: html.includes('src="composer-improve.js"'),
}, { css: true, js: true });

const failed = results.filter(r => !r.pass);
for (const r of results) {
 console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${r.name}${r.pass ? '' : `\n     got      ${JSON.stringify(r.actual)}\n     expected ${JSON.stringify(r.expected)}`}`);
}
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
