(root => {
'use strict';

// Which files an agent made, read out of a chat's own messages: the part both the page (artifacts-page.js,
// artifacts-chat.js) and the process that goes through all the chats (desktop/artifacts-worker.js) count by.
//
// A file counts by what the tools answered, never by what the agent says of it: "Created <place>" and "Rewrote <place>"
// of write_file and write_office, "Edited <place>" of edit_file, which only brings a known file up to date, and what the
// app itself saw appear after the commands of a turn (`made` on the reply, chat.js). What lies in the computer's
// temporary folders, or among a project's own machinery, is working matter and no result.
const KINDS = {
 page: 'html htm xhtml',
 doc: 'doc docx docm odt rtf pages pdf ppt pptx odp key md mdx markdown txt epub',
 sheet: 'xls xlsx xlsm ods numbers csv tsv',
 image: 'png jpg jpeg jfif gif webp heic heif avif bmp tif tiff ico svg psd ai sketch fig xd',
 media: 'mp3 wav flac aac m4a ogg opus aiff wma mp4 mov m4v avi mkv webm wmv flv',
 other: 'zip rar 7z tar gz tgz dmg iso exe msi apk ipa deb rpm ttf otf woff woff2 ics vcf stl obj glb blend',
};
const KIND = new Map(Object.entries(KINDS).flatMap(([kind, list]) => list.split(' ').map(ext => [ext, kind])));
const WRITES = new Set(['write_file', 'write_office', 'edit_file']);
const TOLD = /^(Created|Rewrote|Edited) (.+?)(?: \([^()]*\)|, \d+ places? changed)\s*$/;
// Folders where nothing is a result.
const ASIDE = /[\\/](?:appdata[\\/]local[\\/]temp|node_modules|\.git|\.venv|venv|__pycache__|\.cache|\.next|site-packages)[\\/]|^(?:[a-z]:[\\/](?:windows[\\/])?te?mp[\\/]|\/(?:private\/)?(?:tmp|var\/folders|var\/tmp)\/)/i;

const nameOf = place => String(place).split(/[\\/]/).filter(Boolean).pop() || String(place);
const extOf = name => { const dot = name.lastIndexOf('.'); return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''; };
const kindOf = name => KIND.get(extOf(name)) || 'code';
const whole = place => /^(?:[a-z]:[\\/]|\\\\|\/)/i.test(place);
// One file by one key: Windows and macOS take С:\Work and c:\work for the same place.
const keyOf = (place, cased = false) => { const flat = String(place).replace(/\\/g, '/'); return cased ? flat : flat.toLowerCase(); };
// A picture, a song or a film made in Chat lies in the app's own store, by this address (desktop/gen-media.js).
const MADE = /^ogmedia:\/\/chat\/[\w-]{1,100}\/[a-f0-9]{20}\.\w{3,4}$/;
const counts = place => typeof place === 'string' && (whole(place) || MADE.test(place)) && !ASIDE.test(place) && !nameOf(place).startsWith('.');

// The files of a chat, the latest first: [{ path, at, turn, edited }]. `turn` numbers the reply it was made in, so the chat
// can be opened at it; `edited`: the agent only changed a file that was there.
function filesOf(messages, { cased = false } = {}) {
 const files = new Map();
 const put = (place, at, index, edited, title = '') => {
  if (!counts(place)) return;
  const key = keyOf(place, cased), was = files.get(key);
  if (was) { was.at = Math.max(was.at, at); was.index = index; was.edited &&= edited; } else files.set(key, { path: place, at, index, edited, ...(title ? { title } : {}) });
 };
 let last = 0;
 (messages || []).forEach((message, index) => {
  last = Number(message?.finalAt || message?.at) || last;
  if (message?.role !== 'assistant') return;
  for (const steps of [message.steps, ...(Array.isArray(message.responses) ? message.responses.map(one => one?.steps) : [])]) {
   const calls = new Set();
   for (const step of Array.isArray(steps) ? steps : []) {
    for (const call of step?.tool_calls || []) if (WRITES.has(call?.function?.name)) calls.add(call.id);
    if (step?.role !== 'tool' || !calls.has(step.tool_call_id) || typeof step.content !== 'string') continue;
    const told = TOLD.exec(step.content.split('\n')[0]);
    if (told) put(told[2], last, index, told[1] === 'Edited');
   }
  }
  for (const one of Array.isArray(message.media) ? message.media : []) put(one?.url, last, index, false, String(one?.prompt || message.mediaMeta?.prompt || '').trim().slice(0, 80));
  for (const one of Array.isArray(message.made) ? message.made : []) put(one?.path, Number(one?.at) || last, index, false);
 });
 return [...files.values()].sort((a, b) => b.at - a.at);
}

// What the person sent in a chat, the latest message first and its files in their order; a pasted text is no file.
function sentOf(messages) {
 const out = [];
 (messages || []).forEach((message, index) => {
  if (message?.role !== 'user') return;
  out.unshift(...(Array.isArray(message.attachments) ? message.attachments : []).filter(item => item && !item.pasted && item.name).map(item => ({ item, at: Number(message.at) || 0, index })));
 });
 return out;
}

// Many chats' files as one list: each file once, with the chat that touched it last, and all the chats it is of.
// `chats`: [{ id, files }].
function gather(chats, cased = false) {
 const all = new Map();
 for (const { id, files } of chats) for (const file of files) {
  const key = keyOf(file.path, cased), was = all.get(key);
  if (!was) { all.set(key, { ...file, key, chat: id, chats: [id] }); continue; }
  was.chats.push(id);
  was.edited &&= file.edited;
  if (file.at >= was.at) Object.assign(was, { at: file.at, index: file.index, chat: id, path: file.path });
 }
 // One the agent never made, only changed, is the person's own file.
 return [...all.values()].filter(file => !file.edited).sort((a, b) => b.at - a.at);
}

// The places on the disk that a text names whole: in quotes, in back ticks, or bare up to the end of the name.
function placesIn(text) {
 const found = new Set();
 for (const match of String(text || '').matchAll(/(["'`])((?:[a-z]:[\\/]|\/)[^"'`\n]{1,400}?\.[a-z0-9]{1,8})\1/gi)) found.add(match[2]);
 for (const match of String(text || '').matchAll(/(?:^|[\s(=])((?:[a-z]:[\\/]|\/(?:Users|home)\/)[^\s"'`<>|*?()]{1,400}?\.[a-z0-9]{1,8})(?=$|[\s),.;:])/gi)) found.add(match[1]);
 return [...found].filter(counts).slice(0, 60);
}

const ArtifactsCore = { filesOf, sentOf, gather, placesIn, kindOf, nameOf, extOf, keyOf, counts, KINDS: Object.keys(KINDS) };
if (typeof module === 'object' && module.exports) module.exports = ArtifactsCore;
else root.ArtifactsCore = ArtifactsCore;
})(typeof window === 'undefined' ? globalThis : window);
