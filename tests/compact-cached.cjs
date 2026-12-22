'use strict';
// A chat that fills up in the middle of its work is summarized by the request it just made with a word added, so its
// provider reads it from the cache (Chat.digest). The real request, compaction and provider modules; the services, the
// page and the disk are stand-ins. Everything that is not that case goes the way it always went.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), Module = require('node:module');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(JSON.parse(JSON.stringify(got ?? null)), JSON.parse(JSON.stringify(want)), name); passed++; };

let now = 1_800_000_000_000;
class Clock extends Date { static now() { return now; } }
const c = { window: {}, console, AbortController, DOMException, setTimeout, clearTimeout, Date: Clock, I18n: { t: key => key }, Skills: { blocks: () => '', refresh: async () => {} }, Usage: { parts: () => null }, UserContext: { pictures: () => [] }, Providers: {} };
vm.createContext(c);
vm.runInContext(read('agent-plan.js'), c);
c.AgentPlan = c.window.AgentPlan;
vm.runInContext(read('chat.js'), c);
const { Chat, SideChat } = c.window;
const LONG = `SUMMARY ${'every fact kept '.repeat(40)}`, TOOLS = [{ type: 'function', function: { name: 'read_file', description: 'r', parameters: {} } }];
const failure = (status, code = '') => Object.assign(new Error('CONTROLLED'), { status, code });
const user = content => ({ role: 'user', content });

// A chat on a model with a window of a million that has just made a request: `used` tokens, `share` of them from the cache.
async function fixture({ used = 905000, share = 0.97, provider = 'anthropic', effort = 'high', output = 64000, window = 1000000, messages, step } = {}) {
 const sent = { stream: [], digest: [], complete: [] }, record = { id: 'f', model: 'm', effort, named: true };
 const entry = { role: 'assistant', content: '', steps: [], model: 'm' };
 const conv = { id: 'f', record, messages: [...(messages || [user('Do the task NONCE')]), entry], tokens: 0, list: { append() {} } };
 const view = () => ({ el: { hidden: true, before() {}, classList: { remove() {} }, querySelector: () => null }, stream: { finish: async () => {}, push() {}, checkpoint() {} }, status: { remove() {} } });
 const config = { id: 'm', provider, window, output, effort, speed: 'standard', ready: true };
 const chat = Object.create(Chat.prototype), turn = { config, controller: new AbortController(), queue: [], approvals: new Set(), parts: [], part: { entry, view: view() } };
 conv.turn = turn;
 Object.assign(chat, {
  active: conv, nodes: new Map(), modelOf: one => one.record.model, config: () => config, agent: () => false, isPlainChat: () => false,
  settings: { find: id => ({ name: id }), windowOf: () => window, configFor: () => config, setModel() {} }, library: { chat: () => record, update: (_id, change) => Object.assign(record, change) },
  system: async () => ['SYSTEM ONE', 'SYSTEM TWO'], notes: () => [user('note from the app')], backgroundNotes: () => [], browserControlNotes: () => [], activeTools: () => TOOLS, session: () => 'session-1', stepSignal: () => turn.controller.signal,
  compactNotice: () => ({}), finishNotice(notice, ok) { chat.ended = ok; }, closePart() {}, openPart(_conv, one) { const next = { role: 'assistant', content: '', steps: [], model: 'm' }; one.part = { entry: next, view: view() }; conv.messages.push(next); },
  followBottom() {}, save() {}, showGhost() {}, dismissGhost() {}, think() {}, rules: async () => chat.held || null, summarize(_conv, one) { chat.pending = chat.loop(conv, one); },
 });
 c.Providers.stream = async (_config, options) => { sent.stream.push(options); return { content: '', toolCalls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{}' } }], finishReason: 'tool_calls', usage: { prompt_tokens: used, completion_tokens: 0, total_tokens: used, cached_tokens: Math.round(used * share) } }; };
 c.Providers.digest = async (_config, options) => { sent.digest.push(options); options.onUsage?.({ prompt_tokens: used, completion_tokens: 900 }); return chat.answer?.(options) ?? { text: LONG, whole: true }; };
 c.Providers.complete = async (_config, options) => { sent.complete.push(options); if (chat.refuse) throw chat.refuse; return `OLD WAY ${LONG}`; };
 await chat.request(conv, turn);
 entry.steps.push(step || { role: 'tool', tool_call_id: 'c1', content: 'the result of the tool' });
 const made = () => conv.messages.findLast(item => item.role === 'compact');
 return { chat, conv, turn, config, sent, made, ways: () => [sent.digest.length, sent.complete.length], go: () => chat.compactIfNeeded(conv, turn) };
}

(async () => {
 // ---- The cache is alive
 let f = await fixture();
 await f.go();
 check('A full chat at work is summarized by its own request, once', f.ways(), [1, 0]);
 const before = f.sent.stream[0], after = f.sent.digest[0], bare = list => list.map(({ cache, ...message }) => message);
 check('It begins with the last request word for word', bare(after.messages).slice(0, before.messages.length), bare(before.messages));
 check('Then what came after it, and the app’s word at the end', after.messages.slice(before.messages.length).map(message => message.role), ['assistant', 'tool', 'user']);
 check('With the same tools and the same session', [after.tools, after.session], [TOOLS, 'session-1']);
 check('The mark of the cache stands where the last request ended', after.messages.findIndex(message => message.cache), before.messages.length - 1);
 check('The word asks for the summary with the instructions it always has', [/do not call any tool/.test(after.messages.at(-1).content), after.messages.at(-1).content.includes('Write a dense summary in the language')], [true, true]);
 check('The summary takes its place in the chat, the turn goes on', [f.made().summary, f.made().cached, f.made().resume, f.chat.ended], [LONG, true, true, true]);
 check('After it the chat’s new start is in no cache yet', f.conv.warm, null);

 // ---- What each provider gets of it
 const load = Module._load;
 Module._load = function (name, ...rest) { return name === 'electron' ? { app: { getPath: () => '', getVersion: () => '1' } } : load.call(this, name, ...rest); };
 const { build } = require('../desktop/anthropic');
 const claude = { model: 'claude-opus-5-6', thinking: 'adaptive', effort: 'high', output: 64000, tools: TOOLS };
 const first = build({ ...claude, messages: before.messages }), second = build({ ...claude, messages: after.messages, aside: true, maxTokens: after.maxTokens });
 check('Claude: instructions, tools and thinking are the same to a letter', [second.system, second.tools, second.thinking, second.output_config], [first.system, first.tools, first.thinking, first.output_config]);
 check('Claude: a cache nobody will read is not paid for', [!!first.cache_control, !!second.cache_control], [true, false]);
 const bodies = [], ds = { window: {}, console, TextDecoderStream, I18n: { t: key => key, has: () => false }, fetch: async (_url, init) => { bodies.push(JSON.parse(init.body)); return new Response('data: {"choices":[{"delta":{"content":"x"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'); } };
 vm.createContext(ds);
 vm.runInContext(read('deepseek.js'), ds);
 for (const messages of [before.messages, after.messages]) await ds.window.DeepSeek.streamChat({ key: 'k', model: 'd', effort: 'high', messages, tools: TOOLS });
 check('DeepSeek: the new request starts with the whole old one', JSON.stringify(bodies[1].messages).startsWith(JSON.stringify(bodies[0].messages).slice(0, -1)));
 check('DeepSeek: with the same tools and thinking', [bodies[1].tools, bodies[1].thinking, bodies[1].reasoning_effort], [bodies[0].tools, bodies[0].thinking, bodies[0].reasoning_effort]);

 // ---- The cache is not there: the old way, unchanged
 const old = async (name, options, change = () => {}) => { const one = await fixture(options); await change(one); await one.go(); check(name, [one.ways(), one.made().cached ?? false, one.made().summary.startsWith('OLD WAY')], [[0, 1], false, true]); return one; };
 await old('The provider read little of the last request from its cache', { share: 0.2 });
 await old('The provider says nothing of a cache', { share: 0 });
 await old('A tool worked longer than the cache lives', {}, () => { now += 5 * 60000; });
 await old('The effort was changed since', {}, one => { one.turn.config = { ...one.config, effort: 'low' }; });
 await old('Another model answers since', {}, one => { one.turn.config = { ...one.config, id: 'other' }; });
 await old('A model on the user’s own computer', { provider: 'local' });
 await old('Copilot keeps its sessions itself', { provider: 'copilot' });
 await old('The app was started anew', {}, one => { one.conv.warm = undefined; });
 await old('No room for the summary is left in the window', { used: 985000 });
 await old('A window of 200K filled to its end leaves too little room', { used: 186000, window: 200000 });
 f = await fixture({ provider: 'deepseek' });
 now += 20 * 60000;
 await f.go();
 check('DeepSeek’s cache lives longer, and is used longer', f.ways(), [1, 0]);

 // ---- The answer is not a summary: the old way takes over in the same moment
 for (const [name, answer] of [['The model called a tool', { text: LONG, whole: false }], ['The answer was a few words', { text: 'Sure, going on.', whole: true }], ['The answer was empty', { text: '', whole: true }]]) {
  f = await fixture();
  f.chat.answer = () => answer;
  await f.go();
  check(`${name}: summarized the old way after it`, [f.ways(), f.made().cached ?? false, f.made().summary.startsWith('OLD WAY')], [[1, 1], false, true]);
 }
 f = await fixture();
 f.chat.answer = () => { throw failure(400); };
 await f.go();
 check('The provider turned that request down for its shape: the old way after it', [f.ways(), f.chat.ended], [[1, 1], true]);

 // ---- Errors that would meet any request
 for (const [status, code] of [[402, 'insufficient_quota'], [429, 'rate_limit'], [401, 'invalid_api_key'], [0, 'network'], [503, '']]) {
  f = await fixture();
  const error = failure(status, code), was = JSON.stringify(f.conv.messages[0]);
  f.chat.answer = () => { throw error; };
  let caught = null;
  await f.go().catch(e => { caught = e; });
  check(`${status} ${code}: said as it is, not asked twice, the chat whole`, [caught === error, f.ways(), !!f.made(), JSON.stringify(f.conv.messages[0]) === was], [true, [1, 0], false, true]);
 }
 f = await fixture();
 f.chat.answer = () => { throw new DOMException('Stopped', 'AbortError'); };
 let stopped = null;
 await f.go().catch(e => { stopped = e.name; });
 check('End stops it, with no other request', [stopped, f.ways(), !!f.made()], ['AbortError', [1, 0], false]);

 // ---- Only the chat that fills up by itself
 f = await fixture();
 f.turn.compacting = true;
 await f.chat.compact(f.conv, f.turn);
 check('“Compact chat” goes the old way', f.ways(), [0, 1]);
 f = await fixture();
 f.turn.switch = 'other';
 await f.chat.compact(f.conv, f.turn, {});
 check('A move to another model goes the old way', f.ways(), [0, 1]);
 f = await fixture({ used: 500000 });
 await f.go();
 check('A chat with room is not summarized at all', f.ways(), [0, 0]);
 check('The mini chat, whose request holds another chat, never goes this way', SideChat.prototype.isWarm.call({}, { warm: { share: 1 } }, {}), false);

 // ---- What stays true of a summary either way
 f = await fixture();
 f.conv.messages.pop();
 f.conv.messages.push({ role: 'assistant', content: 'done', steps: f.turn.part.entry.steps, model: 'm' }, { role: 'user', content: 'A NEW QUESTION' });
 await f.go();
 check('A message still waiting for its answer stays out of the summary and after it', [f.ways(), JSON.stringify(f.sent.digest[0].messages).includes('A NEW QUESTION'), f.conv.messages.at(-1).content], [[1, 0], false, 'A NEW QUESTION']);
 f = await fixture();
 f.chat.held = { instructions: 'KEEP THE TICKET NUMBERS', context: [] };
 await f.go();
 check('The user’s rules on what to keep go with it', f.sent.digest[0].messages.at(-1).content.includes('KEEP THE TICKET NUMBERS'));
 f = await fixture();
 f.chat.held = { block: true, context: [] };
 await f.go();
 check('A rule that holds the summary back holds this one too', f.ways(), [0, 0]);
 const facts = Array.from({ length: 12 }, (_, k) => `src/module-${k}/file-${k}${k}.js`);
 f = await fixture({ messages: [{ role: 'compact', summary: `Files: ${facts.join(' ')}`, model: 'm' }, user('go on')], step: { role: 'tool', tool_call_id: 'c1', content: 'x'.repeat(700000) } });
 f.chat.answer = () => ({ text: f.sent.digest.length === 1 ? LONG : `${LONG} ${facts.join(' ')}`, whole: true });
 await f.go();
 check('One that loses the facts of the summary before it is asked for again, from the cache too', [f.ways(), f.made().summary.includes(facts[7])], [[2, 0], true]);
 f = await fixture();
 await f.go();
 f.conv.tokens = 950000;
 f.conv.messages.at(-1).steps.push({ role: 'tool', tool_call_id: 'c2', content: 'y'.repeat(700000) });
 await f.go();
 check('Right after a summary there is no cache of the new start yet', f.ways(), [1, 1]);

 console.log(`All ${passed} checks of the summary from the cache passed`);
})().catch(error => { console.error(error); process.exit(1); });
