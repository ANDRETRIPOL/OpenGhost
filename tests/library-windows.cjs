'use strict';
// Two windows of the app over one list of chats: whatever is changed in each at the same moment is kept in both, the
// newest record of a chat wins, a move is never taken back and neither is a password. Run: node tests/library-windows.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'..','library.js'),'utf8');let count=0;const check=(name,value,want=true)=>{assert.deepEqual(value,want,name);count++;console.log('ok  '+name)};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// The store as the main process keeps it: writes land a little later, and the other window is told.
function shared(){const disk=new Map(),windows=[];return {disk,open(){const own={heard:null,read:async key=>{await wait(2);return disk.has(key)?JSON.parse(disk.get(key)):null},write:async(key,value)=>{const text=JSON.stringify(value);await wait(3);disk.set(key,text);for(const other of windows)if(other!==own)setTimeout(()=>other.heard?.(key),1)},remove:async key=>{disk.delete(key)},onChange(call){own.heard=call}};windows.push(own);return own}}}
function windowOf(store){const c={window:{openghost:{chatsFolder:async()=>'C:\\Chats',releaseFolder:async()=>{}}},console,setTimeout,clearTimeout,setInterval,clearInterval,Date,Math,JSON,Map,Set,Promise,crypto:require('node:crypto').webcrypto,ChatLock:{}};c.globalThis=c;vm.createContext(c);vm.runInContext(source+';globalThis.Library=window.Library||Library',c);return new c.Library(store.open(),()=>{})}
(async()=>{
 const store=shared(),a=windowOf(store);await a.ready;a.folder({path:'C:\\one'});a.folder({path:'C:\\two'});const made=a.create({folder:{path:'C:\\one'},text:'First',attachments:[]});await wait(320);
 const b=windowOf(store);await b.ready;check('Both windows know the chat',b.chat(made.id)?.title,'First');
 let bad=[];for(let k=0;k<12;k++){const gap=(k*37)%260,title='Name '+k,place=k%2?'C:\\one':'C:\\two';
  if(k%3){a.move(made.id,{path:place});await wait(gap);b.update(made.id,{title})}else{b.update(made.id,{title});await wait(gap);a.move(made.id,{path:place})}
  await wait(900);const got=[a,b].map(one=>[one.chat(made.id).title,one.chat(made.id).folder]),want=[title,place];if(got.some(one=>one[0]!==want[0]||one[1]!==want[1]))bad.push([k,gap,got])}
 check('A name given in one and a move made in the other, at any distance: both are kept in both',bad,[]);
 a.update(made.id,{pinned:true});b.update(made.id,{title:'Later'});await wait(900);check('Of two changes the later record is in both windows',[a.chat(made.id).title,b.chat(made.id).title],['Later','Later']);
 // A password: the other window still has the open record, and writes.
 const chat=a.chat(made.id);b.update(made.id,{model:'m'});await wait(5);chat.lock={version:1,title:'sealed'};chat.title='';chat.touched=Date.now();await a.persist();b.save();await wait(900);
 check('A password put on is not taken off by the other window',[!!a.chat(made.id).lock,!!b.chat(made.id).lock,b.chat(made.id).title,JSON.parse(store.disk.get([...store.disk.keys()].find(key=>/index/.test(key)))).chats[0].title],[true,true,'','']);
 const before=JSON.stringify([...store.disk]);await wait(900);check('Then they rest: neither goes on writing',JSON.stringify([...store.disk])===before);
 console.log(`library-windows: ${count} checks passed`);process.exit(0);
})().catch(error=>{console.error(error);process.exit(1)});
