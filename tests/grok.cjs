'use strict';
// Grok (desktop/grok.js, desktop/xai.js) against a stand-in for xAI: the sign-in with a code, its refresh, who the app says
// it is, the list of models, a request and its stream, and xAI's errors as the app knows them. Nothing goes to xAI itself.
// Run: node tests/grok.cjs
const Module=require('node:module'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),user=fs.mkdtempSync(path.join(os.tmpdir(),'og-grok-')),opened=[];
const electron={app:{getPath:()=>user,getVersion:()=>'9.9.9',emit(){}},shell:{openExternal:async url=>{opened.push(url)}},safeStorage:{isEncryptionAvailable:()=>true,encryptString:text=>Buffer.from('sealed:'+Buffer.from(text).toString('base64')),decryptString:data=>Buffer.from(String(data).slice(7),'base64').toString()}};
const load=Module._load;Module._load=function(name,...rest){return name==='electron'?electron:load.call(this,name,...rest)};
let count=0;const check=(name,value,want=true)=>{assert.deepEqual(value,want,name);count++;console.log('ok  '+name)};
const jwt=body=>['h',Buffer.from(JSON.stringify(body)).toString('base64url'),'s'].join('.');
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
// The stand-in: `answers` by the end of the address; every request is kept.
let asked=[],answers={};
globalThis.fetch=async(url,init={})=>{url=String(url);const form=init.body&&/form/.test(init.headers['Content-Type']||'')?Object.fromEntries(new URLSearchParams(init.body)):null,one={url,headers:init.headers||{},form,body:init.body&&!form?JSON.parse(init.body):null};asked.push(one);
 const key=Object.keys(answers).filter(name=>url.endsWith(name)).sort((a,b)=>b.length-a.length)[0];if(!key)throw Error('unexpected '+url);const answer=answers[key];return typeof answer==='function'?answer(one):answer};
const timers=globalThis.setTimeout;globalThis.setTimeout=(run,ms,...rest)=>timers(run,ms>=1000&&ms<=10000?Math.round(ms/200):ms,...rest);
const Grok=require('../desktop/grok.js'),Xai=require('../desktop/xai.js'),file=path.join(user,'store','auth','grok.bin');
const device=(more={})=>json(200,{device_code:'dev',user_code:'ABCD-EFGH',verification_uri:'https://accounts.x.ai/device',verification_uri_complete:'https://accounts.x.ai/device?code=ABCD-EFGH',expires_in:900,interval:1,...more});
const fails=async run=>{try{await run();return null}catch(error){return [error.status,error.code]}};
const sse=events=>new Response(events.map(event=>`data: ${JSON.stringify(event)}\n\n`).join('')+'data: [DONE]\n\n',{status:200});
(async()=>{
 // The sign-in.
 check('At first nobody is signed in',await Grok.status(),{connected:false});
 let polls=0,code='';answers={'device/code':()=>device(),'oauth2/token':()=>++polls<3?json(400,{error:polls===1?'authorization_pending':'slow_down'}):json(200,{access_token:'a1',refresh_token:'r1',expires_in:3600,id_token:jwt({email:'me@example.com'})})};
 check('Allowed on the page, it is signed in',await Grok.login(value=>{code=value}),{connected:true,email:'me@example.com'});
 check('The page of xAI was opened and the code told',[opened,code],[['https://accounts.x.ai/device?code=ABCD-EFGH'],'ABCD-EFGH']);
 check('The app says who it is',[asked[0].form.referrer,asked[0].headers['User-Agent'].startsWith('OpenGhost/9.9.9')],['openghost',true]);
 check('The tokens lie sealed',[fs.readFileSync(file,'utf8').startsWith('sealed:'),fs.readFileSync(file,'utf8').includes('r1')],[true,false]);
 check('A good token is used as it is',[(await Grok.credentials()).access,polls],['a1',3]);
 // Refresh: one for all who wait, and the new refresh token is kept.
 asked=[];answers['oauth2/token']=()=>json(200,{access_token:'a2',refresh_token:'r2',expires_in:3600});
 const got=await Promise.all([Grok.credentials('a1'),Grok.credentials('a1'),Grok.credentials('a1')]);check('A token turned down is refreshed once for all',[got.map(one=>one.access),asked.length,asked[0].form.refresh_token],[['a2','a2','a2'],1,'r1']);
 check('and the new one is kept, with who it is',[(await Grok.credentials()).refresh,(await Grok.status()).email],['r2','me@example.com']);
 answers['oauth2/token']=()=>json(503,{});check('A server in trouble does not sign out',[await fails(()=>Grok.credentials('a2')),(await Grok.status()).connected],[[503,''],true]);
 // A strange address, a refusal, a cancel.
 const lie=async more=>{answers['device/code']=()=>device(more);opened.length=0;const error=await fails(()=>Grok.login());return [error!==null,opened.length]};
 check('A page that is not of xAI is never opened',[await lie({verification_uri_complete:'https://x.ai.evil.example/device'}),await lie({verification_uri_complete:'http://accounts.x.ai/device'}),await lie({verification_uri_complete:'file:///c:/x.exe'})],[[true,0],[true,0],[true,0]]);
 answers={'device/code':()=>device(),'oauth2/token':()=>json(400,{error:'access_denied'})};check('Turned down on the page',await fails(()=>Grok.login()),[400,'denied']);
 answers['oauth2/token']=()=>json(400,{error:'authorization_pending'});const waiting=fails(()=>Grok.login());timers(()=>Grok.cancel(),40);check('Given up in the app',await waiting,[0,'cancelled']);check('The sign-in from before still stands',(await Grok.status()).connected);

 // The models.
 const all={data:[{id:'grok-9',created:9,context_length:500000,capabilities:{reasoning_effort:['xhigh','low','high','medium'],default_reasoning_effort:'high'},completion_text_token_price:60000},{id:'grok-8-0309-fast',created:8,context_length:1000000,completion_text_token_price:25000},{id:'grok-draw',created:10,image_price:2}]};
 const chats={models:[{id:'grok-8-0309-fast',created:8,input_modalities:['text'],output_modalities:['text'],prompt_text_token_price:12500,cached_prompt_text_token_price:2000,completion_text_token_price:25000,long_context_threshold:0},{id:'grok-9',created:9,input_modalities:['text','image'],output_modalities:['text'],prompt_text_token_price:20000,cached_prompt_text_token_price:5000,completion_text_token_price:60000,prompt_text_token_price_long_context:40000,cached_prompt_text_token_price_long_context:10000,completion_text_token_price_long_context:120000,long_context_threshold:200000},{id:'grok-8-multi-agent',created:7,input_modalities:['text'],output_modalities:['text'],prompt_text_token_price:12500,completion_text_token_price:25000}]};
 answers={'/v1/models':()=>json(200,all),'/language-models':()=>json(200,chats)};const context={grok:Grok.credentials,version:'9.9.9'};
 const list=await Xai.models({provider:'xai',key:'xai-k'},context),[nine,eight,many]=list,round=value=>JSON.parse(JSON.stringify(value,(key,one)=>typeof one==='number'?Number(one.toPrecision(6)):one));
 check('Chat models only, the newest first',list.map(model=>[model.id,model.name]),[['xai:grok-9','Grok 9'],['xai:grok-8-0309-fast','Grok 8 Fast'],['xai:grok-8-multi-agent','Grok 8 Multi Agent']]);
 check('Its window, sight and levels in their order',[nine.context,nine.vision,nine.efforts,nine.defaultEffort,nine.thinking],[500000,true,['low','medium','high','xhigh'],'high','levels']);
 check('Its price in dollars a token, and where it doubles',[round(nine.price),nine.steps],[{in:2e-6,hit:5e-7,out:6e-6,over:[{at:200000,in:4e-6,hit:1e-6,out:12e-6}]},[200000]]);
 check('A model without levels, and one without tools',[eight.efforts,eight.thinking,eight.vision,eight.tools,many.tools],[['none'],'none',false,true,false]);
 asked=[];const plan=await Xai.models({provider:'grok'},context);check('With the sign-in the same models go under the plan, without a price',[plan[0].id,plan[0].price,plan[0].fast,asked[0].headers.Authorization],['grok:grok-9',undefined,false,'Bearer a2']);
 answers['/language-models']=()=>json(404,{});check('Without the second list the first does',(await Xai.models({provider:'xai',key:'k'},context)).map(model=>model.api),['grok-9','grok-8-0309-fast']);

 // A request and its stream.
 const history=[{role:'system',content:'Be brief.'},{role:'user',content:'Hi'},{role:'assistant',content:'x',native:{provider:'xai',items:[{type:'reasoning',summary:[],encrypted_content:'mine'}]}},{role:'assistant',content:'from another',native:{provider:'openai',items:[{type:'reasoning',encrypted_content:'theirs'}]}},{role:'user',content:'Go on'}];
 const flow=[{type:'response.reasoning_summary_text.delta',item_id:'r',summary_index:0,delta:'First.'},{type:'response.reasoning_summary_text.delta',item_id:'r',summary_index:1,delta:'Second.'},{type:'response.output_item.done',item:{type:'reasoning',summary:[{type:'summary_text',text:'First.'}],encrypted_content:'seal'}},{type:'response.output_text.delta',item_id:'m',delta:'Hello'},{type:'response.output_item.done',item:{type:'function_call',call_id:'c1',name:'look',arguments:'{}'}},{type:'response.completed',response:{usage:{input_tokens:100,output_tokens:7,total_tokens:107,input_tokens_details:{cached_tokens:64}}}}];
 asked=[];answers={'/responses':()=>sse(flow)};const ask=(more={})=>Xai.stream({provider:'grok',model:'grok-9',effort:'high',thinking:'levels',messages:history,tools:[{function:{name:'look',description:'',parameters:{type:'object'}}}],session:'chat-1',...more},{...context,signal:new AbortController().signal,onEvent(){}});
 const answer=await ask(),body=asked[0].body;
 check('What is asked for',[body.model,body.instructions,body.reasoning,body.store,body.prompt_cache_key,body.include,body.tools[0].name],['grok-9','Be brief.',{effort:'high',summary:'auto'},false,'chat-1',['reasoning.encrypted_content'],'look']);
 check('Its own thinking goes back, another company’s does not',[JSON.stringify(body.input).includes('mine'),JSON.stringify(body.input).includes('theirs'),JSON.stringify(body.input).includes('from another')],[true,false,true]);
 check('What comes back',[answer.content,answer.reasoning,answer.toolCalls[0].function.name,answer.finishReason,answer.usage.cached_tokens,answer.native.provider],['Hello','First.\n\nSecond.','look','tool_calls',64,'xai']);
 asked=[];await ask({thinking:'none',effort:'none'});check('A model without levels is told of none','reasoning' in asked[0].body,false);
 // A token that ran out in the middle of the day.
 asked=[];let once=0;answers={'/responses':()=>once++?sse(flow):json(401,{code:'unauthenticated',error:'Token expired'}),'oauth2/token':()=>json(200,{access_token:'a3',refresh_token:'r3',expires_in:3600})};
 await ask();check('Turned down, the token is refreshed and the same is asked once more',asked.map(one=>one.headers.Authorization||one.form.grant_type),['Bearer a2','refresh_token','Bearer a3']);

 // The errors.
 const said=async(status,body,provider='xai')=>{answers={'/responses':()=>json(status,body)};return fails(()=>ask({provider,key:'k'}))};
 check('A wrong key comes as a 400',await said(400,{code:'invalid-argument',error:'Incorrect API key provided. You can obtain an API key from https://console.x.ai.'}),[401,'invalid-argument']);
 check('Another 400 stays what it is',await said(400,{code:'invalid-argument',error:'Bad field'}),[400,'invalid-argument']);
 check('No credits are an empty balance',await said(403,{code:'permission-denied',error:'Your newly created team doesn’t have any credits yet.'}),[402,'insufficient_quota']);
 check('A plan that is not let in',await said(403,{code:'permission-denied',error:'Access to the chat endpoint is denied'},'grok'),[403,'grok_plan']);
 check('The same for a key is no matter of a plan',await said(403,{code:'permission-denied',error:'Access to the chat endpoint is denied'}),[403,'permission-denied']);
 check('A week used up is no moment’s rush',[await said(429,{error:'You have reached your weekly usage limit'},'grok'),await said(429,{code:'rate',error:'Too many requests'},'grok')],[[402,'insufficient_quota'],[429,'rate']]);
 check('Content turned down is not the plan',await said(403,{error:'Content violates usage guidelines'},'grok'),[403,'content_filter']);

 // What the page says of them.
 const c={window:{openghost:{}},I18n:null,localStorage:{getItem:()=>null},console,DOMException,setTimeout,clearTimeout};c.globalThis=c;vm.createContext(c);
 const strings=fs.readFileSync(path.join(root,'i18n-ru.js'),'utf8');check('Every language has every word of it',['','-ru','-uk','-fr','-it','-pt','-zh'].every(lang=>{const text=fs.readFileSync(path.join(root,`i18n${lang}.js`),'utf8');return ['settings.sub.xai','settings.grok.label','settings.grok.beta','settings.grok.hint','settings.grok.login','settings.grok.code','settings.grok.denied','settings.grok.expired','settings.xai.key','settings.xai.hint','error.grok.signin','error.grok.plan','usage.name.grok','usage.name.xai'].every(key=>text.includes(`'${key}'`))}));
 c.I18n={t:(key,vars={})=>key+(vars.words||'')+(vars.provider?':'+vars.provider:''),has:()=>true};vm.runInContext(fs.readFileSync(path.join(root,'providers.js'),'utf8'),c);
 check('A plan that is not let in is a matter of the settings, and is not asked again',[c.window.Providers.trouble({status:403,code:'grok_plan'}),c.window.Providers.trouble({status:402,code:'insufficient_quota'})],['key','money']);

 // The allowance, and the way out.
 check('The allowance as the app shows limits',Grok.allowance({subscriptionTier:'Plus',config:{creditUsagePercent:41.5,currentPeriod:{start:'2026-12-22T00:00:00Z',end:'2026-12-29T00:00:00Z'}}}),{plan:'Plus',windows:[{seconds:604800,used:41.5,resets:Date.parse('2026-12-29T00:00:00Z')}]});
 check('Nothing told, nothing shown',Grok.allowance({}).windows,[]);
 answers={'oauth2/revoke':()=>json(200,{}),'oauth2/token':()=>json(400,{error:'invalid_grant'})};
 check('A sign-in that has ended is said so and forgotten',[await fails(()=>Grok.credentials('a3')),await Grok.status()],[[401,''],{connected:false}]);
 answers={'device/code':()=>device(),'oauth2/token':()=>json(200,{access_token:'b1',refresh_token:'q1',expires_in:3600}),'oauth2/revoke':()=>json(200,{})};await Grok.login();asked=[];await Grok.logout();await new Promise(done=>timers(done,20));
 check('Signed out here, it is given back to xAI, and no file is left',[asked[0].form.token,fs.existsSync(file)],['q1',false]);
 console.log(`grok: ${count} checks passed`);fs.rmSync(user,{recursive:true,force:true});process.exit(0);
})().catch(error=>{console.error(error);process.exit(1)});
