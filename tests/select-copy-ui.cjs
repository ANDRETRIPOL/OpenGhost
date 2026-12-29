'use strict';
// Words of an answer copied: by the button over them or by Ctrl+C the sign turns into a tick, the selection is let go
// and the menu goes a moment later (selection-menu.js, copied). The words of a field are the field's own.
// Run: npm run test:select-copy-ui
const {app,shell,clipboard,ClipboardItem}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-select-copy-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Copy check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]/.test(event.message))report.errors.push(event.message)}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.show();win.focus();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 const shot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG())};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 for(let k=0;k<150&&!await js("typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);await js("window.workspaceMode?.apply('ghost',{animate:false});0");
 await wait(300);
 // The clipboard is the person's own: what is on it comes back at the end, and with files on it, which could not be put back, the test does not begin.
 const held=[];for(const item of await clipboard.read()){const own=item.types.filter(type=>!/Chromium internal/.test(type));if(own.some(type=>!['text/plain','text/html','image/png'].includes(type)))throw Error('The clipboard holds what this test could not put back: '+own);const kept={};for(const type of own)kept[type]=await item.getType(type);if(own.length)held.push(new ClipboardItem(kept))}
 const back=()=>held.length?clipboard.write(held):clipboard.clear();
 const text=async()=>(await clipboard.readText()).trim(),html=async()=>{const item=(await clipboard.read()).find(one=>one.types.includes('text/html'));return item?(await item.getType('text/html')).text():''};
 try{
 await js(`(()=>{const thread=document.querySelector('.thread'),message=document.createElement('div');message.className='message is-assistant';message.innerHTML='<div class="message-content"><p>An answer with <strong>words set in bold</strong> and a few more after them.</p></div>';message.style.cssText='position:absolute;top:220px;left:80px';thread.append(message)})()`);
 const select=()=>js(`(()=>{document.activeElement?.blur();const s=document.getSelection();s.removeAllRanges();s.selectAllChildren(document.querySelector('.message.is-assistant p'));return s.toString()})()`);
 const state=()=>js(`(()=>{const m=document.querySelector('.select-menu');return[!!m?.classList.contains('is-shown'),!!m?.querySelector('[data-action="copy"]').classList.contains('is-copied'),document.getSelection().isCollapsed]})()`);
 const key=()=>{for(const type of ['keyDown','keyUp'])wc.sendInputEvent({type,keyCode:'C',modifiers:['control']})};
 const TEXT='An answer with words set in bold and a few more after them.';
 await select();await wait(350);check('The menu stands over the words',await state(),[true,false,false]);
 await clipboard.writeText('-');key();await wait(200);check('Ctrl+C: a tick, and the words are let go',await state(),[true,true,true]);await shot('copied');check('They are on the clipboard',await text(),TEXT);check('with their bold',/<(strong|b)\b/.test(await html()));
 await wait(900);check('The menu goes a moment later',(await state())[0],false);
 await select();await wait(350);await clipboard.writeText('-');const at=await js(`(b=>({x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}))(document.querySelector('.select-menu [data-action="copy"]').getBoundingClientRect())`);for(const type of ['mouseMove','mouseDown','mouseUp'])wc.sendInputEvent({type,...at,button:'left',clickCount:1});
 await wait(250);check('The button does the same',await state(),[true,true,true]);check('and copies the same words',await text(),TEXT);
 await select();await wait(350);check('Other words selected at once have the menu, without the tick',await state(),[true,false,false]);await wait(800);check('and it stays with them',await state(),[true,false,false]);
 await js("document.getSelection().removeAllRanges();window.own=document.createElement('textarea');own.value='own words';own.style.cssText='position:fixed;top:120px;left:420px;z-index:99';document.body.append(own);own.focus();own.select();0");await wait(300);await clipboard.writeText('-');key();await wait(250);check('Words of the field are copied by the field, and stay selected',[await text(),(await state()).slice(0,2),await js('own.selectionEnd-own.selectionStart')],['own words',[false,false],9]);
 }finally{await back()}
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
