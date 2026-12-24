'use strict';
// Every page of the settings, in every language, in a wide window and in a narrow one: no field or list shows the
// system's own scroll bar, no button's words are cut off, and the field of a rule keeps its grey words on one line. A
// new font once broke those words in two, and the field, one line high, got the system's arrows.
// Run: npm run test:settings-fit-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-settings-fit-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Settings fit timeout')),100000);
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
 const ready=async()=>{for(let k=0;k<200&&!await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&settings.dialog.open").catch(()=>false);k++)await wait(50);await wait(250)};
 const stock=()=>js("(()=>{const model=(id,name)=>({id,api:id,provider:'custom',name,context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true,vision:true});settings.models=[model('m0','A model with a rather long name 4.1 Flash'),model('m1','Another')];settings.model='m0';settings.shown='';settings.keys.custom='fixture-only';settings.hand.custom.address='http://127.0.0.1:9/v1';settings.show('m0');chat.setModel('m0');syncComposer();0})()");
 // What a page shows that it should not.
 const LOOK=`(()=>{const out=[],page=document.querySelector('.settings-panel:not([hidden])');for(const el of page.querySelectorAll('*')){if(!el.offsetParent||!el.clientWidth||el.closest('svg'))continue;const s=getComputedStyle(el),side=el.offsetWidth-el.clientWidth-parseFloat(s.borderLeftWidth)-parseFloat(s.borderRightWidth),foot=el.offsetHeight-el.clientHeight-parseFloat(s.borderTopWidth)-parseFloat(s.borderBottomWidth),name=el.tagName.toLowerCase()+'.'+String(el.className||'').split(' ')[0];if((side>4||foot>4)&&s.display!=='inline')out.push('scroll bar '+name);if(el.matches('button')&&el.textContent.trim()&&el.scrollWidth>el.clientWidth+2&&/hidden|clip/.test(s.overflowX)&&s.textOverflow!=='ellipsis')out.push('cut '+name+' '+el.textContent.trim().slice(0,30))}return [...new Set(out)]})()`;
 const pages=await js("[...document.querySelectorAll('.settings-panel')].map(p=>p.dataset.page)");check('All the pages are looked at',pages.length>=10);
 for(const lang of ['ru','en','uk','fr','it','pt','zh']){
  await js("localStorage.setItem('openghost.lang','"+lang+"');sessionStorage.setItem('openghost.reopen','general');0");wc.reload();await ready();await stock();const bad=[];
  for(const [w,h] of [[1200,860],[600,760]]){win.setContentSize(w,h);await wait(160);for(const page of pages){await js("settings.page('"+page+"',true);0");await wait(45);for(const what of await js(LOOK))bad.push(w+' '+page+': '+what)}}
  check(lang+': nothing is cut off and nothing scrolls by itself',bad,[]);
  await js("settings.page('rules',true);0");await wait(80);
  for(const w of [600,1200]){win.setContentSize(w,860);await wait(160);check(lang+' '+w+': the rule field is one line high',await js("(f=>f.offsetHeight<=36&&f.placeholder.length>4)(document.querySelector('.rules-ask-input'))"));}
  if(lang==='ru'){await shot('rules');check('and has no model in it',await js("document.querySelectorAll('.rules-model').length"),0);check('A rule is written by the model used last',await js("settings.dialog.open&&document.querySelector('.rules-ask-input')!=null&&chat.config(chat.active).id"),'m0');await js("(f=>{f.value='Не трогай папку с фото и всегда спрашивай меня перед тем, как удалить хоть один файл из неё или переименовать его, даже если кажется, что это копия';f.dispatchEvent(new Event('input',{bubbles:true}))})(document.querySelector('.rules-ask-input'));0");await wait(150);check('What is written makes the field grow, with no bar',await js("(f=>f.offsetHeight>40&&f.offsetWidth-f.clientWidth<3&&f.scrollHeight<=f.clientHeight+1)(document.querySelector('.rules-ask-input'))"));await shot('rules-long');await js("settings.page('composer',true);0");await wait(200);await shot('composer')}
 }
 check('No errors',report.errors,[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
