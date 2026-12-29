'use strict';

// The app's statistics: how many use OpenGhost, and how many tokens go to which models (server/stats takes them,
// stats.openghost.tech shows the sums). It holds the names of models and counts, the app's version and the system.
// Never a chat, a file, a key, an address or anything that tells one user from another: there is no id. That a user is
// counted once is worked out here instead: the report itself says "first time this day, week, month".
//
// Counts gather in telemetry.json and go out a minute after work begins, then at most every three hours. With no
// connection they wait, a month at most. Settings → General switches it off: what was not sent yet is thrown away.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const URL = 'https://stats.openghost.tech/v1/report';
const TIMES = { first: 60 * 1000, every: 3 * 60 * 60 * 1000, look: 5 * 60 * 1000, save: 2000, wait: 20000 };
const KEEP_DAYS = 35;
const SYSTEMS = { win32: 'windows', darwin: 'macos', linux: 'linux' };
const PROVIDERS = new Set(['chatgpt', 'openai', 'anthropic', 'grok', 'xai', 'deepseek', 'openrouter', 'opencode-go', 'opencode', 'copilot', 'local', 'custom']);

const pad = n => String(n).padStart(2, '0');
const dayOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const daysFrom = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const mondayOf = day => { const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7); return date.toISOString().slice(0, 10); };
// Whether `day` opens a new day, week and month after `last` ('' when there was none).
const firsts = (last, day) => ({ d: last !== day, w: !last || mondayOf(last) !== mondayOf(day), m: last.slice(0, 7) !== day.slice(0, 7) });
const count = value => Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

// A model by the name its provider gives it. What the user named himself stays here: a model on his own computer or
// behind his own address goes without a name, one tuned for a company without the company's.
function nameOf(provider, model) {
 const at = String(provider || '').startsWith('custom') ? 'custom' : String(provider || '');
 if (!PROVIDERS.has(at) || !model) return null;
 if (at === 'local' || at === 'custom') return [at, at];
 const name = String(model);
 return [at, /^ft:|:ft-/i.test(name) ? 'fine-tuned' : name.slice(0, 80)];
}

const empty = () => ({ active: [], tokens: {}, hours: {} });
const blank = () => ({ version: 1, on: true, born: '', last: '', models: {}, pending: empty(), batch: null, sentAt: 0 });

// host: { file, fetch, app (the version), platform, send (false: count, but never send), url, now, log, times }
function create(host) {
 const times = { ...TIMES, ...host.times }, now = host.now || Date.now, log = host.log || (() => {});
 let state = blank(), saving = null, timer = null, busy = false;
 try { const saved = JSON.parse(fs.readFileSync(host.file, 'utf8')); if (saved?.version === 1) state = { ...blank(), ...saved, pending: { ...empty(), ...saved.pending } }; } catch {}

 function write() {
  clearTimeout(saving);
  saving = null;
  try {
   fs.mkdirSync(path.dirname(host.file), { recursive: true });
   fs.writeFileSync(`${host.file}.part`, JSON.stringify(state));
   fs.renameSync(`${host.file}.part`, host.file);
  } catch (error) { log(`Statistics: not saved: ${error.message}`); }
 }
 const save = () => { saving ||= setTimeout(write, times.save); saving.unref?.(); };
 const holds = pending => pending.active.length || Object.keys(pending.tokens).length || Object.keys(pending.hours).length;

 // One answer of a model.
 function add(answer) {
  const named = state.on && nameOf(answer?.provider, answer?.model), input = count(answer?.input), output = count(answer?.output);
  if (!named || !(input + output)) return;
  const time = new Date(now()), day = dayOf(time), key = named.join('|');
  state.born ||= day;
  // A clock set back does not open days anew.
  if (day > state.last) {
   const first = firsts(state.last, day);
   state.pending.active.push({ day, week: first.w, month: first.m, age: Math.max(0, daysFrom(state.born, day)) });
   state.last = day;
  }
  const row = state.pending.tokens[`${day}|${key}`] ||= { day, provider: named[0], model: named[1], input: 0, cached: 0, written: 0, output: 0, requests: 0 };
  row.input += input;
  row.cached += Math.min(count(answer.cached), input);
  row.written += count(answer.written);
  row.output += output;
  row.requests++;
  if (day > (state.models[key] || '')) { row.first = firsts(state.models[key] || '', day); state.models[key] = day; }
  const hour = `${time.toISOString().slice(0, 10)}|${time.getUTCHours()}`;
  state.pending.hours[hour] = (state.pending.hours[hour] || 0) + 1;
  save();
  plan();
 }

 // What waits becomes one report with a number of its own, kept until it has arrived: sent twice, it counts once.
 function pack() {
  if (state.batch || !holds(state.pending)) return;
  const old = dayOf(new Date(now() - KEEP_DAYS * 86400000)), fresh = row => row.day >= old;
  state.batch = {
   v: 1, id: crypto.randomUUID(), app: host.app, os: SYSTEMS[host.platform] || 'other',
   active: state.pending.active.filter(fresh), tokens: Object.values(state.pending.tokens).filter(fresh),
   hours: Object.entries(state.pending.hours).map(([key, requests]) => ({ day: key.slice(0, 10), hour: Number(key.slice(11)), requests })).filter(fresh),
  };
  state.pending = empty();
  write();
 }

 async function send() {
  if (!state.on || !host.send || busy) return;
  pack();
  const batch = state.batch;
  if (!batch) return;
  busy = true;
  try {
   const response = await host.fetch(host.url || URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(batch), signal: AbortSignal.timeout(times.wait) });
   // One the server will never take is let go; too many at once or a server that is down is tried again later.
   if (!response.ok && (response.status >= 500 || response.status === 429)) throw new Error(`the server answered ${response.status}`);
   if (state.batch === batch) state.batch = null;
  } catch (error) { log(`Statistics: not sent: ${error.message}`); }
  // A try that failed waits its turn too, so a server in trouble is not asked by everyone again and again.
  state.sentAt = now();
  busy = false;
  write();
  plan();
 }

 function plan() {
  if (timer || !state.on || !host.send || !(state.batch || holds(state.pending))) return;
  timer = setTimeout(() => { timer = null; send(); }, Math.max(times.first, state.sentAt + times.every - now()));
  timer.unref?.();
 }

 function set(on) {
  if (state.on === (on === true)) return state.on;
  state.on = on === true;
  // Off: nothing more is counted, and nothing that waited goes.
  if (!state.on) { clearTimeout(timer); timer = null; Object.assign(state, { pending: empty(), batch: null }); }
  write();
  return state.on;
 }

 plan();
 return { add, send, set, flush: () => { if (saving) write(); }, get on() { return state.on; } };
}

let live = null;
function setup({ fromApp }) {
 const { app, ipcMain, net } = require('electron');
 live = create({
  file: path.join(app.getPath('userData'), 'telemetry.json'), fetch: (url, init) => net.fetch(url, init), app: app.getVersion(), platform: process.platform,
  // The app run from its source is someone working on it, not a user.
  send: app.isPackaged, log: text => console.log(text),
 });
 ipcMain.on('telemetry:add', (event, answer) => { if (fromApp(event)) live.add(answer); });
 ipcMain.handle('telemetry:get', event => fromApp(event) ? live.on : null);
 ipcMain.handle('telemetry:set', (event, on) => fromApp(event) ? live.set(on) : null);
 app.on('before-quit', () => live.flush());
}

module.exports = { create, setup, nameOf };
