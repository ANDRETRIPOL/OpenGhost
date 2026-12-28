class DictationCapture extends AudioWorkletProcessor {
 constructor(){
  super();this.out=new Float32Array(3200);this.used=0;this.sum=0;this.weight=0;this.ratio=sampleRate/16000;
  this.port.onmessage=e=>{if(e.data==='flush'){this.flush();this.port.postMessage({done:true});}};
 }
 emit(v){this.out[this.used++]=Math.max(-1,Math.min(1,v));if(this.used===this.out.length)this.flush();}
 flush(){if(!this.used)return;const data=this.out.slice(0,this.used);this.used=0;this.port.postMessage({pcm:data},[data.buffer]);}
 process(inputs){
  const channel=inputs[0]?.[0];if(!channel)return true;
  if(this.ratio===1){for(const v of channel)this.emit(v);return true;}
  for(const v of channel){let left=1;while(left>1e-8){const n=Math.min(left,this.ratio-this.weight);this.sum+=v*n;this.weight+=n;left-=n;if(this.weight>=this.ratio-1e-8){this.emit(this.sum/this.ratio);this.sum=0;this.weight=0;}}}
  return true;
 }
}
registerProcessor('openghost-dictation',DictationCapture);