'use strict';

// Speech into text on this computer alone: TinyASR by Telegram (Apache 2.0), a WebAssembly file and packs of languages
// that come with the app. It runs in a process of its own (desktop/voice.js starts it and lets it go).
//
// A take is one press of the microphone. Its sound comes in pieces, and after each piece the words are told: those that
// are settled, and the open ones, which the next piece may still change. One recognition speaks one language. When it is
// to be found out, the take starts in the likeliest one, and once enough was said another small model listens to what
// language it is; if it is another, what was heard so far is read again in that one, faster than it was said.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { Worker } = require('node:worker_threads');

const RATE = 16000;
// Each pack is a model; a language that stands in two is read by the first.
const PACKS = [
 { file: 'en-ru-uk.tzf.gz', langs: ['en', 'ru', 'uk'] },
 { file: 'fr-de.tzf.gz', langs: ['fr', 'de'] },
 { file: 'en-es-it-pt.tzf.gz', langs: ['es', 'it', 'pt'] },
 { file: 'zh.tzf.gz', langs: ['zh'] },
];
const LANGS = PACKS.flatMap(pack => pack.langs);
// After so many seconds of speech, pauses not counted, the language is listened for, and believed when it is that sure:
// the authors' own measure (web/index.html). A later look hears more and may put an earlier one right.
const LOOKS = [[1, 0.85], [2, 0.75], [5, 0.6], [10, 0.6]];
const LEAST = 0.5, LAST = 0.6, GUESS = 0.4;
// How much likelier the languages of this person are than any other: the one they named, then those they come next to.
const LIKELY = [6, 3, 2];
// How often the speech in a take is measured for the next look.
const LOOK_STEP = 0.48 * RATE;
const STACK = 1 << 20;

class Engine {
 constructor({ dir, wasm, threads = 2, tell }) {
  Object.assign(this, { dir, wasm, tell, threads: Math.max(1, threads), helpers: [], asr: 0, pack: null, lid: 0, session: 0, take: null });
 }

 // ---- The memory both sides share

 get bytes() { return new Uint8Array(this.memory.buffer); }
 read(at) {
  if (!at) return '';
  const all = this.bytes, end = all.indexOf(0, at);
  return Buffer.from(all.slice(at, end)).toString('utf8');
 }
 with(data, use) {
  const at = this.x.tinyasr_alloc(data.byteLength);
  this.bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at);
  try { return use(at, data.byteLength); } finally { this.x.tinyasr_dealloc(at, data.byteLength); }
 }
 word(text, use) { return this.with(Buffer.from(`${text}\0`), use); }
 room(size, use) {
  const at = this.x.tinyasr_alloc(size);
  this.bytes[at] = 0;
  try { return use(at, size); } finally { this.x.tinyasr_dealloc(at, size); }
 }
 // The library says why it refused in a buffer it is given.
 made(call) {
  return this.room(512, (at, size) => {
   const it = call(at, size);
   if (!it) throw new Error(this.read(at) || 'The speech model refused');
   return it;
  });
 }

 // ---- Start: the program, its threads, and the packs as they are needed

 async start() {
  this.memory = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true });
  this.desk = new Int32Array(new SharedArrayBuffer(64));
  const module = await WebAssembly.compile(fs.readFileSync(this.wasm));
  this.x = new WebAssembly.Instance(module, { env: { memory: this.memory, now: () => performance.now() / 1000, parallel_for: (count, task, context) => this.share(count, task, context) } }).exports;
  await Promise.all(Array.from({ length: this.threads - 1 }, () => new Promise((up, fail) => {
   const helper = new Worker(path.join(__dirname, 'voice-thread.js'), { workerData: { module, memory: this.memory, desk: this.desk, top: this.x.tinyasr_alloc(STACK) + STACK, tls: this.x.tinyasr_alloc(this.x.__tls_size.value) } });
   helper.once('message', () => { helper.unref(); up(); });
   helper.once('error', fail);
   this.helpers.push(helper);
  })));
 }

 // A step cut in pieces: this thread and its helpers take them one by one until none is left.
 share(count, task, context) {
  const { desk } = this, others = this.helpers.length;
  desk[1] = count; desk[4] = task; desk[5] = context;
  Atomics.store(desk, 2, 0);
  Atomics.store(desk, 3, 0);
  Atomics.add(desk, 0, 1);
  Atomics.notify(desk, 0);
  for (let i; (i = Atomics.add(desk, 2, 1)) < count;) this.x.tinyasr_web_task(task, context, i);
  for (let k = 0, done; (done = Atomics.load(desk, 3)) < others; k++) if (k > 2000) Atomics.wait(desk, 3, done, 1);
 }

 file(name) { return zlib.gunzipSync(fs.readFileSync(path.join(this.dir, name))); }

 load(lang) {
  const pack = PACKS.find(one => one.langs.includes(lang));
  if (!pack) throw new Error(`No speech model for ${lang}`);
  if (this.pack === pack) return;
  this.drop();
  if (this.asr) this.x.tinyasr_free(this.asr);
  this.asr = 0;
  this.pack = null;
  const vad = this.vad ||= this.file('silero_vad.onnx.gz');
  this.asr = this.with(this.file(pack.file), (a, an) => this.with(vad, (v, vn) => this.made((e, en) => this.x.tinyasr_load(a, an, v, vn, e, en))));
  if (this.helpers.length) this.x.tinyasr_set_parallel_for(this.asr, this.x.tinyasr_web_parallel_for(), 0, this.threads);
  // Long speech is set in paragraphs by it.
  this.with(this.para ||= this.file('tinypar.tpar.gz'), (p, pn) => this.made((e, en) => this.x.tinyasr_set_para(this.asr, p, pn, e, en)));
  this.pack = pack;
 }

 // The model that tells languages apart, read only when it is asked for.
 listener() {
  if (this.lid) return;
  this.lid = this.with(this.file('tinylid.bin.gz'), (p, n) => this.x.tinylid_load(p, n));
  if (!this.lid) throw new Error('The language model is broken');
  this.with(this.vad ||= this.file('silero_vad.onnx.gz'), (p, n) => this.x.tinylid_set_vad(this.lid, p, n));
  if (this.helpers.length) this.x.tinylid_set_parallel_for(this.lid, this.x.tinyasr_web_parallel_for(), 0, this.threads);
  this.known = Array.from({ length: this.x.tinylid_num_languages(this.lid) }, (_, i) => this.read(this.x.tinylid_language(this.lid, i)));
 }

 // ---- A take

 // `lang`: the language it starts in. `auto`: it may turn out to be another. `likely`: the person's own languages, the
 // first of them first. `words`: names and terms the talk may hold.
 begin({ id, lang, auto = false, likely = [lang], words = '' }) {
  this.cancel();
  this.load(lang);
  if (auto) this.listener();
  this.take = { id, lang, auto, likely, words, heard: [], length: 0, measured: 0, look: 0, said: 0, sure: !auto };
  this.open(lang);
 }

 open(lang) {
  this.drop();
  this.session = this.word(lang, at => this.made((e, en) => this.x.tinyasr_session_new(this.asr, at, this.x.tinyasr_clock(), 1, 0, e, en)));
  if (this.take.words) this.word(this.take.words, at => this.x.tinyasr_session_set_context(this.session, at, 0, 0, 0));
 }

 drop() {
  if (this.session) this.x.tinyasr_session_free(this.session);
  this.session = 0;
 }

 get unsure() { return this.take.auto && this.take.look < LOOKS.length; }

 push(id, sound) {
  const { take } = this;
  if (!take || take.id !== id) return;
  // The sound is kept only as long as it may have to be read again in another language.
  if (this.unsure) { take.heard.push(sound); take.length += sound.length; } else take.heard = [];
  this.hear(sound);
  if (this.unsure && take.length - take.measured >= LOOK_STEP) this.listen(false);
 }

 hear(sound, fresh = false) {
  const events = JSON.parse(this.read(this.with(sound, at => this.x.tinyasr_session_push(this.session, at, sound.length))) || '[]');
  this.say(events, fresh);
 }

 say(events, fresh = false) {
  const settled = [];
  let open = null;
  for (const event of events) {
   if (event.type === 'commit') settled.push(...event.words);
   else if (event.type === 'partial') open = [...event.open, ...event.tail];
   else if (event.type === 'replace') { this.tell('whole', { id: this.take.id, lang: this.take.lang, words: event.words.map(plain) }); return; }
  }
  if (settled.length || open || fresh) this.tell('words', { id: this.take.id, lang: this.take.lang, fresh, settled: settled.map(plain), open: open?.map(plain) ?? null });
 }

 all() {
  const { take } = this;
  if (take.heard.length > 1) {
   const one = new Float32Array(take.length);
   let at = 0;
   for (const piece of take.heard) { one.set(piece, at); at += piece.length; }
   take.heard = [one];
  }
  return take.heard[0] || new Float32Array(0);
 }

 // How sure it is of each language, among those it may be, in what was said.
 listen(last) {
  const { take, x } = this, sound = this.all();
  take.measured = take.length;
  if (!sound.length) return;
  const [due, need] = LOOKS[take.look] || [Infinity, 1];
  const best = this.with(sound, from => this.room(sound.byteLength, to => {
   const length = Number(x.tinylid_speech(this.lid, from, sound.length, to)), seconds = length / RATE;
   take.said = seconds;
   if (last ? seconds < LEAST : seconds < due) return null;
   return this.room(this.known.length * 4, out => {
    if (x.tinylid_predict_parallel(this.lid, to, Math.min(length, 30 * RATE), RATE, 0, out)) return null;
    // It knows sixty languages; what it gives to a neighbour of one of ours goes to ours, and the rest is left out.
    this.word(LANGS.join(), langs => x.tinylid_restrict(this.lid, out, langs, out));
    const share = new Float32Array(this.memory.buffer, out, this.known.length);
    const found = LANGS.map(lang => ({ lang, p: (share[this.known.indexOf(lang)] || 0) * (LIKELY[take.likely.indexOf(lang)] || 1) })), sum = found.reduce((all, one) => all + one.p, 0);
    return sum ? found.map(({ lang, p }) => ({ lang, p: p / sum })).sort((a, b) => b.p - a.p)[0] : null;
   });
  }));
  if (!best) return;
  if (!last) while (LOOKS[take.look] && take.said >= LOOKS[take.look][0]) take.look++;
  const enough = last ? (take.sure ? LAST : best.p >= LAST ? LAST : GUESS) : need;
  if (best.p < enough) return;
  if (best.p >= LAST) take.sure = true;
  if (best.lang !== take.lang) last ? this.reread(best.lang) : this.turn(best.lang);
 }

 // Another language than was thought: what was heard is read again in it.
 turn(lang) {
  const { take } = this, sound = this.all();
  take.lang = lang;
  this.drop();
  this.load(lang);
  this.open(lang);
  this.hear(sound, true);
 }

 // The take is over, and it was another language all along: the whole of it is read at one go, which is quicker.
 reread(lang) {
  const { x, take } = this, sound = this.all(), words = [];
  take.lang = lang;
  this.drop();
  this.load(lang);
  const file = this.word(lang, at => this.made((e, en) => x.tinyasr_file_new(this.asr, at, 0, e, en)));
  const drain = () => { for (let at; (at = x.tinyasr_file_next(file));) words.push(...JSON.parse(this.read(at))); };
  try {
   for (let at = 0; at < sound.length; at += 5 * RATE) { const piece = sound.subarray(at, at + 5 * RATE); this.with(piece, from => x.tinyasr_file_push(file, from, piece.length)); drain(); }
   x.tinyasr_file_finish(file);
   drain();
  } finally { x.tinyasr_file_free(file); }
  this.tell('words', { id: take.id, lang, fresh: true, settled: words.map(plain), open: [] });
 }

 end(id) {
  const { take } = this;
  if (!take || take.id !== id) return;
  if (this.unsure) this.listen(true);
  if (this.session) this.say(JSON.parse(this.read(this.x.tinyasr_session_finish(this.session)) || '[]'));
  this.drop();
  this.take = null;
  this.tell('end', { id, lang: take.lang, sure: take.sure });
 }

 cancel() {
  this.drop();
  this.take = null;
 }
}

// A word as the page needs it: its text, and whether it stands right against the one before.
const plain = word => (word.join ? [word.text, 1] : [word.text]);

module.exports = { Engine, LANGS, PACKS };
