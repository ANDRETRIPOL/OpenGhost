'use strict';

// The files the agents made (artifacts-page.js, artifacts-chat.js): where they are and how they look. The chats are gone
// through in a process of its own (artifacts-worker.js), started when the page is opened and let go after. The pictures of
// the files are made once for each state of a file and kept beside the app's data; nothing of it leaves this computer.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { app, ipcMain, shell, utilityProcess } = require('electron');
const Core = require('../artifacts-core');
const Pdf = require('./pdf');
const Proof = require('./proof');
const Reveal = require('./reveal');

const IDLE = 60000;
// How much of a folder is gone through for the files a turn's commands made, and past how many of them only those the
// agent named, or that lie on top, are kept: a project unpacked or set up is not a hundred results.
const FIND = { files: 20000, ms: 1500, many: 40 };
const HEAVY = new Set(['node_modules', '__pycache__', 'venv', 'target', 'bin', 'obj', 'coverage', 'site-packages']);
const LOOKS = { most: 2000, bytes: 4 * 1024 * 1024 };
const cased = process.platform === 'linux';

const root = () => path.join(app.getPath('userData'), 'artifacts'), looks = () => path.join(root(), 'looks');

// A file by its place on the disk; what was made in Chat is named by its address in the app's own store.
const MADE = /^ogmedia:\/\/chat\/([\w-]{1,100})\/([a-f0-9]{20}\.\w{3,4})$/;
const locate = place => { const made = MADE.exec(String(place)); return Reveal.locate(made ? path.join(app.getPath('userData'), 'media', made[1], made[2]) : place); };

// ---- The list

let child = null, idle = 0, running = null, waiting = null;

function rest() {
 clearTimeout(idle);
 idle = setTimeout(() => { if (running) rest(); else { child?.kill(); child = null; } }, IDLE);
 idle.unref?.();
}

function start() {
 if (child) return child;
 const own = child = utilityProcess.fork(path.join(__dirname, 'artifacts-worker.js'), [], { serviceName: 'OpenGhost Artifacts', stdio: 'ignore' });
 own.on('message', data => {
  if (!waiting) return;
  const files = Core.gather(data.chats || [], cased);
  if (data.event === 'part') waiting.part({ files, done: data.done, of: data.of });
  else { const { resolve } = waiting; waiting = running = null; resolve({ files, done: data.done || 0, of: data.of || 0, error: data.error || '' }); }
 });
 own.on('exit', () => { if (child === own) child = null; if (waiting) { const { resolve } = waiting; waiting = running = null; resolve({ files: [], done: 0, of: 0, error: 'stopped' }); } });
 return own;
}

// The files of all the chats named, the latest first. Asked again while it reads, the same reading answers.
function list(chats, part = () => {}) {
 const ids = (Array.isArray(chats) ? chats : []).filter(id => typeof id === 'string' && /^[\w-]{1,100}$/.test(id));
 running ||= new Promise(resolve => {
  waiting = { resolve, part };
  start().postMessage({ store: path.join(app.getPath('userData'), 'store'), home: root(), chats: ids });
 });
 rest();
 return running;
}

// A chat deleted, or put behind a password: nothing found in it stays behind in the clear.
async function forget(id) {
 const file = path.join(root(), 'index.json'), kept = await fs.promises.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
 if (!kept?.chats?.[id]) return;
 delete kept.chats[id];
 await fs.promises.writeFile(`${file}.tmp`, JSON.stringify(kept)).then(() => fs.promises.rename(`${file}.tmp`, file)).catch(() => {});
}

// A chat's file has been written or removed (desktop/main.js).
function written(key, value) {
 const id = /^chats\/([\w-]{1,100})$/.exec(String(key))?.[1];
 if (id && (!value || value.sealed)) forget(id);
}

// ---- What a turn's commands made

// The files that appeared in the chat's folder since `since`, and those of `named` that did. A folder that is a project of
// its own (it has a .git and came in this turn) is somebody else's work, brought here.
async function made({ cwd = '', since = 0, named = [] } = {}) {
 const from = Number(since) - 1500, out = new Map(), born = stat => stat.birthtimeMs > 0 ? stat.birthtimeMs : stat.ctimeMs;
 if (!(from > 0)) return [];
 const add = async (full, depth) => {
  if (!Core.counts(full) || Core.kindOf(Core.nameOf(full)) === 'code') return;
  const stat = await fs.promises.stat(full).catch(() => null);
  if (stat?.isFile() && stat.size && born(stat) >= from) out.set(Core.keyOf(full, cased), { path: full, at: Math.round(stat.mtimeMs), depth });
 };
 for (const place of (Array.isArray(named) ? named : []).slice(0, 80)) if (typeof place === 'string') await add(path.normalize(place), -1);
 if (path.isAbsolute(String(cwd))) {
  const until = Date.now() + FIND.ms, stack = [['', 0]];
  let seen = 0;
  while (stack.length && seen < FIND.files && Date.now() < until) {
   const [rel, depth] = stack.pop(), entries = await fs.promises.readdir(path.join(cwd, rel), { withFileTypes: true }).catch(() => []);
   if (rel && entries.some(entry => entry.name === '.git')) continue;
   const files = [];
   for (const entry of entries) {
    seen++;
    if (entry.isDirectory()) { if (!HEAVY.has(entry.name) && !entry.name.startsWith('.')) stack.push([path.join(rel, entry.name), depth + 1]); }
    else if (entry.isFile() && !out.has(Core.keyOf(path.join(cwd, rel, entry.name), cased))) files.push(path.join(cwd, rel, entry.name));
   }
   await Promise.all(files.map(file => add(file, depth)));
  }
 }
 const all = [...out.values()], few = all.length > FIND.many ? all.filter(one => one.depth <= 0) : all;
 return few.slice(0, FIND.many * 2).map(({ path: place, at }) => ({ path: place, at }));
}

// ---- How they look

const SHOTS = { jpg: 'image/jpeg', webp: 'image/webp' };
const stampOf = stat => `${Math.round(stat.mtimeMs)}.${stat.size}`;
const lookFile = (full, stamp) => path.join(looks(), crypto.createHash('sha1').update(`${Core.keyOf(full, cased)}|${stamp}`).digest('hex'));

// Which of the files are still there, how large and how old.
async function there(places) {
 return Promise.all((Array.isArray(places) ? places : []).slice(0, 5000).map(async place => {
  const found = await locate(place).catch(() => null);
  return found?.stat.isFile() ? { path: found.full, size: found.stat.size, at: Math.round(found.stat.mtimeMs), stamp: stampOf(found.stat) } : null;
 }));
}

// The look kept for a file as it is now, or null: { shot } a picture, or what the page wrote of it (keep).
async function look(place) {
 const found = await locate(place).catch(() => null);
 if (!found?.stat.isFile()) return null;
 const base = lookFile(found.full, stampOf(found.stat));
 for (const [ext, mime] of Object.entries(SHOTS)) {
  const shot = await fs.promises.readFile(`${base}.${ext}`).catch(() => null);
  if (shot) return { shot: `data:${mime};base64,${shot.toString('base64')}` };
 }
 return fs.promises.readFile(`${base}.json`, 'utf8').then(JSON.parse).catch(() => null);
}

async function keep(place, value) {
 const found = await locate(place).catch(() => null);
 if (!found?.stat.isFile() || !value || typeof value !== 'object') return false;
 const base = lookFile(found.full, stampOf(found.stat)), shot = /^data:image\/(jpeg|webp);base64,(.+)$/.exec(value.shot || '');
 const [file, data] = shot ? [`${base}.${shot[1] === 'webp' ? 'webp' : 'jpg'}`, Buffer.from(shot[2], 'base64')] : [`${base}.json`, JSON.stringify(value)];
 if (data.length > LOOKS.bytes) return false;
 await fs.promises.mkdir(looks(), { recursive: true });
 await fs.promises.writeFile(file, data);
 tidy();
 return true;
}

// The oldest looks go once there are many: files change, and each change is a look of its own.
let tidied = 0;
async function tidy() {
 if (Date.now() - tidied < 10 * 60000) return;
 tidied = Date.now();
 const names = await fs.promises.readdir(looks()).catch(() => []);
 if (names.length <= LOOKS.most) return;
 const all = (await Promise.all(names.map(async name => ({ name, at: (await fs.promises.stat(path.join(looks(), name)).catch(() => null))?.mtimeMs || 0 })))).sort((a, b) => a.at - b.at);
 for (const { name } of all.slice(0, names.length - LOOKS.most * 0.8)) await fs.promises.rm(path.join(looks(), name), { force: true }).catch(() => {});
}

// Pages are opened one at a time, out of sight.
let line = Promise.resolve();
const inLine = work => { const next = line.then(work, work); line = next.catch(() => {}); return next; };

async function draw(place) {
 const found = await locate(place).catch(() => null);
 if (!found?.stat.isFile()) return null;
 let shot = '';
 if (/\.x?html?$/i.test(found.full)) shot = await inLine(() => Proof.picture(found.full)).catch(() => '');
 else if (/\.pdf$/i.test(found.full)) shot = await Pdf.look(found.full, '1').then(({ pages }) => pages[0]?.url || '').catch(() => '');
 if (typeof shot !== 'string' || !shot.startsWith('data:image/')) return null;
 return { shot };
}

function setup({ fromApp }) {
 const handle = (name, work) => ipcMain.handle(`artifacts:${name}`, (event, ...args) => fromApp(event) ? work(event, ...args) : null);
 handle('list', (event, chats) => list(chats, data => { if (!event.sender.isDestroyed()) event.sender.send('artifacts:part', data); }));
 handle('made', (event, turn) => made(turn));
 handle('there', (event, places) => there(places));
 handle('look', (event, place) => look(place));
 handle('keep', (event, place, value) => keep(place, value));
 handle('draw', (event, place) => draw(place));
 handle('folder', async (event, place) => { const found = await locate(place).catch(() => null); if (!found) return 'missing'; shell.showItemInFolder(found.full); return 'shown'; });
}

function cancelAll() { clearTimeout(idle); child?.kill(); child = null; }

module.exports = { setup, written, list, made, there, look, keep, draw, cancelAll };
