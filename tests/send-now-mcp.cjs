'use strict';
// A message sent now does not cut a call of a connected service (MCP): it goes on in the background, as a command does,
// and its result comes back to the agent (chat.js, sendNow, useTool, keepRunning). The real chat.js; tools are stand-ins.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const check = (name, got, want = true) => { assert.deepEqual(plain(got), plain(want), name); passed++; };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

const cancelled = [], calls = new Map(), MCP = { isTool: name => name.startsWith('mcp__') };
const AgentTools = {
 shell: 'powershell', needsApproval: () => false, place: (cwd, file) => file, cancel: id => { cancelled.push(id); calls.get(id)?.(`Error: ${id} cancelled`); },
 run: (name, args, { id }) => new Promise(resolve => calls.set(id, resolve)),
};
const c = { window: { MCP, AgentTools }, MCP, AgentTools, AgentLine: { deed: () => ({}) }, console, AbortController, DOMException, setTimeout, clearTimeout, I18n: { t: key => key } };
vm.createContext(c);
vm.runInContext(read('chat.js'), c);
const { Chat } = c.window, { TOOL_NOTES, UNDONE } = Chat.internals;

function fixture() {
 const chat = Object.create(Chat.prototype), conv = { id: 'c1', record: {}, messages: [] }, woken = [];
 const turn = { controller: new AbortController(), queue: [], parts: [], part: { entry: {}, view: {} }, approvals: new Set() };
 conv.turn = turn;
 chat.tools = 0;
 chat.proved = [];
 Object.assign(chat, {
  cwd: () => 'C:/p', seat: () => null, browserOf: () => null, modeOf: () => 'full', attachedFiles: () => [], library: { chat: () => ({}) }, agent: () => true, config: () => ({ ready: true }),
  ruleBefore: async () => null, say() {}, showLine() {}, hideLine() {}, onChange() {}, planWatch: () => false,
  proveStep: (_conv, name, _args, output) => { chat.proved.push([name, output]); }, resume: one => woken.push(one.id),
 });
 chat.newStep(turn);
 const call = (name, args = {}) => chat.useTool(conv, turn, turn.part.view, { id: 'k', function: { name, arguments: JSON.stringify(args) } });
 const sendNow = () => { const bubble = {}; turn.queue.push({ prompt: {}, bubble }); chat.sendNow(conv, bubble); };
 return { chat, conv, turn, woken, call, sendNow };
}

(async () => {
 // ---- A call under way
 let f = fixture(), step = f.call('mcp__notion__create_page', { title: 'Plan' });
 await tick(); await tick();
 const id = f.turn.tool;
 f.sendNow();
 check('The agent is told the call goes on', await step, TOOL_NOTES.backgroundCall);
 check('Nothing is cancelled', cancelled, []);
 check('It counts as no work done yet, and leads to the message', UNDONE.has(TOOL_NOTES.backgroundCall));
 check('The chat is still at work', f.chat.jobsRunning(f.conv));
 check('Nothing is told before it ends', f.chat.backgroundNotes(f.conv), []);
 f.conv.turn = null;
 calls.get(id)({ text: 'Created page 42', images: [{ label: 'page', url: 'data:image/png;base64,AA' }] });
 await tick(); await tick();
 check('Its end wakes an agent that has finished', f.woken, ['c1']);
 check('It counts for the plan with its real result', f.chat.proved, [['mcp__notion__create_page', 'Created page 42']]);
 const notes = f.chat.backgroundNotes(f.conv);
 check('The note holds the call and its result', [notes[0].content.startsWith(TOOL_NOTES.backgroundCallDone), /mcp__notion__create_page \{"title":"Plan"\}/.test(notes[0].content), /Created page 42$/.test(notes[0].content)], [true, true, true]);
 check('Its pictures come with it', notes[1].content.at(-1).image_url.url, 'data:image/png;base64,AA');
 check('It is told once', f.chat.backgroundNotes(f.conv), []);

 // ---- End stops it
 f = fixture(); step = f.call('mcp__mail__send', {});
 await tick(); await tick();
 const sent = f.turn.tool;
 f.sendNow(); await step;
 f.chat.stopJobs(f.conv);
 check('End stops it and says it may have done its work', [cancelled.splice(0), f.chat.backgroundNotes(f.conv)[0].content.startsWith(TOOL_NOTES.backgroundCallStopped)], [[sent], true]);

 // ---- What was so before stays so
 f = fixture(); step = f.call('web_search', { query: 'x' });
 await tick(); await tick();
 const search = f.turn.tool;
 f.sendNow();
 check('A search is still cut', [await step, cancelled.splice(0)], [TOOL_NOTES.cut, [search]]);
 f = fixture(); f.sendNow();
 check('A call not started yet is not started', [f.chat.heldForMessage(f.turn, 'mcp__mail__send'), f.chat.heldForMessage(f.turn, 'powershell')], [true, false]);
 f = fixture();
 check('A command keeps its own words', f.chat.keepRunning(f.conv, { id: 'j', args: { command: ' npm test ' }, running: Promise.resolve('Exit code 0') }), TOOL_NOTES.background);
 await tick(); await tick();
 check('And its own note', f.chat.backgroundNotes(f.conv)[0].content, `${TOOL_NOTES.backgroundDone}\nnpm test\n\nExit code 0`);
 console.log(`send-now-mcp: ${passed} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
