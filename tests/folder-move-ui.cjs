'use strict';
// A chat taken to another folder from its row's menu, in the full app with a real mouse and keys: the menu turns into the
// folders, the row lands in the one chosen, a new folder can be picked, and the next request tells the agent of the move.
// The provider is a fixture, the home folder and the profile are thrown away. Run: npm run test:folder-move-ui
const {app,shell,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-folder-move-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','home'])fs.mkdirSync(path.join(output,name),{recursive:true});
// Windows gives no place for an app's data in a home that lacks these folders.
for(const name of ['Roaming','Local'])fs.mkdirSync(path.join(output,'home','AppData',name),{recursive:true});
process.env.HOME=process.env.USERPROFILE=path.join(output,'home');
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,3),error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Folder move check timeout')),60000);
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

 await call(one);check('The menu has the line',(await lines()).includes(word));await shot('menu');
 await click(line(word));check('It turns into the places to go: not the folder it is in',(await lines()).sort(),[home,'site',path.basename(places.long),fresh].sort());
 check('It stays in the window',await inside());check('A long name is cut',await js(`(()=>{const w=${line(path.basename(places.long))}.querySelector('.row-menu-word');return w.scrollWidth>w.clientWidth})()`));await shot('folders');
 await click(line('site'));check('The chat went',await where(one),places.site);check('and stands in that folder, which has opened',[await under(one),await js("library.folders.find(f=>f.name==='site').collapsed")],['site',false]);check('The menu is gone',await lines(),[]);await wait(500);await shot('moved');

 // The next message: the agent hears where it is now, once.
 await js(`chat.open('${one}').then(()=>0)`);await wait(500);
 const send=async text=>{const n=await js('asked.length');await js("composerInput.focus();0");await wc.insertText(text);await wait(150);await key('Enter');for(let k=0;k<60&&(await js('asked.length')<=n||await js('chat.busy'));k++)await wait(100)};
 const told=()=>js("asked.at(-1).filter(t=>t.startsWith('Project folder change:'))"),system=()=>js("asked.at(-1)[0].includes("+JSON.stringify(`Project folder: ${places.site}.`)+")||asked.at(-1)[1].includes("+JSON.stringify(`Project folder: ${places.site}.`)+")");
 await send('Go on');let notes=await told();check('The agent is told of both folders',[notes.length,notes[0]?.includes(places.site),notes[0]?.includes(places.app),await system()],[1,true,true,true]);
 await send('And on');check('The next request has the same one note',await told(),notes);

 // The keys alone, and back to the chats.
 await call(one);for(let k=0;k<12&&await js(`document.activeElement!==${line(word)}`);k++)await key('Down');await key('Enter');await wait(300);
 check('By keys the first place has the focus',await js('document.activeElement.textContent'),home);await key('Enter');await wait(500);
 const own=await where(one);check('Among the chats it has a folder of its own',[path.dirname(own),await under(one)],[path.join(output,'home','OpenGhost','Chats'),home]);

 // A folder that is not in the list yet; a picker closed without one changes nothing.
 dialog.showOpenDialog=async()=>({canceled:true,filePaths:[]});await call(two);await click(line(word));await click(line(fresh));check('No folder picked, nothing moved',await where(two),places.app);
 dialog.showOpenDialog=async()=>({canceled:false,filePaths:[places.fresh]});await call(two);await click(line(word));await click(line(fresh));await wait(300);check('A picked folder comes into the list with the chat',[await where(two),await under(two)],[places.fresh,'fresh']);

 // Many folders scroll, by keys too.
 await js("for(let k=0;k<30;k++)library.folder({path:"+JSON.stringify(path.join(output,'work'))+"+'/many '+k});syncAll();0");await wait(300);await call(two);await click(line(word));check('Many folders keep the menu in the window',[await inside(),await js("(l=>l.scrollHeight>l.clientHeight)(document.querySelector('.row-menu-list'))")],[true,true]);await shot('many');
 await key('Up');check('The last one comes into sight by keys',await js("(()=>{const a=document.activeElement.getBoundingClientRect(),l=document.querySelector('.row-menu-list').getBoundingClientRect();return [document.activeElement.textContent,a.bottom<=l.bottom+1&&a.top>=l.top]})()"),[fresh,true]);
 await key('Escape');await wait(300);check('Esc puts it away',await lines(),[]);

 // At work it stays.
 await js("window.streamed=Providers.stream;Providers.stream=()=>new Promise(done=>{window.answer=()=>done({content:'Done.',reasoning:'',toolCalls:[],usage:null})});0");await js("composerInput.focus();0");await wc.insertText('Work');await key('Enter');await wait(600);
 await call(one);check('While it is at work the line waits and says why',await js(`(l=>[l.disabled,l.title===I18n.t('chat.moveBusy')])(${line(word)})`),[true,true]);await key('Escape');await js('answer();0');await wait(500);

 await js("MiniChat.open({settings,source:chat,library});MiniChat.current.input.focus();0");await wait(700);await wc.insertText('Aside');await key('Enter');await wait(600);
 check('Nor does it go while only its mini chat works',await js(`[chat.busy,MiniChat.current.chat.busy,chat.moveFolder('${one}',{path:${JSON.stringify(places.site)}}),library.cwdOf(library.chat('${one}'))===${JSON.stringify(own)}]`),[false,true,false,true]);await js('answer();0');await wait(500);
 check('Done, it can, and its mini chat works in the new folder',await js(`[chat.moveFolder('${one}',{path:${JSON.stringify(places.site)}}),MiniChat.current.chat.cwd(MiniChat.current.chat.active)]`),[true,places.site]);await js("MiniChat.current.close();0");await wait(400);
 await js("library.persist().then(()=>0)");const kept=JSON.parse(fs.readFileSync(path.join(output,'profile','store','index.json'),'utf8'));check('It is on the disk',kept.chats.find(c=>c.id===two).folder,places.fresh);
 await js("Theme.set?.('light');0");await wait(500);await call(two);await click(line(word));await shot('light');
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
