'use strict';
// The real app in a disposable profile, with real presses and keys: the calendar in small (calendar-peek.js) comes out
// beside the sidebar with the chat left in its place, does by hand all it shows, goes to the big calendar and back, and
// leaves nothing on the chat behind it. Run: npm run test:calendar-peek-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=fs.mkdtempSync(path.join(os.tmpdir(),'og-calendar-peek-')),report={output,checks:[],failed:[],errors:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name));
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,600):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Calendar check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);const js=code=>win.webContents.executeJavaScript(code);
 const w=win;win.show();win.focus();
 // A new profile is met by the welcome tour, after the opening: put away sooner, it stays.
 for(let k=0;k<150&&!await js("!document.documentElement.classList.contains('is-splash')&&!!document.querySelector('.tour')").catch(()=>false);k++)await wait(100);
 await wait(300);
 for(let k=0;k<80&&await js("!!document.querySelector('.tour')");k++){await js("document.querySelector('.tour-skip')?.click()");await wait(100)}
 await wait(400);const wc=win.webContents,check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 await js(`(async()=>{const S=CalendarStore,C=CalendarCore,t=CalendarUI.todayWall(),d=n=>C.dayKey(C.addDays(t,n)),add=x=>S.add(x,{undoable:false});await S.ready;await add({kind:'task',title:'Проверить статистику',date:d(0),time:'09:00'});await add({kind:'task',title:'Дописать',date:d(-2)});await add({kind:'task',title:'Купить подарок'});await add({kind:'task',title:'Оплатить домен',date:d(0)});await add({kind:'event',title:'Годовщина',date:d(3),time:'16:00',dur:60});await add({kind:'event',title:'Стоматолог',date:d(9),time:'11:30',dur:45})})()`);await wait(500);
 const due=()=>js("[document.querySelector('.chats-folder.is-calendar').classList.contains('is-due'),/\\d/.test(document.querySelector('.chats-folder.is-calendar').textContent)]");check('The sign is red while today has an entry, and there is no number',await due(),[true,false]);
 const today=await js("(async()=>{const t=CalendarCore.dayKey(CalendarUI.todayWall()),o=CalendarStore.items.filter(i=>i.date===t);for(const i of o)await CalendarStore.done(i,null,true,{undoable:false});return o.map(i=>i.id)})()");await wait(300);check('And is not once all of today is done',await due(),[false,false]);await js(`(async()=>{for(const id of ${JSON.stringify(today)})await CalendarStore.done(CalendarStore.item(id),null,false,{undoable:false})})()`);await wait(200);
 const at=q=>js(`(()=>{const e=typeof (${q})==='string'?document.querySelector(${q}):(${q});if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
 const click=async(q,n=1)=>{const p=await at(q);if(!p)throw Error('no '+q);wc.sendInputEvent({type:'mouseMove',...p});for(let k=1;k<=n;k++)for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...p,button:'left',clickCount:k});await wait(160)};
 const key=async(keyCode)=>{wc.sendInputEvent({type:'keyDown',keyCode});if(keyCode.length===1)wc.sendInputEvent({type:'char',keyCode});wc.sendInputEvent({type:'keyUp',keyCode});await wait(150)};
 const row="'.chats-folder.is-calendar .chats-folder-head'",open=()=>js('calendarPeek.opened'),day=n=>`[...document.querySelectorAll('.calp-day:not(.is-out)')].find(e=>e.textContent==='${n}')`;
 await click(row);await wait(600);check('opens by a press on the row',await open());check('the chat stays',await js("!document.querySelector('.main').classList.contains('is-calendar')"));check('the row is marked, the chat row stays active',await js("[document.querySelector('.chats-folder.is-calendar').classList.contains('is-open'),!!document.querySelector('.chat-row.is-active')&&!chatList.calendarOpen]"),[true,true]);
 await click(row);for(let k=0;k<30&&!await js('calendarPeek.root.hidden');k++)await wait(50);check('and goes by another',await js('[calendarPeek.opened,calendarPeek.root.hidden]'),[false,true]);await click(row);await wait(600);
 const before=await js('CalendarStore.items.filter(i=>i.done).length');await click("'.calp-row:not(.is-done) .cal-ring'");await wait(1100);check('a ring ticks a task off',await js('CalendarStore.items.filter(i=>i.done).length'),before+1);check('no card opened by the ring',await js('!!calendarPeek.hand.pop'),false);
 wc.sendInputEvent({type:'keyDown',keyCode:'Z',modifiers:['control']});await wait(500);check('Ctrl+Z takes it back',await js('CalendarStore.items.filter(i=>i.done).length'),before);
 await click("'.calp-row .calp-name'");await wait(500);check('a task opens its card',await js("[!!document.querySelector('.cal-card-pop'),calendarPeek.opened]"),[true,true]);
 await key('Escape');await wait(300);check('Escape closes the card first',await js('[!!calendarPeek.hand.pop,calendarPeek.opened]'),[false,true]);
 await click(day(27));await wait(500);check('a day is shown',await js("[calendarPeek.anchor.d,document.querySelector('.calp-day.is-on').textContent]"),[27,'27']);
 await click(day(28),2);await wait(500);check('twice on a day writes on it',await js("[!!document.querySelector('.cal-quick'),calendarPeek.anchor.d]"),[true,28]);for(const c of 'Test')await key(c);await key('Return');await wait(700);check('the entry is on that day',await js("(()=>{const i=CalendarStore.items.find(i=>i.title.toLowerCase()==='test');return i&&i.date.slice(-2)})()"),'28');check('and in the list',await js("[...document.querySelectorAll('.calp-name')].some(e=>/test/i.test(e.textContent))"));
 await js("CalendarStore.remove(CalendarStore.items.find(i=>i.title.toLowerCase()==='test').id,{undoable:false})");await wait(300);
 const m=await js('calendarPeek.month.m'),g=await at("'.calp-grid'");wc.sendInputEvent({type:'mouseWheel',...g,deltaX:0,deltaY:-120,canScroll:true});await wait(500);check('the wheel turns the month',await js('calendarPeek.month.m'),m%12+1);
 await key('Home');await wait(300);check('Home is today',await js('calendarPeek.month.m'),m);
 await key('Right');check('an arrow goes a day on',await js("calendarPeek.anchor.d-CalendarUI.todayWall().d"),1);await key('Home');
 await click("[...document.querySelectorAll('.calp-tool')].at(-1)");await wait(900);check('the big one opens',await js('[calendarPeek.opened,calendarPage.opened,calendarPeek.hand.page===calendarPage]'),[false,true,true]);
 await click('calendarPage.shrinkButton');await wait(900);check('and goes back into the small',await js('[calendarPeek.opened,calendarPage.opened,calendarPeek.hand.page===calendarPeek]'),[true,false,true]);
 const p={x:1100,y:700};for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...p,button:'left',clickCount:1});await wait(400);check('a press outside puts it away',await open(),false);
 const id=await js("CalendarStore.items.find(i=>i.title==='Стоматолог').id");await js(`calendarPeek.hand.opener.open({at:{id:'${id}',key:''}})`);await wait(1200);check('an entry asked for from outside is shown with its card',await js("[calendarPeek.opened,document.querySelector('.cal-card-title')?.value]"),[true,'Стоматолог']);await js('calendarPeek.close()');await wait(300);
 await js("chat.newChat&&calendarPeek.open()");await wait(500);await js('chat.newChat()');await wait(300);check('a new chat puts it away',await open(),false);
 w.setContentSize(620,540);await wait(700);await js('calendarPeek.open()');await wait(700);check('a small window holds it whole',await js("(r=>r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight)(calendarPeek.root.getBoundingClientRect())"));await js('calendarPeek.close()');
 await wait(600);
 check('Nothing of the card is left on the chat',await js("[...document.querySelectorAll('.main > *')].filter(e=>e.classList.contains('is-under-calendar')||/--hole/.test(e.getAttribute('style')||'')).length"),0);
 assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
