'use strict';
// Full app on a disposable profile with a synthetic model: real composers, real chat.js, real keyboard events through
// CDP. Ctrl+Enter sends a message to an agent at work at once (the "Send now" path); plain Enter only queues it.
const { app, shell } = require('electron'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), output = fs.mkdtempSync(path.join(os.tmpdir(), 'og-ctrl-enter-')), workspace = path.join(output, 'workspace');
for (const dir of ['profile', 'session', 'workspace']) fs.mkdirSync(path.join(output, dir));
app.setName('OpenGhost Ctrl+Enter check'); app.setPath('userData', path.join(output, 'profile')); app.setPath('sessionData', path.join(output, 'session'));
shell.writeShortcutLink = () => true; delete process.env.OPENGHOST_UPDATE_AS;
process.stdout?.on('error', () => {}); process.stderr?.on('error', () => {});
const report = { output, checks: [], errors: [], screenshots: [] }; let win, ended = false;
const pause = ms => new Promise(r => setTimeout(r, ms));
function finish(error) {
  if (ended) return; ended = true;
  if (error) report.error = String(error.stack || error);
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ output, checks: report.checks.length, error: report.error || null }));
  app.exit(error ? 1 : 0);
}
process.on('uncaughtException', finish); process.on('unhandledRejection', finish);
setTimeout(() => finish(Error('Ctrl+Enter UI check timeout')), 180000);
app.on('browser-window-created', (_event, w) => w.webContents.on('console-message', e => { if (e.level === 'error' && e.message !== 'ResizeObserver loop completed with undelivered notifications.') report.errors.push(e.message); }));
const Update = require(path.join(root, 'desktop/update.js')), setupUpdate = Update.setup; let mainWindow = () => null;
Update.setup = host => { mainWindow = host.window; return setupUpdate(host); };
require(path.join(root, 'desktop/main.js'));
app.whenReady().then(async () => {
  for (let n = 0; n < 300; n++) { win = mainWindow(); if (win && !win.webContents.isLoading()) break; await pause(50); }
  assert.ok(win, 'Real main window exists');
  win.webContents.setBackgroundThrottling(false); win.setContentSize(1280, 860);
  const run = async (w, s) => { const r = await w.webContents.executeJavaScript(s.startsWith('(async()=>') ? s + '.catch(e=>({__error:String(e.stack||e)}))' : s); if (r?.__error) throw Error(r.__error); return r; };
  const js = s => { report.lastScript = s.slice(0, 300); return run(win, s); };
  const wait = async (s, ms = 16000, w = win) => { const end = Date.now() + ms; while (Date.now() < end) { if (await run(w, s)) return; await pause(40); } throw Error('Not ready: ' + s); };
  const check = async (name, condition) => { assert.ok(typeof condition === 'string' ? await js(condition) : condition, name); report.checks.push(name); };
  const settle = async () => { await pause(80); await js(`Promise.race([Promise.all(document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))), new Promise(r => setTimeout(r, 1600))]).then(() => null)`); await pause(80); };
  const shot = async name => { await settle(); const file = path.join(output, name + '.png'); fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG()); report.screenshots.push(file); };
  const keyOn = async (wc, key, modifiers = 0) => {
    const base = { key, code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, modifiers };
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: '\r', unmodifiedText: '\r' });
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  };
  const key = (k, modifiers = 0) => keyOn(win.webContents, k, modifiers);

  await wait(`typeof chat!=='undefined'&&typeof splitView!=='undefined'&&!!splitView&&!!library.home`);
  await js(`library.ready.then(()=>null)`);
  await wait(`!document.documentElement.classList.contains('is-splash')`);
  await js(`document.querySelector('.tour-skip')?.click();void 0`); await wait(`!document.querySelector('.tour')`);
  const provider = `(()=>{
    settings.models=[{id:'ui-enter',api:'ui-enter',name:'Проверочная модель',provider:'custom',context:128000,output:4096,efforts:['low'],defaultEffort:'low',tools:true}];
    settings.model='ui-enter';settings.keys.custom='fixture-only';settings.hand.custom.address='http://127.0.0.1:1/v1';settings.freshen=()=>{};
    Chat.prototype.keepFacts=async()=>{};Chat.prototype.foresee=()=>{};Chat.prototype.name=()=>{};
    window.requests=[];
    Providers.complete=async()=>'';Providers.predict=async()=>'';
    Providers.stream=(config,options)=>new Promise((resolve,reject)=>{
      const rec={aborted:false,resolved:false,options,messages:options.messages.map(m=>({role:m.role,content:typeof m.content==='string'?m.content:JSON.stringify(m.content)}))};
      rec.write=text=>{options.onContent(text,{content:text});};
      rec.reply=(content='LOCAL_DONE')=>{rec.resolved=true;options.onContent(content,{content});resolve({content,toolCalls:[],finish:'stop',usage:{input:10,output:5}});};
      options.signal.addEventListener('abort',()=>{rec.aborted=true;reject(new DOMException('Stopped','AbortError'));},{once:true});
      requests.push(rec);
    });
    syncAll();
  })()`;
  await js(provider);
  await js(`openghost.notify.set({on:false,sound:false}).then(()=>null)`);
  await js(`(async()=>{
    const r=library.create({folder:{path:${JSON.stringify(workspace)},name:'Проверка Ctrl+Enter'},text:'Проверка Ctrl+Enter',attachments:[]});
    window.chatId=r.id;
    library.update(r.id,{title:'Проверка Ctrl+Enter',named:true,mode:'full',model:'ui-enter'});
    await ChatStore.write('chats/'+r.id,{messages:[],tokens:0});
    await library.persist();
    await chat.open(r.id);
    Theme.set('light');syncAll();
    return null;
  })()`);
  await wait(`chat.active?.record&&chat.activeId===chatId`);
  await settle();
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });

  // ---- A. Ctrl+Enter with no agent at work is an ordinary send
  await js(`composerText.place('Первый запрос');syncComposer();composerInput.focus();void 0`);
  await key('Enter', 2);
  await wait(`requests.length===1`);
  await check('Ctrl+Enter with no agent at work sends the message as usual', `composerInput.value===''&&requests[0].messages.some(m=>m.role==='user'&&m.content==='Первый запрос')&&chat.busy`);
  await js(`requests[0].reply('Первый ответ');void 0`);
  await wait(`!chat.busy`);
  await check('The answer to it is in the chat', `chat.active.messages.some(m=>m.role==='assistant'&&String(m.content).includes('Первый ответ'))`);

  // ---- B. Enter while the agent works only queues the message
  await js(`composerText.place('Долгая работа');syncComposer();composerInput.focus();void 0`);
  await key('Enter', 0);
  await wait(`requests.length===2&&chat.busy`);
  await js(`window.turnId=chat.active.turn.id;composerText.place('Просто в очередь');syncComposer();composerInput.focus();void 0`);
  await key('Enter', 0);
  await wait(`!!document.querySelector('.message.is-queued')`);
  await check('Enter while the agent works leaves the message waiting, the agent still on the first step', `requests.length===2&&!requests[1].aborted&&!requests[1].resolved&&chat.active.turn.queue.length===1&&chat.active.turn.queue[0].prompt.text==='Просто в очередь'&&!chat.active.turn.urgent`);
  await check('The waiting message carries its ring, Send now, the pencil and the cross', `(()=>{const q=document.querySelector('.message.is-queued');return !!q&&!!q.querySelector('.queued-tool.is-now')&&!!q.querySelector('.queued-tool.is-edit')&&!!q.querySelector('.queued-tool.is-remove')})()`);
  await js(`document.querySelector('.message.is-queued .queued-tool.is-edit').click();void 0`);
  await wait(`chat.active.turn.queue.length===0`);
  await check('A waiting message taken back returns to the field', `composerInput.value.includes('Просто в очередь')`);
  await wait(`!document.querySelector('.message.is-queued')`, 6000);
  await js(`composerInput.value='';composerText.refresh();syncComposer();composerInput.focus();void 0`);

  // ---- C. Ctrl+Enter while the model is writing: the sentence is finished, the correction goes next, its button spent
  await js(`requests[1].write('Пишу ответ и ещё не закончил');void 0`);
  await wait(`chat.active.turn.writing===true`);
  await js(`composerText.place('Поправка на лету');syncComposer();composerInput.focus();void 0`);
  await key('Enter', 2);
  await wait(`!!document.querySelector('.message.is-queued')`);
  await check('Ctrl+Enter while the model writes keeps the sentence and marks the message to go next', `(()=>{const q=document.querySelector('.message.is-queued'),now=q?.querySelector('.queued-tool.is-now');return chat.active.turn.queue.length===1&&chat.active.turn.queue[0].prompt.text==='Поправка на лету'&&chat.active.turn.urgent===true&&!requests[1].aborted&&composerInput.value===''&&!!now&&now.classList.contains('is-spent')&&now.inert&&now.getAttribute('aria-label').includes('Ctrl+Enter')})()`);
  await shot('queued-correction-spent');
  await js(`requests[1].reply('Дописал.');void 0`);
  await wait(`requests.length===3`);
  await check('Once the sentence is out the correction is read at once, in the same turn', `requests[2].messages.some(m=>m.role==='user'&&m.content==='Поправка на лету')&&chat.active.turn?.id===window.turnId`);
  await wait(`!document.querySelector('.message.is-queued')`, 6000);

  // ---- D. Ctrl+Enter while the model only thinks: the step is cut at once
  await check('The next step has not written anything yet', `chat.active.turn.writing===false&&chat.active.turn.calling===false&&!requests[2].aborted`);
  await js(`composerText.place('Стоп, делай иначе');syncComposer();composerInput.focus();void 0`);
  await key('Enter', 2);
  await wait(`requests.length===4&&requests[2].aborted`);
  await check('Ctrl+Enter cuts the step under way and the agent reads the correction at once', `requests[3].messages.some(m=>m.role==='user'&&m.content==='Стоп, делай иначе')&&requests[3].messages.some(m=>m.role==='user'&&m.content===Chat.internals.TOOL_NOTES.cutReply)&&chat.active.turn?.id===window.turnId&&composerInput.value===''`);
  await js(`requests[3].reply('Готово иначе.');void 0`);
  await wait(`!chat.busy`);
  await check('The turn ends with the answer to the correction', `chat.active.messages.some(m=>m.role==='assistant'&&String(m.content).includes('Готово иначе.'))`);

  // ---- E. Modifiers and an empty field send nothing
  await js(`window.reqCount=requests.length;composerInput.value='';composerText.refresh();syncComposer();composerInput.focus();void 0`);
  await key('Enter', 2); await pause(250);
  await check('Ctrl+Enter in an empty field sends nothing', `requests.length===reqCount`);
  await js(`composerText.place('Не отправлять');syncComposer();composerInput.focus();void 0`);
  await key('Enter', 10); await pause(250);
  await check('Shift+Ctrl+Enter does not send', `requests.length===reqCount&&composerInput.value.includes('Не отправлять')`);
  await key('Enter', 3); await pause(250);
  await check('Alt+Ctrl+Enter does not send', `requests.length===reqCount&&composerInput.value.includes('Не отправлять')`);
  await js(`composerInput.value='';composerText.refresh();syncComposer();void 0`);

  // ---- F. The mini chat: its own composer sends the correction at once
  await js(`window.mini=MiniChat.open({settings,source:chat,library});void 0`);
  await wait(`!!window.mini&&mini.chat.active?.record&&!mini.main.classList.contains('is-loading')`);
  await js(`window.reqBase=requests.length;mini.text.place('Мини-запрос');mini.input.focus();void 0`);
  await key('Enter', 0);
  await wait(`requests.length===reqBase+1`);
  await js(`mini.text.place('Мини-правка');mini.input.focus();void 0`);
  await key('Enter', 2);
  await wait(`requests.length===reqBase+2&&requests[reqBase].aborted`);
  await check('Mini chat: Ctrl+Enter sends the correction at once', `requests[reqBase+1].messages.some(m=>m.role==='user'&&m.content==='Мини-правка')&&!!mini.chat.active.turn`);
  await js(`requests[reqBase+1].reply('Мини-ответ');void 0`);
  await wait(`!mini.chat.busy`);
  await js(`mini.close();void 0`);
  await wait(`!mini.open`);

  // ---- G. A split pane's composer: Ctrl+Enter sends the correction at once
  await js(`(async()=>{
    const r=library.create({folder:{path:${JSON.stringify(workspace)},name:'Вторая панель'},text:'Панель',attachments:[]});
    window.paneId=r.id;
    library.update(r.id,{title:'Вторая панель',named:true,mode:'full',model:'ui-enter'});
    await ChatStore.write('chats/'+r.id,{messages:[],tokens:0});
    await library.persist();
    await splitView.open(r.id);
    return null;
  })()`);
  await wait(`splitView.opened&&splitView.pane.chat.active?.record&&splitView.pane.chat.activeId===paneId`);
  await js(`window.reqBase=requests.length;splitView.pane.text.place('Панельный запрос');splitView.pane.input.focus();void 0`);
  await key('Enter', 0);
  await wait(`requests.length===reqBase+1`);
  await js(`splitView.pane.text.place('Панельная правка');splitView.pane.input.focus();void 0`);
  await key('Enter', 2);
  await wait(`requests.length===reqBase+2&&requests[reqBase].aborted`);
  await check('Split pane: Ctrl+Enter sends the correction at once', `requests[reqBase+1].messages.some(m=>m.role==='user'&&m.content==='Панельная правка')&&!!splitView.pane.chat.active.turn`);
  await js(`requests[reqBase+1].reply('Панельный ответ');void 0`);
  await wait(`!splitView.pane.chat.busy`);
  await js(`splitView.close();void 0`);

  // ---- H. The quick chat window: Ctrl+Enter sends the correction at once
  const Quick = require(path.join(root, 'desktop/quick.js'));
  Quick.show();
  for (let n = 0; n < 200; n++) { if (Quick.window && !Quick.window.webContents.isLoading()) break; await pause(40); }
  const qw = Quick.window; assert.ok(qw, 'Quick window exists');
  qw.webContents.setBackgroundThrottling(false);
  await wait(`typeof quickChat!=='undefined'&&!!quickChat&&!!library.home`, 20000, qw);
  await run(qw, `library.ready.then(()=>null)`);
  await run(qw, provider);
  await run(qw, `document.querySelector('.tour-skip')?.click();void 0`);
  await run(qw, `quickChat.chat.newChat({path:${JSON.stringify(workspace)},name:'Быстрый чат'});quickChat.mode.set('full');void 0`);
  qw.webContents.debugger.attach('1.3');
  await qw.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  await run(qw, `window.reqBase=requests.length;quickChat.text.place('Быстрый запрос');quickChat.input.focus();void 0`);
  await keyOn(qw.webContents, 'Enter', 0);
  await wait(`requests.length===reqBase+1`, 16000, qw);
  await run(qw, `quickChat.text.place('Быстрая правка');quickChat.input.focus();void 0`);
  await keyOn(qw.webContents, 'Enter', 2);
  await wait(`requests.length===reqBase+2&&requests[reqBase].aborted`, 16000, qw);
  check('Quick chat: Ctrl+Enter sends the correction at once', await run(qw, `requests[reqBase+1].messages.some(m=>m.role==='user'&&m.content==='Быстрая правка')&&!!quickChat.chat.active.turn`));
  await run(qw, `requests[reqBase+1].reply('Быстрый ответ');void 0`);
  await wait(`!quickChat.chat.busy`, 16000, qw);
  Quick.hide();

  check('No renderer errors', report.errors.length === 0);
  win.destroy(); finish();
}).catch(finish);