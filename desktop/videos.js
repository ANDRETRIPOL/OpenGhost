'use strict';

// Videos on their way to a model that watches them itself. The chat keeps only a video's place on the disk; its bytes
// are read here, for each request, so they are never written into the chat's file nor held by the page. Which models
// take a video, and of what kinds, their services say in their lists of models: nothing is known of it here.
const fs = require('node:fs');
const path = require('node:path');

// What each kind of file is called: services name the same kind differently, so a file goes under the name its own
// service lists.
const KINDS = {
 mp4: ['video/mp4'], m4v: ['video/mp4', 'video/x-m4v'], webm: ['video/webm'], mov: ['video/quicktime', 'video/mov'],
 mkv: ['video/x-matroska', 'video/matroska'], mpeg: ['video/mpeg', 'video/mpg'], mpg: ['video/mpeg', 'video/mpg'],
 avi: ['video/x-msvideo', 'video/avi'], wmv: ['video/x-ms-wmv', 'video/wmv'], flv: ['video/x-flv'], '3gp': ['video/3gpp'],
};
// All the videos of one request together: what the services take inside a request, once it is written as text.
const MOST = 20 * 1024 * 1024;

const isVideo = part => part?.type === 'video_url';
const gone = (name, why) => ({ type: 'text', text: `[The video ${name || ''} is not with this message: ${why}. Tell the user so if the answer needs it, or look at its frames with video_frames where you have that tool.]` });
const kindOf = (file, types) => (KINDS[path.extname(file).slice(1).toLowerCase()] || []).find(kind => types.includes(kind) || types.includes('*')) || '';

const swap = async (messages, each) => Promise.all(messages.map(async message => !Array.isArray(message.content) || !message.content.some(isVideo) ? message
 : { ...message, content: await Promise.all(message.content.map(part => isVideo(part) ? each(part.video_url) : part)) }));

// The request with its videos read in, `most` bytes of them. → { messages, bytes }: how much of them went along.
async function attach(messages, video, most = MOST) {
 let bytes = 0;
 const out = await swap(messages || [], async ({ path: file, name }) => {
  const kind = kindOf(String(file || ''), video?.types || []);
  if (!kind || !path.isAbsolute(file)) return gone(name, 'the model does not take this kind of video');
  try {
   const { size } = await fs.promises.stat(file);
   if (!size || bytes + size > most) return gone(name, 'it is too large to send whole');
   bytes += size;
   const data = await fs.promises.readFile(file, 'base64');
   return { type: 'video_url', video_url: { url: `data:${kind};base64,${data}` } };
  } catch {
   return gone(name, 'it is no longer at its place on the disk');
  }
 });
 return { messages: out, bytes };
}

// The same request with no video in it, once the service turned one down.
const without = (messages, why) => swap(messages || [], ({ name }) => gone(name, why));

// Whether it was the size: a smaller one may still go.
const large = problem => problem?.status === 413 || /too large|too big|too long|size|payload|exceed/i.test(problem?.message || '');

// A refusal that is about the video, not about the key, the money or the load.
const refused = problem => problem?.status === 413 || ([400, 415, 422, 500].includes(problem?.status) && /video|media|mime|modalit|too large|too big|payload|request size|ffmpeg/i.test(problem.message || ''));

const data = url => /^data:([^;,]+);base64,(.*)$/s.exec(url || '');

module.exports = { attach, without, refused, large, isVideo, data, MOST };
