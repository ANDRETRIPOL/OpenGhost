'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Worker}=require('node:worker_threads');
const {engine,ready,validate,wordsToText,MAX_SAMPLES,ROOT,languageDetector,installedLanguages}=require('../desktop/tinyasr-engine');
assert.equal(wordsToText([{text:'Hello'},{text:','},{text:'world'},{text:'!'}]),'Hello, world!');
assert.equal(wordsToText([{text:'One'},{text:'\n\n'},{text:'Two'}]),'One\n\nTwo');
assert.throws(()=>validate([0],'ru'),/invalid_audio/);
assert.throws(()=>validate(new Float32Array(2),'not-a-language'),/invalid_language/);
assert.throws(()=>validate(Float32Array.from([NaN]),'ru'),/invalid_audio/);
assert.throws(()=>validate(new Float32Array(MAX_SAMPLES+1),'ru'),/invalid_audio/);
assert(ready(), 'Local pinned assets are installed');
function pcm16(file){
 const raw=fs.readFileSync(file);
 let format=null,pcm=null;
 for(let off=12;off+8<=raw.length;){
  const tag=raw.toString('ascii',off,off+4),n=raw.readUInt32LE(off+4),start=off+8;
  if(tag==='fmt ')format=[raw.readUInt16LE(start),raw.readUInt16LE(start+2),raw.readUInt32LE(start+4),raw.readUInt16LE(start+14)];
  if(tag==='data'){pcm=new Float32Array(n/2);for(let i=0;i<pcm.length;i++)pcm[i]=raw.readInt16LE(start+i*2)/32768;}
  off=start+n+(n%2);
 }
 assert.deepEqual(format,[1,1,16000,16]);return pcm;
}
(async()=>{
 const e=engine();assert.equal(e.transcribe(new Float32Array(32000),'ru'),'');
 assert.equal(e.transcribe(new Float32Array(32000),'uk'),'');
 console.log('TinyASR: Russian and Ukrainian sessions accept silence.');
 const lid=languageDetector(),candidates=installedLanguages();
 assert.equal(lid.detect(new Float32Array(48000),candidates),null);
 const autoSample=path.join(ROOT,'test-language-en.wav');
 if(fs.existsSync(autoSample)){
  const sample=pcm16(autoSample);
  assert.equal(lid.detect(sample,candidates).lang,'en');
  const w=new Worker(path.join(__dirname,'../desktop/tinyasr-engine.js'));let id=0;
  const ask=(op,pcm)=>new Promise((resolve,reject)=>{
   function error(err){w.off('message',message);reject(err);}
   function message(r){w.off('error',error);r.ok?resolve(r.text):reject(Error(r.error));}
   w.once('error',error);w.once('message',message);w.postMessage({id:++id,op,lang:'auto',pcm});
  });
  try{
   await ask('start');let partial='';
   for(let i=0;i<sample.length;i+=3200){const text=await ask('push',sample.slice(i,i+3200));if(text&&!partial)partial=text;}
   assert(partial,'auto mode must stream a partial before stopping');
   assert.match(await ask('finish'),/desktop application/i);
   assert.match(await ask('batch',sample),/desktop application/i);
   await ask('start');for(let i=0;i<20;i++)await ask('push',new Float32Array(3200));
   assert.equal(await ask('finish'),'');
   console.log('TinyLID: auto language, live partial, final, batch and silence passed.');
  }finally{await w.terminate();}
 }
 if(!fs.existsSync(path.join(ROOT,'test-mic.wav'))){console.log('No optional local spoken fixture; silence tests passed.');return;}
 const worker=new Worker(path.join(__dirname,'../desktop/tinyasr-engine.js'),{workerData:{dir:ROOT}});
 try{
  const pcm=pcm16(path.join(ROOT,'test-mic.wav')), start=Date.now();
  const result=await new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',resolve);worker.postMessage({id:1,pcm,lang:'en'},[pcm.buffer]);});
  assert.equal(result.ok,true,JSON.stringify(result));console.log('Recognized:',result.text,'; time:',Date.now()-start,'ms');
  assert.match(result.text,/local voice test/i);assert.match(result.text,/microphone/i);
  const local=e.stream('en'),sample=pcm16(path.join(ROOT,'test-mic.wav'));
  let hadPartial=false;
  for(let offset=0;offset<sample.length;offset+=3200){
   const text=local.push(sample.subarray(offset,offset+3200));
   if(text&&!hadPartial){hadPartial=true;console.log('Live partial before stop:',text);}
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  const final=local.finish();console.log('Live final:',final);
  assert(hadPartial,'Live text must arrive before stopping');
  assert.match(final,/local voice test/i);
 }finally{await worker.terminate();}
 console.log('TinyASR offline tests passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});