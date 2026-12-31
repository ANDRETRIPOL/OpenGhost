'use strict';

// The process speech is read in (desktop/voice.js starts it and lets it go). It answers in the order it is asked, with
// one liberty: sound that came while it was at work is read as one piece, so it catches up by itself on a busy computer.
const { Engine } = require('./voice-engine');
const port = process.parentPort, say = (kind, data) => port.postMessage({ kind, ...data });
let engine = null, line = [], working = false;

async function answer(job) {
 if (job.do === 'start') {
  engine = new Engine({ dir: job.dir, wasm: job.wasm, threads: job.threads, tell: say });
  await engine.start();
  if (job.lang) engine.load(job.lang);
  say('up', {});
 } else if (job.do === 'begin') engine.begin(job.take);
 else if (job.do === 'sound') {
  const pieces = [job.sound];
  while (line[0]?.do === 'sound' && line[0].id === job.id) pieces.push(line.shift().sound);
  const whole = pieces.length > 1 ? new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0)) : pieces[0];
  if (pieces.length > 1) pieces.reduce((at, piece) => { whole.set(piece, at); return at + piece.length; }, 0);
  engine.push(job.id, whole);
 } else if (job.do === 'end') engine.end(job.id);
 else if (job.do === 'cancel') engine.cancel();
}

async function work() {
 if (working) return;
 working = true;
 while (line.length) {
  const job = line.shift();
  // A take thrown away is not read to its end.
  if (job.id && line.some(next => next.do === 'cancel' && next.id === job.id)) continue;
  try { await answer(job); } catch (error) { say('trouble', { id: job.id || job.take?.id || 0, text: String(error?.message || error) }); }
  // What has come meanwhile joins the line.
  await new Promise(resolve => setImmediate(resolve));
 }
 working = false;
}

port.on('message', ({ data }) => { line.push(data); setImmediate(work); });
