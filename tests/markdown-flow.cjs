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
vm.runInContext(fs.readFileSync(path.join(root, 'composer-text.js'), 'utf8'), sandbox);
const longQuote = 'x'.repeat(6001);
const restored = window.ComposerText.prototype.parseRestored(`before\n> ${longQuote}\nafter\n\x60\x60\x60\n> code\n\x60\x60\x60`);
check('restoring interleaved quotes preserves long text and ignores fenced code', restored.length === 3 && restored[1].text === longQuote && restored[2].text.includes('> code'));
const userMd = window.Markdown.renderUser('Check **bold** and foo_bar_baz with 2*3*4 and `code_1`');
check('user markdown renders bold and inline code without turning snake_case or math into italics', /<strong>bold<\/strong>/.test(userMd) && /<code>code_1<\/code>/.test(userMd) && userMd.includes('foo_bar_baz') && !userMd.includes('<em>'), userMd);
const plain = window.Markdown.blocks('Ввод → **проверка** → вывод').join('');
check('bold inside one chip is untouched', /<strong>проверка<\/strong>/.test(plain) && !plain.includes('**'), plain);
// A drawing's label with quotes escaped as in code (DeepSeek: -->|"scanf(\"%d\", &a)"|) shows the quotes, no slashes.
const src = fs.readFileSync(path.join(root, 'diagram.js'), 'utf8'), from = src.indexOf('function cleanLabel(text) {');
const cleanLabel = vm.runInNewContext(`(${src.slice(from, from + src.slice(from).match(/^[\s\S]*?\r?\n\}/)[0].length)})`);
const label = cleanLabel('"scanf(\\"%d\\", &a)<br/>вы дали номер: 42"');
check('a drawing label keeps escaped quotes as quotes, without their slashes', label === 'scanf("%d", &a)\nвы дали номер: 42', JSON.stringify(label));

// Issue #70: Currency signs immediately after letters (R$, US$, CA$) must never open inline LaTeX math,
// while real inline math ($E = mc^2$, $x$) still renders.
sandbox.Tex = { render: s => `<tex>${s}</tex>` };
const brl = window.Markdown.blocks('Valores: R$ 273,00; R$ 150,00 e R$273,00 (taxa = 5%); R$ 150,00 e US$50_00; US$ 20').join('');
check('R$ and US$ currency amounts never turn into LaTeX math', !brl.includes('md-imath') && brl.includes('R$ 273,00') && brl.includes('R$ 150,00') && brl.includes('US$50_00'), brl);
const realMath = window.Markdown.blocks('Equation $E = mc^2$ and variable $x$ stay math, while $50 (a = b) and R$ 20 stay text.').join('');
check('real inline math still renders while $...R$ price pair does not', realMath.includes('<span class="md-imath"><tex>E = mc^2</tex></span>') && realMath.includes('<span class="md-imath"><tex>x</tex></span>') && realMath.includes('R$ 20'), realMath);

// Issue #70: <br> / <br/> / <br /> inside Markdown table cells renders as real line breaks,
// while `<br>` inside backticks and <br> in regular paragraphs remain escaped text.
const tbl = window.Markdown.blocks('| Item | Details |\n| --- | --- |\n| A | Line 1<br>Line 2<br />Line 3 |\n| B | Code `<br>` stays |').join('');
check('<br> inside table cells renders as line breaks while `<br>` in code stays escaped', tbl.includes('Line 1<br>Line 2<br>Line 3') && tbl.includes('<code>&lt;br&gt;</code>'), tbl);
const userTbl = window.Markdown.renderUser('| H |\n| --- |\n| One<br/>Two |');
check('<br/> inside user Markdown table cells renders as line break', userTbl.includes('One<br>Two'), userTbl);
const proseBr = window.Markdown.blocks('Use <br> in HTML.').join('');
check('<br> in plain prose stays escaped as literal text', proseBr.includes('&lt;br&gt;') && !proseBr.includes('<br>'), proseBr);

console.log(`\n${passed} checks passed${failed ? `, ${failed} failed` : ''}`);
process.exit(failed ? 1 : 0);
