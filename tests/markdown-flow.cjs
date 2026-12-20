'use strict';
// A line of steps with arrows (markdown.js, flowParts) is drawn as chips; bold written across an arrow is closed in
// each chip, never left as a lone ** (seen on DeepSeek 2026-11-27: «**scanf кладёт → дай адрес (&)**»).
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? ` — ${detail}` : ''}`); };
const window = { I18n: { lang: 'ru', t: key => key }, matchMedia: () => ({ matches: false }) };
const sandbox = { window, console, I18n: window.I18n, document: { createElement: () => ({}) } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'highlight.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'markdown.js'), 'utf8'), sandbox);
const html = window.Markdown.blocks('Проще говоря: **scanf кладёт → дай адрес (`&`)**. **printf берёт → дай значение (без `&`)**.').join('');
check('a line with arrows is drawn as chips', /md-flow/.test(html) && (html.match(/md-chip/g) || []).length === 3);
check('bold across an arrow leaves no ** in any chip', !html.includes('**'), html);
check('...and stays bold on both sides of the arrow', /<strong>scanf кладёт<\/strong>/.test(html) && /<strong>дай адрес/.test(html) && /<strong>printf берёт<\/strong>/.test(html) && /<strong>дай значение/.test(html), html);
const details = window.Markdown.blocks('> [!DETAILS]\n> - **Тест**\n> - Проверка\n\nГотово').join('');
check('explicit work details start closed and keep the result outside', /^<p[^>]*>Готово<\/p><details class="md-work" data-nowave><summary>.*message.workDetails<\/summary><div class="md-work-body">.*<ul.*<strong>Тест<\/strong>.*<\/div><\/details>$/.test(details), details);
sandbox.Markdown = window.Markdown;
vm.runInContext(fs.readFileSync(path.join(root, 'stream-view.js'), 'utf8'), sandbox);
const reply = { querySelectorAll: () => [] };
const steps = ['Checking', 'Testing', 'Proceed?'].map(content => ({role: 'assistant', content, tool_calls: [{function: {name: 'read_file', arguments: 'private'}}]}));
window.StreamView.render(reply, 'Checking\n\nTesting\n\nProceed?\n\nDone', null, steps);
check('all prose above one private call list', (reply.innerHTML.match(/<details/g) || []).length === 1 && !reply.innerHTML.includes('private') && /Checking.*Testing.*Proceed\?.*Done.*<details.*read_file.*read_file.*read_file/.test(reply.innerHTML));
const run = Array.from({length: 10}, (_, i) => ({...steps[0], content: `> [!DETAILS]\n> progress ${i}`}));
const source = run.map(s => s.content).join('\n\n');
for (const calls of [[], run]) {
 window.StreamView.render(reply, source, null, calls);
 check(`one group for ten notes and ${calls.length} calls`, (reply.innerHTML.match(/<details/g) || []).length === 1 && (reply.innerHTML.match(/progress/g) || []).length === 10 && (reply.innerHTML.match(/read_file/g) || []).length === calls.length);
}
check('no flashing quote for a partial marker', window.Markdown.blocks('> [!DET', {live:true}).length === 0);
const note = '> [!NOTE]\n> Visible';
window.StreamView.render(reply, `${source}\n\n${note}`, null, [...run, {...steps[0],content:note}, {...steps[0],content:''}]);
check('callouts stay above one list including silent calls', /Visible.*<details.*md-work-count">12</.test(reply.innerHTML) && (reply.innerHTML.match(/<details/g) || []).length === 1);
check('tool names are escaped', !window.Markdown.toolList(['<img>']).includes('<img>'));
const plain = window.Markdown.blocks('Ввод → **проверка** → вывод').join('');
check('bold inside one chip is untouched', /<strong>проверка<\/strong>/.test(plain) && !plain.includes('**'), plain);
// A drawing's label with quotes escaped as in code (DeepSeek: -->|"scanf(\"%d\", &a)"|) shows the quotes, no slashes.
const src = fs.readFileSync(path.join(root, 'diagram.js'), 'utf8'), from = src.indexOf('function cleanLabel(text) {');
const cleanLabel = vm.runInNewContext(`(${src.slice(from, from + src.slice(from).match(/^[\s\S]*?\r?\n\}/)[0].length)})`);
const label = cleanLabel('"scanf(\\"%d\\", &a)<br/>вы дали номер: 42"');
check('a drawing label keeps escaped quotes as quotes, without their slashes', label === 'scanf("%d", &a)\nвы дали номер: 42', JSON.stringify(label));
console.log(`\n${passed} checks passed${failed ? `, ${failed} failed` : ''}`);
process.exit(failed ? 1 : 0);
