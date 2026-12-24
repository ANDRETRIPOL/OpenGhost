'use strict';
// The real app in a disposable profile, with a real mouse and real typing: zones are drawn on a photo of the composer
// and written about in the column beside it (photo-annotator.js). Run: npm run test:annotator-ui
const {app,shell}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.OPENGHOST_ROOT||path.resolve(__dirname,'..'),output=fs.mkdtempSync(path.join(os.tmpdir(),'og-annotator-')),report={checks:[],failed:[]};let finished=false;
for(const flag of ['disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-renderer-backgrounding'])app.commandLine.appendSwitch(flag);
for(const name of ['profile','session'])fs.mkdirSync(path.join(output,name));
app.setPath('userData',path.join(output,'profile'));app.setPath('sessionData',path.join(output,'session'));shell.writeShortcutLink=()=>true;
function finish(error){if(finished)return;finished=true;console.log(JSON.stringify({output,checks:report.checks.length,failed:report.failed,error:error?String(error.stack||error).slice(0,600):null}));app.exit(error?1:0)}
process.on('uncaughtException',finish);process.on('unhandledRejection',finish);setTimeout(()=>finish(Error('Annotator check timeout')),60000);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let main=()=>null;const update=require(path.join(root,'desktop/update.js')),setup=update.setup;update.setup=host=>{main=host.window;return setup(host)};
require(path.join(root,'desktop/main.js'));
app.whenReady().then(async()=>{
 let win;for(let k=0;k<200;k++){win=main();if(win&&!win.webContents.isLoading())break;await wait(50)}
 win.setContentSize(1200,860);win.show();win.focus();const wc=win.webContents,js=code=>wc.executeJavaScript(code);
 for(let k=0;k<150&&!await js("typeof chat!=='undefined'&&!document.documentElement.classList.contains('is-splash')").catch(()=>false);k++)await wait(100);await js("window.workspaceMode?.apply('ghost',{animate:false});0");
 await wait(300);
 await wait(300);
 const check=(name,value,want=true)=>{report.checks.push(name);if(JSON.stringify(value)!==JSON.stringify(want))report.failed.push(name+' '+JSON.stringify(value))};
 const show=(marks=[],size=[1600,1000])=>js(`(async()=>{const c=document.createElement('canvas');[c.width,c.height]=${JSON.stringify(size)};const g=c.getContext('2d');g.fillStyle='#7a8794';g.fillRect(0,0,c.width,c.height);const url=c.toDataURL();
  for(let k=0;k<100&&document.querySelector('dialog.viewer');k++)await new Promise(r=>setTimeout(r,30));window.__saved=null;window.__v=PhotoViewer.open({items:[{url,name:'A screenshot with quite a long name of its own 2026-12-22.png',width:c.width,height:c.height}],index:0,annotate:{get:()=>({name:'A screenshot with quite a long name of its own 2026-12-22.png',sourceUrl:url,marks:${JSON.stringify(marks)}}),save:async(k,r)=>{window.__saved=r.marks.map(m=>m.note);const im=new Image();im.src=URL.createObjectURL(r.blob);await im.decode();window.__baked=[im.naturalWidth,im.naturalHeight,r.width,r.height,r.dataUrl.length>r.blob.size]}}});
  await new Promise(r=>setTimeout(r,450));__v.openAnnotator();await new Promise(r=>setTimeout(r,450))})()`);
 const gone=async()=>{for(let k=0;k<100&&await js("!!document.querySelector('dialog.viewer')");k++)await wait(30)};
 const hide=async()=>{await js('__v.closeAnnotator();__v.close();0');await gone();await wait(60)};
 const at=q=>js(`(()=>{const r=document.querySelector(${JSON.stringify(q)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
 const click=async q=>{const p=await at(q);wc.sendInputEvent({type:'mouseMove',...p});for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...p,button:'left',clickCount:1});await wait(160)};
 const draw=async(fx,fy)=>{const r=await js("(r=>({x:r.x,y:r.y,w:r.width,h:r.height}))(document.querySelector('.annotator-draw').getBoundingClientRect())"),cx=r.x+r.w*fx,cy=r.y+r.h*fy;
  for(let k=0;k<=24;k++){const a=k/24*Math.PI*2,p={x:Math.round(cx+Math.cos(a)*60),y:Math.round(cy+Math.sin(a)*40)};if(!k)wc.sendInputEvent({type:'mouseMove',...p});wc.sendInputEvent({type:k?'mouseMove':'mouseDown',...p,button:'left',clickCount:1,...(k?{modifiers:['leftButtonDown']}:{})});if(k===24)wc.sendInputEvent({type:'mouseUp',...p,button:'left',clickCount:1});await wait(17)}
  await wait(450)};
 const loop=k=>({points:Array.from({length:20},(_,i)=>({x:.1+(k%5)*.18+Math.cos(i/19*6.28)*.05,y:.12+Math.floor(k/5)*.22+Math.sin(i/19*6.28)*.05})),note:'Note '+(k+1)});
 // Everything of the column is inside it, whole, and the photo is inside its well.
 const tidy=()=>js(`(()=>{const q=s=>document.querySelector('.annotator '+s),b=e=>e.getBoundingClientRect(),inside=(a,o)=>a.left>=o.left-.6&&a.right<=o.right+.6&&a.top>=o.top-.6&&a.bottom<=o.bottom+.6,card=b(document.querySelector('.annotator')),bad=[];
  if(!inside(b(q('.annotator-img')),b(q('.annotator-stage'))))bad.push('photo');if(card.left<0||card.top<0||card.right>innerWidth||card.bottom>innerHeight)bad.push('card');
  for(const s of ['.annotator-tools','.annotator-side-title','.annotator-cancel','.annotator-done'])if(!inside(b(q(s)),b(q('.annotator-side'))))bad.push(s);
  for(const s of ['.annotator-cancel','.annotator-done','.annotator-side-title'])if(q(s).scrollWidth>q(s).clientWidth+1)bad.push('cut '+s);
  const stage=b(q('.annotator-stage')),side=b(q('.annotator-side'));if(stage.right>side.left+.6&&stage.bottom>side.top+.6)bad.push('over');
  if(!q('.annotator-empty').hidden&&!inside(b(q('.annotator-empty-text')),b(q('.annotator-empty'))))bad.push('empty text');
  for(const n of document.querySelectorAll('.annotator-note-input'))if(n.scrollHeight>n.clientHeight+1)bad.push('note cut');return bad})()`);

 await show();check('An empty studio is tidy',await tidy(),[]);check('nothing to undo or clear yet',await js("[...document.querySelectorAll('.annotator-tool')].map(b=>b.disabled)"),[true,true]);
 await draw(.3,.4);check('a zone drawn gets a note under the caret',await js("[document.querySelectorAll('.annotator-item').length,document.activeElement.className]"),[1,'annotator-note-input']);
 const low=await js("document.querySelector('.annotator-note-input').clientHeight");await wc.insertText('A long note about this very place of the photo, which certainly does not fit in one line of the column');await wait(200);
 check('the field grows with the note',await js("document.querySelector('.annotator-note-input').clientHeight")>=low*3);check('and shows it whole',await tidy(),[]);
 await draw(.7,.6);await wc.insertText('Second');await wait(150);check('a second zone, a second note',await js("[...document.querySelectorAll('.annotator-note-input')].map(n=>n.value.slice(0,6))"),['A long','Second']);
 await click('.annotator-item:nth-child(1) .annotator-item-num');check('a number goes to its note',await js("document.querySelector('.annotator-item').classList.contains('is-selected')&&document.activeElement===document.querySelector('.annotator-note-input')"));
 await click('.annotator-item:nth-child(2) .annotator-item-del');check('the cross takes its zone away',await js("[document.querySelectorAll('.annotator-item').length,document.querySelectorAll('.annotator-zone-badge').length]"),[1,1]);
 await click('.annotator-undo');check('undo gives it back with its note',await js("[...document.querySelectorAll('.annotator-note-input')].map(n=>n.value.slice(0,6))"),['A long','Second']);
 await click('.annotator-clear');check('clear takes them all, and the gesture is shown again',await js("[document.querySelectorAll('.annotator-item').length,document.querySelector('.annotator-empty').hidden,document.querySelector('.annotator-clear').disabled]"),[0,false,true]);
 await click('.annotator-undo');check('and that can be undone too',await js("document.querySelectorAll('.annotator-item').length"),2);
 const pressed=Date.now();await click('.annotator-done');for(let k=0;k<100&&!await js('!!window.__saved');k++)await wait(50);check('Done does not keep one waiting '+(Date.now()-pressed)+' ms',Date.now()-pressed<1800);check('done hands the notes over',await js('window.__saved?.map(n=>n.slice(0,6))||document.querySelector(".annotator-done")?.disabled'),['A long','Second']);await wait(600);check('the file is the photo with its zones, whole',await js('window.__baked'),[1600,1000,1600,1000,true]);
 check('and nothing of the studio is left',await js("!document.querySelector('.annotator')"));

 // Opened again, the notes written before are there whole: their fields used to stay one line high.
 const long={...loop(1),note:'A long note about this very place of the photo, which certainly does not fit in one line of the column'};
 await show([long,loop(3)]);check('Saved notes are shown whole when opened again',await tidy(),[]);check('no arrows of a scrollbar stand in a note',await js("[...document.querySelectorAll('.annotator-note-input')].every(n=>getComputedStyle(n).overflowY==='hidden')"));await hide();
 await show(Array.from({length:20},(_,k)=>loop(k)));check('Twenty notes scroll between a still head and foot',[await tidy(),await js("(l=>l.scrollHeight>l.clientHeight)(document.querySelector('.annotator-list'))")],[[],true]);
 await click('.annotator-zone-badge:last-child');await wait(200);check('the note of a zone far down comes into view',await js("((a,l)=>a.top>=l.top&&a.bottom<=l.bottom)(document.querySelector('.annotator-item:last-child').getBoundingClientRect(),document.querySelector('.annotator-list').getBoundingClientRect())"));await hide();
 for(const [w,h] of [[1500,900],[860,620],[640,640]]){win.setContentSize(w,h);await wait(350);for(const size of [[1600,700],[600,1500]]){await show([long],size);check(`tidy at ${w}x${h}, a photo of ${size}`,await tidy(),[]);await hide()}}
 win.setContentSize(1200,860);await wait(300);
 // The page takes another language only when loaded anew, so the words of each are put into the studio from its file.
 const words=file=>Object.fromEntries([...fs.readFileSync(path.join(root,file),'utf8').matchAll(/'annotate\.(\w+)': '([^']*)'/g)].map(m=>[m[1],m[2]]));
 for(const file of ['i18n.js','i18n-ru.js','i18n-uk.js','i18n-fr.js','i18n-it.js','i18n-pt.js','i18n-zh.js']){const t=words(file);for(const marks of [[],[long,loop(3)]]){await show(marks);
  await js(`(t=>{const q=s=>document.querySelector('.annotator '+s);q('.annotator-side-title').textContent=t.notesTitle;q('.annotator-empty-text').textContent=t.empty;q('.annotator-cancel').textContent=t.cancel;q('.annotator-done').textContent=t.done;for(const n of document.querySelectorAll('.annotator-note-input')){n.placeholder=t.notePlaceholder;n.value=''}})(${JSON.stringify(t)})`);
  check(`tidy with the words of ${file}`,await tidy(),[]);await hide()}}
 assert.deepEqual(report.failed,[]);
}).then(()=>finish(),finish);
