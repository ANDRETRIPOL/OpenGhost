'use strict';
// The app's own hints in place of the system's (tips.js), in the real app with a real pointer: they come after a moment
// over whatever has a title, inside the app's own elements and drawings too; the system never gets the words; they come
// back with the pointer gone; a press ends them. Run: npm run test:tips-ui
const {app,shell,nativeTheme}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-tips-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,4),error:error?String(error.stack||error).slice(0,700):null},null,1));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Hints check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]|ResizeObserver loop/.test(event.message))report.errors.push(event.message.slice(0,200))}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1100,780);win.showInactive();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,detail='')=>{report.checks.push(name);if(!value)report.failed.push(name+' '+JSON.stringify(detail).slice(0,400))};
 const shot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG())};
 for(let k=0;k<300&&!await js("typeof Tips!=='undefined'&&typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await js("document.querySelector('.tour-skip')?.click();0");await wait(500);
 const move=(x,y)=>wc.sendInputEvent({type:'mouseMove',x:Math.round(x),y:Math.round(y)}),away=async()=>{move(560,300);await wait(700)};
 const point=async code=>{const at=await js(`(()=>{const el=${code},b=el.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()`);move(at.x-1,at.y);move(at.x,at.y);return at};
 const tip=()=>js("(()=>{const el=document.querySelector('.tip:popover-open');if(!el||!Tips.shown)return null;const b=el.getBoundingClientRect();return{text:el.textContent,left:b.left,right:b.right,top:b.top,bottom:b.bottom,inside:b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight}})()");
 const gear="document.querySelector('.sidebar-settings').button";
 const own=await js(gear+'.title');await point(gear);await wait(150);check('Not at once',await tip()===null);await wait(600);
 let now=await tip();check('A hint comes over a button inside the app\'s own element',now?.text===own&&now.inside,now);check('The system is left without the words',await js(gear+".title===''"));await shot('gear');
 await away();check('With the pointer gone the hint goes and the words are back',await tip()===null&&await js(gear+'.title')===own,await js(gear+'.title'));
 await js(`(()=>{const host=document.createElement('div');host.id='probe';host.style.cssText='position:fixed;left:480px;top:380px;display:flex;gap:14px;z-index:9;background:Canvas;padding:10px';host.innerHTML='<button id="p1" title="First line\\nand the rest of it, a path C:\\\\\\\\Users\\\\\\\\someone">one</button><button id="p2" title="Second">two</button><button id="p3" title="Three" disabled>three</button><button id="p4" title="Said in full">Said in full</button><svg width="30" height="30"><g><title>A drawing</title><rect id="p5" width="30" height="30" fill="tomato"/></g></svg>';document.body.append(host)})()`);
 await point("document.querySelector('#p1')");await wait(650);now=await tip();check('Several lines stand under each other',now&&/^First line/.test(now.text)&&/path/.test(now.text),now);await shot('lines');
 await point("document.querySelector('#p2')");await wait(180);now=await tip();check('On to a neighbour it is there at once',now?.text==='Second',now);
 await js("document.querySelector('#p2').title='Changed';0");await wait(80);now=await tip();check('Words the app writes meanwhile are shown',now?.text==='Changed'&&await js("document.querySelector('#p2').title===''"),now);
 await away();check('...and stay with it',await js("document.querySelector('#p2').title")==='Changed');
 await point("document.querySelector('#p3')");await wait(650);now=await tip();check('A button that is off has its hint too',now?.text==='Three',now);await away();
 await point("document.querySelector('#p4')");await wait(650);check('A name there to be read is not said twice',await tip()===null);await away();
 await point("document.querySelector('#p5')");await wait(650);now=await tip();check('A drawing\'s own words come the same way',now?.text==='A drawing'&&await js("document.querySelector('#probe title').textContent===''"),now);await away();check('...and are given back',await js("document.querySelector('#probe title').textContent")==='A drawing');
 // One in another, each with a hint: the inner one is shown, and the system finds none on the way out.
 await js(`(()=>{const el=document.createElement('div');el.id='outer';el.title='The row';el.style.cssText='position:fixed;left:480px;top:470px;padding:26px;background:Canvas;z-index:9';el.innerHTML='<div id="middle" title="The middle" style="padding:14px"><time id="inner" title="The time">12:30</time></div>';document.body.append(el)})()`);
 const titles=()=>js("['outer','middle','inner'].map(id=>document.getElementById(id).title)");
 await point("document.querySelector('#inner')");await wait(650);now=await tip();check('A thing in another shows its own hint, and no words are left to the system',now?.text==='The time'&&(await titles()).every(text=>!text),[now,await titles()]);
 await js("document.querySelector('#outer').title='The row anew';0");await wait(80);check('Words written meanwhile into what is round it are taken too',(await titles()).every(text=>!text)&&(await tip())?.text==='The time',await titles());
 {const b=await js("(()=>{const b=document.querySelector('#outer').getBoundingClientRect();return{x:b.left+8,y:b.top+8}})()");move(b.x,b.y);await wait(300)}now=await tip();check('Out of it, the next one\'s hint comes',now?.text==='The row anew'&&JSON.stringify(await titles())===JSON.stringify(['','The middle','The time']),[now,await titles()]);
 await away();check('...and all of them have their words back',JSON.stringify(await titles())===JSON.stringify(['The row anew','The middle','The time']),await titles());await js("document.querySelector('#outer').remove();0");
 const at=await point("document.querySelector('#p2')");await wait(650);wc.sendInputEvent({type:'mouseDown',x:Math.round(at.x),y:Math.round(at.y),button:'left',clickCount:1});wc.sendInputEvent({type:'mouseUp',x:Math.round(at.x),y:Math.round(at.y),button:'left',clickCount:1});await wait(200);check('A press ends it',await tip()===null);await away();
 await js("document.querySelector('#probe').remove();0");
 // The line of what the agent does: the chat's own letters, no larger than its words.
 const line=await js("(()=>{const list=chat.active.list,el=document.createElement('div');el.className='message is-assistant';el.innerHTML='<div class=\"message-status\"><ghost-thinking></ghost-thinking></div>';list.append(el);document.querySelector('.main').classList.remove('is-empty');AgentLine.show(el.querySelector('.message-status'),{verb:'Запускаю',what:'git status --short && git log -5'});const deed=getComputedStyle(el.querySelector('.message-deed')),body=getComputedStyle(list);return{size:parseFloat(deed.fontSize),chat:parseFloat(body.fontSize),same:deed.fontFamily===body.fontFamily}})()");
 await wait(800);await shot('deed');check('What the agent does is told in the chat\'s own letters, not larger than its words',line.same&&line.size<=line.chat,line);
 for(const theme of ['light','dark']){nativeTheme.themeSource=theme;await wait(500);await js("Theme.set&&0");await point("document.querySelector('.sidebar-usage button')");await wait(700);await shot('theme-'+theme);await away()}
 check('No error in the page',!report.errors.length,report.errors);finish();
});
