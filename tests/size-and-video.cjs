'use strict';
// What the app takes from the services instead of guessing: the size of a chat just opened, the exact size of a request
// near its limit, and which models watch a video themselves. The services are stand-ins on this computer.
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const ROOT = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
let count = 0;
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? `: ${detail}` : ''}`); count++; console.log(`ok  ${name}`); };

// ---- the page: chat.js and economy.js as in economy.cjs, providers.js on its own
const c = { window: { ChatStore: { read: async () => null, write: async () => {}, onChange() {} }, openghost: { llm: { steps: async () => ({ at: Date.now(), models: { 'anthropic/small': { steps: [100000] } } }) } } }, console, AbortController, DOMException, setTimeout, clearTimeout, I18n: { t: k => k, lang: 'en' }, Skills: { blocks: () => [] }, UserContext: { pictures: () => [] }, Providers: {}, Predictions: { used() {} }, FileKinds: { word: info => info?.name || '', formatSize: n => `${n} B` }, AgentTools: { schemas: [] } };
vm.createContext(c);
vm.runInContext(read('economy.js'), c);
c.Economy = c.window.Economy;
vm.runInContext(read('agent-plan.js'), c);
c.AgentPlan = c.window.AgentPlan;
vm.runInContext(read('chat.js').replace('Chat.splitQuotes = splitQuotes;', 'window.audit = { userContent, estimate, weigh }; Chat.splitQuotes = splitQuotes;'), c);
const Chat = c.window.Chat, { userContent, estimate, weigh } = c.window.audit;

const page = { window: { openghost: { llm: { onEvent: fn => { page.hear = fn; }, start: (id, request) => { page.sent = request; setTimeout(() => page.hear({ id, type: 'done', result: { content: 'ok' } }), 0); }, count: async request => { page.counted = request; return 4321; } } }, dispatchEvent() {} }, I18n: { t: k => k }, Usage: { record() {} }, DOMException, AbortController, setTimeout, clearTimeout, localStorage: { getItem: () => null }, console };
vm.createContext(page);
vm.runInContext(read('providers.js'), page);
const Providers = page.window.Providers;

const small = { id: 'anthropic:small', provider: 'anthropic', api: 'small', context: 1000000 };
const TOOLS = [{ type: 'function', function: { name: 'read_file', description: 'd'.repeat(3200), parameters: {} } }];
function fixture({ messages, tokens }) {
 const conv = { id: 'f', record: { id: 'f', model: small.id, effort: 'low', named: true, economy: 500000 }, messages: [], tokens: 0, list: { append() {} } };
 const chat = Object.create(Chat.prototype), made = [];
 Object.assign(chat, {
  active: conv, nodes: new Map(), modelOf: () => small.id, isPlainChat: () => false, restore() {}, hydrateSlotStates() {}, modeOf: () => 'auto',
  settings: { find: () => small, windowOf: () => 1000000, configFor: () => ({ id: small.id, provider: 'anthropic', effort: 'low', ready: true, output: 64000 }) },
  library: { conversation: async () => ({ messages, tokens }), notes: async () => null, record: async () => '' },
  system: async () => ['S'.repeat(3200)], notes: () => [], agent: () => true, activeTools: () => TOOLS, compact: async (...rest) => { made.push(rest); },
 });
 return { chat, conv, made, turn: { config: chat.config(conv), controller: new AbortController(), queue: [] } };
}

async function sizes() {
 await c.Economy.ready;
 c.Economy.limit(small, 500000, 1000000);
 await new Promise(resolve => setTimeout(resolve, 0));
 // Words of which the app counts one token and the provider one and a half, as with Russian and a small Claude.
 const talk = n => [{ role: 'user', content: 'x'.repeat(n * 3.2) }, { role: 'assistant', content: 'ok', steps: [{ role: 'assistant', content: 'ok' }] }];
 const own = n => weigh([{ content: 'S'.repeat(3200) }, { content: 'x'.repeat(n * 3.2) }, { content: 'ok' }], TOOLS);
 const open = async (added, answer) => {
  const real = Math.round(own(56000) * 1.5), f = fixture({ messages: talk(56000), tokens: real });
  let asked = 0;
  c.Providers.count = async () => { asked++; return answer || 0; };
  await f.chat.load(f.conv);
  const entry = { role: 'user', content: 'y'.repeat(added * 3.2) };
  f.conv.messages.push(entry);
  f.conv.tokens += estimate([entry]);
  await f.chat.compactIfNeeded(f.conv, f.turn);
  return { ...f, real, asked };
 };
 let f = await open(7000);
 check('A chat just opened knows how the provider counts it, from the size kept with it', Math.abs(f.conv.ratio - 1.5) < 0.01, String(f.conv.ratio));
 check('...so what is added now is counted right, and the chat is summarized before the price goes up', f.real + 7000 < 97000 && f.real + 10500 > 97000 && f.made.length === 1, `${f.real}`);
 f = await open(1000);
 check('...and one with room left is let be', f.made.length === 0);
 check('What every request carries is counted by the same measure from the start', f.conv.base > 2900 && f.conv.base < 3400, String(f.conv.base));
 f = await open(7000, 93000);
 check('Near the limit the provider is asked for the exact size, and its word goes before the guess', f.asked === 1 && f.made.length === 0 && f.conv.tokens === 93000 && f.conv.real === 93000);
 f = await open(3000, 99000);
 check('...either way', f.asked === 1 && f.made.length === 1);
 f = await open(60000, 93000);
 check('Far past it nobody is asked', f.asked === 0 && f.made.length === 1);
 const calm = fixture({ messages: talk(3000), tokens: 7000 });
 await calm.chat.load(calm.conv);
 calm.conv.messages.push({ role: 'user', content: 'hi' });
 calm.conv.tokens += 1;
 let asked = 0;
 c.Providers.count = async () => { asked++; return 1; };
 await calm.chat.compactIfNeeded(calm.conv, calm.turn);
 check('Nor in a small chat', asked === 0);
 check('A provider that tells no size is not asked', await Providers.count({ provider: 'openrouter' }, { messages: [] }) === 0 && !page.counted);
 check('Anthropic is, with the request as it goes', await Providers.count({ provider: 'anthropic', model: 'small', key: 'k' }, { messages: [{ role: 'user', content: 'hi' }], tools: TOOLS }) === 4321 && page.counted.tools === TOOLS);
}

async function films(dir) {
 const Videos = require('../desktop/videos'), file = path.join(dir, 'cat walks.mp4'), big = path.join(dir, 'long.mp4');
 fs.writeFileSync(file, 'MOVING CAT');
 fs.writeFileSync(big, '');
 fs.truncateSync(big, Videos.MOST + 1);
 const seer = { id: 'm', provider: 'openrouter', model: 'm', key: 'k', vision: true, video: { types: ['video/mp4', 'video/mov'] } };
 check('A model whose service says it takes videos watches one itself', Providers.watches(seer, { path: file, size: 10 }));
 check('...one filmed on an iPhone too, by whichever name the service calls it', Providers.watches(seer, { path: 'C:\\a.MOV', size: 10 }));
 check('...but not a kind it does not list, nor one too large, nor one with no place on the disk', !Providers.watches(seer, { path: 'a.mkv', size: 10 }) && !Providers.watches(seer, { path: big, size: Videos.MOST + 1 }) && !Providers.watches(seer, { path: '', size: 10 }));
 check('Any other model does not', !Providers.watches({ ...seer, video: null }, { path: file, size: 10 }));

 const item = { name: 'cat walks.mp4', size: 10, ready: Promise.resolve({ type: 'video', path: file, duration: 12, width: 640, height: 360 }) };
 const seen = await userContent({ text: 'What is it?', attachments: [item] }, true, one => Providers.watches(seer, one)), part = seen.find(one => one.type === 'video_url');
 check('The message keeps the video\'s place on the disk, never its bytes', part.video_url.path === file && !JSON.stringify(seen).includes('base64'));
 check('The agent is told the video is there to watch, and where to take frames from', /watch it yourself/.test(seen.at(-1).text) && seen.at(-1).text.includes('video_frames'));
 const blind = await userContent({ text: 'What is it?', attachments: [item] }, true);
 check('A model without video gets the same words as before', typeof blind === 'string' && /Watch it with video_frames at this path/.test(blind));
 const other = (payload, taker = one => Providers.watches(seer, one)) => userContent({ text: '', attachments: [{ name: 'a.mov', size: 10, ready: Promise.resolve({ type: 'video', path: file, ...payload }) }] }, true, taker);
 check('A video the app itself can\'t play goes to the model too, sound alone does not', Array.isArray(await other({ duration: 0, width: 0 })) && typeof await other({ duration: 9, width: 0 }) === 'string');
 check('Its length counts in the size of the chat', estimate([{ content: seen }]) >= 3600 && estimate([{ content: seen }]) < 3800);
 await Providers.stream({ ...seer }, { messages: [{ role: 'user', content: seen }] });
 check('To a model that watches, the video goes', page.sent.messages[0].content.some(one => one.type === 'video_url') && page.sent.video.types.length === 2);
 await Providers.stream({ ...seer, video: null }, { messages: [{ role: 'user', content: seen }] });
 check('A chat moved to one that does not says so in words', !JSON.stringify(page.sent.messages).includes('video_url') && /can't be shown to the selected model/.test(JSON.stringify(page.sent.messages)));

 // ---- the main process: each service's own shape
 const asked = [];
 let answer = null;
 const server = http.createServer((request, response) => {
  let body = '';
  request.on('data', chunk => { body += chunk; });
  request.on('end', () => {
   asked.push({ url: request.url, body: body ? JSON.parse(body) : null });
   if (answer?.(asked.at(-1), response)) return;
   response.setHeader('Content-Type', 'text/event-stream');
   response.end(request.url.includes('generateContent') || request.url.includes('streamGenerate')
    ? 'data: {"candidates":[{"content":{"parts":[{"text":"cat"}]},"finishReason":"STOP"}]}\n\n'
    : 'data: {"choices":[{"delta":{"content":"cat"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  });
 });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const at = `http://127.0.0.1:${server.address().port}`, data = Buffer.from('MOVING CAT').toString('base64');
 const OpenRouter = require('../desktop/openrouter'), Local = require('../desktop/local'), OpenCode = require('../desktop/opencode'), Claude = require('../desktop/anthropic');
 const messages = [{ role: 'user', content: seen }], ready = (await Videos.attach(messages, seer.video)).messages;
 check('The bytes are read as the request leaves, and the chat\'s own messages stay as they were', ready[0].content.find(Videos.isVideo).video_url.url === `data:video/mp4;base64,${data}` && !JSON.stringify(messages).includes('base64'));
 await OpenRouter.stream({ ...seer, messages: ready }, { apiUrl: at });
 check('OpenRouter gets a video_url', asked.at(-1).body.messages[0].content.some(one => one.type === 'video_url' && one.video_url.url.endsWith(data)));
 const custom = { provider: 'custom', address: `${at}/v1`, model: 'm', key: '', vision: true, video: { types: ['video/mp4'] } };
 await Local.stream({ ...custom, messages: ready }, {});
 check('So does a service with OpenAI\'s API', asked.at(-1).body.messages[0].content.some(one => one.type === 'video_url'));
 await Local.stream({ ...custom, video: { types: ['*'], own: true }, messages: ready }, {});
 check('llama.cpp gets the shape of its own', asked.at(-1).body.messages[0].content.some(one => one.type === 'input_video' && one.input_video.data === data));
 for (const [kind, name] of [['chat-completions', 'a video_url'], ['generate-content', 'the bytes in Google\'s shape']]) {
  await OpenCode.stream({ provider: 'opencode', key: 'k', model: 'm', vision: true, video: seer.video, messages: ready, route: { kind, baseUrl: at } }, {});
  check(`OpenCode gets ${name}`, JSON.stringify(asked.at(-1).body).includes(data) && (kind === 'chat-completions' || asked.at(-1).body.contents[0].parts.some(one => one.inlineData?.mimeType === 'video/mp4')));
 }
 const lost = await Videos.attach([{ role: 'user', content: [{ type: 'video_url', video_url: { path: path.join(dir, 'gone.mp4'), name: 'gone.mp4' } }] }], seer.video);
 check('A video moved away since is told of, and the request goes on', !lost.bytes && /no longer at its place/.test(lost.messages[0].content[0].text));
 const large = await Videos.attach([{ role: 'user', content: [{ type: 'video_url', video_url: { path: big, name: 'long.mp4' } }] }], seer.video);
 check('One too large is not read at all', !large.bytes && /too large/.test(large.messages[0].content[0].text));

 // What the lists of models say.
 answer = (one, response) => { if (!one.url.endsWith('/models/user')) return false; response.end(JSON.stringify({ data: [{ id: 'a/sees', name: 'A: Sees', architecture: { input_modalities: ['text', 'image', 'video'], output_modalities: ['text'] } }, { id: 'a/reads', name: 'A: Reads', architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } }] })); return true; };
 const list = await OpenRouter.models({ key: 'k' }, { apiUrl: at });
 check('Which models watch is OpenRouter\'s own word', !!list.find(one => one.api === 'a/sees').video && !list.find(one => one.api === 'a/reads').video);

 // The request turned down for its video goes again without it, through the app's own door (llm.js).
 const Module = require('node:module'), load = Module._load, heard = [], doors = new Map(), handles = new Map();
 Module._load = function (name, ...rest) { return name === 'electron' ? { app: { getVersion: () => '0', getPath: () => dir, on() {} }, ipcMain: { on: (at, fn) => doors.set(at, fn), handle: (at, fn) => handles.set(at, fn) }, net: {}, shell: {}, safeStorage: {}, BrowserWindow: {} } : load.call(this, name, ...rest); };
 require('../desktop/llm').register(() => true);
 Module._load = load;
 const run = (id, request) => new Promise(resolve => doors.get('llm:start')({ sender: { isDestroyed: () => false, send: (_at, event) => { heard.push(event); if (['done', 'error'].includes(event.type)) resolve(event); } } }, id, request));
 answer = (one, response) => { if (!JSON.stringify(one.body).includes('video_url')) return false; response.statusCode = 400; response.end(JSON.stringify({ error: { message: 'video is too large for this model' } })); return true; };
 let before = asked.length, done = await run('1', { ...custom, messages });
 check('Turned down for the video, the request goes once more without it', done.type === 'done' && done.result.content === 'cat' && asked.length === before + 2 && /turned it down/.test(JSON.stringify(asked.at(-1).body)));
 before = asked.length;
 done = await run('2', { ...custom, messages });
 check('...and the same video is not sent to that model again', done.type === 'done' && asked.length === before + 1);
 answer = (one, response) => { response.statusCode = 401; response.end('{"error":{"message":"bad key for video"}}'); return true; };
 before = asked.length;
 done = await run('3', { ...custom, model: 'other', messages });
 check('A wrong key is a wrong key: nothing is asked twice', done.type === 'error' && done.status === 401 && asked.length === before + 1);

 answer = (one, response) => { response.setHeader('Content-Type', 'application/json'); response.end('{"input_tokens":1234}'); return true; };
 const told = await Claude.count({ key: 'k', model: 'small', messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'hi', cache: true }], tools: TOOLS, thinking: 'adaptive', effort: 'low', output: 64000 }, { baseURL: at });
 check('Anthropic counts the request with its instructions and tools, and nothing is generated', told === 1234 && asked.at(-1).url.startsWith('/v1/messages/count_tokens') && asked.at(-1).body.system[0].text === 'S' && asked.at(-1).body.tools.length === 1 && !('max_tokens' in asked.at(-1).body) && !('stream' in asked.at(-1).body));
 server.close();
 server.closeAllConnections?.();
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-video-'));
sizes().then(() => films(dir)).then(() => console.log(`\n${count} checks passed`), error => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
