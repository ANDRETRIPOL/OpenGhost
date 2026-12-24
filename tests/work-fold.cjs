'use strict';
// The answer a finished turn ends with and the work said on its way to it (work-fold.js): after the turn the chat
// folds the work under the answer, and this tells where the answer begins. Real work-fold.js in a sandbox.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let count = 0;
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };

const box = { window: {}, console };
box.window.window = box.window;
vm.createContext(box);
vm.runInContext(read('work-fold.js'), box, { filename: 'work-fold.js' });
const { answerStart, split } = box.window.WorkFold;

const said = (content, tool = false) => ({ role: 'assistant', content, ...(tool ? { tool_calls: [{ id: 'c1', function: { name: 'list_files', arguments: '{}' } }] } : {}) });
const reply = (content, steps, finalAt) => ({ role: 'assistant', content, steps, ...(finalAt === undefined ? {} : { finalAt }) });

const one = reply('Смотрю файлы.\n\nГотово: вот ответ.', [{ role: 'tool', content: 'x' }, said('Готово: вот ответ.')]);
const at = answerStart(one), parts = split({ ...one, finalAt: at });
check('The answer is the last step that asked for nothing more', at === one.content.indexOf('Готово'));
check('The work is what was said before the answer', parts.work === 'Смотрю файлы.');
check('The answer alone is without the work', parts.answer === 'Готово: вот ответ.');
check('A reply that is only the answer starts at its first word', answerStart(reply('Готово.', [said('Готово.')])) === 0);
check('A turn that stopped on a tool call has no answer to fold at', answerStart(reply('Смотрю файлы.', [said('Смотрю файлы.', true)])) === -1);
check('A reply whose last step asked for a tool has no answer yet', answerStart(reply('Смотрю файлы.\n\nЕщё.', [said('Смотрю файлы.'), said('Ещё.', true)])) === -1);
check('A reply that does not end with its last step has no answer to fold at', answerStart(reply('Другое.', [said('Готово.')])) === -1);
check('A turn never marked as folded is shown whole', split(one) === null);
check('An entry without words has nothing to fold', split({ ...one, content: '', finalAt: 0 }) === null);
check('A place saved past the end folds nothing', split(reply('Другое.', [said('Готово.')], 999)) === null);

// A widget's state kept in its fence is written into the reply's words when the turn is saved: the answer's fence can
// change after the fold was marked, and the work's fence can move the answer's start.
const answerRewritten = reply('Работа.\n\n[timer: start=1]', [said('[timer: start=0]')], 9);
const afterAnswer = split(answerRewritten);
check('A widget state changed in the answer keeps the fold', afterAnswer.work === 'Работа.' && afterAnswer.answer === '[timer: start=1]', JSON.stringify(afterAnswer));
const workRewritten = reply('Работа подольше.\n\nГотово.', [said('Готово.')], 9);
const afterWork = split(workRewritten);
check('A widget state changed in the work still leaves the answer whole', afterWork.work === 'Работа подольше.' && afterWork.answer === 'Готово.', JSON.stringify(afterWork));
const folded = split(reply('Готово.', [said('Готово.')], 0));
check('A folded answer with no work before it is the whole text', folded.work === '' && folded.answer === 'Готово.');

// Trailing whitespace / newline in entry.content still matches the final answer cleanly.
const trailing = reply('Смотрю файлы.\n\nГотово: вот ответ.\n  ', [{ role: 'tool', content: 'x' }, said('Готово: вот ответ.')]);
const trailingAt = answerStart(trailing), trailingParts = split({ ...trailing, finalAt: trailingAt });
check('Trailing newline in content still detects answerStart', trailingAt === trailing.content.indexOf('Готово'));
check('Trailing newline split preserves clean work and answer', trailingParts.work === 'Смотрю файлы.' && trailingParts.answer === 'Готово: вот ответ.');

// MessageDates.sync ignores .is-work-hidden elements and places a new-day marker above .work-fold, not between it and the answer.
const datesBox = {
 window: { I18n: { lang: 'en' } },
 console,
 document: {
  createElement(tag) {
   const classes = new Set();
   const attrs = new Map();
   const node = {
    tagName: tag.toUpperCase(),
    className: '',
    dataset: {},
    hidden: false,
    children: [],
    parentNode: null,
    classList: {
     add: (...c) => c.forEach(x => classes.add(x)),
     remove: (...c) => c.forEach(x => classes.delete(x)),
     contains: c => classes.has(c) || node.className.split(/\s+/).includes(c),
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    hasAttribute(k) { return attrs.has(k) || (k === 'data-message-at' && 'messageAt' in node.dataset); },
    append(...kids) { for (const k of kids) { k.parentNode = node; node.children.push(k); } },
    insertBefore(child, ref) {
     if (child.parentNode === node) node.children.splice(node.children.indexOf(child), 1);
     child.parentNode = node;
     const i = node.children.indexOf(ref);
     if (i < 0) node.children.push(child);
     else node.children.splice(i, 0, child);
    },
    remove() { if (node.parentNode) { const i = node.parentNode.children.indexOf(node); if (i >= 0) node.parentNode.children.splice(i, 1); node.parentNode = null; } },
    get firstElementChild() { return node.children[0] || null; },
    get previousElementSibling() { const a = node.parentNode?.children || []; const i = a.indexOf(node); return i > 0 ? a[i - 1] : null; },
    get nextElementSibling() { const a = node.parentNode?.children || []; const i = a.indexOf(node); return i >= 0 && i < a.length - 1 ? a[i + 1] : null; },
   };
   return node;
  },
 },
};
datesBox.window.window = datesBox.window;
vm.createContext(datesBox);
vm.runInContext(read('message-dates.js'), datesBox, { filename: 'message-dates.js' });
const { sync: syncDates } = datesBox.window.MessageDates;

const list = datesBox.document.createElement('div');
const makeRow = (cls, at) => {
 const el = datesBox.document.createElement('div');
 el.className = cls;
 if (at != null) el.dataset.messageAt = String(at);
 return el;
};
const day1 = new Date(2026, 11, 19, 23, 55).getTime();
const day2a = new Date(2026, 11, 20, 0, 1).getTime();
const day2b = new Date(2026, 11, 20, 0, 2).getTime();
const userRow = makeRow('message is-user', day1);
const foldBtn = makeRow('work-fold', null);
const hiddenWork = makeRow('message is-assistant is-work-hidden', day2a);
const finalRow = makeRow('message is-assistant', day2b);
list.append(userRow, foldBtn, hiddenWork, finalRow);
syncDates(list);
const day2Marker = list.children.filter(el => el.classList.contains('thread-day'))[1];
check('Midnight date separator sits above .work-fold, not between button and answer', day2Marker && day2Marker.nextElementSibling === foldBtn);

// chat.js wiring checks for copyText & secondOpinion cleanup
const chatSrc = read('chat.js');
check('copyText returns only final answer when turn work is folded', chatSrc.includes('const isFolded = foldBtn ? foldBtn.getAttribute(\'aria-expanded\') !== \'true\'') && chatSrc.includes('if (split) return split.answer;'));
check('secondOpinion removes orphaned work-fold button and measures visible element', chatSrc.includes('const visibleEl = els.find(el => !el.classList.contains(\'is-work-hidden\')) || els.at(-1);') && chatSrc.includes('foldBtn.remove();'));

// SelectionMenu supports selecting inside expanded .message-work as well as across .message-work -> .message-content
const selSrc = read('selection-menu.js');
check('SelectionMenu includes expanded .message-work in SOURCE selector',
 selSrc.includes("const SOURCE = '.message.is-assistant :is(.message-content, .message-work)';"));
check('SelectionMenu supports selection spanning .message-work and .message-content within the same reply',
 selSrc.includes("if (start && end && start.closest('.message') === end.closest('.message')) return { box: start.closest('.message'), range };"));

// desktop/tools.js pageRequest safely handles non-ByteString (Unicode > 255) HTTP response headers without throwing uncaught exceptions
const toolsSrc = read('desktop/tools.js');
check('desktop/tools.js wraps response header append with ByteString fallback',
 toolsSrc.includes("head.append(name, str.replace(/[^\\x00-\\xff]/g, '?'))"));
{
 const head = new Headers();
 const bad = 'session=abc' + '\u2026' + 'xyz';
 let threw = false;
 try { head.append('x-test', bad); } catch {
  try { head.append('x-test', bad.replace(/[^\x00-\xff]/g, '?')); } catch { threw = true; }
 }
 check('Non-ByteString header value (U+2026) sanitizes cleanly into Headers without throwing', !threw && head.get('x-test') === 'session=abc?xyz');
}

// The work closes up before the reader's eyes (WorkFold.away); where nothing can be seen, it goes at once.
check('Without a chat on the screen the work is hidden at once', box.window.WorkFold.away([{}], {}) === null);
{
 const chat = require('fs').readFileSync(require('path').join(__dirname, '../chat.js'), 'utf8');
 check('Only a reply finished just now is folded softly', /if \(live\) close\(true\); else for \(const el of hidden\) el\.classList\.add\('is-work-hidden'\)/.test(chat));
 check('The answer already drawn is not drawn anew when its work is folded', chat.includes('before.append(...drawn.slice(0, first))'));
}

console.log(`\n${count} checks passed`);
