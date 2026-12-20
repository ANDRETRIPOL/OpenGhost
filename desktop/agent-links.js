'use strict';

const { spawn } = require('node:child_process');
const { homedir } = require('node:os');
const path = require('node:path');
const { lines, localUrl, sendA2A, validText, MAX_TEXT } = require('./agent-wire.cjs');

const plain = x => x && typeof x === 'object' && !Array.isArray(x);
const string = s => typeof s === 'string' && !s.includes('\0');

function parse(text) {
 if (typeof text !== 'string' || text.length > 64000) throw Error('JSON');
 const { agents } = JSON.parse(text);
 if (!plain(agents) || Object.keys(agents).length > 32) throw Error('agents');
 for (const [id, peer] of Object.entries(agents)) {
  if (!/^[\w-]{1,48}$/.test(id) || !plain(peer) || ('enabled' in peer && typeof peer.enabled !== 'boolean')) throw Error('agent');
  if (peer.protocol === 'a2a') {
   if (!string(peer.url) || (peer.version && !['0.3', '1.0'].includes(peer.version)) || ('token' in peer && (!string(peer.token) || /[\r\n]/.test(peer.token)))) throw Error('a2a');
   localUrl(peer.url);
  } else if (peer.protocol === 'acp') {
   if (!string(peer.command) || !peer.command.trim() || ('args' in peer && (!Array.isArray(peer.args) || !peer.args.every(string)))) throw Error('command');
   if ('cwd' in peer && (!string(peer.cwd) || !path.isAbsolute(peer.cwd))) throw Error('cwd');
   if ('env' in peer && (!plain(peer.env) || Object.entries(peer.env).some(([k, v]) => !/^[a-zA-Z_]\w*$/.test(k) || !string(v)))) throw Error('env');
  } else throw Error('protocol');
 }
 return new Map(Object.entries(agents));
}

// One text turn per process. Never give the peer this chat's folder, environment, filesystem or terminal API.
function sendACP(peer, text, signal) {
 const windows = process.platform === 'win32', cwd = peer.cwd || homedir();
 const env = {};
 for (const name of ['PATH', 'HOME', 'USER', 'SHELL', 'LANG', 'USERPROFILE', 'SYSTEMROOT', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP']) {
  if (process.env[name]) env[name] = process.env[name];
 }
 return new Promise((resolve, reject) => {
  const child = spawn(peer.command, peer.args || [], { cwd, env: { ...env, ...peer.env }, stdio: ['pipe', 'pipe', 'ignore'], detached: !windows, windowsHide: true });
  let phase = 1, sessionId, answer = '', done = false;
  const write = data => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n');
  const finish = error => {
   if (done) return;
   done = true;
   signal.removeEventListener('abort', abort);
   child.stdin.end();
   const settle = () => error ? reject(error) : resolve(answer);
   if (!child.pid) { settle(); return; }
   if (windows) {
    if (child.exitCode === null) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
   } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* Already gone. */ }
   }
   if (child.exitCode !== null || child.signalCode) settle();
   else child.once('exit', settle);
  };
  const abort = () => {
   if (sessionId) write({ method: 'session/cancel', params: { sessionId } });
   finish(Error('Cancelled'));
  };
  const fail = () => finish(Error('ACP exchange failed'));
  signal.addEventListener('abort', abort, { once: true });
  child.once('error', fail);
  child.once('exit', fail);
  child.stdin.on('error', fail);
  child.stdout.on('error', fail);
  child.stdout.once('end', fail);
  lines(child.stdout, msg => {
   if (done) return;
   if (msg.jsonrpc !== '2.0') return fail();
   if (msg.method) {
    if (msg.method === 'session/update' && phase === 3 && msg.params?.sessionId === sessionId) {
     const update = msg.params.update;
     if (update?.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text') {
      if (typeof update.content.text !== 'string' || answer.length + update.content.text.length > MAX_TEXT) return fail();
      answer += update.content.text;
     }
    } else if (msg.id != null) {
     if (msg.method === 'session/request_permission') write({ id: msg.id, result: { outcome: { outcome: 'cancelled' } } });
     else write({ id: msg.id, error: { code: -32601, message: 'Method not supported' } });
    }
    return;
   }
   if (msg.id !== phase || msg.error || !msg.result) return fail();
   if (phase === 1 && msg.result.protocolVersion === 1) {
    write({ id: ++phase, method: 'session/new', params: { cwd, mcpServers: [] } });
   } else if (phase === 2 && validText(msg.result.sessionId)) {
    sessionId = msg.result.sessionId;
    write({ id: ++phase, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text }] } });
   } else if (phase === 3 && msg.result.stopReason === 'end_turn' && validText(answer)) finish();
   else fail();
  }, fail);
  write({ id: phase, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'OpenGhost', version: '1' } } });
 });
}

async function send(peer, text, signal) {
 if (!peer || peer.enabled === false || !validText(text)) throw Error('Unknown agent or invalid message');
 const stop = AbortSignal.any([signal, AbortSignal.timeout(120000)]);
 stop.throwIfAborted();
 return peer.protocol === 'acp' ? sendACP(peer, text, stop) : sendA2A(peer, text, stop);
}

module.exports = { parse, send };
