'use strict';
// The work of a turn folds away under its final answer (work-fold.js), so the agent is told to write that answer for
// someone who sees nothing else, and gets a line for each picture it showed to put into it. The real modules in a sandbox.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), want, name); passed++; };

const kept = { file: async (chat, file) => file.includes('gone') ? { error: 'no such file' } : { url: `ogpic://chat/${chat}/a1.png` }, web: async chat => ({ url: `ogpic://chat/${chat}/b2.png`, page: 'https://shop.test/item (1)' }) };
const c = { window: { openghost: { pictures: kept } }, console, AbortController, DOMException, setTimeout, clearTimeout, I18n: { t: key => key }, AgentTools: { place: (cwd, file) => `${cwd}/${file}` } };
vm.createContext(c);
vm.runInContext(read('work-fold.js'), c);
vm.runInContext(read('chat.js'), c);
const { Chat, WorkFold } = c.window;

(async () => {
 const chat = Object.create(Chat.prototype);
 Object.assign(chat, { library: { isProtected: () => false }, dismissGhost() {} });
 const entry = { role: 'assistant', content: 'Looking.', steps: [] }, view = { stream: { push(text) { view.shown = text; } } };
 const turn = { controller: new AbortController(), part: { entry, view } };
 const show = pictures => chat.usePictures({ id: 'c1' }, turn, view, { pictures }, { cwd: 'C:/p' });
 const said = await show([{ path: 'one.png', caption: 'Front [pads]' }, { url: 'https://shop.test/x.png', caption: 'The disc' }, { path: 'gone.png', caption: 'Nothing' }]);
 const lines = ['![Front pads](ogpic://chat/c1/a1.png)', '[![The disc](ogpic://chat/c1/b2.png)](https://shop.test/item%20%281%29)'];
 check('The pictures are shown at once, under what was said', view.shown, `Looking.\n\n${lines.join('\n')}`);
 check('The agent gets the same line for each shown, and none for one that was not', said.split('\n').slice(-2), lines);
 check('It is told that they fold away with the work', /fold away with the work/.test(said));
 check('With nothing shown there is no word about lines', /fold/.test(await show([{ path: 'gone.png', caption: 'Nothing' }])), false);

 // An answer that brings one back holds it after the fold.
 const answer = `Take these.\n\n${lines[0]}`;
 entry.steps.push({ role: 'tool', content: said }, { role: 'assistant', content: answer });
 entry.content += `\n\n${answer}`;
 entry.finalAt = WorkFold.answerStart(entry);
 check('A picture brought back stands in the open answer', WorkFold.split(entry).answer, answer);

 const prompt = read('agent-prompt.js');
 check('The agent knows that only the final answer stays open', /Only your final answer stays open once you finish/.test(prompt) && /never point "above"/.test(prompt));
 check('No note leaves a short line in the place of the answer', [/end your turn without writing anything, and the one you gave stands/.test(read('chat.js')), /short line after it/.test(read('plan-proof.js'))], [true, false]);
 // A fork owns its pictures: the lines in its steps lead to them too.
 const library = read('library.js');
 check('A fork’s steps lead to its own pictures', /steps: moveSteps\(entry\.steps\)/.test(library));
 console.log(`answer-stands-alone: ${passed} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
