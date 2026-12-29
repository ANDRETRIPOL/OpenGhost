'use strict';
// The line of the agent's work in the place of its ghost (agent-line.js), in the real app with a stand-in model: the
// ghost of the empty chat lands and waits, goes once the first step is told and does not come back while the agent works,
// not after its words, not under a message sent meanwhile; steps of one sort keep the very same sign and only the words
// change; where nothing is told for a moment the line says that it thinks. Run: npm run test:agent-line-ui
const {app,shell}=require('electron'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-agent-line-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','chats'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',path.join(output,'chats'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,4),error:error?String(error.stack||error).slice(0,900):null},null,1));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Agent line check timeout')),70000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const SHELL=process.platform==='win32'?'run_powershell':process.platform==='darwin'?'run_zsh':'run_bash';
// What the model answers, one a request: two commands, words with a quiet step, a long wait, two more commands, the end.
const run=(command,description)=>({name:SHELL,arguments:JSON.stringify({command,description})});
const STEPS=[{call:run('sleep 1','Check the first thing')},{call:run('sleep 1','Check the second thing')},{words:'Two things are fine.',call:{name:'notepad',arguments:'{"action":"read"}'}},{wait:1500,call:run('sleep 3','Check the third thing')},{call:{name:'read_file',arguments:'{"path":"none.txt"}'}}];let turnAt=0;
const server=http.createServer((request,response)=>{let body='';request.on('data',part=>{body+=part});request.on('end',()=>{
 if(request.url.endsWith('/models')){response.end(JSON.stringify({data:[{id:'worker',context_length:400000}]}));return}
 const sent=JSON.parse(body||'{}');response.setHeader('Content-Type','text/event-stream');const end=(delta,finish)=>response.end('data: '+JSON.stringify({choices:[{delta,finish_reason:finish}],usage:{prompt_tokens:3000,completion_tokens:20,total_tokens:3020}})+'\n\ndata: [DONE]\n\n');
 const step=!sent.max_tokens&&sent.tools?.length?STEPS[turnAt++]:null;
 setTimeout(()=>{if(step?.words)response.write('data: '+JSON.stringify({choices:[{delta:{content:step.words}}]})+'\n\n');
  if(step)end({tool_calls:[{index:0,id:'call'+turnAt,type:'function',function:step.call}]},'tool_calls');else end({content:'All is done.'},'stop')},step?.wait||0)})});
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
app.on('browser-window-created',(_event,win)=>win.webContents.on('console-message',event=>{if(event.level==='error'&&!/ERR_|40[0-9]|ResizeObserver loop/.test(event.message))report.errors.push(event.message.slice(0,200))}));
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const at=`http://127.0.0.1:${server.address().port}/v1`;
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,800);win.showInactive();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 const check=(name,value,detail='')=>{report.checks.push(name);if(!value)report.failed.push(name+' '+JSON.stringify(detail).slice(0,500))};
 const shot=async name=>{if(process.env.OUT)fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG())};
 for(let k=0;k<300&&!await js("typeof settings!=='undefined'&&typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(50);
 await js("document.querySelector('.tour-skip')?.click();window.workspaceMode?.apply('ghost',{animate:false});0");await wait(400);
 const made=await js(`window.openghost.llm.models('custom','',{address:${JSON.stringify(at)}})`);
 await js(`(()=>{settings.customProviders=['custom'];settings.hand.custom={title:'Stand-in',names:[],context:0,address:${JSON.stringify(at)}};settings.catalog.custom=${JSON.stringify(made.models)};settings.model='custom:worker';settings.changed();settings.show('custom:worker');chat.setMode('full');
  window.seen=[];const frame=()=>{const places=[...document.querySelectorAll('.message-status:not(.is-leaving):not(.is-arriving)')];const told=places.filter(one=>one.querySelector('.message-deed-line'));
   const line=[...document.querySelectorAll('.message-status:not(.is-leaving) .message-deed-line:not(.is-gone)')].at(-1),sign=line?.querySelector('.message-deed-sign');if(sign&&!sign.id)sign.id='sign'+Math.random();
   const now={ghosts:places.filter(one=>getComputedStyle(one.querySelector('ghost-thinking')).visibility==='visible').length,drawn:places.filter(one=>one.classList.contains('is-told')&&one.querySelector('ghost-thinking').raf&&!one.querySelector('ghost-thinking').getAnimations().length).length,text:line?.querySelector('.message-deed-text').textContent||'',sign:sign?.id||'',left:sign?Math.round(sign.offsetLeft+line.offsetLeft+line.parentElement.offsetLeft):-1,flying:!!document.querySelector('.is-flying'),said:!!chat.active.turn?.text};
   const last=seen.at(-1),key=JSON.stringify(now);if(last?.key===key)last.until=performance.now();else seen.push({...now,key,t:performance.now(),until:performance.now()});requestAnimationFrame(frame)};requestAnimationFrame(frame);chat.send('Check three things');0})()`);
 let sent=false;for(let k=0;k<400;k++){const s=await js("({done:!chat.active.turn,third:document.querySelector('.message-status .message-deed')?.textContent.includes('third')})");if(s.third&&!sent){sent=true;await wait(900);await shot('third');await js("window.before=seen.length;chat.send('And one more thing');0")}if(s.done)break;await wait(40)}
 const seen=await js('seen.map(({key,...one})=>one)'),before=await js('window.before'),thinking=await js("I18n.t('chat.thinking')"),of=text=>seen.filter(one=>one.text===text),brief=seen.map(one=>[one.text,one.ghosts,one.sign.slice(-4),one.left,one.flying,Math.round(one.until-one.t)]);
 const first=of('Check the first thing'),second=of('Check the second thing'),third=of('Check the third thing'),told=seen.findIndex(one=>one.text);
 check('The ghost lands before the work is told',seen.some(one=>one.flying)&&seen.slice(0,told).some(one=>one.ghosts===1&&!one.text)&&told>0,brief);
 const after=seen.slice(told),still=after.filter(one=>one.ghosts);
 check('It goes as the first step comes',still.reduce((sum,one)=>sum+one.until-one.t,0)<700&&still.every(one=>one.text===after[0].text),brief);
 check('Unseen, it is not drawn either',!after.slice(2).some(one=>one.drawn),brief);
 check('The sign stands where the ghost stood',after.filter(one=>one.sign).every(one=>one.left===first.at(-1).left)&&first.at(-1).left<4,brief);
 check('A step of the same sort keeps the very same sign',first.length&&second.length&&first.at(-1).sign&&first.at(-1).sign===second.at(-1).sign,brief);
 check('No ghost after the words of the agent, but that it thinks',seen.some(one=>one.said&&one.text===thinking)&&!seen.some(one=>one.said&&one.ghosts),brief);
 check('Another sort has another sign',of(thinking).at(-1)?.sign!==third.at(-1)?.sign,brief);
 check('Under a message sent meanwhile stands the line, and no ghost',before>0&&seen.slice(before).some(one=>one.text==='Check the third thing')&&!seen.slice(before).some(one=>one.ghosts),brief.slice(before-1));
 const answered=await js("chat.active.messages.at(-1).content");check('The agent answered',/All is done/.test(answered),answered);
 await wait(1200);check('One line is left at most, and no mist',await js("[...document.querySelectorAll('.message-deed')].every(drum=>drum.children.length<2)&&!document.querySelector('.message-deed-mist')"));
 check('No error in the page',!report.errors.length,report.errors);finish();
});
