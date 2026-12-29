'use strict';
// The real app with a stand-in service: the mini chat's request begins word for word as its chat's own does (tools,
// instructions, messages), so a provider reads it from the cache the chat has paid for; a video attached in Chat goes to
// a model that watches videos; the card of a chat's numbers says where the chat will be summarized.
// Run: npm run test:mini-cache-video-ui
const {app,shell}=require('electron'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-mini-cache-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','chats'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',path.join(output,'chats'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,4),error:error?String(error.stack||error).slice(0,900):null},null,1));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Mini chat check timeout')),70000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const asked=[];
const server=http.createServer((request,response)=>{let body='';request.on('data',part=>{body+=part});request.on('end',()=>{
 if(request.url.endsWith('/models')){response.end(JSON.stringify({data:[{id:'seer',context_length:400000,architecture:{input_modalities:['text','image','video'],output_modalities:['text']}}]}));return}
 const sent=JSON.parse(body||'{}');asked.push(sent);response.setHeader('Content-Type','text/event-stream');
 response.end('data: '+JSON.stringify({choices:[{delta:{content:'Answer number '+asked.length},finish_reason:'stop'}],usage:{prompt_tokens:30000,completion_tokens:20,total_tokens:30020,prompt_tokens_details:{cached_tokens:20000}}})+'\n\ndata: [DONE]\n\n')})});
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]|ResizeObserver loop/.test(event.message))report.errors.push(event.message.slice(0,200))}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const at=`http://127.0.0.1:${server.address().port}/v1`;
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.showInactive();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,detail='')=>{report.checks.push(name);if(!value)report.failed.push(name+' '+detail)};
 const shot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG())};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await js("document.querySelector('.tour-skip')?.click();window.workspaceMode?.apply('ghost',{animate:false});0");await wait(400);
 const made=await js(`window.openghost.llm.models('custom','',{address:${JSON.stringify(at)}})`),model=made.models?.[0];
 check('A service names a model that watches videos',!!model?.video,JSON.stringify(made).slice(0,200));
 await js(`(()=>{settings.customProviders=['custom'];settings.hand.custom={title:'Stand-in',names:[],context:0,address:${JSON.stringify(at)}};settings.catalog.custom=[${JSON.stringify(model)}];settings.model='custom:seer';settings.changed();settings.show('custom:seer');Predictions.used?.();0})()`);
 // The side jobs (a name, the facts, a prediction) carry no tools or go beside; what is looked at is told by its words.
 const upTo=async(n,what)=>{for(let k=0;k<200;k++){const hit=asked.filter(what);if(hit.length>=n)return hit[n-1];await wait(50)}throw Error('No request came: '+asked.length+' '+await js("document.querySelector('.thread').innerText.slice(-300)"))};
 const idle=async()=>{for(let k=0;k<200&&await js('!!chat.active?.turn');k++)await wait(50);await wait(150)};
 const last=one=>one.messages.map(message=>typeof message.content==='string'?message.content:JSON.stringify(message.content)).join('\n');
 const went=await js("({ok:chat.send('FIRST question of the chat'),config:(({key,...rest})=>rest)(chat.config(chat.active)),model:chat.modelOf(chat.active)})");if(!went.ok)throw Error('Not sent '+JSON.stringify(went));const first=await upTo(1,one=>/FIRST question/.test(last(one))&&one.tools?.length);await idle();
 await js("chat.send('SECOND question of the chat');0");const own=await upTo(1,one=>/SECOND question/.test(last(one))&&one.tools?.length);await idle();
 await js("MiniChat.open({source:chat,settings,library:chat.library}),0").catch(error=>{throw Error('mini '+error)});await wait(900);
 await js("[...MiniChat.visible][0].chat.send('SIDE question');0");const side=await upTo(1,one=>/SIDE question/.test(last(one))&&one.tools?.length);await wait(400);
 const names=one=>one.tools.map(tool=>tool.function.name);
 check('The mini chat has every tool of its chat, in the same order',JSON.stringify(side.tools)===JSON.stringify(own.tools),names(own).filter(name=>!names(side).includes(name)).join());
 let same=0;while(same<own.messages.length&&JSON.stringify(own.messages[same])===JSON.stringify(side.messages[same]))same++;
 check('...and its request begins with the whole of the chat\'s own',same===own.messages.length,`${same} of ${own.messages.length}: ${JSON.stringify(own.messages[same]||null).slice(0,160)} / ${JSON.stringify(side.messages[same]||null).slice(0,160)}`);
 const refused=await js("(async()=>{const mini=[...MiniChat.visible][0].chat,out=[];for(const name of ['plan','spawn_agent','list_agents']){try{out.push(String(await mini.useTool(mini.active,{parts:[],controller:new AbortController(),config:mini.config(mini.active)},null,{id:'x',function:{name,arguments:'{\"action\":\"start\",\"steps\":[\"a\",\"b\"],\"title\":\"t\",\"task\":\"t\"}'}})))}catch(error){out.push('THROWN '+error.message)}}return out})()");
 check('What is the chat\'s alone is refused in the mini chat',refused.every(said=>/^Error:/.test(said)),JSON.stringify(refused));
 await js("[...MiniChat.visible].forEach(mini=>mini.close());0");await wait(500);

 // The card.
 await js("(()=>{const conv=chat.active;chat.library.update(conv.id,{economy:100000,ghost:0});conv.tokens=conv.real=62000;0})()");
 await js('chat.postStats()');await wait(1800);await shot('card');
 const card=await js("(()=>{const el=document.querySelector('.stats-row.is-context');return{text:el.innerText,hint:el.querySelector('.stats-row-value').title,p:getComputedStyle(el.querySelector('.stats-meter b')).getPropertyValue('--p'),parts:[...document.querySelectorAll('.stats-key')].map(key=>key.innerText)}})()");
 check('The card says how much is left before the chat is summarized, not to the end of the window',/100/.test(card.text)&&Math.abs(Number(card.p)-0.62)<0.02&&!/undefined|\{/.test(card.text+card.hint),JSON.stringify(card));
 check('...and tells what was read, written and taken from the cache apart',card.parts.length===3,JSON.stringify(card.parts));

 // A video in Chat.
 const film=path.join(output,'ghost.webm');
 let bytes='';for(let k=0;k<4&&bytes.length<2000;k++)bytes=await js("(async()=>{const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const ctx=canvas.getContext('2d'),recorder=new MediaRecorder(canvas.captureStream(20),{mimeType:'video/webm'}),parts=[];recorder.ondataavailable=event=>parts.push(event.data);recorder.start();for(let k=0;k<24;k++){ctx.fillStyle='#234';ctx.fillRect(0,0,320,180);ctx.fillStyle='#dde';ctx.beginPath();ctx.arc(20+k*12,90,24,0,7);ctx.fill();await new Promise(resolve=>setTimeout(resolve,45))}await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop()});const all=new Uint8Array(await new Blob(parts).arrayBuffer());let out='';for(const byte of all)out+=String.fromCharCode(byte);return btoa(out)})()");
 fs.writeFileSync(film,Buffer.from(bytes,'base64'));
 await js("window.workspaceMode?.apply('chat',{animate:false});0");await wait(500);
 const picker=await js("(()=>{const el=document.querySelector('.composer-picker');el.accept='';el.dataset.probe='1';return !!el})()");
 wc.debugger.attach('1.3');const {root:doc}=await wc.debugger.sendCommand('DOM.getDocument'),{nodeId}=await wc.debugger.sendCommand('DOM.querySelector',{nodeId:doc.nodeId,selector:'.composer-picker[data-probe]'});
 await wc.debugger.sendCommand('DOM.setFileInputFiles',{nodeId,files:[film]});await wait(1500);await shot('video');
 await js("document.querySelector('.composer-input').focus();0");win.webContents.focus();await wc.insertText('WATCH this video');await wait(200);
 for(const type of ['keyDown','char','keyUp'])wc.sendInputEvent({type,keyCode:type==='char'?'\r':'Return'});
 const watched=await upTo(1,one=>!one.max_tokens&&/WATCH this video/.test(last(one)));await idle();await shot('video-sent');
 const content=watched.messages.findLast(message=>Array.isArray(message.content))?.content||[],part=content.find(one=>one.type==='video_url');
 check('In Chat a video goes whole to a model that watches videos',picker&&part?.video_url.url.endsWith(bytes),JSON.stringify(watched.messages.at(-1)).slice(0,700));
 check('...and the model is told so',/watch it yourself/.test(JSON.stringify(content)),JSON.stringify(content).slice(-300));
 let kept='';for(let k=0;k<60&&!kept;k++){await wait(100);kept=fs.readdirSync(path.join(output,'profile/store/chats')).map(name=>fs.readFileSync(path.join(output,'profile/store/chats',name),'utf8')).find(text=>text.includes('WATCH this video'))||''}
 check('The chat keeps its place on the disk, not its bytes',kept.includes('ghost.webm')&&!kept.includes(bytes.slice(200,400)));
 check('No error in the page',!report.errors.length);
 finish();
});
