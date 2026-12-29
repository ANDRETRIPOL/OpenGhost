'use strict';
// The line of what the agent does, in the real app with a stand-in model and real commands of this computer: a step goes
// by the agent's own words with a sign of its sort; one that failed has its sign red and says how many have failed in this
// answer, stays to be seen, and the next takes its place. Run: npm run test:step-signs-ui
const {app,shell}=require('electron'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'og-step-signs-')),report={checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session','chats'])fs.mkdirSync(path.join(output,name),{recursive:true});
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));app.setPath('documents',path.join(output,'chats'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,errors:report.errors.slice(0,4),error:error?String(error.stack||error).slice(0,900):null},null,1));app.exit(error||report.failed.length?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Step signs check timeout')),70000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const SHELL=process.platform==='win32'?'run_powershell':process.platform==='darwin'?'run_zsh':'run_bash';
// What the model asks for, one a turn: two commands that fail, one that does not, then the answer.
const STEPS=[['exit 3','Check the first thing'],['exit 4','Check the second thing'],['sleep 4; echo fine','Check the third thing']];let turnAt=0;
const server=http.createServer((request,response)=>{let body='';request.on('data',part=>{body+=part});request.on('end',()=>{
 if(request.url.endsWith('/models')){response.end(JSON.stringify({data:[{id:'worker',context_length:400000}]}));return}
 const sent=JSON.parse(body||'{}');response.setHeader('Content-Type','text/event-stream');const end=(delta,finish)=>response.end('data: '+JSON.stringify({choices:[{delta,finish_reason:finish}],usage:{prompt_tokens:3000,completion_tokens:20,total_tokens:3020}})+'\n\ndata: [DONE]\n\n');
 const step=!sent.max_tokens&&sent.tools?.length?STEPS[turnAt++]:null;
 if(step)end({tool_calls:[{index:0,id:'call'+turnAt,type:'function',function:{name:SHELL,arguments:JSON.stringify({command:step[0],description:step[1]})}}]},'tool_calls');else end({content:'All is done.'},'stop')})});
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
  window.seen=[];window.watching=setInterval(()=>{const line=[...document.querySelectorAll('.message-deed-line:not(.is-gone)')].at(-1);if(!line)return;const now={text:line.querySelector('.message-deed-text').textContent,sign:!!line.querySelector('.message-deed-sign svg'),red:line.classList.contains('is-failed'),badge:line.querySelector('.message-deed-failed')?.textContent||'',colour:getComputedStyle(line.querySelector('.message-deed-sign')||line).color,words:getComputedStyle(line).color,t:performance.now()};const last=seen.at(-1);if(last&&last.text===now.text&&last.red===now.red){last.until=now.t;last.colour=now.colour}else seen.push({...now,until:now.t})},40);chat.send('Check three things');0})()`);
 let shown=false;for(let k=0;k<400;k++){const s=await js("({done:!chat.active.turn,red:!!document.querySelector('.message-deed-line.is-failed')})");if(s.red&&!shown){shown=true;await wait(700);await shot('failed')}if(s.done)break;await wait(60)}
 const seen=await js('seen'),error=await js("I18n.t('deed.failed')"),of=text=>seen.filter(one=>one.text===text);
 const first=of('Check the first thing'),second=of('Check the second thing'),third=of('Check the third thing');
 check('A command goes by the words the agent gave it, with its sign',first.length&&first.every(one=>one.sign),seen);
 check('Failed, it says so and which it is in this answer',first.at(-1)?.red&&first.at(-1).badge===error+'1'&&second.at(-1)?.red&&second.at(-1).badge===error+'2',seen);
 check('Its sign is red and its words are as they were',(()=>{const calm=first.find(one=>!one.red)||third[0],bad=second.at(-1);return bad.words===calm.words&&bad.colour!==calm.colour})(),seen);
 check('It stays long enough to be seen',[first,second].every(list=>{const red=list.find(one=>one.red);return red&&red.until-red.t>900}),seen.map(one=>[one.text,one.red,Math.round(one.until-one.t)]));
 check('One that goes well comes after them and has no mark',third.length&&!third.some(one=>one.red),seen);
 const answered=await js("chat.active.messages.at(-1).content");check('The agent was told as ever, and answered',/All is done/.test(answered)&&await js("chat.active.messages.flatMap(entry=>entry.steps||[]).filter(step=>step.role==='tool'&&/^Exit code [34]/.test(step.content)).length")===2,answered);
 const judge=await js("['Exit code 0\\nok','Exit code 1\\nno','Exit code unknown (stopped by the user)\\n','Exit code unknown (stopped after the 120 s timeout)\\n','Error: no such file',\"Error: the user's rule “x” blocked this step.\",'The user declined this action.','Edited a.js'].map(AgentLine.failed)");
 check('What the user stopped, forbade or did not allow is no error',JSON.stringify(judge)==='[false,true,false,true,true,false,false,false]',judge);
 check('No error in the page',!report.errors.length,report.errors);finish();
});
