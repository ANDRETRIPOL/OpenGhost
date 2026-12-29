'use strict';
// The real app with a stand-in service whose model offers to move the chat to the other mode. The message the model
// suggests is shown on the card and goes into the field: nothing is sent until the user sends it. The same from the
// mini chat, whose card moves the chat it is opened over.
// Run: npm run test:mode-switch-card-ui
const { app, shell } = require('electron'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const root = process.env.OPENGHOST_ROOT || path.resolve(__dirname, '..');
const output = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'og-mode-card-'));
const report = { checks: [], failed: [], errors: [] };
let finished = false;
for (const flag of ['disable-backgrounding-occluded-windows', 'disable-background-timer-throttling', 'disable-renderer-backgrounding']) app.commandLine.appendSwitch(flag);
for (const name of ['profile', 'session', 'chats']) fs.mkdirSync(path.join(output, name), { recursive: true });
app.setPath('userData', path.join(output, 'profile'));
app.setPath('sessionData', path.join(output, 'session'));
app.setPath('documents', path.join(output, 'chats'));
shell.writeShortcutLink = () => true;
function finish(error) {
 if (finished) return;
 finished = true;
 console.log(JSON.stringify({ output, checks: report.checks.length, failed: report.failed, errors: report.errors.slice(0, 4), error: error ? String(error.stack || error).slice(0, 900) : null }, null, 1));
 app.exit(error || report.failed.length || report.errors.length ? 1 : 0);
}
process.on('uncaughtException', finish);
process.on('unhandledRejection', finish);
setTimeout(() => finish(Error('Mode card check timeout')), 70000);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const TASK = 'Создай страницу кофейни в папке «Кофейня».\nПроверь её в браузере.';
const card = to => 'Так будет удобнее.\n\n```switch\n' + JSON.stringify(to === 'ghost' ? { to, reason: 'Нужны файлы на компьютере.', continue: TASK } : { to, reason: 'Можно спросить несколько моделей.' }) + '\n```';
const asked = [];
let hold = null;
const server = http.createServer((request, response) => {
 let body = '';
 request.on('data', part => { body += part; });
 request.on('end', async () => {
  if (request.url.endsWith('/models')) { response.end(JSON.stringify({ data: [{ id: 'helper', context_length: 400000 }] })); return; }
  const sent = JSON.parse(body || '{}'), words = sent.messages.map(m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
  const mine = words.findLast((text, k) => sent.messages[k].role === 'user' && !/^(This note comes from the app|Workspace mode change)/.test(text)) || '';
  asked.push(words.filter((_text, k) => sent.messages[k].role === 'user'));
  response.setHeader('Content-Type', 'text/event-stream');
  const say = text => response.write('data: ' + JSON.stringify({ choices: [{ delta: { content: text } }] }) + '\n\n');
  const answer = /^TO-GHOST[^\n]*$/.test(mine) ? card('ghost') : /^TO-CHAT$/.test(mine) ? card('chat') : 'Хорошо.';
  say(answer + (mine === 'TO-GHOST HOLD' ? '\n\nСкажите, если нужно иначе. ' : ''));
  if (mine === 'TO-GHOST HOLD') await new Promise(done => { hold = done; });
  response.end('data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 3000, completion_tokens: 20, total_tokens: 3020 } }) + '\n\ndata: [DONE]\n\n');
 });
});
let main = () => null;
const update = require(path.join(root, 'desktop/update.js')), setup = update.setup;
update.setup = host => { main = host.window; return setup(host); };
app.on('browser-window-created', (_event, win) => win.webContents.on('console-message', event => { if (event.level === 'error' && !/ERR_|40[0-9]|ResizeObserver loop/.test(event.message)) report.errors.push(event.message.slice(0, 300)); }));
require(path.join(root, 'desktop/main.js'));

app.whenReady().then(async () => {
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const at = `http://127.0.0.1:${server.address().port}/v1`;
 let win;
 for (let k = 0; k < 200; k++) { win = main(); if (win && !win.webContents.isLoading()) break; await wait(50); }
 win.setContentSize(1200, 860);
 win.showInactive();
 const wc = win.webContents, js = code => wc.executeJavaScript(code);
 const check = (name, value, detail = '') => { report.checks.push(name); if (!value) report.failed.push(`${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); };
 const shot = async name => { if (process.env.OUT) fs.writeFileSync(path.join(output, name + '.png'), (await wc.capturePage()).toPNG()); };
 const until = async (code, what) => { for (let k = 0; k < 160; k++) { if (await js(code)) return; await wait(50); } await shot('missing'); throw Error('Never came: ' + what + ' ' + JSON.stringify({ asked: asked.at(-1), thread: await js("chat.active.list.innerText.slice(0,300)") })); };
 for (let k = 0; k < 300 && !await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(() => false); k++) await wait(50);
 await js("document.querySelector('.tour-skip')?.click();window.workspaceMode.apply('chat',{animate:false});0");
 await wait(300);
 const made = await js(`window.openghost.llm.models('custom','',{address:${JSON.stringify(at)}})`);
 await js(`(()=>{settings.customProviders=['custom'];settings.hand.custom={title:'Stand-in',names:[],context:0,address:${JSON.stringify(at)}};settings.catalog.custom=[${JSON.stringify(made.models[0])}];settings.model='custom:helper';settings.changed();settings.show('custom:helper');0})()`);
 await wait(300);
 const ask = async (text, over = 'chat') => {
  const ok = await js(`(${over}).send(${JSON.stringify(text)})`);
  if (!ok) throw Error('Not sent: ' + JSON.stringify(await js("({model:settings.model,models:settings.models.map(m=>m.id),config:(({key,...rest})=>rest)(chat.config(chat.active))})")).slice(0, 600));
 };
 const at2 = sel => js(`(()=>{const el=${sel};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
 const press = async sel => {
  const p = await at2(sel);
  wc.sendInputEvent({ type: 'mouseMove', ...p });
  await wait(60);
  for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...p, button: 'left', clickCount: 1 });
 };
 const last = `[...chat.active.list.querySelectorAll('og-mode-card')].at(-1)`;
 const look = sel => js(`(()=>{const c=${sel};return c&&{state:c.dataset.state,text:c.querySelector('.msc-draft-text')?.textContent||'',note:c.querySelector('.msc-note').textContent,off:c.querySelector('.msc-go').disabled,h:Math.round(c.getBoundingClientRect().height)}})()`);
 const now = () => js("({kind:chat.library.chat(chat.active.id)?.kind,mode:workspaceMode.mode,field:document.querySelector('.composer-input').value,turn:!!chat.active.turn,mini:MiniChat.all().length})");

 // Chat -> Ghost, while the reply is still coming and after it.
 await ask('TO-GHOST HOLD');
 await until(`!!${last}`, 'the card');
 await wait(300);
 const early = await look(last);
 check('While the reply is written the card waits and says why', early.state === 'busy' && early.off && early.note.length > 5, early);
 for (let k = 0; k < 40 && !hold; k++) await wait(50);
 hold();
 await until(`${last}?.dataset.state==='ready'`, 'a ready card');
 const ready = await look(last);
 check('The card shows the whole message the model suggests', ready.text === TASK && !ready.off, ready);
 await shot('ready');
 const before = asked.length;
 await press(`${last}.querySelector('.msc-go')`);
 await wait(1700);
 const moved = await now();
 check('The chat is in Ghost, and the message is in the field', moved.kind === '' && moved.mode === 'ghost' && moved.field === TASK, moved);
 check('Nothing was sent', !moved.turn && !asked.slice(before).some(list => list.some(text => text.startsWith(TASK))), asked.slice(before).length);
 check('The card is one quiet line', (await look(last)).state === 'done' && (await look(last)).h < 60, await look(last));
 check('No words are left in the air', !await js("document.querySelector('.msc-flight')"));
 await shot('moved');
 await js("document.querySelector('.composer-send').dispatchEvent(new CustomEvent('composer-send',{bubbles:true}));0");
 for (let k = 0; k < 100 && !asked.slice(before).some(list => list.some(text => text.startsWith(TASK))); k++) await wait(50);
 check('Sent by the user, it goes as it was shown', asked.slice(before).some(list => list.some(text => text.startsWith(TASK))), asked.slice(before).length);
 await until('!chat.active.turn', 'the end of the reply');

 // Ghost -> Chat: nothing to put in the field.
 await ask('TO-CHAT');
 await until(`${last}?.dataset.state==='ready'`, 'the card to Chat');
 await press(`${last}.querySelector('.msc-go')`);
 await wait(1200);
 const home = await now();
 check('The chat is back in Chat with an empty field', home.kind === 'chat' && home.mode === 'chat' && home.field === '', home);

 // A chat opened from the disk has a card that works.
 const id = await js('chat.active.id');
 await js(`(async()=>{chat.library.chats=[{id:'from-disk',kind:'chat',folder:'',title:'Disk',model:settings.model,created:1,updated:1,named:true},...chat.library.chats];await chat.library.saveMessages('from-disk',[{role:'user',content:'x'},{role:'assistant',content:${JSON.stringify(card('ghost'))}}],10);await chat.open('from-disk');return 1})()`);
 await until(`!!${last}`, 'the saved card');
 await wait(400);
 check('A card in a saved chat is ready as soon as the chat is open', (await look(last)).state === 'ready', await look(last));
 await js(`chat.open(${JSON.stringify(id)})`);
 await wait(400);

 // The second half of a split view: the move closes it, and the message lands in the one field that is left.
 await js(`chat.library.chats=[{...chat.library.chat('from-disk'),id:'beside',title:'Beside'},...chat.library.chats];chat.library.saveMessages('beside',[{role:'user',content:'x'},{role:'assistant',content:${JSON.stringify(card('ghost'))}}],10).then(()=>splitView.open('beside'))`);
 await wait(1200);
 const half = `[...document.querySelectorAll('og-mode-card')].find(c=>splitView.pane?.main.contains(c))`;
 await until(`${half}?.dataset.state==='ready'`, 'the card in the second half');
 await shot('split');
 await press(`${half}.querySelector('.msc-go')`);
 await wait(2200);
 const joined = await js("({kind:chat.library.chat('beside').kind,active:chat.active.id,mode:workspaceMode.mode,split:splitView.opened,field:document.querySelector('.composer-input').value})");
 check('A card in the second half of a split view moves its chat into the whole window, message and all', joined.kind === '' && joined.active === 'beside' && joined.mode === 'ghost' && !joined.split && joined.field === TASK, joined);
 await js(`document.querySelector('.composer-input').value='';document.querySelector('.composer-input').dispatchEvent(new Event('input',{bubbles:true}));workspaceMode.apply('chat',{animate:false});chat.open(${JSON.stringify(id)})`);
 await wait(500);

 // The mini chat.
 await js("MiniChat.open({source:chat,settings,library:chat.library});0");
 await wait(900);
 await ask('TO-GHOST side', '[...MiniChat.visible][0].chat');
 const side = `document.querySelector('.mini og-mode-card')`;
 await until(`${side}?.dataset.state==='ready'`, 'the card in the mini chat');
 await shot('mini');
 const count = asked.length;
 await press(`${side}.querySelector('.msc-go')`);
 await wait(1800);
 const over = await now();
 check('The card in the mini chat moves the chat under it and closes the mini chat', over.kind === '' && over.mode === 'ghost' && over.field === TASK && over.mini === 0, over);
 check('...and sends nothing either', !over.turn && !asked.slice(count).some(list => list.some(text => text.startsWith(TASK))), asked.slice(count).length);
 await shot('mini-moved');
}).then(() => finish(), finish);
