'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {ROOT}=require('../desktop/tinyasr-engine');
const GH='https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b';
const HF='https://huggingface.co/TelegramMessenger/TinyASR/resolve/7a22af6ecb5b28aab96afb92be6b528b079a4d7d/models';
const files=[
 ['tinylid.bin.gz',HF+'/tinylid.bin.gz','40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876',3877996],
 ['tinyasr.wasm',GH+'/web/tinyasr.wasm','feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',885977],
 ['en-ru-uk.tzf.gz',HF+'/en-ru-uk.tzf.gz','5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53',33400935],
 ['silero_vad.onnx.gz',HF+'/silero_vad.onnx.gz','4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',1936861],
 ['tinypar.tpar.gz',HF+'/tinypar.tpar.gz','cc84c450dd4e4fd84932e09f1e4154cced22ce2026a2e949d26ceeca072a4d50',714826],
];
const valid=(buf,hash,size)=>buf.length===size&&crypto.createHash('sha256').update(buf).digest('hex')===hash;
(async()=>{
 await fs.mkdir(ROOT,{recursive:true});
 for(const [name,url,hash,size] of files){
  const dest=path.join(ROOT,name),existing=await fs.readFile(dest).catch(()=>null);
  if(existing&&valid(existing,hash,size)){console.log(name+': verified');continue;}
  const r=await fetch(url,{signal:AbortSignal.timeout(180000)});
  if(!r.ok||!r.body)throw Error('Download failed: '+name);
  const parts=[];let total=0;
  for await(const chunk of r.body){total+=chunk.length;if(total>size)throw Error('Oversized file: '+name);parts.push(chunk);}
  const data=Buffer.concat(parts,total);
  if(!valid(data,hash,size))throw Error('Hash mismatch: '+name);
  await fs.writeFile(dest+'.part',data);await fs.rename(dest+'.part',dest);console.log(name+': downloaded and verified');
 }
 console.log('TinyASR ready. Restart OpenGhost.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});