'use strict';
// The settings give the keyboard back to the chat's field as they close, and the field takes what is typed, whatever
// field of the settings had the keyboard before. It once only looked ready, until the next click.
// Run: npm run test:field-after-settings-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-field-after-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',output);shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,300):null}));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Field after settings timeout')),45000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]|ResizeObserver loop/.test(event.message))report.errors.push(event.message)}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,800);win.show();win.focus();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 const type=async word=>{for(const keyCode of word){for(const type of ['keyDown','char','keyUp'])wc.sendInputEvent({type,keyCode});await wait(40)}};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await js("(()=>{settings.models=[{id:'m0',api:'m0',provider:'custom',name:'Test',context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true}];settings.keys.custom='fixture-only';settings.hand.custom.address='http://127.0.0.1:9/v1';settings.show('m0');chat.setModel('m0');syncComposer();0})()");await wait(600);
 const text=()=>js('composerText.text(0)');await js('composerInput.focus();0');await type('abcd');check('The field takes what is typed',await text(),'abcd');
 for(const [name,letter,inside] of [['nothing','x','0'],['a key','y',"settings.page('providers',true);settings.service('deepseek',true);settings.inputs.deepseek.focus()"],['the instructions','z',"settings.page('general',true);document.querySelector('#settings-instructions').focus()"]]){
  // The caret stands in the middle of the text: that is where the typing goes on.
  await js("composerInput.focus();composerInput.setSelectionRange(2,2);settings.open();0");await wait(250);await js(inside+';0');await wait(100);await js('settings.dialog.close();0');await wait(300);
  const was=await text();await type(letter);check('After '+name+' in the settings it goes on where the caret was',await text(),was.slice(0,2)+letter+was.slice(2))}
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
