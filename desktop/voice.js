'use strict';

// Speech into text for the message field: what is said is read on this computer by a model that comes with the app
// (desktop/voice-engine.js), and neither the sound nor the words go anywhere. The model works in a process of its own,
// started as the pointer comes to the microphone and let go, with its memory, once nobody has spoken for a while.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, ipcMain, shell, systemPreferences, utilityProcess } = require('electron');
const { LANGS, PACKS } = require('./voice-engine');

// Let go after so long with nobody speaking; a talk that has been paused, or whose page is gone, after so long.
const IDLE = 3 * 60000, FORSAKEN = 20 * 60000;
const HELP = ['silero_vad.onnx.gz', 'tinypar.tpar.gz', 'tinylid.bin.gz'];
// The packs stand beside the app's archive once it is built, and in the project's own folder before.
const packs = () => path.join(__dirname, '..', ...(__dirname.includes('app.asar') ? ['..'] : []), 'voice');
const file = () => path.join(app.getPath('userData'), 'voice.json');
const SYSTEM = { win32: 'ms-settings:privacy-microphone', darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone' };

let settings = null, there = null, child = null, idle = 0, number = 0;
const takes = new Map();

function read() {
 if (settings) return settings;
 let kept = {};
 try { kept = JSON.parse(fs.readFileSync(file(), 'utf8')) || {}; } catch {}
 const known = lang => LANGS.includes(lang) ? lang : '';
 // `lang`: what the person speaks, empty until they were asked. `last`: what was heard last.
 return settings = { on: kept.on !== false, lang: known(kept.lang), auto: kept.auto !== false, last: known(kept.last) };
}

async function write(changes = {}) {
 const next = { ...read() };
 if (typeof changes.on === 'boolean') next.on = changes.on;
 if (typeof changes.auto === 'boolean') next.auto = changes.auto;
 if (LANGS.includes(changes.lang)) { next.lang = changes.lang; next.last = changes.lang; }
 if (LANGS.includes(changes.last)) next.last = changes.last;
 settings = next;
 await fs.promises.writeFile(file(), JSON.stringify(next)).catch(() => {});
 if (!next.on) stop();
 return state();
}

// A project run from its source may have no packs yet (npm run voice).
const whole = () => there ??= [...PACKS.map(pack => pack.file), ...HELP].every(name => fs.existsSync(path.join(packs(), name)));
const state = () => ({ ...read(), ready: whole(), langs: LANGS });

function stop() {
 clearTimeout(idle);
 const old = child;
 child = null;
 for (const [id, take] of takes) take.tell({ kind: 'trouble', id, text: 'The speech process was stopped' });
 takes.clear();
 old?.kill();
}

// A talk ends from this side: what was heard of it is kept where it was said.
function leave(id) {
 takes.get(id)?.tell({ kind: 'taken', id });
 takes.delete(id);
 child?.postMessage({ do: 'cancel', id });
}

function rest() {
 clearTimeout(idle);
 idle = setTimeout(() => {
  for (const [id, take] of takes) if (take.sender.isDestroyed() || Date.now() - take.at > FORSAKEN) leave(id);
  if (takes.size) rest(); else stop();
 }, IDLE);
 idle.unref?.();
}

// The language a take starts in: the one heard last when it is to be found out, else the one named.
const likeliest = (own = '') => { const { lang, last, auto } = read(); return (auto && last) || lang || (LANGS.includes(own) ? own : ''); };

function start() {
 rest();
 if (child) return;
 const own = child = utilityProcess.fork(path.join(__dirname, 'voice-worker.js'), [], { serviceName: 'OpenGhost Voice', stdio: 'ignore' });
 own.on('message', heard);
 own.on('exit', () => { if (child === own) stop(); });
 const cores = os.cpus().length;
 own.postMessage({ do: 'start', dir: packs(), wasm: path.join(__dirname, 'tinyasr.wasm'), threads: Math.min(4, Math.max(2, Math.floor(cores / 3))), lang: likeliest() });
}

function heard(data) {
 const take = takes.get(data.id);
 if (data.kind === 'trouble' && !data.id) { stop(); return; }
 if (!take) return;
 take.tell(data);
 if (data.kind === 'end' || data.kind === 'trouble') takes.delete(data.id);
 if (data.kind === 'end' && data.sure && data.lang !== read().last) write({ last: data.lang });
 rest();
}

function begin(sender, { words = '', own = '' } = {}) {
 const { on, lang, last, auto } = read();
 if (!on || !whole()) return 0;
 start();
 // The model hears one at a time: a talk in another window ends with what it has.
 for (const other of [...takes.keys()]) leave(other);
 const id = ++number, first = likeliest(own) || 'en';
 takes.set(id, { sender, at: Date.now(), tell: data => { if (!sender.isDestroyed()) sender.send('voice:heard', data); } });
 // The language named, the one heard last, the app's own and English are the likelier ones, in this order.
 const likely = [...new Set([lang, last, own, 'en'].filter(one => LANGS.includes(one)))];
 child.postMessage({ do: 'begin', id, take: { id, lang: first, auto, likely, words: String(words).slice(0, 600) } });
 return id;
}

// Whether the system lets the app hear. macOS asks the person the first time; on Windows it is a switch in its settings.
async function allowed() {
 if (process.platform === 'linux') return true;
 const now = systemPreferences.getMediaAccessStatus('microphone');
 if (process.platform === 'darwin' && now === 'not-determined') return systemPreferences.askForMediaAccess('microphone').catch(() => false);
 return now !== 'denied' && now !== 'restricted';
}

function register(fromApp) {
 const guard = work => (event, ...args) => fromApp(event) ? work(event, ...args) : null, mine = (event, id) => fromApp(event) && takes.get(id)?.sender === event.sender;
 ipcMain.handle('voice:state', guard(() => state()));
 ipcMain.handle('voice:set', guard((_event, changes) => write(changes && typeof changes === 'object' ? changes : {})));
 ipcMain.handle('voice:allowed', guard(() => allowed()));
 ipcMain.handle('voice:begin', guard((event, options) => begin(event.sender, options || {})));
 ipcMain.on('voice:warm', event => { if (fromApp(event) && read().on && whole()) start(); });
 ipcMain.on('voice:sound', (event, id, sound) => { if (!mine(event, id) || !child || !(sound instanceof Float32Array)) return; takes.get(id).at = Date.now(); child.postMessage({ do: 'sound', id, sound }); });
 ipcMain.on('voice:end', (event, id) => { if (mine(event, id)) child?.postMessage({ do: 'end', id }); });
 ipcMain.on('voice:cancel', (event, id) => { if (!mine(event, id)) return; takes.delete(id); child?.postMessage({ do: 'cancel', id }); });
 ipcMain.on('voice:system', event => { if (fromApp(event) && SYSTEM[process.platform]) shell.openExternal(SYSTEM[process.platform]).catch(() => {}); });
 app.on('will-quit', stop);
}

module.exports = { register };
