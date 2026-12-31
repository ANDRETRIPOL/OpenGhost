'use strict';

// Brings the speech model's packs of languages (desktop/voice-engine.js) into voice/: they come with the app, and are
// too large to be kept with its source. `npm run dist` runs this first; `npm run voice`, for the app run from its
// source. Every file is held to one version and to its sum, and one that is here and right is not brought again.
//
// TinyASR by Telegram, Apache License 2.0: https://github.com/dkaraush/tinyasr
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSION = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84';
const FROM = [`https://raw.githubusercontent.com/dkaraush/tinyasr/${VERSION}/models/`, 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/'];
const FILES = {
 'en-ru-uk.tzf.gz': '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53',
 'fr-de.tzf.gz': 'bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226',
 'en-es-it-pt.tzf.gz': '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20',
 'zh.tzf.gz': '5c381dab6ed388ac485c957835e3fe0d67edaebf00c98163b0666dabab478eea',
 'silero_vad.onnx.gz': '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
 'tinypar.tpar.gz': 'e8b35212b43fd673de7fd86ced813fe44a2b126132a52b1c394d227e04917f4c',
 'tinylid.bin.gz': '3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79',
};
const to = path.join(__dirname, '..', 'voice'), sum = data => crypto.createHash('sha256').update(data).digest('hex');

async function bring(name) {
 const file = path.join(to, name);
 if (fs.existsSync(file) && sum(fs.readFileSync(file)) === FILES[name]) return `${name}: here already`;
 let trouble = '';
 for (const from of [...FROM, ...FROM]) {
  try {
   const answer = await fetch(from + name);
   if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
   const data = Buffer.from(await answer.arrayBuffer());
   if (sum(data) !== FILES[name]) throw new Error('not the file it should be');
   fs.writeFileSync(`${file}.part`, data);
   fs.renameSync(`${file}.part`, file);
   return `${name}: ${(data.length / 1e6).toFixed(1)} MB`;
  } catch (error) { trouble = `${new URL(from).host}: ${error.message}`; }
 }
 throw new Error(`${name} could not be brought (${trouble})`);
}

fs.mkdirSync(to, { recursive: true });
Promise.all(Object.keys(FILES).map(name => bring(name).then(console.log))).catch(error => { console.error(error.message); process.exitCode = 1; });
