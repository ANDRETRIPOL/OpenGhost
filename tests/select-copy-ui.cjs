'use strict';
// Full app on a disposable profile with a synthetic model: words of an answer selected, the menu over them, then
// the copy button and Ctrl+C. Both must copy the words, turn the sign into a tick (is-copied), let the selection go
// and hide the menu a moment later. Ctrl+C works in any layout (KeyC), other modifiers and fields keep their own keys.
const { app, shell, clipboard } = require('electron'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), output = fs.mkdtempSync(path.join(os.tmpdir(), 'og-select-copy-')), workspace = path.join(output, 'workspace');
for (const dir of ['profile', 'session', 'workspace']) fs.mkdirSync(path.join(output, dir));
app.setName('OpenGhost select copy check'); app.setPath('userData', path.join(output, 'profile')); app.setPath('sessionData', path.join(output, 'session'));
shell.writeShortcutLink = () => true; delete process.env.OPENGHOST_UPDATE_AS;
process.stdout?.on('error', () => {}); process.stderr?.on('error', () => {});
const report = { output, checks: [], errors: [], screenshots: [], steps: [] }; let win, ended = false;
const pause = ms => new Promise(r => setTimeout(r, ms));
let originalClipboard = null;
function finish(error) {
  if (ended) return; ended = true;
  if (error) report.error = String(error.stack || error);
  try { if (originalClipboard !== null) clipboard.writeText(originalClipboard); } catch {}
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ output, checks: report.checks.length, error: report.error || null }));
  app.exit(error ? 1 : 0);
}
process.on('uncaughtException', finish); process.on('unhandledRejection', finish);
setTimeout(() => finish(Error('select copy UI check timeout')), 180000);
app.on('browser-window-created', (_event, w) => w.webContents.on('console-message', e => { if (e.level === 'error' && e.message !== 'ResizeObserver loop completed with undelivered notifications.') report.errors.push(e.message); }));
const Update = require(path.join(root, 'desktop/update.js')), setupUpdate = Update.setup; let mainWindow = () => null;
Update.setup = host => { mainWindow = host.window; return setupUpdate(host); };
require(path.join(root, 'desktop/main.js'));
app.whenReady().then(async () => {
  originalClipboard = await clipboard.readText();
  for (let n = 0; n < 300; n++) { win = mainWindow(); if (win && !win.webContents.isLoading()) break; await pause(50); }
  assert.ok(win, 'Real main window exists');
  win.show(); win.focus();
  win.webContents.setBackgroundThrottling(false); win.setContentSize(1280, 860);
  const run = async (w, s) => { const r = await w.webContents.executeJavaScript(s.startsWith('(async()=>') ? s + '.catch(e=>({__error:String(e.stack||e)}))' : s); if (r?.__error) throw Error(r.__error); return r; };
  const js = s => { report.lastScript = s.slice(0, 300); return run(win, s); };
  const wait = async (s, ms = 16000, w = win) => { const end = Date.now() + ms; while (Date.now() < end) { if (await run(w, s)) return; await pause(40); } throw Error('Not ready: ' + s); };
  const check = async (name, condition) => { const ok = typeof condition === 'string' ? await js(condition) : condition; report.steps.push({ name, ok: !!ok }); assert.ok(ok, name); report.checks.push(name); };
  const shot = async name => { const file = path.join(output, name + '.png'); fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG()); report.screenshots.push(file); };
  const key = async (k, code, vk, modifiers = 0) => {
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  };

  await wait(`typeof chat!=='undefined'&&typeof splitView!=='undefined'&&!!splitView&&!!library.home`);
  await js(`library.ready.then(()=>null)`);
  // The opening scene does not always run its course in a test window; the app's own checks skip it the same way.
  await js(`document.querySelector('.splash')?.remove();document.documentElement.classList.remove('is-splash');window.dispatchEvent(new Event('splashend'));void 0`);
  await pause(200);
  await js(`document.querySelector('.tour-skip')?.click();void 0`); await wait(`!document.querySelector('.tour')`);
  const provider = `(()=>{
    settings.models=[{id:'ui-copy',api:'ui-copy',name:'Проверочная модель',provider:'custom',context:128000,output:4096,efforts:['low'],defaultEffort:'low',tools:true}];
    settings.model='ui-copy';settings.keys.custom='fixture-only';settings.hand.custom.address='http://127.0.0.1:1/v1';settings.freshen=()=>{};
    Chat.prototype.keepFacts=async()=>{};Chat.prototype.foresee=()=>{};Chat.prototype.name=()=>{};
    window.requests=[];
    Providers.complete=async()=>'';Providers.predict=async()=>'';
    Providers.stream=(config,options)=>new Promise((resolve,reject)=>{
      const rec={resolved:false,options};
      rec.reply=(content='LOCAL_DONE')=>{rec.resolved=true;options.onContent(content,{content});resolve({content,toolCalls:[],finish:'stop',usage:{input:10,output:5}});};
      requests.push(rec);
    });
    syncAll();
  })()`;
  await js(provider);
  await js(`openghost.notify.set({on:false,sound:false}).then(()=>null)`);
  await js(`(async()=>{
    const r=library.create({folder:{path:${JSON.stringify(workspace)},name:'Проверка выделения'},text:'Проверка выделения',attachments:[]});
    window.chatId=r.id;
    library.update(r.id,{title:'Проверка выделения',named:true,mode:'full',model:'ui-copy'});
    await ChatStore.write('chats/'+r.id,{messages:[],tokens:0});
    await library.persist();
    await chat.open(r.id);
    Theme.set('light');syncAll();
    return null;
  })()`);
  await wait(`chat.active?.record&&chat.activeId===chatId`);
  await pause(200);
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });

  // A real answer with enough words to select a part of.
  const ANSWER = 'Проверочный ответ для выделения части слов в сообщении ассистента.';
  await js(`composerText.place('Дай проверочный ответ');syncComposer();composerInput.focus();void 0`);
  await key('Enter', 'Enter', 13);
  await wait(`requests.length===1`);
  await js(`requests[0].reply(${JSON.stringify(ANSWER)});void 0`);
  await wait(`!chat.busy`);
  await wait(`!!document.querySelector('.message.is-assistant .message-content')`);
  await pause(500);

  // Select a part of the answer in the rendered message, the field's focus let go as a press on the words would.
  const select = (start = 0, length = 20) => js(`(()=>{
    document.activeElement?.blur?.();
    const el=document.querySelector('.message.is-assistant .message-content');
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    let node, picked=null;
    while((node=walker.nextNode())){ if(node.data.trim().length>=${start + length}){ picked=node; break; } }
    if(!picked) return '';
    const range=document.createRange();range.setStart(picked,${start});range.setEnd(picked,${start + length});
    const sel=document.getSelection();sel.removeAllRanges();sel.addRange(range);
    return sel.toString();
  })()`);
  const state = () => js(`(()=>{const m=document.querySelector('.select-menu');const c=m?.querySelector('[data-action="copy"]');const s=document.getSelection();return {shown:!!m&&m.classList.contains('is-shown'),copied:!!c&&c.classList.contains('is-copied'),collapsed:!s||s.isCollapsed,len:s?s.toString().length:0}})()`);

  // ---- A. The copy button
  const pickedA = await select();
  await wait(`!!document.querySelector('.select-menu.is-shown')`);
  await pause(120);
  await shot('1-word-selected');
  const rect = await js(`(()=>{const b=document.querySelector('.select-menu [data-action="copy"]').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})()`);
  await clipboard.writeText('__before__');
  await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await wait(`document.querySelector('.select-menu [data-action="copy"]')?.classList.contains('is-copied')`, 3000);
  const afterA = { clip: await clipboard.readText(), ...(await state()) };
  await shot('2-button-copied-tick');
  report.afterClick = { pickedA, afterA };
  await check('Button: text copied to clipboard', afterA.clip === pickedA);
  await check('Button: sign turns into a tick (is-copied)', afterA.copied === true);
  await check('Button: selection is let go at once', afterA.collapsed === true && afterA.shown === true);
  await pause(900);
  const laterA = await state();
  report.laterClick = laterA;
  await check('Button: the menu goes away after the tick', !laterA.shown);

  // ---- B. Ctrl+C with the menu shown
  const pickedB = await select();
  await wait(`!!document.querySelector('.select-menu.is-shown')`);
  await pause(120);
  await clipboard.writeText('__before__');
  await key('c', 'KeyC', 67, 2);
  await pause(200);
  const midB = { clip: await clipboard.readText(), ...(await state()) };
  await shot('3-ctrl-c-copied-tick');
  report.afterCtrlC = { pickedB, midB };
  await check('Ctrl+C: text copied to clipboard', midB.clip === pickedB);
  await check('Ctrl+C: sign turns into a tick (is-copied)', midB.copied === true);
  await check('Ctrl+C: selection is let go while the tick still shows', midB.collapsed === true && midB.shown === true);
  await pause(900);
  const laterB = await state();
  report.laterCtrlC = laterB;
  await check('Ctrl+C: the menu goes away after the tick', !laterB.shown);

  // ---- C. Russian layout: the letter is «с», the key is still KeyC
  const pickedC = await select();
  await wait(`!!document.querySelector('.select-menu.is-shown')`);
  await pause(120);
  await clipboard.writeText('__before__');
  await key('с', 'KeyC', 67, 2);
  await pause(200);
  const midC = { clip: await clipboard.readText(), ...(await state()) };
  report.afterRuCtrlC = { pickedC, midC };
  await check('Ctrl+C in the Russian layout copies and ticks too', midC.clip === pickedC && midC.copied === true && midC.collapsed === true && midC.shown === true);
  await pause(900);
  await check('Ctrl+C in the Russian layout: the menu goes after the tick', !(await state()).shown);

  // ---- D. Ctrl+Alt+C is not the copy
  const pickedD = await select();
  await wait(`!!document.querySelector('.select-menu.is-shown')`);
  await pause(120);
  await clipboard.writeText('__before__');
  await key('c', 'KeyC', 67, 3);
  await pause(250);
  const midD = { clip: await clipboard.readText(), ...(await state()) };
  report.ctrlAltC = { pickedD, midD };
  await check('Ctrl+Alt+C leaves the menu and clipboard alone', midD.clip === '__before__' && midD.shown === true && midD.copied === false && midD.collapsed === false && midD.len === 20);
  await key('Escape', 'Escape', 27);
  await wait(`!document.querySelector('.select-menu.is-shown')`);

  // ---- E. A new selection during the tick starts the menu fresh; the old timer does not take it away
  await select(0, 20);
  await wait(`!!document.querySelector('.select-menu.is-shown')`);
  await pause(120);
  await key('c', 'KeyC', 67, 2);
  await wait(`document.querySelector('.select-menu [data-action="copy"]')?.classList.contains('is-copied')`, 2000);
  const pickedE = await select(4, 18);
  await wait(`!!document.querySelector('.select-menu.is-shown') && !document.querySelector('.select-menu [data-action="copy"]').classList.contains('is-copied')`, 2000);
  await pause(900);
  const laterE = { pickedE, ...(await state()) };
  report.newSelectionDuringTick = laterE;
  await check('A new selection during the tick shows the menu fresh and keeps it', laterE.shown === true && laterE.copied === false && laterE.collapsed === false && laterE.len === 18);
  await key('Escape', 'Escape', 27);
  await wait(`!document.querySelector('.select-menu.is-shown')`);

  // ---- F. Ctrl+C in the composer stays the field's own copy
  await js(`composerInput.value='поле для копирования';composerInput.focus();composerInput.setSelectionRange(0,4);void 0`);
  await clipboard.writeText('__before__');
  await key('c', 'KeyC', 67, 2);
  await pause(250);
  const inField = { clip: await clipboard.readText(), shown: (await state()).shown };
  report.ctrlCInField = inField;
  await check('Ctrl+C inside the composer copies the composer\u2019s own selection', inField.clip === 'поле' && inField.shown === false);
  await js(`composerInput.value='';composerInput.setSelectionRange(0,0);composerText.refresh();syncComposer();void 0`);

  await check('No renderer errors', report.errors.length === 0);
  win.destroy(); finish();
}).catch(finish);
