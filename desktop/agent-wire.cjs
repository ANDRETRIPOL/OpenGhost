'use strict';

const http = require('node:http');
const { randomUUID } = require('node:crypto');
const MAX_TEXT = 32000;
const MAX_FRAME = 1024 * 1024;

function localUrl(address) {
 const url = new URL(address);
 if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password || url.hash) throw Error('Use a loopback HTTP endpoint');
 // Do not resolve a name or follow a redirect after checking the destination.
 if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
 return url;
}

function lines(stream, receive, invalid) {
 let pending = '';
 stream.setEncoding('utf8');
 stream.on('data', chunk => {
  pending += chunk;
  try {
   let end;
   while ((end = pending.indexOf('\n')) >= 0) {
    if (end > MAX_FRAME) throw Error();
    const line = pending.slice(0, end).trim();
    pending = pending.slice(end + 1);
    if (line) receive(JSON.parse(line));
   }
   if (pending.length > MAX_FRAME) throw Error();
  } catch { pending = ''; invalid(); }
 });
}

function validText(text) {
 return typeof text === 'string' && !!text.trim() && text.length <= MAX_TEXT;
}

function extract(result, legacy) {
 const task = legacy ? result?.kind === 'task' && result : result?.task;
 const message = task ? task.status?.message : legacy ? result : result?.message;
 if (task && !['TASK_STATE_COMPLETED', 'completed', 'TASK_STATE_INPUT_REQUIRED', 'input-required'].includes(task.status?.state)) throw Error('A2A task did not finish');
 const parts = task?.artifacts?.flatMap(a => a.parts || []) || [];
 const text = [...parts, ...(message?.parts || [])].map(p => p?.text).filter(t => typeof t === 'string').join('\n');
 if (!validText(text)) throw Error('Expected a text reply');
 return text;
}

function sendA2A(peer, text, signal) {
 const url = localUrl(peer.url), legacy = peer.version === '0.3', id = randomUUID();
 const message = legacy ? { kind: 'message', messageId: id, role: 'user', parts: [{ kind: 'text', text }] }
  : { messageId: id, role: 'ROLE_USER', parts: [{ text }] };
 const headers = { 'Content-Type': 'application/json', 'A2A-Version': legacy ? '0.3' : '1.0' };
 if (peer.token) headers.Authorization = `Bearer ${peer.token}`;
 return new Promise((resolve, reject) => {
  const req = http.request(url, { method: 'POST', headers, signal, agent: false }, async res => {
   try {
    if (res.statusCode !== 200) throw Error(`A2A HTTP ${res.statusCode}`);
    const chunks = [];
    let size = 0;
    for await (const chunk of res) {
     if ((size += chunk.length) > MAX_FRAME) throw Error('Reply too large');
     chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (body.jsonrpc !== '2.0' || body.id !== id || body.error) throw Error('A2A request rejected');
    resolve(extract(body.result, legacy));
   } catch (error) { res.destroy(); reject(error); }
  });
  req.on('error', reject);
  req.end(JSON.stringify({ jsonrpc: '2.0', id, method: legacy ? 'message/send' : 'SendMessage', params: {
   message, configuration: legacy ? { blocking: true } : { returnImmediately: false },
  } }));
 });
}

// This file is also the standalone Node stdio entry point for ACP clients. No Electron dependency.
if (require.main === module) {
 const peer = { url: process.env.OPENGHOST_AGENT_URL, token: process.env.OPENGHOST_AGENT_TOKEN };
 if (!peer.url || !peer.token) process.exit(1);
 const write = data => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n');
 const sessions = new Set();
 let initialized = false, current;
 process.stdin.once('end', () => current?.ctrl.abort());
 process.stdout.once('error', () => process.exit(1));
 lines(process.stdin, msg => {
  const { id, method, params } = msg;
  if (msg.jsonrpc !== '2.0') return;
  if (method === 'session/cancel' && current && params?.sessionId === current.sessionId) current.ctrl.abort();
  if (id == null) return;
  const error = (code, message) => write({ id, error: { code, message } });
  if (method === 'initialize') {
   initialized = true;
   return write({ id, result: { protocolVersion: 1, agentInfo: { name: 'OpenGhost', version: '1' }, agentCapabilities: { sessionCapabilities: { close: {} } }, authMethods: [] } });
  }
  if (!initialized) return error(-32600, 'Initialize first');
  if (method === 'session/new') {
   if (sessions.size >= 32) return error(-32000, 'Close an existing session first');
   const sessionId = randomUUID();
   sessions.add(sessionId);
   return write({ id, result: { sessionId } });
  }
  if (!['session/prompt', 'session/close'].includes(method)) return error(-32601, 'Unsupported method');
  const sessionId = params?.sessionId;
  if (!sessions.has(sessionId)) return error(-32602, 'Unknown session');
  if (method === 'session/close') {
   sessions.delete(sessionId);
   if (current?.sessionId === sessionId) current.ctrl.abort();
   return write({ id, result: {} });
  }
  if (current) return error(-32000, 'Busy');
  if (!Array.isArray(params.prompt) || params.prompt.some(p => p?.type !== 'text' || typeof p.text !== 'string')) return error(-32602, 'Text only');
  const text = params.prompt.map(p => p.text).join('\n');
  if (!validText(text)) return error(-32602, 'Invalid text');
  const ctrl = new AbortController();
  current = { ctrl, sessionId };
  sendA2A(peer, text, AbortSignal.any([ctrl.signal, AbortSignal.timeout(120000)])).then(answer => {
   write({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: answer } } } });
   write({ id, result: { stopReason: 'end_turn' } });
  }, () => {
   if (ctrl.signal.aborted) write({ id, result: { stopReason: 'cancelled' } });
   else error(-32000, 'OpenGhost declined or is unavailable');
  }).finally(() => { current = null; });
 }, () => process.exit(1));
}

module.exports = { lines, localUrl, sendA2A, validText, MAX_TEXT };
