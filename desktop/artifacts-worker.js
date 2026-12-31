'use strict';

// Goes through the chats for the files the agents made, in a process of its own: a chat may be 70 MB, and neither the
// window nor the app's main process waits for it (desktop/artifacts.js starts it and lets it go).
//
// A chat is read again only when its file has changed; what was found is kept in `home`/index.json. A chat behind a
// password is sealed on the disk, and nothing of it is read or kept. The chat's helpers and its mini chat keep their
// messages apart, and their files are the chat's.
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../artifacts-core');

// Raised when what is found in a chat means something else.
const VERSION = 1;
const port = process.parentPort;
const cased = process.platform === 'linux';

const read = async file => JSON.parse(await fs.promises.readFile(file, 'utf8'));
const stampOf = async file => { const stat = await fs.promises.stat(file).catch(() => null); return stat ? `${Math.round(stat.mtimeMs)}.${stat.size}` : ''; };

async function filesOf(file, kind) {
 const data = await read(file).catch(() => null);
 if (!data || data.sealed) return [];
 if (kind !== 'helpers') return Core.filesOf(data.messages, { cased });
 return (Array.isArray(data.items) ? data.items : []).flatMap(item => Core.filesOf(item?.messages || item?.conv?.messages || [], { cased }).map(one => ({ ...one, index: -1 })));
}

async function scan({ store, home, chats }) {
 const kept = await read(path.join(home, 'index.json')).catch(() => null), old = kept?.version === VERSION ? kept.chats || {} : {}, next = {};
 let done = 0, changed = false, told = Date.now();
 const tell = final => { told = Date.now(); port.postMessage({ event: final ? 'end' : 'part', done, of: chats.length, chats: Object.entries(next).map(([id, { files }]) => ({ id, files })) }); };
 for (const id of chats) {
  const parts = ['chats', 'helpers', 'mini'].map(kind => [kind, path.join(store, kind, `${id}.json`)]), stamp = (await Promise.all(parts.map(([, file]) => stampOf(file)))).join('|');
  if (old[id]?.stamp === stamp) next[id] = old[id];
  else {
   changed = true;
   const files = new Map();
   for (const [kind, file] of parts) for (const one of await filesOf(file, kind)) {
    const key = Core.keyOf(one.path, cased), was = files.get(key);
    if (!was) files.set(key, kind === 'chats' ? one : { ...one, index: -1 });
    else { was.at = Math.max(was.at, one.at); was.edited &&= one.edited; }
   }
   next[id] = { stamp, files: [...files.values()] };
  }
  done++;
  // What is found is seen while the rest is still read.
  if (Date.now() - told > 250) tell(false);
 }
 if (changed || Object.keys(old).length !== Object.keys(next).length) {
  await fs.promises.mkdir(home, { recursive: true });
  const file = path.join(home, 'index.json');
  await fs.promises.writeFile(`${file}.tmp`, JSON.stringify({ version: VERSION, chats: next }));
  await fs.promises.rename(`${file}.tmp`, file);
 }
 tell(true);
}

port.on('message', ({ data }) => scan(data).catch(error => port.postMessage({ event: 'end', error: error.message, chats: [] })));
