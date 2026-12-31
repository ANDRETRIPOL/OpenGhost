'use strict';
// "Send suggestion", the long button of a field whose agent is at work (send-button.js, makeRoom), in the mini chat, the
// quick chat and a narrow main one, in all seven languages: it covers nothing that can be seen, stays on its field, sends
// away no more than it must, and all of it is back once the field is empty. Run: npm run test:suggestion-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-fits-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','chats'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',path.join(output,'chats'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,3),error:error?String(error.stack||error).slice(0,600):null}));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Suggestion fits check timeout')),75000);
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
 // The words of every language, one after another, with no reload between them.
 const WORDS=Object.fromEntries(['en','ru','uk','fr','it','pt','zh'].map(lang=>[lang,/'composer\.suggest': '([^']*)'/.exec(fs.readFileSync(path.join(root,lang==='en'?'i18n.js':`i18n-${lang}.js`),'utf8'))[1]]));
 // What can be seen on the field's lower edge: where each thing is, and whether the long button lies over it.
 const LOOK=`(send=>{const bar=send.closest('.composer-toolbar'),box=el=>el.getBoundingClientRect(),pill=box(send.button),edge=box(bar);const seen=[...bar.querySelectorAll('.composer-add,.composer-mode,.composer-economy,.composer-pair,.composer-model,.composer-effort')].filter(el=>{const r=box(el);if(!r.width||el.hidden)return false;for(let at=el;at&&at!==bar;at=at.parentElement){const c=getComputedStyle(at);if(c.visibility==='hidden'||Number(c.opacity)<0.05)return false}return true}).map(el=>[el.className.split(' ')[0].replace('composer-',''),Math.round(pill.left-box(el).right)]);return{seen,pill:Math.round(pill.width),room:Math.round(edge.width),out:pill.left<edge.left-1||pill.right>edge.right+1}})`;
 const report7=async(place,run,send,sync,type,clear)=>{const all={};for(const [lang,word] of Object.entries(WORDS)){await run(`(()=>{const real=I18n.real||=I18n.t;I18n.t=(key,...rest)=>key==='composer.suggest'?${JSON.stringify(word)}:real(key,...rest);return 0})()`);await run(type);await run(sync);await wait(900);all[lang]=await run(`${LOOK}(${send})`);await run(clear);await run(sync);await wait(lang==='zh'?1000:120)}
  const bad=Object.entries(all).filter(([,one])=>one.out||one.seen.some(([,gap])=>gap<4));check(`In ${place} it covers nothing and stays on the field`,!bad.length,Object.fromEntries(bad.length?bad:[]));console.log('FITS',place,JSON.stringify(Object.fromEntries(Object.entries(all).map(([lang,one])=>[lang,one.seen.map(([name,gap])=>name+' '+gap).join(', ')+' | '+one.pill+' of '+one.room]))));return all};
 const type=text=>`(${text}).place('One more thing');0`,clear=input=>`(i=>{i.value='';i.dispatchEvent(new Event('input',{bubbles:true}))})(${input});0`;

 await js("chat.newChat();0");await wait(500);await js("chat.send('Begin');0");for(let k=0;k<100&&!await js('asked.length');k++)await wait(40);await wait(900);
 await js("window.mini=MiniChat.open({settings,source:chat,library});0");for(let k=0;k<80&&!await js("!!mini.chat.active");k++)await wait(40);await wait(800);
 const whole=await js(`${LOOK}(mini.send)`);await js("mini.chat.send('Look into this');0");await wait(900);
 await report7('the mini chat',js,'mini.send','mini.sync();0',type('mini.text'),clear('mini.input'));await js(`${type('mini.text')}`);await js('mini.sync();0');await wait(900);await shot('mini');
 await js("mini.dialog.style.setProperty('--mini-width','280px');0");await wait(500);await js('mini.sync();0');await wait(700);await shot('mini-narrow');await js(clear('mini.input'));await js('mini.sync();0');await wait(700);
 const least=await report7('the narrowest mini chat',js,'mini.send','mini.sync();0',type('mini.text'),clear('mini.input'));
 check('It is the narrowest there is',Object.values(least).every(one=>one.room<240),least.ru);
 const home=await js(`${LOOK}(mini.send)`);check('The field empty again, everything is back',JSON.stringify(home.seen.map(one=>one[0]))===JSON.stringify(whole.seen.map(one=>one[0]))&&!await js("!!document.querySelector('.is-yielding,.is-brief')"),{whole:whole.seen,home:home.seen});
 await js('mini.close();0');await wait(500);
 win.setContentSize(500,760);await wait(900);await report7('a narrow main chat',js,'composerSend','syncComposer();0',type('composerText'),clear('composerInput'));await js(type('composerText'));await js('syncComposer();0');await wait(900);await shot('main-narrow');

 const quick=require(path.join(root,'desktop/quick.js'));quick.show();for(let k=0;k<200;k++){if(quick.window&&!quick.window.webContents.isLoading()&&quick.window.isVisible())break;await wait(50)}
 const q=code=>quick.window.webContents.executeJavaScript(code),qshot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await quick.window.webContents.capturePage()).toPNG())};for(let k=0;k<200&&!await q("typeof quickChat!=='undefined'&&typeof settings!=='undefined'&&!!quickChat.chat").catch(()=>false);k++)await wait(50);await wait(600);
 await q(`(()=>{const m={id:'m',api:'m',name:'A model with a long name',provider:'custom',context:128000,efforts:['low','high'],defaultEffort:'high',thinking:'levels',tools:true};settings.freshen=()=>{};settings.keys.custom='fixture-only';settings.hand.custom={...settings.hand.custom,address:'http://127.0.0.1:1/v1'};settings.models=[m];settings.model='m';Chat.prototype.keepFacts=async()=>{};Chat.prototype.name=()=>{};Providers.complete=async()=>'';Providers.stream=(c,o)=>new Promise((r,x)=>o.signal.addEventListener('abort',()=>x(new DOMException('Stopped','AbortError')),{once:true}));quickChat.chat.setModel('m');quickChat.sync();return 0})()`);await wait(300);
 await q("quickChat.chat.send('Look into this');0");await wait(900);const got=await report7('the quick chat',q,'quickChat.send','quickChat.sync();0',type('quickChat.text'),clear('quickChat.input'));
 check('There the shield stays in sight, in a capsule of its own size; only beside the longest words, the Russian ones, it leaves its room to the microphone',Object.entries(got).filter(([,one])=>!one.seen.some(([name])=>name==='mode')).every(([lang])=>lang==='ru'),got);
 await q(type('quickChat.text'));await q('quickChat.sync();0');await wait(900);await qshot('quick');
 check('No error in the page',!report.errors.length,report.errors);finish();
}).catch(finish);
