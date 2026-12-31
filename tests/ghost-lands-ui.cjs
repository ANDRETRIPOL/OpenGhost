'use strict';
// The ghost of an empty chat flies into the place of the agent's own (welcome-ghost.js) and comes down on it exactly, also
// after the search, on whose edge it sat meanwhile, and in the chats after that one. It came down 36 px too low once and
// leapt up into its place: the search had left it shrinking about its feet. Opening a found chat, it goes back softly.
// Run: npm run test:ghost-lands-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-lands-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','chats'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',path.join(output,'chats'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,3),error:error?String(error.stack||error).slice(0,500):null}));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Ghost landing check timeout')),70000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// A service that takes its time with every answer.
const server=http.createServer((request,response)=>{request.resume();request.on('end',()=>{if(request.url.endsWith('/models')){response.setHeader('Content-Type','application/json');response.end(JSON.stringify({object:'list',data:[{id:'worker',object:'model'}]}));return}
 response.setHeader('Content-Type','text/event-stream');setTimeout(()=>response.end('data: '+JSON.stringify({choices:[{delta:{content:'All is done.'},finish_reason:'stop'}],usage:{prompt_tokens:30,completion_tokens:5,total_tokens:35}})+'\n\ndata: [DONE]\n\n'),2200)})});
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]|ResizeObserver loop/.test(event.message))report.errors.push(event.message.slice(0,200))}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const at=`http://127.0.0.1:${server.address().port}/v1`;
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,800);win.show();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,detail='')=>{report.checks.push(name);if(!value)report.failed.push(name+' '+JSON.stringify(detail).slice(0,400))};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&typeof spotlight!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await js("document.querySelector('.tour-skip')?.click();window.workspaceMode?.apply('ghost',{animate:false});0");await wait(400);
 const made=await js(`window.openghost.llm.models('custom','',{address:${JSON.stringify(at)}})`);
 await js(`(()=>{settings.customProviders=['custom'];settings.hand.custom={title:'Stand-in',names:[],context:0,address:${JSON.stringify(at)}};settings.catalog.custom=${JSON.stringify(made.models)};settings.model='custom:worker';settings.changed();settings.show('custom:worker');
  // Where the ghost is in every frame of its flight, and where the place it flies to is.
  window.middle=el=>{const r=el?.getBoundingClientRect();return r?.width?[r.left+r.width/2,r.top+r.height/2,r.width]:null};
  window.watch=()=>{window.film=[];const start=performance.now(),frame=()=>{const welcome=document.querySelector('.welcome'),ghost=middle(welcome.querySelector('ghost-thinking')),place=middle([...document.querySelectorAll('.message-status ghost-thinking')].at(-1));film.push({t:performance.now(),ghost,place,state:welcome.className,seen:Number(getComputedStyle(welcome).opacity)});if(performance.now()-start<1500)requestAnimationFrame(frame)};requestAnimationFrame(frame)};return 0})()`);
 const search=async()=>{await js('spotlight.show();0');await wait(1000);const sat=await js("middle(document.querySelector('.welcome ghost-thinking'))");await js('spotlight.close();0');await wait(900);return sat};
 const ask=async()=>{await js("watch();chat.send('Check three things');0");await wait(1700);const film=await js('film'),flown=film.filter(one=>/is-flying/.test(one.state)&&one.ghost&&one.place),last=flown.at(-1);return last?{off:Math.hypot(last.ghost[0]-last.place[0],last.ghost[1]-last.place[1]),size:Math.abs(last.ghost[2]-last.place[2]),frames:flown.length}:null};
 const fresh=async()=>{for(let k=0;k<80&&await js('!!chat.active.turn');k++)await wait(50);await wait(500);await js('chat.newChat();0');await wait(1300)};
 const lands=(name,got)=>check(name,got&&got.off<2.5&&got.size<2.5,got);

 lands('The ghost comes down on its place',await ask());
 await fresh();const own=await js("middle(document.querySelector('.welcome ghost-thinking'))"),sat=await search(),back=await js("middle(document.querySelector('.welcome ghost-thinking'))");
 check('It sits on the search and goes back',sat[1]<own[1]-40&&sat[2]<own[2]*0.7&&Math.hypot(back[0]-own[0],back[1]-own[1])<3,{own,sat,back});
 lands('and after the search as well',await ask());
 await fresh();await js('spotlight.show();0');await wait(900);await js('spotlight.close();0');await wait(60);lands('Asked the moment the search is shut',await ask());
 await fresh();lands('So it does in the chats after',await ask());
 // A found chat is opened: the ghost leaves the edge of the search in a soft move, however few frames are drawn of it.
 await fresh();const id=await js('library.chats[0].id');await js('spotlight.show();0');await wait(1000);
 const away=await js(`(async()=>{watch();spotlight.go(${JSON.stringify(id)});await new Promise(done=>setTimeout(done,700));return film.filter(one=>one.ghost&&one.seen>0.3).map(one=>[Math.round(one.t),Math.round(one.ghost[1])])})()`);
 check('Opening a found chat it does not leap',away.length>1&&away.every(([t,y],k)=>!k||Math.abs(y-away[k-1][1])<5*Math.max(16,t-away[k-1][0])),away);
 check('No error in the page',!report.errors.length,report.errors);finish();
}).catch(finish);
