'use strict';

// The search in the chats: when it reads, and the model it finds by meaning with. All of it stays on this computer:
// nothing said in a chat goes anywhere, and the one thing taken from the internet is the model itself, once, when the
// user switches it on.
//
// When it reads. Words are cheap, so a chat is read half a minute after it has gone quiet (a reply being written saves
// the chat again and again), all that changed while the app was closed shortly after it opens, and whatever is still
// waiting the moment the search is opened, so what was just said is found. Points are counted behind that, a passage at
// a time, at a low priority, the latest chats first. With nothing to do the process is let go, and its memory with it.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { app, BrowserWindow, ipcMain, net, utilityProcess } = require('electron');

const QUIET = 30000, LATEST = 3 * 60000, AFTER_START = 25000, IDLE = 3 * 60000;
// Granite Embedding 97M Multilingual R2 by IBM (Apache 2.0): the seven languages of the app are among those it was
// taught to search in. Held to one version, and each file to its sum.
const MODEL = {
 from: 'https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/resolve/d0638e6c9b1f30388df3fd3187951b547c422883/',
 files: [
  { name: 'tokenizer_config.json', url: 'tokenizer_config.json', size: 12860, sum: '6ed69389e30a8ecabfce2f9ebcdf0c908b34056f24d994340f2f216521c057d5' },
  { name: 'tokenizer.json', url: 'tokenizer.json', size: 25301672, sum: '4f2842d568e2724370aec203652a42ac783c7937f8347a1a2cc7506d71f1582f' },
  { name: 'model.onnx', url: 'onnx/model_quint8_avx2.onnx', size: 98247878, sum: 'a6022dd8220ea6f6595562a1328ee216f4a94faa55362f2f4747c80f1e78772e' },
 ],
};
const SIZE = MODEL.files.reduce((sum, file) => sum + file.size, 0);

const root = () => path.join(app.getPath('userData'), 'search'), modelDir = () => path.join(root(), 'model');
let settings = null, state = { on: false, stage: 'off', size: SIZE, got: 0, share: 0, deep: false, reading: null, error: '' };

function tell(changes = {}, extra = null) {
 state = { ...state, ...changes };
 for (const win of BrowserWindow.getAllWindows()) if (!win.isDestroyed()) win.webContents.send('search:state', { ...state, ...(extra ? { step: extra } : {}) });
}

async function readSettings() {
 if (settings) return settings;
 try { settings = JSON.parse(await fs.promises.readFile(path.join(root(), 'settings.json'), 'utf8')); } catch { settings = {}; }
 if (settings.on && !await whole()) settings.on = false;
 state = { ...state, on: !!settings.on, stage: settings.on ? 'ready' : 'off' };
 return settings;
}
async function saveSettings(changes) {
 settings = { ...settings, ...changes };
 await fs.promises.mkdir(root(), { recursive: true });
 await fs.promises.writeFile(path.join(root(), 'settings.json'), JSON.stringify(settings));
}
// The files stand under their own names only once they have been checked, so their size is enough here.
const whole = async () => (await Promise.all(MODEL.files.map(async ({ name, size }) => (await fs.promises.stat(path.join(modelDir(), name)).catch(() => null))?.size === size))).every(Boolean);

// ---- The process

let child = null, waits = new Map(), number = 0, idle = 0, busy = false, starting = null;
function ask(name, args) {
 return new Promise((resolve, reject) => {
  if (!child) { reject(new Error('The search is not running')); return; }
  const id = ++number;
  waits.set(id, { resolve, reject });
  child.postMessage({ id, name, args });
 });
}

function rest() {
 clearTimeout(idle);
 idle = setTimeout(() => { if (busy || waits.size) rest(); else stop(); }, IDLE);
}

function stop() {
 clearTimeout(idle);
 const old = child;
 child = starting = null;
 busy = false;
 for (const { reject } of waits.values()) reject(new Error('The search was stopped'));
 waits = new Map();
 old?.kill();
}

function start() {
 return starting ||= (async () => {
  await readSettings();
  const own = child = utilityProcess.fork(path.join(__dirname, 'search-worker.js'), [], { serviceName: 'OpenGhost Search', stdio: 'ignore' });
  own.once('spawn', () => { try { os.setPriority(own.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {} });
  own.on('message', data => { if (data.event) heard(data); else { const wait = waits.get(data.id); waits.delete(data.id); if (data.error) wait?.reject(new Error(data.error)); else wait?.resolve(data.result); } });
  own.on('exit', () => { if (child === own) { stop(); if (state.stage === 'reading' || state.deep) tell({ stage: 'ready', deep: false, reading: null }); } });
  await ask('start', { store: path.join(app.getPath('userData'), 'store'), home: path.join(root(), 'chats'), model: modelDir(), on: !!settings.on });
  rest();
 })().catch(error => { stop(); throw error; });
}

function heard({ event, ...data }) {
 const { id, near, whole: ended = true, words, total, ready, ended: ends, passages, passed, left, order } = data, share = passages ? passed / passages : 0;
 if (event === 'reading') { busy = true; tell({ stage: 'reading', deep: false, share, error: '', reading: { total, ready, ended: ends, passages, passed, left, order, known: data.known, now: '' } }); }
 else if (event === 'chat' || event === 'passage' || event === 'deep' || event === 'done') {
  if (!state.reading) return;
  const known = event === 'done' ? [...state.reading.known.filter(one => one.id !== id), { id, near, whole: ended }] : state.reading.known;
  tell({ share, reading: { ...state.reading, total, ready, ended: ends, passages, passed, known, order: order || state.reading.order, now: event === 'done' ? '' : id } }, { event, id, near, words, whole: ended });
 // Every chat can be found now; what is left of the long ones is read with nobody waiting for it, and can be watched.
 } else if (event === 'first') { busy = true; if (settings?.on) tell({ stage: 'ready', deep: true, share, reading: { total, ready, ended: ends, passages, passed, left: passages - passed, order, known: data.known, now: '' } }); }
 else if (event === 'ready') { busy = false; rest(); if (settings?.on) tell({ stage: 'ready', deep: false, share: 1, reading: null }); }
 else if (event === 'trouble') { busy = false; if (settings?.on) tell({ stage: 'error', deep: false, reading: null, error: data.text }); }
}

// ---- When it reads

const waiting = new Map();
let timer = 0, late = 0;
function due() {
 clearTimeout(timer);
 timer = setTimeout(flush, Math.max(0, Math.min(QUIET, late - Date.now())));
}
async function flush() {
 clearTimeout(timer);
 late = 0;
 if (!waiting.size) return;
 const ids = waiting.has('') ? null : [...waiting.keys()];
 waiting.clear();
 try { await start(); await ask('sync', { ids }); rest(); } catch {}
}
// A chat was written, or the list of them: `''` stands for all.
function written(key) {
 const id = /^chats\/([a-z0-9-]+)$/.exec(key)?.[1];
 if (id) { late ||= Date.now() + LATEST; waiting.set(id, true); due(); return; }
 if (key === 'index') { clearTimeout(written.index); written.index = setTimeout(guard, 400); }
}
// A chat that got a password, or was deleted, leaves the search at once, whether its process is there or not.
let guarded = '';
async function guard() {
 let index = null;
 try { index = JSON.parse(await fs.promises.readFile(path.join(app.getPath('userData'), 'store', 'index.json'), 'utf8')); } catch { return; }
 const open = new Set((index.chats || []).filter(chat => !chat.lock).map(chat => chat.id)), mark = [...open].sort().join(' ');
 if (mark === guarded) return;
 guarded = mark;
 if (child) { await ask('sync', { ids: [] }).catch(() => {}); return; }
 for (const name of await fs.promises.readdir(path.join(root(), 'chats')).catch(() => [])) if (!open.has(name.replace(/\.\w+(\.tmp)?$/, ''))) await fs.promises.rm(path.join(root(), 'chats', name), { force: true });
}

// ---- The model

let taking = null;
async function take() {
 const cancel = taking = new AbortController();
 await fs.promises.mkdir(modelDir(), { recursive: true });
 const have = await Promise.all(MODEL.files.map(async ({ name, size }) => (await fs.promises.stat(path.join(modelDir(), name)).catch(() => null))?.size === size));
 let before = 0, told = 0;
 for (const [k, { name, url, size, sum }] of MODEL.files.entries()) {
  if (have[k]) { before += size; continue; }
  const file = path.join(modelDir(), name), part = `${file}.part`;
  // What was taken before the connection went is not taken again.
  let at = (await fs.promises.stat(part).catch(() => null))?.size || 0;
  if (at > size) { await fs.promises.rm(part, { force: true }); at = 0; }
  if (at < size) {
   const answer = await net.fetch(MODEL.from + url, { signal: cancel.signal, headers: at ? { Range: `bytes=${at}-` } : {} });
   if (!answer.ok) throw new Error(`The model could not be downloaded (${answer.status})`);
   if (at && answer.status !== 206) at = 0;
   const out = await fs.promises.open(part, at ? 'a' : 'w');
   try {
    for await (const chunk of answer.body) {
     await out.write(chunk);
     at += chunk.length;
     if (Date.now() - told > 120) { told = Date.now(); tell({ got: before + at }); }
    }
   } finally { await out.close(); }
  }
  const check = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(part)) check.update(chunk);
  if (check.digest('hex') !== sum) { await fs.promises.rm(part, { force: true }); throw new Error('The model came damaged'); }
  await fs.promises.rename(part, file);
  before += size;
  tell({ got: before });
 }
}

async function turnOn() {
 await readSettings();
 if (settings.on && state.stage !== 'error') return state;
 if (taking) return state;
 tell({ stage: 'loading', got: 0, error: '' });
 try {
  // Closed on the way, the app goes on with the download when it is opened again.
  await saveSettings({ wanted: true });
  await take();
  await saveSettings({ on: true, wanted: false });
  tell({ on: true, stage: 'reading', reading: null });
  await start();
  await ask('sync', { ids: null });
  await ask('use', { on: true });
 } catch (error) {
  if (error?.name === 'AbortError' || taking?.signal.aborted) { await saveSettings({ wanted: false }).catch(() => {}); tell({ stage: 'off', got: 0 }); }
  else tell({ stage: settings.on ? 'error' : 'failed', error: String(error?.message || error) });
 } finally { taking = null; }
 return state;
}

// Switched off, the model goes from the disk and so do the points; finding by words goes on.
async function turnOff() {
 taking?.abort();
 await readSettings();
 await saveSettings({ on: false, wanted: false });
 if (child) await ask('use', { on: false }).catch(() => {});
 stop();
 for (const name of await fs.promises.readdir(path.join(root(), 'chats')).catch(() => [])) if (name.endsWith('.vec')) await fs.promises.rm(path.join(root(), 'chats', name), { force: true });
 await fs.promises.rm(modelDir(), { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }).catch(() => {});
 tell({ on: false, stage: 'off', got: 0, share: 0, deep: false, reading: null, error: '' });
 return state;
}

function register(fromApp) {
 const guardCall = work => async (event, ...args) => fromApp(event) ? work(...args) : null;
 ipcMain.handle('search:state', guardCall(async () => { await readSettings(); return state; }));
 // The search was opened: what has not been read yet is read now, and the model wakes, so it is there by the time the
 // question is typed.
 ipcMain.handle('search:wake', guardCall(async () => {
  await start();
  rest();
  if (!wokenOnce) { wokenOnce = true; waiting.set('', true); }
  const read = flush();
  if (settings.on) ask('warm').catch(() => {});
  await read;
  return state;
 }));
 ipcMain.handle('search:find', guardCall(async question => { await start(); rest(); return ask('find', { query: question?.query, sense: !!question?.sense, kind: question?.kind === 'chat' ? 'chat' : '' }); }));
 ipcMain.handle('search:on', guardCall(turnOn));
 ipcMain.handle('search:off', guardCall(turnOff));
 ipcMain.handle('search:cancel', guardCall(async () => { taking?.abort(); return state; }));
 setTimeout(() => { wokenOnce = true; waiting.set('', true); flush().then(guard, () => {}); if (settings?.wanted && !settings.on) turnOn(); }, AFTER_START).unref?.();
 app.on('will-quit', stop);
}
let wokenOnce = false;

module.exports = { register, written, MODEL, SIZE };
