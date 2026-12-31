'use strict';
// A message the agent has not read yet (queued-ring.js) and the buttons under it, in the real app under a real pointer.
// Going slowly from Send now to the buttons beside it, its words open once and fold once: they never open and shut in
// turns. The pencil takes the message back into the field, the cross throws it away for good.
// Run: npm run test:queued-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-queued-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','chats'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',path.join(output,'chats'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,3),error:error?String(error.stack||error).slice(0,600):null}));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Queued message check timeout')),75000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]|ResizeObserver loop/.test(event.message))report.errors.push(event.message.slice(0,200))}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,820);win.show();win.focus();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,detail='')=>{report.checks.push(name);if(!value)report.failed.push(name+' '+JSON.stringify(detail).slice(0,600))};
 const shot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG())};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await js("document.querySelector('.tour-skip')?.click();window.workspaceMode?.apply('ghost',{animate:false});0");await wait(500);
 // A model that never comes to an end by itself.
 await js(`(()=>{settings.models=[{id:'m',api:'m',name:'Fixture',provider:'custom',context:128000,efforts:['low'],defaultEffort:'low',tools:true}];settings.model='m';settings.keys.custom='fixture-only';settings.hand.custom={...settings.hand.custom,address:'http://127.0.0.1:1/v1'};settings.freshen=()=>{};
  Chat.prototype.keepFacts=async()=>{};Chat.prototype.foresee=()=>{};Chat.prototype.name=()=>{};Providers.complete=async()=>'';window.asked=[];
  Providers.stream=(config,options)=>new Promise((resolve,reject)=>{const one={messages:options.messages,reply:text=>{options.onContent(text,{content:text});resolve({content:text,toolCalls:[],finish:'stop',usage:{input:10,output:5}})}};options.signal.addEventListener('abort',()=>reject(new DOMException('Stopped','AbortError')),{once:true});asked.push(one)});syncAll();return 0})()`);
 await js("chat.newChat();0");await wait(600);await js("chat.send('Begin');0");for(let k=0;k<100&&!await js('asked.length');k++)await wait(40);await wait(1300);
 const queue=async text=>{await js(`chat.send(${JSON.stringify(text)});0`);await wait(900)},empty=()=>js("composerInput.value='';composerInput.dispatchEvent(new Event('input',{bubbles:true}));0");
 const last="[...document.querySelectorAll('.message.is-queued')].at(-1)",box=name=>js(`(()=>{const r=${last}?.querySelector('.queued-tool.is-${name}')?.getBoundingClientRect();return r?{x:r.x,y:r.y,w:r.width,h:r.height}:null})()`);
 const move=p=>wc.sendInputEvent({type:'mouseMove',x:Math.round(p.x),y:Math.round(p.y)}),press=async p=>{move(p);await wait(60);for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,x:Math.round(p.x),y:Math.round(p.y),button:'left',clickCount:1});};
 const middle=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
 // What the buttons do in every frame while the pointer goes over them.
 const watch=()=>js(`(()=>{window.film=[];window.watching=true;const row=${last}.querySelector('.queued-tools'),frame=()=>{const now=row.querySelector('.is-now');film.push({over:[...row.children].filter(b=>b.matches(':hover')).map(b=>b.className.split('is-')[1]).join()||'-',w:Math.round(now.getBoundingClientRect().width),x:[...row.children].map(b=>Math.round(b.getBoundingClientRect().x))});if(watching)requestAnimationFrame(frame)};requestAnimationFrame(frame);return 0})()`);
 const turns=film=>{let way=0,count=0,from=film[0]?.w||0;for(const {w} of film){if(Math.abs(w-from)<3)continue;const next=Math.sign(w-from);if(next!==way){count++;way=next}from=w}return count};
 const pass=async(text,step=2,every=20)=>{
  await queue(text);const now=await box('now');await watch();move(middle(now));await wait(650);
  const open=await box('now'),ends=await js(`(()=>{const r=${last}.querySelector('.queued-tools').lastElementChild.getBoundingClientRect();return r.right})()`);
  for(let x=Math.round(now.x+now.w/2);x<ends-6;x+=x<now.x+now.w-8?12:step){move({x,y:now.y+now.h/2});await wait(every)}
  await wait(700);const film=await js('(watching=false,film)');move({x:300,y:300});await wait(500);
  return{open:Math.round(open.w),turns:turns(film),overs:film.map(one=>one.over).filter((one,k,all)=>one!==all[k-1]),film}};
 for(const [name,text] of [['short','Yes'],['usual','Then check the second page as well, please']]){
  const got=await pass(text);check(`Going over the buttons of a ${name} message, Send now opens once and folds once`,got.turns===2,{turns:got.turns,overs:got.overs,open:got.open});if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.json'),JSON.stringify(got));
  await js(`(b=>{chat.withdraw(chat.active,b,true)})(${last});0`);await wait(700);await empty()}
 // Nothing of Send now lies over the buttons beside it, whether its words are shut, open or on their way.
 await queue('And the last one');const own=()=>js(`[...${last}.querySelectorAll('.queued-tool:not(.is-now)')].every(b=>{const r=b.getBoundingClientRect();return[0.05,0.3,0.5,0.7,0.95].every(part=>document.elementFromPoint(r.left+r.width*part,r.top+r.height/2)?.closest('.queued-tool')===b)})`);
 const seen=[await own()];move(middle(await box('now')));await wait(650);seen.push(await own());await shot('open');move({x:300,y:300});for(let k=0;k<8;k++){await wait(40);seen.push(await own())}check('The pencil and the cross are whole at every moment',seen.every(Boolean),seen);
 check('Each says what it does',await js(`[...${last}.querySelectorAll('.queued-tool')].map(b=>b.getAttribute('aria-label')).join('|')===[I18n.t('queued.now')+' ('+QueuedRing.KEYS+')',I18n.t('queued.edit'),I18n.t('queued.remove')].join('|')`));
 const state=()=>js("({field:composerInput.value,waiting:chat.active.turn.queue.length,shown:document.querySelectorAll('.message.is-queued').length,said:chat.active.messages.filter(m=>m.role==='user').length})");
 // The pencil: the message goes and its words are in the field, ready to be put another way.
 await press(middle(await box('edit')));await wait(1300);let now=await state();check('The pencil takes the message back into the field',now.field==='And the last one'&&!now.waiting&&!now.shown,now);await shot('edited');
 await empty();await wait(100);
 // The cross: the message is gone, and nothing comes into the field, whatever is being written there.
 await queue('Not this one');await js("composerText.place('A draft of mine');0");await wait(100);move(middle(await box('now')));await wait(600);await press(middle(await box('remove')));await wait(2600);now=await state();
 check('The cross throws the message away and leaves the field alone',now.field==='A draft of mine'&&!now.waiting&&!now.shown,now);await shot('removed');await empty();
 // What was thrown away is never told to the model; what waits is.
 await queue('Kept');await queue('Thrown away');await press(middle(await box('remove')));await wait(2200);await js("asked.at(-1).reply('First part done.');0");for(let k=0;k<100&&await js('asked.length')<2;k++)await wait(40);
 const told=await js("JSON.stringify(asked.at(-1).messages)");check('The model reads the kept message and never the thrown one',/Kept/.test(told)&&!/Thrown away|Not this one|And the last one/.test(told),told.slice(-400));
 check('No error in the page',!report.errors.length,report.errors);finish();
}).catch(finish);
