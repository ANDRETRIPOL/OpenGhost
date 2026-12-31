// The ear of the voice input (voice-input.js), in the browser's sound thread: it hands over what the microphone hears in
// pieces of 160 ms, as the speech model takes them. Asked to stop, it gives what it still holds and then nothing.
class Ear extends AudioWorkletProcessor {
 constructor() {
  super();
  this.piece = new Float32Array(2560);
  this.full = 0;
  this.port.onmessage = () => { this.port.postMessage(this.piece.slice(0, this.full)); this.port.postMessage(null); this.full = 0; this.done = true; };
 }

 process([input]) {
  if (this.done) return false;
  for (const value of input[0] || []) {
   this.piece[this.full++] = value;
   if (this.full < this.piece.length) continue;
   this.port.postMessage(this.piece.slice());
   this.full = 0;
  }
  return true;
 }
}
registerProcessor('ear', Ear);
