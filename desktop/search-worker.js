'use strict';

// The search in the chats, a process of its own (desktop/search.js starts it and lets it go): a chat of 70 MB is read
// and the model counts here, and neither the window nor the app's main process ever waits for it.
//
// Beside the chats, in `home`, it keeps for every chat what it has read of it: <chat>.json, the passages, and <chat>.vec,
// their points. A chat read again keeps the points of the passages that are as they were, so after a new message only
// that message is counted.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Core = require('./search-core');
const { when } = require('./search-dates');

// Raised when what is kept no longer means the same: the passages cut otherwise, or their points counted by another engine.
const VERSION = 3;
const TOKENS = 384;
const port = process.parentPort;
const tell = (event, data = {}) => port.postMessage({ event, ...data });
const breath = () => new Promise(resolve => setImmediate(resolve));

let store = '', home = '', modelDir = '', on = false;
let records = new Map();
const chats = new Map(), texts = new Map(), points = new Map(), byWords = new Core.Words();
let count = 0;

const hash = text => { let h = 5381; for (let k = 0; k < text.length; k++) h = (Math.imul(h, 33) ^ text.charCodeAt(k)) >>> 0; return `${h.toString(36)}.${text.length}`; };
const fileOf = (id, kind) => path.join(home, `${id}.${kind}`);
const write = async (file, data) => { const temp = `${file}.tmp`; await fs.promises.writeFile(temp, data); await fs.promises.rename(temp, file); };

// ---- What is kept

function drop(id) {
 const chat = chats.get(id);
 if (!chat) return;
 for (const key of chat.keys) { texts.delete(key); points.delete(key); byWords.remove(key); }
 chats.delete(id);
}

function put(id, { sig, list, vec }) {
 drop(id);
 const keys = list.map((one, k) => {
  const key = ++count;
  texts.set(key, { chat: id, m: one.m, at: one.at, w: one.w, t: one.t, x: one.x });
  byWords.add(key, one.t);
  const point = vec.subarray(k * Core.DIM, (k + 1) * Core.DIM);
  if (!one.x && point.some(v => v)) points.set(key, measured(point));
  return key;
 });
 chats.set(id, { sig, list, vec, keys });
}

const measured = point => { let sum = 0; for (const v of point) sum += v * v; return { point, size: Math.sqrt(sum) || 1 }; };

async function gone(id) {
 drop(id);
 await Promise.all(['json', 'vec'].map(kind => fs.promises.rm(fileOf(id, kind), { force: true })));
}

async function keep(id, { words = true } = {}) {
 const chat = chats.get(id);
 if (!chat) return;
 if (words) await write(fileOf(id, 'json'), JSON.stringify({ v: VERSION, sig: chat.sig, list: chat.list }));
 await write(fileOf(id, 'vec'), Buffer.from(chat.vec.buffer, chat.vec.byteOffset, chat.vec.byteLength));
}

async function load() {
 await fs.promises.mkdir(home, { recursive: true });
 for (const name of await fs.promises.readdir(home)) {
  if (!name.endsWith('.json')) continue;
  const id = name.slice(0, -5);
  try {
   const { v, sig, list } = JSON.parse(await fs.promises.readFile(fileOf(id, 'json'), 'utf8'));
   if (v !== VERSION) continue;
   const vec = new Int8Array(list.length * Core.DIM), saved = await fs.promises.readFile(fileOf(id, 'vec')).catch(() => null);
   if (saved?.length === vec.length) vec.set(new Int8Array(saved.buffer, saved.byteOffset, saved.length));
   put(id, { sig, list, vec });
  } catch {}
 }
}

// ---- The chats as they are now

// The chats that may be read: a protected one is not among them, and what was read of it before it got its password goes
// at once.
async function look() {
 let index = null;
 try { index = JSON.parse(await fs.promises.readFile(path.join(store, 'index.json'), 'utf8')); } catch { return false; }
 const folders = new Map((index.folders || []).map(folder => [String(folder.path).toLowerCase(), folder.name || '']));
 records = new Map((index.chats || []).filter(chat => chat?.id && !chat.lock).map(chat => [chat.id, {
  title: chat.title || '', updated: chat.updated || 0, created: chat.created || 0, kind: chat.kind === 'chat' ? 'chat' : '',
  folder: typeof chat.space === 'string' ? '' : folders.get(String(chat.folder).toLowerCase()) || String(chat.folder || '').split(/[\\/]/).filter(Boolean).pop() || '',
 }]));
 for (const id of [...chats.keys()]) if (!records.has(id)) await gone(id);
 return true;
}

async function read(id) {
 const file = path.join(store, 'chats', `${id}.json`);
 let sig = '';
 try { const stat = await fs.promises.stat(file); sig = `${stat.size}.${Math.round(stat.mtimeMs)}`; } catch { return false; }
 const was = chats.get(id);
 if (was?.sig === sig) return false;
 let messages = null;
 // A chat being sealed, or written this very moment, is read another time.
 try { messages = JSON.parse(await fs.promises.readFile(file, 'utf8')).messages; } catch { return false; }
 if (!Array.isArray(messages)) return false;
 const started = records.get(id)?.created || 0, list = Core.passages(messages);
 let last = started;
 // Messages of an old chat have no time of their own: they take that of the one before.
 for (const one of list) { if (one.at) last = one.at; else one.at = last; one.h = hash(one.t); }
 const vec = new Int8Array(list.length * Core.DIM);
 if (was) {
  const had = new Map(was.list.map((one, k) => [one.h, k]));
  list.forEach((one, k) => { const from = had.get(one.h); if (from !== undefined) vec.set(was.vec.subarray(from * Core.DIM, (from + 1) * Core.DIM), k * Core.DIM); });
 }
 if (!records.has(id)) return false;
 put(id, { sig, list, vec });
 await keep(id);
 return true;
}

let syncing = null;
function sync(ids = null) {
 const run = async () => {
  if (!await look()) return;
  const all = ids ? ids.filter(id => records.has(id)) : [...records].sort((a, b) => b[1].updated - a[1].updated).map(([id]) => id);
  for (const id of all) { await read(id); await breath(); }
  tell('synced', { chats: chats.size, passages: texts.size });
  count_();
 };
 return syncing = (syncing || Promise.resolve()).then(run, run);
}

// ---- The model

let model = null, waking = null;
function wake() {
 return waking ||= (async () => {
  const json = async name => JSON.parse(await fs.promises.readFile(path.join(modelDir, name), 'utf8')), file = path.join(modelDir, 'model.onnx');
  const threads = Math.max(1, Math.min(4, Math.floor(require('node:os').cpus().length / 2))), { Tokenizer } = require('@huggingface/tokenizers');
  const tokenizer = new Tokenizer(await json('tokenizer.json'), await json('tokenizer_config.json'));
  let ort = null, session = null;
  // The engine made for this very system counts more than twice as fast. Where it will not load (an old Linux, a rare
  // processor) the same engine in WebAssembly does the work.
  try {
   ort = require('onnxruntime-node');
   session = await ort.InferenceSession.create(file, { executionProviders: ['cpu'], intraOpNumThreads: threads, graphOptimizationLevel: 'all' });
  } catch {
   // In the installed app it lies beside the archive: its threads are files of their own (package.json, asarUnpack).
   const dist = path.join(__dirname, '..', 'node_modules', 'onnxruntime-web', 'dist').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
   ort = await import(pathToFileURL(path.join(dist, 'ort.node.min.mjs')));
   ort.env.wasm.numThreads = threads;
   ort.env.wasm.wasmPaths = pathToFileURL(dist).href.replace(/\/?$/, '/');
   session = await ort.InferenceSession.create(new Uint8Array(await fs.promises.readFile(file)), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
   tell('engine', { name: 'wasm' });
  }
  model = { ort, tokenizer, session };
  tell('awake');
  return model;
 })().catch(error => { waking = null; tell('trouble', { text: String(error?.message || error) }); throw error; });
}

async function point(text) {
 const { ort, tokenizer, session } = await wake();
 let ids = tokenizer.encode(text).ids;
 if (ids.length > TOKENS) ids = [...ids.slice(0, TOKENS - 1), ids.at(-1)];
 const size = [1, ids.length], out = await session.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), size), attention_mask: new ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), size) });
 // The first sign of the text stands for the whole of it (the model's own way of pooling).
 const own = out.last_hidden_state.data.subarray(0, Core.DIM);
 let sum = 0;
 for (const v of own) sum += v * v;
 return Core.small(own.map(v => v / Math.sqrt(sum || 1)));
}

// ---- Counting the points

// The words that set a chat apart from the others, as they stand in it: they are shown rising from it while it is read.
function telling(chat, most = 14) {
 const seen = new Map();
 for (const one of chat.list.slice(0, 160)) if (!one.x) for (const { word, stem, at, end } of Core.words(one.t)) {
  if (word.length < 4 || word.length > 16 || /\d/.test(word)) continue;
  const own = seen.get(stem);
  if (own) own.n++; else seen.set(stem, { word: one.t.slice(at, end), n: 1 });
 }
 const all = texts.size || 1, worth = ([stem, { n }]) => Math.sqrt(n) * Math.log(all / (byWords.posts.get(stem)?.size || 1));
 return [...seen].sort((a, b) => worth(b) - worth(a)).slice(0, most).map(([, { word }]) => word);
}

// Where a chat stands as a whole: the middle of its points, for the picture of the reading.
function middle(chat) {
 const sum = new Float32Array(Core.DIM);
 let any = false;
 for (const key of chat.keys) { const own = points.get(key); if (own) { any = true; for (let k = 0; k < Core.DIM; k++) sum[k] += own.point[k] / own.size; } }
 return any ? Core.small(sum.map((v, _, all) => v / (Math.hypot(...all) || 1))) : null;
}

// First the ghost goes round all the chats and takes the gist of each (FIRST passages: what the user said, spread over the
// whole chat, and how the answers began): in a few minutes any of them is found by its meaning. Only then is the rest of
// the long ones read. The points are written down every few seconds, so an app closed in the middle goes on from there.
const FIRST = { mine: 14, all: 24 }, KEEP_EVERY = 8000;
const spread = (list, most) => list.length <= most ? list : Array.from({ length: most }, (_, k) => list[Math.floor(k * list.length / most)]);
function gist(chat) {
 if (chat.gist) return chat.gist;
 const own = [], begins = [], rest = [];
 chat.list.forEach((one, k) => { if (one.x) return; if (one.w === 'u') own.push(k); else if (chat.list[k - 1]?.m !== one.m) begins.push(k); else rest.push(k); });
 const mine = spread(own, FIRST.mine), more = spread(begins, FIRST.all - mine.length), taken = new Set([...mine, ...more]);
 for (const k of [...own, ...rest]) { if (taken.size >= FIRST.all) break; taken.add(k); }
 return chat.gist = [...taken].sort((a, b) => a - b);
}
const missing = (chat, list) => list.filter(k => !points.has(chat.keys[k]));

// Whether a chat is read to its end, the long ones too.
const whole = chat => chat.list.every((one, k) => one.x || points.has(chat.keys[k]));

// How far it is, counted anew each time: a chat deleted meanwhile is no longer among them.
function tally() {
 let ready = 0, ended = 0, passages = 0;
 for (const chat of chats.values()) { if (!missing(chat, gist(chat)).length) ready++; if (whole(chat)) ended++; for (const one of chat.list) if (!one.x) passages++; }
 return { total: chats.size, ready, ended, passages, passed: points.size };
}

let counting = false, again = false, asked = 0;
async function count_() {
 if (!on) return;
 if (counting) { again = true; return; }
 counting = true;
 let saved = Date.now();
 const middles = new Map(), likes = [], sorted = () => [...chats.keys()].sort((a, b) => (records.get(b)?.updated || 0) - (records.get(a)?.updated || 0));
 // The nearest of those read before; one that is far from all the others, as they go, begins a constellation of its own.
 const near = id => {
  const own = middle(chats.get(id));
  if (!own) return '';
  let best = '', like = -2;
  for (const [other, point] of middles) { if (!chats.has(other) || other === id) continue; let dot = 0; for (let k = 0; k < Core.DIM; k++) dot += own.point[k] * point.point[k]; dot /= own.size * point.size; if (dot > like) { like = dot; best = other; } }
  middles.set(id, own);
  if (!best) return '';
  likes.push(like);
  likes.sort((a, b) => a - b);
  return like >= (likes.length < 5 ? 0.8 : likes[Math.floor(likes.length * 0.3)]) ? best : '';
 };
 // → whether the chat was read as far as asked; false when it was written anew or deleted meanwhile.
 const read = async (id, wanted, told) => {
  let last = Date.now();
  for (const k of wanted) {
   const chat = chats.get(id);
   if (!on) return false;
   if (!chat || !texts.has(chat.keys[k])) { again = true; return false; }
   if (points.has(chat.keys[k])) continue;
   while (asked) await new Promise(resolve => setTimeout(resolve, 20));
   const { t } = chat.list[k], title = t.length < 60 ? records.get(id)?.title : '';
   // A few words alone say little: they are read together with the chat's name.
   const own = await point(title ? `${title}\n${t}` : t);
   if (chats.get(id) !== chat) { again = true; return false; }
   chat.vec.set(own.point, k * Core.DIM);
   points.set(chat.keys[k], measured(chat.vec.subarray(k * Core.DIM, (k + 1) * Core.DIM)));
   if (Date.now() - saved > KEEP_EVERY) { saved = Date.now(); await keep(id, { words: false }); }
   if (Date.now() - last > 400) { last = Date.now(); tell(told, { id, ...tally() }); }
   // Nobody waits for the long ones: the computer gets its breath between two passages.
   if (told === 'deep') await new Promise(resolve => setTimeout(resolve, 45)); else await breath();
  }
  return true;
 };
 try {
  do {
   again = false;
   let order = sorted(), todo = order.filter(id => missing(chats.get(id), gist(chats.get(id))).length);
   if (todo.length) {
    const known = order.filter(id => !todo.includes(id)).map(id => ({ id, near: near(id), whole: whole(chats.get(id)) }));
    tell('reading', { ...tally(), left: todo.reduce((sum, id) => sum + missing(chats.get(id), gist(chats.get(id))).length, 0), order, known });
    for (const id of todo) {
     if (!chats.has(id)) continue;
     tell('chat', { id, words: telling(chats.get(id)), order: sorted(), ...tally() });
     const all = await read(id, gist(chats.get(id)), 'passage');
     if (!on) return;
     if (chats.has(id)) await keep(id, { words: false });
     if (all && chats.has(id)) tell('done', { id, near: near(id), whole: whole(chats.get(id)), order: sorted(), ...tally() });
    }
    if (again) continue;
   }
   const every = sorted();
   order = every.filter(id => !whole(chats.get(id)));
   if (order.length) tell('first', { ...tally(), order: every, known: every.map(id => ({ id, near: middles.has(id) ? '' : near(id), whole: !order.includes(id) })) });
   for (const id of order) {
    if (!chats.has(id)) continue;
    const chat = chats.get(id);
    tell('chat', { id, words: telling(chat), order: sorted(), ...tally() });
    const all = await read(id, chat.list.flatMap((one, k) => one.x ? [] : [k]), 'deep');
    if (!on) return;
    if (chats.has(id)) await keep(id, { words: false });
    if (all && chats.has(id)) tell('done', { id, near: '', whole: true, order: sorted(), ...tally() });
    // A new chat, or one written anew, does not wait for the long ones to end.
    if (again) break;
   }
  } while (again && on);
 } catch (error) {
  tell('trouble', { text: String(error?.message || error) });
  return;
 } finally {
  counting = false;
 }
 if (on) tell('ready', { chats: chats.size, passages: points.size });
}

// ---- A question

// What the question says of the titles: every word of it in a title counts for more than anything inside.
function titled(query, kind) {
 const asked = Core.words(query), out = new Map();
 if (!asked.length) return out;
 for (const [id, { title, folder, kind: own }] of records) {
  if (own !== kind) continue;
  const inTitle = Core.words(title), inFolder = Core.words(folder), whole = Core.plain(title);
  let score = 0;
  for (const { word, stem } of asked) {
   if (inTitle.some(one => one.word.startsWith(word) || one.stem === stem)) score += 1;
   else if (word.length > 2 && whole.includes(word)) score += 0.8;
   else if (inFolder.some(one => one.word.startsWith(word))) score += 0.5;
  }
  const cover = score / asked.length;
  if (cover >= 0.5) out.set(id, cover >= 0.95 ? 1.5 : cover * cover * 0.7);
 }
 return out;
}

// A chat found by its meaning through a few empty words («а подробнее?») shows a passage that says something: another
// one that was found, or how the chat began.
function speaking(chat, passages) {
 const first = passages[0], own = first && texts.get(first.id);
 if (!own || first.how === 'words' || own.t.length >= 40) return passages;
 const better = passages.find(one => texts.get(one.id).t.length >= 40);
 if (better) return [better, ...passages.filter(one => one !== better)];
 const key = chats.get(chat)?.keys.find(id => texts.get(id).t.length >= 16);
 return key ? [{ id: key, how: first.how }, ...passages] : passages;
}

async function find({ query, sense = false, kind = '', most = 40, now = Date.now() }) {
 const text = String(query || '').slice(0, 400).trim();
 if (!text) return { items: [] };
 const time = when(text, now), named = time ? Core.words(time.text).map(one => one.word) : [], all = Core.words(text);
 // The words that name a day are looked for as well, but lightly: they are said in many places.
 const light = new Set(all.flatMap((one, k) => named.includes(one.word) ? [k] : []));
 const { found, groups, ideal } = byWords.find(text, true, light), inKind = key => records.get(texts.get(key)?.chat)?.kind === kind;
 const by = new Map([...found].filter(([key]) => inKind(key)));
 let near = null;
 if (sense && on && points.size && text.length > 2) {
  asked++;
  try { const question = await point(text); near = Core.nearest(question, [...points].filter(([key]) => inKind(key))); } finally { asked--; }
 }
 // Only a day was asked for: the chats of that day, the latest first.
 const onlyDay = time && all.every(one => named.includes(one.word));
 if (onlyDay) for (const [key, own] of texts) if (inKind(key) && own.at >= time.from && own.at < time.to && !by.has(key)) by.set(key, { score: ideal * 0.3, hits: 0 });
 const items = Core.together({ texts, by, sense: near, sizes: new Map([...chats].map(([id, chat]) => [id, chat.keys.length])), ideal, asked: Math.max(1, all.length - (all.length > light.size ? light.size : 0)), when: time, titles: titled(text, kind), now, most });
 return {
  sense: !!near, words: all.length,
  items: items.map(({ chat, score, passages }) => ({ chat, score: Math.round(score * 1000) / 1000, hits: speaking(chat, passages).map(({ id, how }) => { const own = texts.get(id); return { m: own.m, at: own.at, w: own.w, how, ...Core.snippet(own.t, groups) }; }) })),
 };
}

const DO = {
 async start({ store: where, home: own, model: dir, on: use }) { store = where; home = own; modelDir = dir; on = !!use; await load(); await look(); return { chats: chats.size, passages: texts.size, points: points.size }; },
 async sync({ ids }) { await sync(ids); return { chats: chats.size, passages: texts.size }; },
 async use({ on: use }) {
  on = !!use;
  if (on) { count_(); return {}; }
  points.clear();
  for (const [id, chat] of chats) { chat.vec.fill(0); await fs.promises.rm(fileOf(id, 'vec'), { force: true }); }
  return {};
 },
 async warm() { if (on) await wake(); return {}; },
 find,
};

port.on('message', async ({ data }) => {
 const { id, name, args } = data || {};
 try { port.postMessage({ id, result: await DO[name](args || {}) }); } catch (error) { port.postMessage({ id, error: String(error?.message || error) }); }
});
