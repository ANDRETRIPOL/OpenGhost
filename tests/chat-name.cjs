'use strict';
// The name a model gives a chat, with the real Chat, Library and ChatLock: asked for once when it is answered, and again
// after the next reply when it is not. The model, the store and view-only DOM are fixtures.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let count = 0;
const check = (name, value, want = true) => { assert.deepEqual(value, want, name); count++; console.log('ok  ' + name); };
const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

async function main() {
 const disk = new Map(), asked = [];
 const store = { read: async key => copy(disk.get(key)) ?? null, write: async (key, value) => { disk.set(key, copy(value)); }, remove: async key => { disk.delete(key); } };
 let answer = null;
 const c = { console, setTimeout, clearTimeout, AbortController, TextEncoder, TextDecoder, Uint8Array, btoa, atob, crypto: require('node:crypto').webcrypto,
  document: { createElement: () => ({}) }, I18n: { t: key => key }, Usage: { parts: () => null }, Skills: { blocks: () => '' }, Glyphs: {},
  Providers: { complete: (config, { messages }) => { asked.push(messages[1].content); return answer(); } } };
 c.window = c;
 vm.createContext(c);
 for (const file of ['chat-lock.js', 'library.js', 'agent-plan.js', 'plan-proof.js', 'chat.js']) vm.runInContext(read(file), c);
 const says = text => { answer = async () => text; }, fails = () => { answer = async () => { throw Object.assign(new Error('Too many requests'), { status: 429 }); }; };
 const open = async () => { const lib = new c.Library(store, () => {}); await lib.ready; return lib; };
 let lib = await open();
 const chat = Object.create(c.Chat.prototype);
 Object.assign(chat, { library: lib, config: () => ({ ready: true }) });
 const start = () => { const record = lib.create({ folder: { path: '/work' }, text: 'so I was thinking about the trip', attachments: [] }); return { record, get id() { return this.record.id; }, messages: [{ role: 'user', text: 'so I was thinking about the trip' }, { role: 'assistant', content: 'Where to?' }] }; };
 // What a turn does at its end (settle).
 const reply = async conv => { if (!conv.record.named) await chat.name(conv, { ready: true }); };
 const now = conv => [conv.record.title, conv.record.named];
 const FIRST = 'so I was thinking about the trip';

 const a = start();
 says('«Trip to Rome.»');
 await reply(a); await reply(a);
 check('A chat is named after its first reply, once', [now(a), asked.length], [['Trip to Rome', true], 1]);
 check('from its first exchange', asked[0], `${FIRST}\n\nWhere to?`);

 const b = start();
 fails(); await reply(b);
 check('A request that failed leaves it to be named', now(b), [FIRST, false]);
 says('Trip to Rome'); await reply(b);
 check('and after the next reply it is', now(b), ['Trip to Rome', true]);

 const d = start();
 let done;
 answer = () => new Promise(resolve => { done = resolve; });
 const first = reply(d), sent = asked.length;
 await reply(d);
 check('While a name is on its way no other is asked for', asked.length, sent);
 await lib.persist();
 check('The app closed before the answer, the chat is still to be named', (await open()).chat(d.id).named, false);
 lib.update(d.id, { title: 'Mine', named: true, renamed: true });
 done('Trip to Rome'); await first;
 check('Renamed by hand meanwhile, it keeps the user\'s name', now(d), ['Mine', true]);

 const e = start();
 says('Okay, the user wants me to name this conversation, so let me think about it');
 await reply(e);
 check('A model that talks instead has answered: the name stays and it is not asked again', now(e), [FIRST, true]);

 const g = start();
 answer = () => new Promise(resolve => { done = resolve; });
 const naming = reply(g);
 Object.assign(g.record, { lock: {}, title: '' });
 done('Trip to Rome'); await naming;
 check('Locked meanwhile, it is left to be named', [g.record.named, g.record.title], [false, '']);

 const h = start();
 answer = () => new Promise(resolve => { done = resolve; });
 const late = reply(h);
 lib.remove(h.id); done('Trip to Rome'); await late;
 check('Deleted meanwhile, it does not come back', lib.chat(h.id), null);

 const r = start();
 fails(); await chat.nameRoutine(r.id, 'Check the prices');
 check('The chat of a routine is left to be named the same way', now(r), [FIRST, false]);
 says('Price check'); await reply(r);
 check('and is after its next run', now(r), ['Price check', true]);
 console.log(`chat-name: ${count} checks passed`);
}
main().catch(error => { console.error(error); process.exit(1); });
