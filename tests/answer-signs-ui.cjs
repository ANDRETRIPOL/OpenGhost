'use strict';
// How a chat says that its answer has come, in the full app with a stand-in model: the ghost of the work turns into the
// stroke at the row's edge with no frame in which neither is there, and the stroke goes once the chat is opened; over the
// other mode's name a soft light runs while something works there, and a cloud stands once an answer has come since the
// user left it. Run: npm run test:answer-signs-ui
const {app,shell,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-answer-signs-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','home'])fs.mkdirSync(path.join(output,name),{recursive:true});
// Windows gives no place for an app's data in a home that lacks these folders.
for(const name of ['Roaming','Local'])fs.mkdirSync(path.join(output,'home','AppData',name),{recursive:true});
process.env.HOME=process.env.USERPROFILE=path.join(output,'home');
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,flight:report.flight,failed:report.failed,errors:report.errors.slice(0,3),error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Answer signs check timeout')),100000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]/.test(event.message))report.errors.push(event.message)}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.show();win.focus();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 const shot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG())};
 for(let k=0;k<300&&!await js("typeof chat!=='undefined'&&typeof settings!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await js("window.workspaceMode?.apply('ghost',{animate:false});0");await wait(800);
 const dir=name=>{const full=path.join(output,'work',name);fs.mkdirSync(full,{recursive:true});return full},places={app:dir('app'),site:dir('site'),long:dir('a project with a very long name that does not fit the menu'),fresh:dir('fresh')};
 // A model that answers at once; what it was asked is kept.
 await js(`(()=>{settings.models=[{id:'m0',api:'m0',provider:'custom',name:'Fixture',context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true}];settings.connected=()=>true;settings.model='m0';window.asked=[];
  Providers.stream=async(config,options)=>{asked.push(options.messages.map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content)));options.onContent?.('Done.',{content:'Done.'});return {content:'Done.',reasoning:'',toolCalls:[],usage:null}};Providers.complete=async()=>'Trip plan';
  for(const p of ${JSON.stringify([places.app,places.site,places.long])})library.folder({path:p});library.folders[1].collapsed=true;return 0})()`);
 const made=text=>js(`(()=>{const c=library.create({folder:{path:${JSON.stringify(places.app)}},text:${JSON.stringify(text)},attachments:[]});library.saveMessages(c.id,[{role:'user',text:'hi',content:'hi',attachments:[]},{role:'assistant',content:'Hello.'}],0);return c.id})()`);
 const one=await made('Plan the trip'),two=await made('Second chat');await js("syncAll();0");await wait(500);
 const at=q=>js(`(()=>{const e=${q};if(!e)return null;if(e.matches('.chat-row'))e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:Math.round(r.x+Math.min(r.width/2,60)),y:Math.round(r.y+r.height/2)}})()`);
 const click=async(q,button='left')=>{const p=await at(q);assert.ok(p,q);wc.sendInputEvent({type:'mouseMove',...p});await wait(80);for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...p,button,clickCount:1});await wait(450)};
 const key=async keyCode=>{wc.sendInputEvent({type:'keyDown',keyCode});if(keyCode==='Enter')wc.sendInputEvent({type:'char',keyCode:'\r'});wc.sendInputEvent({type:'keyUp',keyCode});await wait(120)};
 const row=id=>`document.querySelector('.chat-row[data-id="${id}"]')`,line=name=>`[...document.querySelectorAll('.row-menu:popover-open .row-menu-line')].find(l=>l.textContent===${JSON.stringify(name)})`;
 // The list scrolls to the row and settles first: a list that scrolls puts the menu away.
 const call=async id=>{await at(row(id));await wait(450);await click(row(id),'right')};
 const lines=()=>js("[...document.querySelectorAll('.row-menu:popover-open .row-menu-line')].map(l=>l.textContent)"),where=id=>js(`library.cwdOf(library.chat('${id}'))`);
 const under=id=>js(`${row(id)}?.closest('.chats-folder')?.querySelector('.chats-folder-head')?.textContent.trim()||''`),word=await js("I18n.t('chat.moveToFolder')"),home=await js("I18n.t('chats.home')"),fresh=await js("I18n.t('folder.new')");
 const inside=()=>js("(()=>{const r=document.querySelector('.row-menu:popover-open').getBoundingClientRect();return r.top>=0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()");


 const until=async(code,ms=5000)=>{for(const end=Date.now()+ms;Date.now()<end;await wait(25))if(await js(code).catch(()=>false))return true;return false};
 const tab=name=>js(`(()=>{const t=document.querySelector('.workspace-tab[data-mode="${name}"]'),wave=getComputedStyle(t.querySelector('.workspace-tab-wave')),cloud=getComputedStyle(t.querySelector('.workspace-tab-answer'));return [+wave.opacity>.9&&wave.animationName!=='none',+cloud.opacity>.9]})()`);
 const signs=id=>js(`(()=>{const r=${row(id)};return {ghost:!!r.querySelector('ghost-thinking'),turning:!!r.querySelector('.chat-turning'),stroke:+getComputedStyle(r.querySelector('.chat-stroke')).opacity>.9,dot:+getComputedStyle(r.querySelector('.chat-dot')).opacity>.5}})()`);
 // A model that answers when told to, each chat apart.
 await js(`(()=>{window.waiting=new Map();Providers.stream=(config,options)=>new Promise(done=>{const id=chat.active?.id;waiting.set(id,()=>{options.onContent?.('It is done.',{content:'It is done.'});done({content:'It is done.',reasoning:'',toolCalls:[],usage:null})})});window.answer=id=>{waiting.get(id)();waiting.delete(id)};return 0})()`);
 const ask=async id=>{await js(`chat.open('${id}').then(()=>{chat.send('Work on it',[]);return 0})`);await until(`waiting.has('${id}')`)};

 const three=await made('Third chat');await js('syncAll();0');
 // In the list: at work, done, read.
 await ask(two);await js(`chat.open('${one}').then(()=>0)`);await wait(600);
 check('At work a ghost stands in the row',await signs(two),{ghost:true,turning:false,stroke:false,dot:false});
 await js(`window.seen=[];window.looking=true;requestAnimationFrame(function f(t0){const r=${row(two)},g=r.querySelector('ghost-thinking'),t=r.querySelector('.chat-turning'),s=r.querySelector('.chat-stroke'),b=t&&t.children[1].getBBox();seen.push([g?1:0,t?1:0,+getComputedStyle(s).opacity,b?[b.x,b.y,b.width,b.height].map(v=>Math.round(v*10)/10):null,t0]);if(looking)requestAnimationFrame(f)});answer('${two}');0`);
 check('The ghost turns',await until(`!!${row(two)}.querySelector('.chat-turning')`));check('into the stroke',await until(`!${row(two)}.querySelector('.chat-turning')&&${row(two)}.classList.contains('is-unread')`));await wait(300);
 check('which stays, alone',await signs(two),{ghost:false,turning:false,stroke:true,dot:false});
 const seen=await js('looking=false,seen'),drawn=seen.filter(one=>one[3]).map(one=>one[3]),stroke=await js(`(()=>{const r=${row(two)}.getBoundingClientRect(),s=${row(two)}.querySelector('.chat-stroke').getBoundingClientRect();return [s.left-r.left,s.top-r.top,s.width,s.height]})()`);
 check('There is no frame with neither',seen.filter(one=>!one[0]&&!one[1]&&one[2]<.9).length,0);
 check('and none with both',seen.filter(one=>one[1]&&one[2]>0).length,0);
 check('The drawing ends just where the stroke stands',drawn.at(-1).every((v,k)=>Math.abs(v-stroke[k])<.7),true);
 const times=seen.filter(one=>one[3]).map(one=>one[4]);
 // By the time between two frames, however many of them the computer has drawn.
 check('It never leaps',drawn.slice(1).every((b,k)=>{const n=Math.max(1,(times[k+1]-times[k])/16.7);return Math.abs(b[0]-drawn[k][0])/n<2.5&&Math.abs(b[2]-drawn[k][2])/n<2.5}),true);report.flight={frames:drawn.length};
 check('Nothing in the row is blue or green',await js(`(()=>{const c=[...${row(two)}.querySelectorAll('.chat-stroke,.chat-title')].map(e=>{const s=getComputedStyle(e);return s[e.matches('.chat-stroke')?'backgroundColor':'color']}).join(' ').match(/[\\d.]+/g).map(Number);return c[0]===c[1]&&c[1]===c[2]})()`));
 await js(`chat.open('${two}').then(()=>0)`);await wait(800);check('Opened, the stroke goes and the dot is back',await signs(two),{ghost:false,turning:false,stroke:false,dot:true});
 // On screen there is nothing to tell.
 await ask(two);await wait(500);await js(`answer('${two}');0`);await wait(900);check('An answer read as it comes leaves no stroke',await signs(two),{ghost:false,turning:false,stroke:false,dot:true});

 // The other mode.
 check('Nothing is told of a mode where nothing goes on',await tab('chat'),[false,false]);
 await ask(two);await js(`chat.open('${one}').then(()=>0)`);await wait(300);check('Nor of the mode one is in',await tab('ghost'),[false,false]);
 await js("workspaceMode.set('chat',{animate:false});0");await wait(900);check('At work there, a light runs along its name',await tab('ghost'),[true,false]);await shot('wave');
 await js(`answer('${two}');0`);await until("document.querySelector('.workspace-tab[data-mode=ghost]').classList.contains('has-answer')");await wait(1100);check('The answer there: a cloud, and the light has gone',await tab('ghost'),[false,true]);
 check('with its lines written',await js("[...document.querySelectorAll('.workspace-tab[data-mode=ghost] .answer-line')].map(l=>parseFloat(getComputedStyle(l).strokeDashoffset)<.02)"),[true,true]);await shot('cloud');
 await js("workspaceMode.set('ghost',{animate:false});0");await wait(900);check('Gone there, the cloud goes and the row has its stroke',[await tab('ghost'),(await signs(two)).stroke],[[false,false],true]);
 await js("workspaceMode.set('chat',{animate:false});0");await wait(700);check('Back again without reading it, no cloud: it has been seen',await tab('ghost'),[false,false]);
 await js("workspaceMode.set('ghost',{animate:false});0");await wait(500);await ask(three);await js(`chat.open('${one}').then(()=>0)`);await js("workspaceMode.set('chat',{animate:false});0");await wait(500);await js(`answer('${three}');0`);await wait(1200);check('A new answer brings it back',await tab('ghost'),[false,true]);
 // The page anew: what waits still waits.
 await js('library.persist().then(()=>0)');wc.reload();await wait(1500);for(let k=0;k<200&&!await js("typeof chat!=='undefined'&&typeof workspaceMode!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);await wait(900);
 check('Opened anew, the app still tells of it',[await js('workspaceMode.mode'),await tab('ghost')],['chat',[false,true]]);await js("workspaceMode.set('ghost',{animate:false});0");await wait(900);check('and the strokes stand in the list',[(await signs(two)).stroke,(await signs(three)).stroke],[true,true]);await shot('list');
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
