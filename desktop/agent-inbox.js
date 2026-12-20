'use strict';

const http = require('node:http');
const { randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { validText } = require('./agent-wire.cjs');

function card(url) {
 return {
  name: 'OpenGhost', description: 'One isolated text question, subject to local approval.', version: '1',
  supportedInterfaces: [{ url, protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
  capabilities: {}, defaultInputModes: ['text/plain'], defaultOutputModes: ['text/plain'],
  securitySchemes: { local: { httpAuthSecurityScheme: { scheme: 'Bearer' } } },
  securityRequirements: [{ schemes: { local: { list: [] } } }],
  skills: [{ id: 'ask', name: 'Ask', description: 'Answer a text question', tags: ['text'] }],
 };
}

async function listen(ask) {
 const token = randomBytes(32).toString('base64url'), auth = Buffer.from(`Bearer ${token}`);
 let active, url;
 const server = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
  const reply = (code, data) => {
   if (res.destroyed || res.writableEnded) return;
   res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Connection: 'close' });
   res.end(JSON.stringify(data));
  };
  if (req.headers.origin || req.headers.host !== new URL(url).host) return reply(403);
  if (req.method === 'GET' && req.url === '/.well-known/agent-card.json') return reply(200, card(url));
  if (req.method !== 'POST' || req.url !== '/a2a') return reply(404);
  const given = Buffer.from(req.headers.authorization || '');
  if (given.length !== auth.length || !timingSafeEqual(auth, given)) return reply(401);
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return reply(415);
  let body;
  try {
   const chunks = [];
   let size = 0;
   for await (const chunk of req) {
    if ((size += chunk.length) > 160000) return reply(413);
    chunks.push(chunk);
   }
   body = JSON.parse(Buffer.concat(chunks).toString());
  } catch { return reply(400); }
  if (body?.jsonrpc !== '2.0' || !['number','string'].includes(typeof body.id)) return reply(400);
  const response = { jsonrpc: '2.0', id: body.id };
  const fail = (code, message) => reply(200, { ...response, error: { code, message } });
  const legacy = body.method === 'message/send';
  if (!legacy && body.method !== 'SendMessage') return fail(-32601, 'Unsupported method');
  const message = body.params?.message, parts = message?.parts;
  if (!validText(message?.messageId) || message.role !== (legacy ? 'user' : 'ROLE_USER') || !Array.isArray(parts) || !parts.length || parts.some(p => typeof p?.text !== 'string')) return fail(-32602, 'Expected a text message');
  const text = parts.map(p => p.text).join('\n');
  if (!validText(text)) return fail(-32602, 'Empty or oversized message');
  if (active) return fail(-32000, 'OpenGhost is busy');
  const ctrl = active = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  res.once('close', () => ctrl.abort());
  try {
   const answer = await ask(text, ctrl.signal);
   if (ctrl.signal.aborted || !validText(answer)) return fail(-32001, 'Not approved or unavailable');
   const result = { messageId: randomUUID(), role: legacy ? 'agent' : 'ROLE_AGENT', parts: [legacy ? { kind: 'text', text: answer } : { text: answer }] };
   reply(200, { ...response, result: legacy ? { kind: 'message', ...result } : { message: result } });
  } catch { fail(-32001, 'Not approved or unavailable'); }
  finally { clearTimeout(timer); active = null; }
 });
 server.maxConnections = 8;
 await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
 });
 url = `http://127.0.0.1:${server.address().port}/a2a`;
 return { url, token, close() {
  active?.abort();
  server.close();
  server.closeAllConnections();
 } };
}

module.exports = { listen };
