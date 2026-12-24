'use strict';
// The real app in a disposable profile. While Chat and Ghost are switched only the words move: the chat's ground, its
// picture, its texture and its round corner stay where they are. The switch is held at its first moment and compared
// with the picture before it. Run: npm run test:mode-switch-ui (another copy of the app: OPENGHOST_ROOT).
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=fs.mkdtempSync(path.join(os.tmpdir(),'og-mode-switch-')),report={output,checks:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name));
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,moved:report.moved,error:error?String(error.stack||error).slice(0,600):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Mode switch check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.show();win.focus();const js=code=>win.webContents.executeJavaScript(code);await wait(3000);
 // An empty profile begins in Chat; the switches here go to Chat first.
 for(let k=0;k<100&&!await js("!!window.workspaceMode&&!document.documentElement.classList.contains('is-splash')");k++)await wait(100);await js("workspaceMode.apply('ghost',{animate:false});0");
 await wait(600);
 await js("(async()=>{await Backdrops.ready();const c=document.createElement('canvas');c.width=1600;c.height=1000;const g=c.getContext('2d');for(let i=0;i<80;i++){g.fillStyle='hsl('+i*47+' 60% 50%)';g.fillRect(i*20,0,10,1000)}const b=await new Promise(r=>c.toBlob(r,'image/png'));await Backdrops.add([new File([b],'p.png',{type:'image/png'})])})()");
 const places={corner:{x:225,y:26,width:60,height:26},left:{x:241,y:300,width:30,height:200},top:{x:500,y:30,width:300,height:30},bottom:{x:260,y:825,width:300,height:32},bare:{x:950,y:150,width:200,height:200}};
 const grab=async()=>{const image=await win.webContents.capturePage(),zoom=image.getSize().width/1200;return Object.fromEntries(Object.entries(places).map(([name,box])=>[name,image.crop(Object.fromEntries(Object.entries(box).map(([key,value])=>[key,Math.round(value*zoom)]))).toBitmap()]))};
 // The living wallpaper moves by itself while the window is in front, and a strip of it lies over the chat's edge.
 report.moved=[];await js("Theme.set('light')");await wait(900);await js("SidebarScene.pick('');0");await wait(900);
 for(const look of ['picture','texture','plain']){
  await js(`Backdrops.pick(${look==='picture'?'Backdrops.items[0].id':"''"});window.Look?.set('texture','${look==='texture'?'velvet':'stock'}')`);await wait(1300);
  for(const mode of ['chat','ghost']){
   await js('document.activeElement?.blur();0');const before=await grab();
   await js(`workspaceMode.set('${mode}');window.held=document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getTiming().iterations!==Infinity);held.forEach(a=>{a.pause();a.currentTime=0});0`);await wait(150);
   assert.ok(await js('held.length>2'),'The switch is animated');const now=await grab();
   for(const name of Object.keys(places)){let most=0;for(let k=0;k<before[name].length;k++)most=Math.max(most,Math.abs(before[name][k]-now[name][k]));if(most>3)report.moved.push(`${look} ${mode} ${name} ${most}`);report.checks.push(name)}
   await js('held.forEach(a=>a.finish());0');await wait(350)}}
 assert.deepEqual(report.moved,[],'The ground stays while the modes are switched');
}).then(()=>finish(),finish);
