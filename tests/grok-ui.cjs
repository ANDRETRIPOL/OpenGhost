'use strict';
// Grok in the full app against a stand-in for xAI in the main process: the service's page, a plan's sign-in with the code to
// compare, giving it up, a plan xAI does not let in, a key, the models in the picker and an answer. Nothing goes to xAI.
// Run: npm run test:grok-ui
const {app,shell,dialog}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-grok-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','home'])fs.mkdirSync(path.join(output,name),{recursive:true});
// Windows gives no place for an app's data in a home that lacks these folders.
for(const name of ['Roaming','Local'])fs.mkdirSync(path.join(output,'home','AppData',name),{recursive:true});
process.env.HOME=process.env.USERPROFILE=path.join(output,'home');
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;const opened=[];shell.openExternal=async url=>{opened.push(url)};
// The stand-in: what xAI answers now, by the end of the address.
const real=globalThis.fetch,asked=[];let answers={};const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
globalThis.fetch=async(url,init={})=>{url=String(url?.url||url);if(!/x\.ai|grok\.com/.test(url))return real(url,init);asked.push({url,headers:init.headers,body:String(init.body||'')});const key=Object.keys(answers).filter(name=>url.split('?')[0].endsWith(name)).sort((a,b)=>b.length-a.length)[0];return key?answers[key]():json(404,{error:'not here'})};
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,flight:report.flight,failed:report.failed,errors:report.errors.slice(0,3),error:error?String(error.stack||error).slice(0,700):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Grok check timeout')),100000);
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

 const until=async(code,ms=6000)=>{for(const end=Date.now()+ms;Date.now()<end;await wait(30))if(await js(code).catch(()=>false))return true;return false};
 const text=q=>js(`document.querySelector('${q}')?.textContent.trim()||''`),seen=q=>js(`(e=>!!e&&e.getClientRects().length>0)(document.querySelector('${q}'))`),press=q=>js(`document.querySelector('${q}').click();0`),box='[data-account="grok"]';
 await js("document.querySelector('.tour-skip')?.click();0");
 const chats={models:[{id:'grok-9',created:9,input_modalities:['text','image'],output_modalities:['text'],prompt_text_token_price:20000,completion_text_token_price:60000,long_context_threshold:0,capabilities:{reasoning_effort:['low','medium','high','xhigh'],default_reasoning_effort:'high'}},{id:'grok-8',created:8,input_modalities:['text'],output_modalities:['text'],prompt_text_token_price:12500,completion_text_token_price:25000}]},all={data:chats.models.map(one=>({...one,context_length:500000}))};
 const device=()=>json(200,{device_code:'dev',user_code:'ABCD-EFGH',verification_uri:'https://accounts.x.ai/device',verification_uri_complete:'https://accounts.x.ai/device?code=ABCD-EFGH',expires_in:900,interval:1});
 const flow=events=>new Response(events.map(event=>`data: ${JSON.stringify(event)}\n\n`).join(''),{status:200});

 // The service among the others, and its page.
 await js("settings.open();settings.page('providers');0");await wait(700);check('Grok stands among the services with its own mark',await js(`!!document.querySelector('.provider-cell[data-open="xai"] svg')`));await shot('grid');
 await press('.provider-cell[data-open="xai"]');await wait(900);check('Its page has the sign-in and the key',[await seen(box+' [data-action="login"]'),await seen('#settings-key-xai')],[true,true]);await shot('idle');

 // Signing in: the code is shown while the user is at xAI's; given up, nothing is left of it.
 answers={'device/code':device,'oauth2/token':()=>json(400,{error:'authorization_pending'})};await press(box+' [data-action="login"]');await until(`!document.querySelector('${box} .settings-code').hidden`);
 check('The page of xAI is opened and the code shown',[opened,await text(box+' .settings-code b'),await seen(box+' [data-action="cancel"]')],[['https://accounts.x.ai/device?code=ABCD-EFGH'],'ABCD-EFGH',true]);await wait(300);await shot('waiting');
 await press(box+' [data-action="cancel"]');await until(`document.querySelector('${box}').dataset.state==='idle'`);check('Given up, it is as before, without a complaint',[await seen(box+' [data-action="login"]'),await seen(box+' .settings-code'),await text(box+' .settings-status')],[true,false,'']);

 // A plan that xAI does not let in: signed in, and told plainly.
 const token=()=>json(200,{access_token:'a1',refresh_token:'r1',expires_in:3600,id_token:['h',Buffer.from(JSON.stringify({email:'me@example.com'})).toString('base64url'),'s'].join('.')});
 answers={'device/code':device,'oauth2/token':token,'/models':()=>json(403,{code:'permission-denied',error:'Access denied for this tier'}),'/language-models':()=>json(403,{code:'permission-denied',error:'Access denied for this tier'})};await press(box+' [data-action="login"]');await until(`document.querySelector('${box} .settings-status').textContent.length>5`,9000);
 check('A plan that is not let in is told so, with xAI’s own words',[await js(`document.querySelector('${box} .settings-status').textContent===I18n.t('error.grok.plan',{words:' xAI: “Access denied for this tier”'})`),await js("settings.models.filter(m=>m.provider==='grok').length"),await js("settings.working('grok')")],[true,0,false]);await wait(300);await shot('refused');
 await press(box+' [data-action="logout"]');await until(`document.querySelector('${box}').dataset.state==='idle'`);

 // A plan that is.
 answers={...answers,'/models':()=>json(200,all),'/language-models':()=>json(200,chats),'/billing':()=>json(200,{subscriptionTier:'Plus',config:{creditUsagePercent:38,currentPeriod:{start:new Date(Date.now()-3*864e5).toISOString(),end:new Date(Date.now()+4*864e5).toISOString()}}})};await press(box+' [data-action="login"]');check('A plan that is let in brings its models',await until("settings.models.filter(m=>m.provider==='grok').length===2",9000));await wait(500);
 check('Signed in, it says as whom',await text(box+' .settings-account-who'),'me@example.com');await shot('connected');
 // A key beside it.
 await js("(()=>{const f=document.querySelector('#settings-key-xai');f.value='xai-key';f.dispatchEvent(new Event('input',{bubbles:true}));return 0})()");check('With a key its models come as well',await until("settings.models.filter(m=>m.provider==='xai').length===2",6000));
 answers['/models']=answers['/language-models']=()=>json(400,{code:'invalid-argument',error:'Incorrect API key provided.'});await js("(()=>{const f=document.querySelector('#settings-key-xai');f.value='xai-wrong';f.dispatchEvent(new Event('input',{bubbles:true}));return 0})()");check('A wrong key is told so',await until(`document.querySelector('.settings-status[data-provider="xai"]').textContent===I18n.t('error.key',{provider:'xAI'})`));await js("(()=>{const f=document.querySelector('#settings-key-xai');f.value='';f.dispatchEvent(new Event('input',{bubbles:true}));return 0})()");
 await js("settings.close?.();document.querySelector('.settings')?.close?.();0");await wait(500);

 // An answer.
 answers['/responses']=()=>flow([{type:'response.reasoning_summary_text.delta',item_id:'r',summary_index:0,delta:'**Thinking of it**\n\n'},{type:'response.output_text.delta',item_id:'m',delta:'Hello from Grok.'},{type:'response.output_item.done',item:{type:'message',role:'assistant',content:[{type:'output_text',text:'Hello from Grok.'}]}},{type:'response.completed',response:{usage:{input_tokens:100,output_tokens:7,total_tokens:107,input_tokens_details:{cached_tokens:0}}}}]);
 await js("settings.setModel('grok:grok-9');chat.newChat();0");await wait(400);await js("chat.send('Hi there',[]);0");check('Grok answers in the chat',await until("/Hello from Grok/.test(document.querySelector('.thread-list:not(.is-parked)')?.textContent||'')&&!chat.busy",9000));
 const sent=JSON.parse(asked.find(one=>one.url.endsWith('/responses')).body);check('as the plan’s model, at its own level',[sent.model,sent.reasoning.effort,sent.store,asked.find(one=>one.url.endsWith('/responses')).headers.Authorization],['grok-9','high',false,'Bearer a1']);await wait(500);await shot('answer');
 // What is left of the plan.
 await js("usagePeek.asked=0;usagePeek.open();0");check('The week’s allowance stands in the usage panel',await until("/38/.test(document.querySelector('.peek-provider[data-provider=\"grok\"]')?.textContent||'')",6000));await wait(900);await shot('usage');
 check('No errors',report.errors.filter(one=>!/403|400|404/.test(one)),[]);assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
