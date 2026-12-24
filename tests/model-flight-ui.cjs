'use strict';
// The model's name flies out of the composer into the list of models and back (model-stage.js, flyName). At both ends it
// is held a hair before it hands over and compared with the name that takes its place: where it stands, how wide it is
// and what type it is set in, so nothing jumps when one becomes the other.
// Run: npm run test:flight-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-flight-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Flight check timeout')),60000);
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
 await wait(500);
 const NAMES=['Claude Opus 5.6','GPT-5.7','DeepSeek V4 Pro Thinking Extended Preview'];
 await js(`(()=>{const model=(name,k)=>({id:'m'+k,api:'m'+k,provider:'custom',name,context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true,vision:true});settings.models=${JSON.stringify(NAMES)}.map(model);settings.model='m0';settings.shown='';settings.keys.custom='fixture-only';settings.hand.custom.address='http://127.0.0.1:9/v1';settings.show('m0');chat.setModel('m0');syncComposer();0})()`);await wait(400);
 // The flight held a hair before its end; the name in the air and the one it becomes.
 const hold=()=>js(`new Promise((done,fail)=>{const from=performance.now(),look=()=>{const el=document.querySelector('.model-flight-copy'),run=el?.getAnimations()[0];if(!run){if(performance.now()-from>3000)return fail(Error('no flight'));return requestAnimationFrame(look)}run.pause();run.currentTime=run.effect.getTiming().duration-.01;setTimeout(()=>{const type=e=>{const s=getComputedStyle(e);return [Math.round(s.fontWeight),s.color]},box=e=>{const r=e.getBoundingClientRect();return [r.left,r.top+r.height/2,r.width]},button=modelStage.button,home=modelStage.state==='closing',name=home?button.label:modelStage.carried,air=box(el),there=box(name);if(home)there[2]=Math.min(there[2],button.glyph.getBoundingClientRect().width);done({home,off:air.map((v,k)=>+(v-there[k]).toFixed(2)),same:JSON.stringify(type(el))===JSON.stringify(type(name)),air:air[2]});run.play()},80)};look()})`);
 const near=(name,at)=>check(name+' '+JSON.stringify(at.off),at.off.every(v=>Math.abs(v)<.75)&&at.same);
 const state=async want=>{for(let k=0;k<80&&await js('modelStage.state')!==want;k++)await wait(50)};
 for(const [k,name] of [[1,NAMES[1]],[2,NAMES[2]],[0,NAMES[0]]]){
  await js('modelStage.open();0');const up=await hold();check('It goes up: '+name,up.home,false);near('and lands in the list as the row has it',up);await state('open');await wait(250);
  await js(`modelStage.pick(modelStage.rows.find(row=>row.dataset.model==='m${k}'));0`);const down=await hold();check('and home again',down.home);near('and lands in the button as the button has it: '+name,down);await state('closed');await wait(250);
  check('One name is left, whole or cut short by the button',await js("[document.querySelectorAll('.model-flight-copy').length,modelStage.button.label.classList.contains('is-away'),modelStage.button.label.textContent]"),[0,false,name]);
 }
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
