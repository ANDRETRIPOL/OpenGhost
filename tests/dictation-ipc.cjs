'use strict';
// Exercise the packaged-app path without a packaged binary or a network request.
// Run with TINYASR_TEST_ASSETS pointing to a verified local asset directory.
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{pathToFileURL}=require('node:url');
const {register}=require('../desktop/dictation'),{ready,languageDetector,installedLanguages}=require('../desktop/tinyasr-engine');
const assets=process.env.TINYASR_TEST_ASSETS||path.join(__dirname,'..','vendor','tinyasr');
(async()=>{
 if(!await fs.stat(path.join(assets,'tinyasr.wasm')).catch(()=>null)){console.log('Optional IPC integration: run npm run setup:dictation or supply TINYASR_TEST_ASSETS');return;}
 const data=await fs.mkdtemp(path.join(os.tmpdir(),'openghost-dictation-test-')),models=path.join(data,'dictation-models');
 const root=path.join(data,'clean-app'),url=pathToFileURL(path.join(root,'index.html')).href;
 const app=new EventEmitter();app.whenReady=()=>Promise.resolve();app.getPath=()=>data;
 const handlers=new Map(),session={setPermissionCheckHandler(fn){this.check=fn;},setPermissionRequestHandler(fn){this.request=fn;}};
 const sender=new EventEmitter();Object.assign(sender,{id:1,mainFrame:{url},getURL:()=>url,send(){},isDestroyed:()=>false});
 const request={sender,senderFrame:sender.mainFrame},notTrusted={sender,senderFrame:{url:'https://example.invalid'}};
 let requests=0;
 const net={fetch:async address=>{requests++;const u=new URL(address);assert(['raw.githubusercontent.com','huggingface.co'].includes(u.hostname));const buf=await fs.readFile(path.join(assets,path.basename(u.pathname)));return {ok:true,body:[buf]};}};
 register({fromApp:()=>true,electron:{ipcMain:{handle:(key,fn)=>handlers.set(key,fn)},app,session:{defaultSession:session},net},root});
 const call=(key,...args)=>handlers.get('dictation:'+key)(request,...args);
 try{
  await app.whenReady();
  assert.equal((await handlers.get('dictation:setup')(notTrusted)).ok,false);
  assert.equal(session.check(sender,'media',url,{mediaType:'audio',isMainFrame:true}),false);
  assert.equal((await call('setup')).ok,true);
  assert(ready(path.join(data,'absent'),'auto',models),'runtime user-data files are sufficient');
  assert.equal(languageDetector(path.join(data,'absent'),models).detect(new Float32Array(48000),installedLanguages(path.join(data,'absent'),models)),null);
  assert.equal((await call('download','../../bad')).ok,false);
  const old=requests;assert.equal((await call('setup')).ok,true);assert.equal(requests,old);
  assert.equal(await call('arm','en'),true);
  assert.equal(session.check(sender,'media',url,{mediaType:'audio',isMainFrame:true}),true);
  assert.equal(session.check(sender,'media',url,{mediaType:'video',isMainFrame:true}),false);
  assert.equal(session.check(sender,'media',url,{mediaType:'audio',isMainFrame:false}),false);
  assert.equal((await call('stream-start','auto')).ok,true);
  assert.equal((await call('stream-push',new Float32Array(3200))).ok,true);
  assert.deepEqual(await call('stream-finish'),{ok:true,text:''});
  await call('disarm');assert.equal(session.check(sender,'media',url,{mediaType:'audio',isMainFrame:true}),false);
  assert.equal((await call('recognize',new Float32Array(48000),'ru')).ok,true);
  console.log('Dictation IPC: opted-in setup, user-data runtime, pin verification, media permissions, auto stream and fixed language passed.');
 }finally{app.emit('before-quit');await fs.rm(data,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});