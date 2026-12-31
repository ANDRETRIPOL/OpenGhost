'use strict';
// Which files an agent made, read out of a chat's messages (artifacts-core.js): what counts and what does not.
// Run: node tests/artifacts.cjs (in npm test)
const assert = require('node:assert/strict');
const Core = require('../artifacts-core.js');
let count = 0;
const check = (name, got, want = true) => { assert.deepEqual(got, want, name); count++; };

const call = (id, name) => ({ id, type: 'function', function: { name, arguments: '{}' } });
const step = (id, name, said) => [{ role: 'assistant', content: '', tool_calls: [call(id, name)] }, { role: 'tool', tool_call_id: id, content: said }];
const reply = (at, ...steps) => ({ role: 'assistant', content: 'Done', at, steps: steps.flat() });
const paths = files => files.map(file => file.path);

const chat = [
 { role: 'user', text: 'Hi', at: 1000, attachments: [{ name: 'Menu.pdf', size: 10 }, { name: 'text', pasted: { lines: 3 } }] },
 reply(2000, step('a', 'write_file', 'Created C:\\Work\\site\\index.html (40 lines)'), step('b', 'write_office', 'Created C:\\Work\\Report (final).docx (2 pages, 3 headings)'), step('c', 'edit_file', 'Edited C:\\Work\\mine.md, 1 place changed')),
 reply(3000, step('d', 'write_file', 'Rewrote C:\\work\\SITE\\index.html (44 lines)'), step('e', 'run_powershell', 'Created C:\\Work\\fake.html (1 lines)'), step('f', 'write_file', 'Error: the folder is read-only')),
 { ...reply(4000), made: [{ path: 'C:\\Work\\chart.png', at: 3900 }] },
];
const files = Core.filesOf(chat);
check('What the tools say was written, the latest first', paths(files.filter(file => !file.edited)), ['C:\\Work\\chart.png', 'C:\\Work\\site\\index.html', 'C:\\Work\\Report (final).docx']);
check('A file written twice is one, by its last time and reply', files.filter(file => /index/.test(file.path)).map(file => [file.at, file.index]), [[3000, 2]]);
check('One only changed is marked so', files.filter(file => file.edited).map(file => file.path), ['C:\\Work\\mine.md']);
check('The words of a command are no file', paths(files).some(place => place.includes('fake')), false);
check('On Linux the case of a name tells two files apart', Core.filesOf([reply(1, step('a', 'write_file', 'Created /home/u/A.md (1 lines)'), step('b', 'write_file', 'Created /home/u/a.md (1 lines)'))], { cased: true }).length, 2);
check('What the person sent, but not a pasted text', Core.sentOf(chat).map(({ item, index }) => [item.name, index]), [['Menu.pdf', 0]]);
check('The latest message first, its files in their order', Core.sentOf([{ role: 'user', attachments: [{ name: 'a' }, { name: 'b' }] }, { role: 'user', attachments: [{ name: 'c' }, { name: 'd' }] }]).map(({ item }) => item.name), ['c', 'd', 'a', 'b']);

for (const place of ['C:\\Users\\u\\AppData\\Local\\Temp\\x.html', '/tmp/x.pdf', '/private/var/folders/a/x.png', 'C:\\Temp\\x.docx', 'C:\\p\\node_modules\\a\\README.md', 'C:\\p\\.git\\x.txt', '/home/u/.hidden', 'site/index.html', '', null, 7]) check(`No result: ${place}`, Core.counts(place), false);
for (const place of ['C:\\Users\\u\\Desktop\\x.html', '\\\\server\\share\\x.xlsx', '/Users/u/Templates/x.pdf', 'D:\\temperature.csv', 'ogmedia://chat/abc/0123456789abcdef0123.png']) check(`A result: ${place}`, Core.counts(place));
check('A picture made in Chat, by what was asked', Core.filesOf([{ role: 'assistant', at: 5, media: [{ url: 'ogmedia://chat/abc/0123456789abcdef0123.png' }], mediaMeta: { prompt: 'A lighthouse' } }]).map(file => file.title), ['A lighthouse']);
check('Answers of several models too', Core.filesOf([{ role: 'multi', at: 5 }, { role: 'assistant', at: 6, responses: [{ steps: step('a', 'write_file', 'Created /home/u/one.md (1 lines)') }, null, { steps: null }] }]).length, 1);
check('Broken messages are passed over', Core.filesOf([null, {}, { role: 'assistant', steps: 'x' }, { role: 'assistant', steps: [null, { role: 'tool' }, { role: 'tool', tool_call_id: 'a', content: {} }], made: [null, {}, 5] }]), []);

const all = Core.gather([{ id: 'one', files: Core.filesOf(chat) }, { id: 'two', files: Core.filesOf([reply(9000, step('a', 'edit_file', 'Edited C:\\Work\\site\\index.html, 3 places changed'))]) }]);
check('A file of two chats is one, of the chat that touched it last', all.filter(file => /index/.test(file.path)).map(file => [file.chat, file.chats, file.at]), [['two', ['one', 'two'], 9000]]);
check('A file nobody made is the person\'s own', all.some(file => /mine/.test(file.path)), false);

check('Kinds', ['a.html', 'a.PDF', 'b.pptx', 'c.csv', 'd.svg', 'e.mp4', 'f.js', 'Makefile', 'g.zip', 'noext', '.env', 'a.b.xlsx'].map(Core.kindOf), ['page', 'doc', 'doc', 'sheet', 'image', 'media', 'code', 'code', 'other', 'code', 'code', 'sheet']);
check('Places a text names', Core.placesIn('Saved to "C:\\Users\\u\\My Desktop\\Report 1.xlsx" and `/Users/u/a b.pdf`, also C:\\out\\x.png, (D:\\y.csv). Not site/z.html, nor https://a.b/c.html or C:\\Temp\\q.html').sort(), ['/Users/u/a b.pdf', 'C:\\Users\\u\\My Desktop\\Report 1.xlsx', 'C:\\out\\x.png', 'D:\\y.csv']);
check('And none in nothing', [Core.placesIn(''), Core.placesIn(null)], [[], []]);
console.log(`artifacts: ${count} checks passed`);
