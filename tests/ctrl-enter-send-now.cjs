'use strict';
// Ctrl+Enter: a message sent to an agent at work is read at once, as the "Send now" button under a waiting message does.
// Real chat.js in a VM; the screen, the store and the agent's work are stand-ins.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const check = (name, got, want = true) => { assert.deepEqual(plain(got), plain(want), name); passed++; };

// The key of each system: Command on a Mac, Control on Windows and Linux, and nobody's Enter with the other one.
for (const [platform, own, other, label] of [['darwin', 'metaKey', 'ctrlKey', '⌘ Enter'], ['win32', 'ctrlKey', 'metaKey', 'Ctrl+Enter'], ['linux', 'ctrlKey', 'metaKey', 'Ctrl+Enter']]) {
  const page = { window: { openghost: { platform }, matchMedia: () => ({ matches: true }) }, navigator: { platform: '' }, WeakMap, document: {} };
  vm.createContext(page); vm.runInContext(read('queued-ring.js'), page);
  const { enter, KEYS } = page.window.QueuedRing, press = (more = {}) => enter({ key: 'Enter', ...more });
  check(`${platform}: Enter sends, ${label} sends now`, [press(), press({ [own]: true }), press({ [other]: true }), KEYS], ['send', 'now', '', label]);
  check(`${platform}: Shift, Alt and a word being composed are left alone`, [press({ shiftKey: true, [own]: true }), press({ altKey: true, [own]: true }), press({ isComposing: true }), enter({ key: 'a', [own]: true })], ['', '', '', '']);
}

const spent = [], puts = [], ran = [], cancelled = [];
const QueuedRing = { put: (bubble, actions) => puts.push({ bubble, actions }), lift() {}, spend: bubble => spent.push(bubble) };
const AgentTools = { shell: 'powershell', needsApproval: () => false, place: (cwd, file) => file, cancel: id => { cancelled.push(id); } };
const MessageFold = { settle() {} };
const c = { window: { QueuedRing, AgentTools }, QueuedRing, MessageFold, AgentTools, AgentLine: { deed: () => ({}) }, console, AbortController, DOMException, setTimeout, clearTimeout, I18n: { t: key => key } };
vm.createContext(c);
vm.runInContext(read('chat.js'), c);
const { Chat } = c.window;

function fixture({ turn = false, writing = false } = {}) {
  spent.length = 0; puts.length = 0; ran.length = 0;
  const chat = Object.create(Chat.prototype), made = [];
  const conv = { id: 'c1', record: { id: 'c1' }, messages: [], list: { append() {}, querySelectorAll: () => [] } };
  Object.assign(chat, {
    active: conv, slotsOf: () => [], config: () => ({ ready: true, provider: 'fixture', effort: 'high' }), economyOf: () => false, ghostOf: () => '',
    pendingMulti: () => null, forget() {}, library: { update() {}, create() {} }, main: { classList: { remove() {} } },
    userMessage: prompt => { const bubble = { prompt, el: { before() {} } }; made.push(bubble); return bubble; },
    assistantMessage: () => ({ el: { before() {} } }), dismissGhost() {}, followBottom() {},
    run: (_conv, prompt, _config, bubble) => ran.push({ text: prompt.text, bubble }),
  });
  if (turn) conv.turn = { id: 7, controller: new AbortController(), step: new AbortController(), queue: [], approvals: new Set(), part: { view: {} }, next: null, writing, multi: false };
  return { chat, conv, made };
}

// ---- No agent at work: Ctrl+Enter is an ordinary send
let f = fixture();
check('Ctrl+Enter with an idle chat sends the message', f.chat.send('Привет', [], { now: true }), true);
check('It starts a turn as Enter does, and nothing is queued or spent', [ran.map(r => r.text), f.conv.turn, spent, puts], [['Привет'], null, [], []]);

// ---- The agent is at work: Enter queues the message and leaves the step alone
f = fixture({ turn: true });
check('Enter sends while the agent works', f.chat.send('Обычное сообщение'), true);
check('It waits in the queue, the step goes on, and the turn is not told to read it now', [f.conv.turn.queue.length, f.conv.turn.queue[0].bubble, !!f.conv.turn.urgent, f.conv.turn.step.signal.aborted, spent.length], [1, f.made[0], false, false, 0]);
check('The waiting message gets its ring with Send now and Cancel', [puts.length, puts[0].bubble, typeof puts[0].actions.now, typeof puts[0].actions.remove], [1, f.made[0], 'function', 'function']);

// ---- The Send now button under a waiting message does the same
puts[0].actions.now();
check('The button sends the message now: the step is cut and the turn reads it next', [f.conv.turn.urgent, f.conv.turn.step.signal.aborted, spent], [true, true, [f.made[0]]]);

// ---- Ctrl+Enter: the message is read at once
f = fixture({ turn: true });
check('Ctrl+Enter sends while the agent works', f.chat.send('Правка: сделай короче', [], { now: true }), true);
const correction = f.made[0];
check('The message joins the queue and the turn is told to read it now', [f.conv.turn.queue.length, f.conv.turn.queue[0].bubble, f.conv.turn.urgent], [1, correction, true]);
check('The step under way is cut for it', f.conv.turn.step.signal.aborted, true);
check('Its Send now button is spent at once, as if pressed', spent, [correction]);
check('Nothing is left running', cancelled, []);

// ---- While the model writes, the sentence is let finish; the message is read as soon as it is out
f = fixture({ turn: true, writing: true });
check('Ctrl+Enter while the model writes sends the message', f.chat.send('Поправка на лету', [], { now: true }), true);
check('The message waits for the sentence, marked to go next, and its button is spent', [f.conv.turn.queue.length, f.conv.turn.urgent, f.conv.turn.step.signal.aborted, spent], [1, true, false, [f.made[0]]]);

// ---- A message the agent no longer waits for is not sent again
f = fixture({ turn: true });
const stale = { el: {} };
f.chat.sendNow(f.conv, stale);
check('Send now of a message not in the queue does nothing', [f.conv.turn.urgent, f.conv.turn.step.signal.aborted, spent], [undefined, false, []]);

// ---- Several models answering at once: streaming lanes are stopped and the message goes next
f = fixture({ turn: true });
f.conv.turn.multi = true;
const lane = { state: 'streaming', controller: new AbortController(), tool: null };
f.conv.turn.lanes = new Map([['m1', lane], ['m2', { state: 'done' }]]);
const bubble = f.chat.interject(f.conv, { text: 'Сразу всем', attachments: [] });
check('interject hands back the bubble it made', [bubble, f.conv.turn.queue[0].bubble], [f.made[0], f.made[0]]);
f.chat.sendNow(f.conv, bubble);
check('Send now for several models stops streaming lanes, goes next and spends the button', [f.conv.turn.urgent, f.conv.turn.sendQueuedAfter, lane.controller.signal.aborted, spent], [true, true, true, [bubble]]);

console.log(`ctrl-enter-send-now: ${passed} checks passed`);