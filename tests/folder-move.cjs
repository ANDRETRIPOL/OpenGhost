'use strict';
// A chat taken to another folder from its menu: the real Library, Chat, SideChat, ChatList and approval rules. The store,
// the disk and view-only DOM are fixtures: no app profile, model or agent command is touched.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
let count = 0;
const check = (name, value) => { assert.ok(value, name); count++; console.log('ok  ' + name); };
const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const node = () => ({ classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], isConnected: true });
// Something was said in the chat, and time went on.
const say = async chat => { await new Promise(done => setTimeout(done, 5)); chat.updated = Date.now(); await new Promise(done => setTimeout(done, 5)); };
const APP = '/work/app', SITE = '/work/site', HOME = '/home/u/Chats';

async function main() {
 const released = [], disk = new Map();
 const store = { read: async key => copy(disk.get(key)) ?? null, write: async (key, value) => { disk.set(key, copy(value)); }, remove: async key => { disk.delete(key); } };
 const c = {
  console, setTimeout, clearTimeout, AbortController, TextEncoder, TextDecoder, Uint8Array, btoa, atob, URL, crypto: require('node:crypto').webcrypto,
  navigator: { platform: 'Linux', userAgent: '' }, document: { createElement: node }, localStorage: { getItem: () => null, setItem() {} },
  I18n: { t: (key, p) => p?.name || key, has: () => false }, Usage: { parts: () => null }, Providers: {}, Glyphs: { folder: 'F', folderAdd: '+', bubble: 'B', ghost: 'G' },
  ResizeObserver: class { observe() {} disconnect() {} }, RowGlide: class {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, queueMicrotask, performance,
  Skills: { blocks: () => '', loaded: () => new Set(), lines: () => '' }, Memory: { on: false, lines: () => '' }, AgentPrompt: { state: () => 'state' },
 };
 c.window = c;
 c.matchMedia = () => ({ matches: true });
 c.openghost = { platform: 'linux', chatsFolder: async () => HOME, releaseFolder: async dir => { released.push(dir); return true; } };
 vm.createContext(c);
 for (const file of ['chat-lock.js', 'library.js', 'chat-preview.js', 'agent-tools.js', 'agent-plan.js', 'plan-proof.js', 'chat.js', 'chat-list.js']) vm.runInContext(read(file), c);
 const open = async () => { const lib = new c.Library(store, () => {}); await lib.ready; return lib; };
 const lib = await open();
 for (const dir of [APP, SITE]) lib.folder({ path: dir });

 // The library: where the chat is and where its agent works.
 const a = lib.create({ folder: null, text: 'plan the trip', attachments: [] }), was = lib.cwdOf(a);
 await say(a);
 lib.folder({ path: APP }).collapsed = true;
 check('A chat goes from the chats to a folder', lib.move(a.id, { path: APP }) === a && !lib.isHome(a) && lib.within(a, APP) && lib.cwdOf(a) === APP);
 check('The folder it goes to opens', lib.folder({ path: APP }).collapsed === false);
 check('It keeps where it worked before', a.moved.from === was);
 check('Its own folder is let go only through the check that leaves files in place', released.length === 1 && released[0] === was);
 check('Where it already is it does not go', lib.move(a.id, { path: APP }) === null && lib.move('none', { path: APP }) === null);
 const twin = lib.create({ folder: null, text: 'plan the trip', attachments: [] });
 check('Nobody takes the name of the folder it left', twin.space === 'plan the trip 2');
 lib.move(a.id, { path: SITE });
 check('Moved twice before a word was said, it still counts from the first place', a.moved.from === was && lib.cwdOf(a) === SITE);
 await say(a);
 lib.move(a.id, { path: APP });
 check('After an answer it counts from the folder of that answer', a.moved.from === SITE);
 await say(a);
 lib.move(a.id, null);
 check('Back among the chats it has its own folder again', lib.isHome(a) && lib.cwdOf(a) === was && !('own' in a) && a.moved.from === APP);
 lib.move(a.id, { path: APP });
 check('Taken straight back it has not moved', !a.moved);
 await lib.persist();
 const again = await open();
 check('All of it outlives a restart', again.cwdOf(again.chat(a.id)) === APP && again.chat(a.id).own === 'plan the trip');
 const sealed = lib.create({ folder: { path: APP }, text: 'my secret', attachments: [] });
 Object.assign(sealed, { lock: {}, title: '' });
 lib.titles.set(sealed.id, 'my secret');
 lib.move(sealed.id, null);
 check('The folder of a protected chat does not tell its title', sealed.space === 'chat.new');

 // The chat: when it can go, and what its agent hears.
 const g = lib.create({ folder: { path: APP }, text: 'fix the build', attachments: [] });
 await say(g);
 const chat = Object.create(c.Chat.prototype), conv = { record: g, get id() { return this.record.id; }, messages: [{ role: 'user', text: 'fix' }] };
 Object.assign(chat, { library: lib, conversations: new Map([[g.id, conv]]), settings: { mode: 'ask' }, agent: () => true, browserOf: () => null, seat: () => null, routinable: () => false, peerLines: () => '', serverLines: () => '', planOf: () => null, jobsRunning: () => false, isLocked: id => lib.isLocked(id) });
 const heard = messages => chat.notes(conv, messages).map(note => note.content).filter(text => text.startsWith('Project folder change:'));
 check('A chat that never moved gets no note', heard([]).length === 0);
 conv.turn = {};
 check('A chat at work stays', !chat.moveFolder(g.id, { path: SITE }) && lib.cwdOf(g) === APP);
 conv.turn = null;
 g.routine = 'r';
 check('The chat of a routine stays', !chat.moveFolder(g.id, { path: SITE }));
 delete g.routine;
 g.kind = 'chat';
 check('A chat of Chat mode has no folder to go to', !chat.moveFolder(g.id, { path: SITE }));
 delete g.kind;
 const side = new c.SideChat({ library: lib, origin: conv, model: 'm', settings: { mode: 'ask', resolve: id => id || 'm' }, main: node(), thread: node(), bottom: node(), onChange() {} });
 const mini = { record: side.library.chat(g.id), get id() { return this.record.id; }, messages: [] };
 check('The mini chat works in the folder of its chat', side.cwd(mini) === APP);
 check('An idle chat goes', chat.moveFolder(g.id, { path: SITE }) && chat.cwd(conv) === SITE);
 check('and an open mini chat goes with it', side.cwd(mini) === SITE);
 const [note] = heard([]);
 check('Its agent is told of both folders', note.includes(`work in ${SITE};`) && note.includes(`it was ${APP}.`));
 check('once', heard([{ role: 'user', content: note }]).length === 0);
 const fork = await lib.fork(g.id, { messages: [], tokens: 0 });
 check('A fork of it is told the same', fork.folder === SITE && fork.moved.from === APP && fork.moved !== g.moved);

 // What the user allowed for good in one folder is not allowed in another.
 const key = (name, args, cwd) => c.AgentTools.approvalRule(name, args, { cwd })?.key;
 check('A command and a file allowed for good are asked about again in the new folder',
  [['run_command', { command: 'npm test' }], ['git', { args: ['push'] }], ['write_file', { path: 'a.js' }]].filter(([name, args]) => key(name, args, APP))
   .every(([name, args], _k, all) => all.length >= 2 && key(name, args, APP) !== key(name, args, SITE)));

 // The menu.
 const row = () => ({ rename: { disabled: false }, lock: { disabled: false, getAttribute: () => '' } });
 const list = Object.assign(Object.create(c.ChatList.prototype), { workspace: 'ghost', chat, library: lib, onMoveFolder() {}, rows: new Map([[g.id, row()], [a.id, row()], [twin.id, row()]]) });
 const line = async id => (await list.menuItems(id)).find(item => item.name === 'move-folder');
 const places = (await line(g.id)).lines();
 check('A chat in a folder can go to the chats, another folder or a new one', places.map(item => item.value === undefined ? item.name : item.value?.path ?? null).join() === ['', APP, 'to-new-folder'].join());
 check('A chat without one is not offered the chats', (await line(twin.id)).lines().every(item => item.value !== null));
 check('Folders of one name are told apart by their path', places.find(item => item.value?.path === APP).title === APP);
 conv.turn = {};
 const held = await line(g.id);
 check('While it is at work the line waits and says why', held.disabled && held.title === 'chat.moveBusy');
 conv.turn = null;
 list.workspace = 'chat';
 check('In Chat mode there is no such line', !(await line(g.id)));
 for (const file of ['', '-fr', '-it', '-pt', '-ru', '-uk', '-zh']) check(`i18n${file}.js says it`, read(`i18n${file}.js`).includes("'chat.moveToFolder':"));
 console.log(`folder-move: ${count} checks passed`);
}
main().catch(error => { console.error(error); process.exit(1); });
