(() => {
'use strict';

// Speaking instead of typing: a press of the microphone, and what is said is seen as it is heard, on a scene of its own
// (voice-scene.js), and stands in the message field after. It is read on this computer (desktop/voice.js); nothing is
// recorded or kept. One field listens at a time.
//
// The cross and Escape throw the words away; the check and Enter keep them, to be changed like any others. A pause, by its
// button or the space bar, lets the microphone go until the talk goes on.
const bridge = window.openghost?.voice;
const RATE = 16000;
// Nothing at all from the microphone for so long, and the person is told; nobody speaking for so long, and it is let go.
const DEAF = 4000, FORGOTTEN = 60000;
// How long the last words are waited for.
const LAST = 15000;
const HEAR = { audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } };

const fields = new Set();
let state = null, now = null;
// The page's one place for sound, made ready as the pointer comes to a microphone and at rest between the takes: made only
// after the press, it lost the first word.
let place = null;
const sounds = () => place ||= (async () => {
 const context = new AudioContext({ sampleRate: RATE });
 await context.audioWorklet.addModule('voice-ear.js');
 await context.suspend();
 return context;
})().catch(error => { place = null; throw error; });

const Voice = {
 get state() { return state; },
 async read() { return this.take(await bridge?.state().catch(() => null)); },
 async set(changes) { return this.take(await bridge?.set(changes)); },
 take(next) {
  if (next) state = next;
  for (const field of fields) { field.button.hidden = !(state?.ready && state.on); field.button.nextElementSibling?.makeRoom?.(); }
  window.dispatchEvent(new CustomEvent('voice-state', { detail: state }));
  return state;
 },
};
bridge?.heard(data => now?.heard(data));

class VoiceInput {
 // `words`: names and terms the talk may hold, to be heard right.
 constructor({ composer, input, text, words = () => '' }) {
  Object.assign(this, { composer, input, text, words });
  if (!bridge) return;
  this.button = Object.assign(document.createElement('voice-button'), { className: 'composer-voice', hidden: true });
  composer.querySelector('.composer-send').before(this.button);
  this.scene = new VoiceScene({ composer, button: this.button, level: () => this.level(), onKeep: () => this.finish(), onDrop: () => this.cancel(), onHold: () => this.pause(), onSystem: () => bridge.system() });
  this.button.addEventListener('voice', () => this.start());
  this.button.addEventListener('pointerenter', () => { bridge.warm(); sounds().catch(() => {}); });
  // A mini chat goes, and its listeners with it.
  this.gone = new AbortController();
  const { signal } = this.gone;
  document.addEventListener('keydown', event => this.onKey(event), { capture: true, signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) this.finish(); }, { signal });
  text.onLeave = () => this.cancel();
  fields.add(this);
  Voice.take(null);
 }

 destroy() {
  if (!bridge) return;
  this.cancel();
  this.gone.abort();
  this.scene.destroy();
  fields.delete(this);
 }

 get on() { return now === this; }

 async start() {
  if (this.on) { this.finish(); return; }
  // Pressed again while it opens, or to put away the card that asks for the language: once is enough.
  if (this.opening || VoiceLanguage.left(this.button)) return;
  this.opening = true;
  try {
   // Another field that listens keeps what it has first.
   now?.finish();
   await now?.closed;
   const kept = await Voice.read();
   if (!kept?.ready || !kept.on) return;
   if (!kept.lang) {
    const lang = await VoiceLanguage.ask(this.button, kept);
    if (!lang) return;
    await Voice.set({ lang });
   }
   if (now || !this.composer.isConnected) return;
   now = this;
   this.closed = new Promise(done => { this.free = done; });
  } finally { this.opening = false; }
  const take = this.take = { id: 0, waiting: [], settled: [], open: [], seconds: 0, last: performance.now(), top: 0.02 };
  this.text.hear();
  this.input.readOnly = true;
  // While the agent works the chat is not covered: one speaks right in the field.
  this.scene.open(this.composer.querySelector('.composer-send').hasAttribute('working') ? this.text.around() : null);
  try {
   if (!await bridge.allowed()) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
   const [id] = await Promise.all([bridge.begin({ words: this.words(), own: I18n.lang }), this.listen(take)]);
   if (this.take !== take) { bridge.cancel(id); return; }
   if (!id) throw new Error('No speech model');
   take.id = id;
   for (const piece of take.waiting.splice(0)) bridge.sound(id, piece);
  } catch (error) {
   this.deafen(take);
   if (this.take === take) this.scene.say({ NotAllowedError: 'denied', NotFoundError: 'none' }[error?.name] || 'failed');
  }
 }

 // ---- The sound

 async listen(take) {
  const [stream, context] = await Promise.all([navigator.mediaDevices.getUserMedia(HEAR).then(found => take.stream = found), sounds()]);
  if (this.take !== take || take.over) { this.deafen(take); return; }
  // Paused again before the microphone was there.
  if (take.paused) { this.release(take); return; }
  // Pulled out, or taken by the system: what was said is kept.
  stream.getAudioTracks()[0]?.addEventListener('ended', () => { if (this.take === take && take.stream === stream) this.finish(); });
  await context.resume();
  take.context = context;
  const source = take.source = context.createMediaStreamSource(stream);
  take.ear = new AudioWorkletNode(context, 'ear', { numberOfOutputs: 0 });
  take.meter = new AnalyserNode(context, { fftSize: 512, smoothingTimeConstant: 0 });
  take.frame = new Float32Array(take.meter.fftSize);
  take.ear.port.onmessage = ({ data }) => this.piece(take, data);
  source.connect(take.ear);
  source.connect(take.meter);
  take.began = take.last = performance.now();
 }

 piece(take, sound) {
  if (!sound) { take.emptied?.(); return; }
  if (take.paused && !take.emptied) return;
  if (!sound.length) return;
  if (take.id) bridge.sound(take.id, sound); else take.waiting.push(sound);
  if (this.take !== take || take.over) return;
  take.seconds += sound.length / RATE;
  this.scene.clock.set(take.seconds);
  let peak = 0;
  for (const value of sound) peak = Math.max(peak, Math.abs(value));
  if (peak > 0.0005 && !take.sounds) { take.sounds = true; this.scene.say(''); }
  if (!take.sounds && performance.now() - take.began > DEAF) this.scene.say('mute');
  if (peak > take.top * 0.2 && peak > 0.01) take.last = performance.now();
  if (performance.now() - take.last > FORGOTTEN) this.finish();
 }

 // How loud it is now, 0 to 1, against the loudest of late: a quiet microphone moves the dust as well as a loud one.
 level() {
  const { take } = this;
  if (!take?.meter || take.over || take.paused) return 0;
  take.meter.getFloatTimeDomainData(take.frame);
  let sum = 0;
  for (const value of take.frame) sum += value * value;
  const loud = Math.sqrt(sum / take.frame.length);
  take.top = Math.max(take.top * 0.9992, loud, 0.02);
  return loud < 0.0022 ? 0 : Math.max(0, Math.min(1, (20 * Math.log10(loud / take.top) + 30) / 30)) ** 1.25;
 }

 // In a pause the microphone is let go, so the system's own sign of it goes out too. A little silence after the last
 // sound has the model settle what it has.
 async pause() {
  const { take } = this;
  if (!take?.id || take.over || take.turning) return;
  take.turning = true;
  const on = take.paused = !take.paused;
  this.scene.pause(on);
  if (on) {
   await this.empty(take);
   this.release(take);
   if (this.take === take && !take.over) for (let k = 0; k < 7; k++) bridge.sound(take.id, new Float32Array(2560));
  } else {
   try { await this.listen(take); } catch { if (this.take === take) this.scene.say('failed'); }
  }
  take.turning = false;
 }

 // What the ear still holds is taken too, or the last sound of the last word would be lost.
 async empty(take) {
  if (!take.ear) return;
  await Promise.race([new Promise(done => { take.emptied = done; take.ear.port.postMessage(0); }), new Promise(done => setTimeout(done, 200))]);
  take.emptied = null;
 }

 deafen(take) {
  take.over = true;
  this.release(take);
 }

 release(take) {
  for (const track of take.stream?.getTracks() || []) track.stop();
  take.source?.disconnect();
  if (take.context && (!now || now.take === take)) take.context.suspend().catch(() => {});
  take.stream = take.source = take.context = take.ear = take.meter = null;
 }

 // ---- The words

 heard({ kind, id, fresh, settled = [], open, words }) {
  const { take } = this;
  if (!take || id !== take.id) return;
  // The field was filled with something else meanwhile: another chat, a draft.
  if (!this.text.said) { this.cancel(); return; }
  if (kind === 'words') {
   if (fresh) take.settled = [];
   take.settled.push(...settled);
   if (open) take.open = open; else if (settled.length || fresh) take.open = [];
   this.show();
  } else if (kind === 'whole') { take.settled = words; take.open = []; this.show(); }
  else if (kind === 'end' || kind === 'taken') this.close(true);
  else if (kind === 'trouble') { if (take.settled.length || take.open.length) this.close(true); else { this.deafen(take); this.scene.say('failed'); } }
 }

 show() {
  const { settled, open } = this.take, last = open.length - 1;
  // The model ends whatever it has with a full stop; on a word still open it would only blink.
  // Where a sentence is cut short, by a pause or the end, it puts dots nobody said.
  for (const word of settled) if (/.(\.{3}|…)$/u.test(word[0])) word[0] = word[0].replace(/(\.{3}|…)$/u, '');
  const words = [...settled.map(([word, tight]) => [word, tight, 0]), ...open.map(([word, tight], k) => k < last ? [word, tight, 1] : [word.replace(/[.,!?…。，！？]+$/u, '') || word, tight, 2])];
  this.text.say(words);
  // In the field itself the words are in sight as they stand in it, and it grows with them.
  if (this.scene.inside && !(this.text.said?.cost > 8)) this.text.settle();
  this.scene.show(words);
  const { take } = this, learnt = take.learnt ||= new Set(), fresh = words.map(word => word[0]).filter(word => !learnt.has(word) && learnt.add(word));
  if (fresh.length) this.scene.dust.learn(fresh, take.type ||= this.text.type());
 }

 // ---- The end

 async finish() {
  const { take } = this;
  if (!this.on || !take) return;
  // Nothing is heard any more: the way of keeping is the way out.
  if (take.over) { if (!this.scene.el.classList.contains('is-reading')) this.cancel(); return; }
  if (!take.id || (!take.ear && !take.paused)) { this.cancel(); return; }
  take.over = true;
  this.scene.el.classList.add('is-reading');
  await this.empty(take);
  this.deafen(take);
  if (this.take !== take) return;
  bridge.end(take.id);
  setTimeout(() => { if (this.take === take) this.close(true); }, LAST);
 }

 cancel() {
  const { take } = this;
  if (!this.on || !take) return;
  this.deafen(take);
  if (take.id) bridge.cancel(take.id);
  this.close(false);
 }

 close(keep) {
  const { take } = this;
  if (!take) return;
  this.deafen(take);
  for (const word of take.open) take.settled.push(word);
  take.open = [];
  if (keep && this.text.said) this.show();
  this.take = null;
  now = null;
  const where = keep ? this.text.where() : null;
  this.text.heard(keep);
  this.input.readOnly = false;
  this.scene.close(keep, where);
  this.free?.();
  this.input.focus({ preventScroll: true });
 }

 onKey(event) {
  // The Enter that ended the talk is still down: it must not send the message too, nor Escape stop the agent.
  if (this.held === event.key && event.repeat) { event.preventDefault(); event.stopPropagation(); return; }
  this.held = '';
  const { target, key } = event;
  if (!this.on || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  // Keys meant for something else on the screen, the search or the settings, are left to it.
  if (target !== document.body && !this.scene.el.contains(target) && !this.composer.contains(target)) return;
  const button = target.closest?.('.voice-scene button');
  if (key === 'Escape') { this.held = key; this.cancel(); }
  else if (key === 'Enter' && !button) { if (!event.repeat) { this.held = key; this.finish(); } }
  else if (key === ' ' && !button) { if (!event.repeat) this.pause(); }
  else return;
  event.preventDefault();
  event.stopPropagation();
 }
}

window.Voice = Voice;
window.VoiceInput = VoiceInput;
if (bridge) {
 Voice.read().then(kept => { if (kept?.ready && kept.on) setTimeout(() => requestIdleCallback(() => VoiceDust.warm()), 2500); });
 window.addEventListener('focus', () => { if (!now) Voice.read(); });
}
})();
