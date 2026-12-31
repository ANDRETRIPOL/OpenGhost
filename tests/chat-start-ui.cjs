'use strict';
// The app started in Chat, with models to compare: the sign beside the model's name is never seen on the way to the
// invitation over the field. It once stood there under the splash and was gone in one frame.
// Run: npm run test:chat-start-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=fs.mkdtempSync(path.join(os.tmpdir(),'og-chat-start-')),report={checks:[],failed:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',output);shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,300):null}));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Chat start timeout')),45000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1100,700);win.show();const wc=win.webContents,js=code=>wc.executeJavaScript(code),check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 const ready=async()=>{for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50)};await ready();
 await js("(()=>{const m=id=>({id:'custom:'+id,api:id,provider:'custom',name:'Test '+id,context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true});localStorage.setItem('custom.address','http://127.0.0.1:9/v1');localStorage.setItem('openghost.customProviders','[\"custom\"]');settings.catalog.custom=[m('a'),m('b')];settings.saveCatalog();localStorage.setItem('openghost.model','custom:a');workspaceMode.apply('chat',{animate:false});return 0})()");await wait(300);
 // Every frame from the page's first one on is looked at.
 wc.once('dom-ready',()=>wc.executeJavaScript("window.seen={frames:0,splash:0,sign:0,invited:0};(()=>{const look=()=>{const sign=document.querySelector('.composer-multi-add');seen.frames++;if(document.documentElement.classList.contains('is-splash'))seen.splash++;if(sign?.offsetWidth)seen.sign++;if(document.querySelector('.compare-invite'))seen.invited++;requestAnimationFrame(look)};look()})();0").catch(()=>{}));
 wc.reload();await wait(400);await ready();await wait(900);const seen=await js('seen');
 check('The start was looked at from the splash on',[seen.frames>60,seen.splash>20],[true,true]);check('The sign beside the model is never seen',seen.sign,0);check('The invitation comes after the splash',seen.invited>0);
 await js("chat.send('Hello');0");await wait(900);check('In a chat under way the sign is there and the invitation is not',await js("[!!document.querySelector('.composer').classList.contains('has-invite'),!!document.querySelector('.compare-invite')]"),[false,false]);
 assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
