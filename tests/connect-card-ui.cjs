'use strict';
// The real app in a disposable profile, as someone meets it who has just installed it: nothing is connected, and the
// composer (connect-card.js) leads to where a model is. Run: npm run test:connect-ui
const {app,shell,BrowserWindow}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-connect-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Connect check timeout')),90000);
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
 check('When the opening ends the card is there already: the ordinary field is never seen first',await js("document.querySelector('.composer').classList.contains('is-unconnected')"));
 for(let k=0;k<150&&!await js("typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await wait(300);
 await wait(500);
 const click=async q=>{const p=await js(`(()=>{const r=document.querySelector(${JSON.stringify(q)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);wc.sendInputEvent({type:'mouseMove',...p});for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...p,button:'left',clickCount:1});await wait(450)};
 const tidy=(place='.main .composer')=>js(`(()=>{const c=document.querySelector(${JSON.stringify(place)}),b=e=>e.getBoundingClientRect(),o=b(c),bad=[];const parts=[...c.querySelectorAll('.connect-title,.connect-text,.connect-service,.connect-go')];if(parts.length<7)bad.push('parts '+parts.length);
  for(const e of parts){const r=b(e);if(r.left<o.left+4||r.right>o.right-4||r.top<o.top+4||r.bottom>o.bottom-4)bad.push('out '+e.className);if(e.scrollWidth>e.clientWidth+1)bad.push('cut '+e.className)}
  const last=b([...c.querySelectorAll('.connect-service')].at(-1)),go=b(c.querySelector('.connect-go')),text=b(c.querySelector('.connect-text'));if(last.right>go.left)bad.push('services over button');if(text.bottom>last.top)bad.push('text over services');
  for(const e of c.children)if(!e.matches('.connect-card,.composer-folder')&&Number(getComputedStyle(e).opacity))bad.push('seen '+e.className);if(o.height>190)bad.push('tall '+o.height);return bad})()`);
 check('A newcomer begins in Chat',await js("[document.documentElement.dataset.workspace,Theme.first]"),['chat',true]);
 // The card is the same plate in both spaces, with nothing of the field to be seen under it.
 const plate=()=>js("(()=>{const c=document.querySelector('.main .composer'),box=e=>e.getBoundingClientRect(),card=box(c.querySelector('.connect-card')),r=box(c),go=box(c.querySelector('.connect-go'));const seen=[...c.querySelectorAll('.composer-add,.composer-model,.composer-send,.composer-effort,.composer-placeholder')].filter(e=>{for(let at=e;at&&at!==c;at=at.parentElement)if(getComputedStyle(at).display!=='contents'&&getComputedStyle(at).opacity==='0')return false;return e.offsetWidth>0}).length;return {width:Math.round(r.width),height:Math.round(r.height),left:Math.round(card.left-r.left),end:Math.round(r.right-go.right),seen}})()");
 const inChat=await plate();check('In Chat the card is whole and alone',await tidy(),[]);check('and nothing of the field shows under it',inChat.seen,0);await shot('chat');
 await js("workspaceMode.apply('ghost',{animate:false});0");await wait(300);check('In Ghost it is the same plate',await plate(),inChat);
 check('In Ghost the card is whole and alone',await tidy(),[]);await shot('first');
 check('What is under it is out of reach',await js("(()=>{composerInput.focus();const r=composerSend.getBoundingClientRect();return [document.activeElement===composerInput,document.querySelector('.composer-toolbar').contains(document.elementFromPoint(r.x+5,r.y+5))]})()"),[false,false]);
 await click('.main .connect-go');check('The button opens the services',await js("[settings.dialog.open,settings.current,settings.opened||'',settings.grid.hidden]"),[true,'providers','',false]);await js('settings.dialog.close();0');await wait(350);
 await click('.main .connect-service');check('A mark opens its own service',await js("[settings.dialog.open,settings.current,settings.opened]"),[true,'providers','openai']);await js('settings.dialog.close();0');await wait(350);
 check('Every mark has a name',await js("[...document.querySelectorAll('.main .connect-service')].every(b=>(b.title||b.matches(':hover'))&&b.getAttribute('aria-label'))"));

 // Words of each language, on a wide plate and on a narrow one.
 const words=file=>Object.fromEntries([...fs.readFileSync(path.join(root,file),'utf8').matchAll(/'connect\.(\w+)': '([^']*)'/g)].map(m=>[m[1],m[2]]));
 for(const [w,h] of [[1200,860],[520,760]]){win.setContentSize(w,h);await wait(700);for(const file of ['i18n.js','i18n-ru.js','i18n-uk.js','i18n-fr.js','i18n-it.js','i18n-pt.js','i18n-zh.js']){const t=words(file);await js(`(t=>{for(const k of ['title','text','go'])document.querySelector('.main .connect-'+k).textContent=t[k]})(${JSON.stringify(t)})`);check(`Whole at ${w} with the words of ${file}`,[Object.keys(t).length,await tidy()],[3,[]])}if(w<600)await shot('narrow')}
 win.setContentSize(1200,860);await wait(500);

 // A model comes: the ordinary composer is back, with what was being written, and takes the keys.
 await js("composerText.place('A letter begun');0");
 const give=()=>js("settings.keys.deepseek='fixture-only';settings.catalog.deepseek=[{id:'m',api:'m',provider:'deepseek',name:'Model',context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true,vision:false}];settings.changed();0"),take=()=>js("settings.keys.deepseek='';settings.catalog.deepseek=[];settings.changed();0");
 await give();await wait(500);check('With a model the ordinary composer is back and ready',await js("[document.querySelector('.main .composer').classList.contains('is-unconnected'),!!document.querySelector('.main .connect-card'),document.activeElement===composerInput,[...document.querySelector('.main .composer').children].some(e=>e.inert)]"),[false,false,true,false]);
 wc.sendInputEvent({type:'keyDown',keyCode:'End'});wc.sendInputEvent({type:'keyUp',keyCode:'End'});await wc.insertText(' and ended');await wait(400);check('with what was being written, and it goes on',await js('composerText.text()'),'A letter begun and ended');
 check('The letters are drawn where the caret is',await js("(()=>{const m=document.querySelector('.main .composer-mirror');const w=document.createTreeWalker(m,NodeFilter.SHOW_TEXT);let n=0;while(w.nextNode())n+=w.currentNode.data.length;return n>=24&&m.getBoundingClientRect().width>400})()"));await shot('back');
 await take();await wait(500);check('Taken away, the card is there again',await tidy(),[]);
 await js("Object.defineProperty(chat,'working',{configurable:true,get:()=>true});syncComposer();0");await wait(100);check('Work that still runs keeps the button that ends it',await js("document.querySelector('.main .composer').classList.contains('is-unconnected')"),false);await js("delete chat.working;syncComposer();0");await wait(300);

 // The other two places one writes in.
 await js('splitView.openDraft().then(()=>0)');for(let k=0;k<60&&!await js("!!splitView.pane?.composer?.querySelector('.connect-card')");k++)await wait(50);await wait(900);await js("splitView.pane.composer.id='second-pane';0");check('The second pane has a card of its own',await tidy('#second-pane'),[]);await js("Object.defineProperty(splitView.pane.chat,'working',{configurable:true,get:()=>true});splitView.pane.sync();0");const during=await js('splitView.pane.connect.shown');await js('delete splitView.pane.chat.working;splitView.pane.sync();0');check('which steps aside while its agent works, and is back after',[during,await js('splitView.pane.connect.shown')],[false,true]);await wait(400);await shot('split');
 const quick=BrowserWindow.getAllWindows().find(other=>other!==win&&/index\.html/.test(other.webContents.getURL()));
 if(quick){const q=code=>quick.webContents.executeJavaScript(code);for(let k=0;k<60&&!await q("!!document.querySelector('.composer.is-unconnected .connect-card')").catch(()=>false);k++)await wait(50);check('So has the quick chat',await q("!!document.querySelector('.composer.is-unconnected .connect-card')"));await q("Object.defineProperty(quickChat.chat,'working',{configurable:true,get:()=>true});quickChat.sync();0");const quickDuring=await q('quickChat.connect.shown');await q('delete quickChat.chat.working;quickChat.sync();0');check('which steps aside for work too',[quickDuring,await q('quickChat.connect.shown')],[false,true]);await q("document.querySelector('.connect-service').click();0");await wait(700);check('and it opens the settings of the app',await js("[settings.dialog.open,settings.current,settings.opened]"),[true,'providers','openai'])}else console.log('quick window is not made at start: not checked');
 // Someone who was here before there were two spaces stays in Ghost; the app opens where it was left.
 const again=async()=>{wc.reload();await wait(300);for(let k=0;k<200&&!await js("typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);return js("[document.documentElement.dataset.workspace,Theme.first]")};
 await js("localStorage.removeItem('openghost.workspace');sessionStorage.setItem('openghost.reopen','');0");check('Not new, and never chose: Ghost, as it was',await again(),['ghost',false]);
 await js("workspaceMode.apply('chat',{animate:false});0");check('Left in Chat, it opens in Chat',await again(),['chat',false]);
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
