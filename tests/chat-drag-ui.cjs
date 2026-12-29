'use strict';
// A chat carried by its row with a real mouse, in the full app: into a folder that opens for it, among the chats, back when
// it is let go nowhere or Esc is pressed, over the chat to open beside it; and a chat at work, here or in the quick chat's
// own window, stays. The provider is a fixture, the home folder and the profile are thrown away.
// Run: npm run test:chat-drag-ui
const {app,shell,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-chat-drag-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','home'])fs.mkdirSync(path.join(output,name),{recursive:true});
// Windows gives no place for an app's data in a home that lacks these folders.
for(const name of ['Roaming','Local'])fs.mkdirSync(path.join(output,'home','AppData',name),{recursive:true});
process.env.HOME=process.env.USERPROFILE=path.join(output,'home');
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,flight:report.flight,failed:report.failed,errors:report.errors.slice(0,3),error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Chat drag check timeout')),100000);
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

 const mouse=(type,p,down=false)=>wc.sendInputEvent({type,...p,...(type==='mouseMove'?{}:{button:'left',clickCount:1}),...(down?{button:'left',modifiers:['leftButtonDown']}:{})});
 const spot=q=>js(`(()=>{const e=${q};if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x+Math.min(r.width/2,60)),y:Math.round(r.y+r.height/2)}})()`);
 const section=name=>`[...document.querySelectorAll('.chats-folder')].find(s=>s.querySelector('.chats-folder-name')?.textContent===${JSON.stringify(name)})`,head=name=>`${section(name)}?.querySelector('.chats-folder-head')`;
 // Takes a row and carries it to a point, as a hand does; `steps` of 16 ms.
 const take=async(id,to,steps=14)=>{await js(`${row(id)}?.scrollIntoView({block:'nearest'});0`);await wait(300);const from=await spot(row(id));assert.ok(from,id);const p=typeof to==='string'?await spot(to):to;assert.ok(p,String(to));mouse('mouseMove',from);await wait(60);mouse('mouseDown',from);
  for(let k=1;k<=steps;k++){const e=1-(1-k/steps)**2;mouse('mouseMove',{x:Math.round(from.x+(p.x-from.x)*e),y:Math.round(from.y+(p.y-from.y)*e)},true);await wait(16)}await wait(330);return p};
 const until=async(code,ms=4000)=>{for(const end=Date.now()+ms;Date.now()<end;await wait(30))if(await js(code).catch(()=>false))return true;return false};
 const landed=()=>until("!document.querySelector('.chat-carry')");
 const letGo=async(p,time=250)=>{mouse('mouseUp',p);await wait(80);await landed();await wait(time)};
 const state=()=>js(`({card:!!document.querySelector('.chat-carry'),taking:document.querySelector('.is-taking .chats-folder-name')?.textContent||'',to:document.querySelector('.chat-carry.is-over .chat-carry-to b')?.textContent||'',refused:!!document.querySelector('.chat-carry.is-refused'),trace:!!document.querySelector('.is-carried'),carrying:!!document.querySelector('.is-carrying')||!!document.querySelector('.chat-carry-hand')})`);
 const clean={card:false,taking:'',to:'',refused:false,trace:false,carrying:false},opaque=id=>js(`${row(id)}.style.opacity===''&&getComputedStyle(${row(id)}).opacity==='1'`);
 const empty=()=>js("(()=>{const r=document.querySelector('.chats-scroll').getBoundingClientRect();return {x:Math.round(r.right+40),y:Math.round(r.top+60)}})()");

 // A press, and one with a hand that shakes, still opens the chat.
 await click(row(two));check('A press opens the chat',await js('chat.activeId'),two);
 {const p=await spot(row(one));mouse('mouseMove',p);mouse('mouseDown',p);mouse('mouseMove',{x:p.x+3,y:p.y+2},true);await wait(40);check('A small shake is no carrying',(await state()).card,false);mouse('mouseUp',{x:p.x+3,y:p.y+2});await until(`chat.activeId==='${one}'`);check('and opens it as well',await js('chat.activeId'),one)}

 // Into a folder that is folded away.
 let p=await take(two,head('site')),s=await state();check('Carried over a folder: the card says where, the folder takes it',s,{card:true,taking:'site',to:'site',refused:false,trace:true,carrying:true});
 check('The highlight lies round the folder',await until(`(()=>{const g=document.querySelector('.chats-glide').getBoundingClientRect(),r=${section('site')}.getBoundingClientRect();return Math.abs(g.top-r.top)<2&&Math.abs(g.height-r.height)<2&&+document.querySelector('.chats-glide').style.opacity>.9})()`));
 check('The hand holds it',await js(`getComputedStyle(document.elementFromPoint(${p.x},${p.y})).cursor`),'grabbing');await shot('over');
 await js(`window.way=[];requestAnimationFrame(function f(t){const c=document.querySelector('.chat-carry');if(!c)return;const r=c.getBoundingClientRect(),h=${row(two)}?.getBoundingClientRect();way.push([t,r.left,r.top,h?.left,h?.top]);requestAnimationFrame(f)});0`);
 await letGo(p);check('Let go, it is there and the folder is open',[await where(two),await under(two),await js("library.folders.find(f=>f.name==='site').collapsed")],[places.site,'site',false]);
 check('Nothing is left behind',await state(),clean);check('The row is whole',await opaque(two));check('The chat on screen stayed',await js('chat.activeId'),one);
 const way=await js('way');let jump=0;for(let k=1;k<way.length;k++)jump=Math.max(jump,Math.hypot(way[k][1]-way[k-1][1],way[k][2]-way[k-1][2])/Math.max(1,(way[k][0]-way[k-1][0])/16.7));const last=way.at(-1);
 check('It flew without a jump, to its very row',[way.length>5,jump<110,Math.hypot(last[1]-last[3],last[2]-last[4])<4],[true,true,true]);report.flight={frames:way.length,jump:Math.round(jump)};await shot('landed');

 // Its own folder, nowhere, Esc.
 p=await take(two,row(two).replace(two,two)+".closest('.chats-folder').querySelector('.chats-folder-head')");check('Its own folder does not take it',(await state()).taking,'');await letGo(p);check('and it stays',[await where(two),await state(),await opaque(two)],[places.site,clean,true]);
 p=await take(two,head('app'));await js("Theme.set?.('light');0");await wait(400);await shot('light');await js("Theme.set?.('dark');0");await key('Escape');await landed();await wait(100);check('Esc puts it back',[await where(two),await state(),await opaque(two)],[places.site,clean,true]);await letGo(p,300);check('and letting go later does nothing',[await where(two),await js('chat.activeId')],[places.site,one]);

 // The one on screen can go too; among the chats, where older ones fold away, it shows.
 await js(`(()=>{for(let k=0;k<8;k++){const c=library.create({folder:null,text:'Filler '+k,attachments:[]});library.saveMessages(c.id,[{role:'user',text:'x',content:'x',attachments:[]}],0)}library.chat('${one}').updated-=864e5;syncAll();0})()`);await wait(600);
 p=await take(one,head(home));check('The chats without a folder take it',(await state()).taking,home);await letGo(p);check('and it is seen among them, old as it is',[await under(one),await opaque(one),await state(),await js("library.isHome(library.chat('"+one+"'))")],[home,true,clean,true]);

 await js("(()=>{for(const c of library.chats.filter(c=>/^Filler/.test(c.title)))library.remove(c.id);syncAll();return 0})()");await wait(600);
 // A pinned chat stands above the folders and stays there; only its folder is another.
 await js(`chatList.togglePin('${two}');0`);await wait(600);p=await take(two,head('app'));await letGo(p,500);check('A pinned chat goes, and its row stays where it was',[await where(two),await js(`!${row(two)}.closest('.chats-folder')`),await opaque(two),await state()],[places.app,true,true,clean]);await js(`chatList.togglePin('${two}');0`);await wait(500);

 // At work it stays, and Esc puts back the chat, not a stop to the agent.
 await js("window.streamed=Providers.stream;Providers.stream=()=>new Promise(done=>{window.answer=()=>done({content:'Done.',reasoning:'',toolCalls:[],usage:null})});0");await js(`chat.open('${one}').then(()=>{composerInput.focus();return 0})`);await wait(400);await wc.insertText('Work');await key('Enter');await wait(600);
 p=await take(one,head('site'));s=await state();check('At work the folder does not take it, and the card says why',[s.taking,s.refused,s.to],['',true,await js("I18n.t('chat.moveBusy')")]);await shot('busy');
 await key('Escape');await landed();await wait(100);check('Esc stops only the carrying',[await js('chat.busy&&!chat.active.turn.controller.signal.aborted'),await state()],[true,clean]);await letGo(p,200);
 p=await take(one,head('site'));await letGo(p);check('Let go over it all the same, it stays',[await under(one),await state()],[home,clean]);await js('answer();0');await wait(500);await js('Providers.stream=streamed;0');

 // Beside the chat on screen.
 await click(row(one));const at2=await js("(()=>{const r=document.querySelector('.main').getBoundingClientRect();return {x:Math.round(r.left+r.width*.75),y:Math.round(r.top+r.height/2)}})()");
 p=await take(two,at2);check('Over the chat it would open beside',[(await state()).to,await js("splitView.dropZone.classList.contains('is-over')")],[await js("I18n.t('split.open')"),true]);await shot('beside');await letGo(p,1200);check('and it does, in the folder it was in',[await js(`!!splitView.viewOfId('${two}')`),await where(two),await state()],[true,places.app,clean]);await js('splitView.close();0');await wait(700);

 // The window loses the mouse; the chat goes from the list while it is carried.
 p=await take(two,head('site'));await js("window.dispatchEvent(new Event('blur'));0");await wait(50);await landed();await wait(100);check('Another window in front puts it back',[await where(two),await state()],[places.app,clean]);await letGo(p,200);
 const gone=await made('To be deleted');await js('syncAll();0');await wait(400);p=await take(gone,head('site'));await js(`library.remove('${gone}');syncAll();0`);await wait(200);await letGo(p);check('Deleted meanwhile, nothing is left of it',[await js(`!!library.chat('${gone}')`),await state()],[false,clean]);

 // A long list scrolls by itself under the carried chat.
 await js("for(let k=0;k<26;k++)library.folder({path:"+JSON.stringify(path.join(output,'work'))+"+'/many '+k});syncAll();0");await wait(500);
 const low=await js("(()=>{const s=document.querySelector('.chats-scroll');s.scrollTop=0;const r=s.getBoundingClientRect();return {x:Math.round(r.left+70),y:Math.round(r.bottom-8)}})()");p=await take(two,low);await wait(900);check('At its end the list goes on by itself',await js("document.querySelector('.chats-scroll').scrollTop>150"));await key('Escape');await wait(700);await letGo(p,200);await js("library.folders=library.folders.filter(f=>!/^many/.test(f.name));library.changed();document.querySelector('.chats-scroll').scrollTop=0;0");await wait(500);

 // In a narrow window the list lies over the chat: it stays open under the hand, and Esc puts back the chat, not the list.
 win.setContentSize(560,800);await wait(900);await js('sidePanels.press();0');await wait(800);const over=()=>js("document.querySelector('.app').classList.contains('is-sidebar-peek')");
 if(await over()){const was=await where(two),to=was===places.app?'site':'app';p=await take(two,head(to));check('In a narrow window a folder takes it as well',[(await state()).taking,await over()],[to,true]);await key('Escape');await landed();await wait(100);check('Esc leaves the list open',[await over(),await where(two)],[true,was]);await letGo(p,100);p=await take(two,head(to));await letGo(p);check('and it goes there',[await under(two),await over(),await state()],[to,true,clean])}else check('The list opens over the chat',false);
 win.setContentSize(1200,860);await wait(900);

 // The quick chat's own window: what is at work there does not go from under its agent.
 await js("openghost.quickChat.set({on:true}).then(()=>0)");const Quick=require(path.join(root,'desktop/quick.js'));Quick.show();for(let k=0;k<120&&!(Quick.window&&!Quick.window.webContents.isLoading());k++)await wait(50);const qc=Quick.window.webContents,qj=code=>qc.executeJavaScript(code);
 for(let k=0;k<100&&!await qj("typeof quickChat!=='undefined'").catch(()=>false);k++)await wait(50);await wait(600);
 await qj(`(()=>{settings.models=[{id:'m0',api:'m0',provider:'custom',name:'Fixture',context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true}];settings.connected=()=>true;settings.model='m0';Providers.stream=()=>new Promise(done=>{window.answer=()=>done({content:'Done.',reasoning:'',toolCalls:[],usage:null})});Providers.complete=async()=>'Quick one';quickChat.chat.send('From the quick window',[]);return 0})()`);await wait(900);
 const quick=await qj('quickChat.chat.activeId');check('The chat of the quick window is in the list here',await js(`!!${row(quick)}`));
 check('and known to be at work',await js(`[chat.isChatActive('${quick}'),chat.moveFolder('${quick}',{path:${JSON.stringify(places.site)}}),chat.moveWorkspace('${quick}','chat')]`),[true,false,false]);
 Quick.hide();await wait(700);win.focus();await wait(300);p=await take(quick,head('app'));s=await state();check('Carried over a folder it is refused',[s.refused,s.taking],[true,'']);await letGo(p);
 await qj('answer();0');for(let k=0;k<40&&await js(`chat.isChatActive('${quick}')`);k++)await wait(50);check('Done there, it is free here',await js(`chat.isChatActive('${quick}')`),false);
 check('and goes',await js(`chatList.moveTo('${quick}',{path:${JSON.stringify(places.site)}})`));await qj(`library.update('${quick}',{title:'Named there'});0`);await wait(1200);
 check('Both windows wrote at once: it stands in its new folder in both',[await where(quick),await qj(`library.cwdOf(library.chat('${quick}'))`)],[places.site,places.site]);
 check('and the name given there is kept',await js(`library.chat('${quick}').title`),'Named there');
 await qj(`quickChat.chat.send('Again',[]);0`);await wait(600);check('Its next answer holds it again',await js(`chat.isChatActive('${quick}')`));Quick.window.destroy();await wait(500);check('A quick window that is gone holds nothing',await js(`chat.isChatActive('${quick}')`),false);
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
