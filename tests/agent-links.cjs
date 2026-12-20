'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const { parse, send } = require('../desktop/agent-links');
const signal = () => new AbortController().signal;

if (process.argv[2] === 'peer') {
 const write = data => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n');
 const update = (sessionId, text) => write({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
 require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params, result } = JSON.parse(line);
  if (method === 'initialize') write({ id, result: { protocolVersion: 1, agentCapabilities: {} } });
  if (method === 'session/new') write({ id, result: { sessionId: 'ours' } });
  if (method === 'session/prompt') {
   if (params.prompt[0].text === 'hang') return;
   update('unknown', 'wrong session');
   update('ours', params.prompt[0].text);
   write({ id: 8, method: 'session/request_permission', params: {} });
  }
  if (id === 8 && result.outcome.outcome === 'cancelled') {
   update('ours', ':' + process.pid);
   write({ id: 3, result: { stopReason: 'end_turn' } });
  }
 });
} else {
 const test = require('node:test');
 const peer = { protocol: 'acp', command: process.execPath, args: [__filename, 'peer'] };
 test('only configured loopback URLs and valid commands', async () => {
  for (const bad of [{ protocol: 'a2a', url: 'http://example.org' }, { protocol: 'a2a', url: 'http://localhost@external.test' }, { ...peer, args: 'a' }, { ...peer, cwd: '../' }, { protocol: 'unknown' }]) {
   assert.throws(() => parse(JSON.stringify({ agents: { bad } })));
  }
  assert.equal(parse(JSON.stringify({ agents: { peer } })).get('peer').command, peer.command);
  await assert.rejects(send({ ...peer, enabled: false }, 'hello', signal()));
  await assert.rejects(send(peer, ' ', signal()));
  await assert.rejects(send(peer, 'a'.repeat(32001), signal()));
 });
 test('ACP reads only the right text chunks, rejects permission and exits', async () => {
  const [text, pid] = (await send(peer, 'Привет', signal())).split(':');
  assert.equal(text, 'Привет');
  assert.throws(() => process.kill(Number(pid), 0), { code: 'ESRCH' });
  await assert.rejects(send(peer, 'hang', AbortSignal.timeout(250)), /Cancelled/);
  await assert.rejects(send({ ...peer, command: 'openghost-no-such-agent-fixture' }, 'test', signal()));
 });
 test('loopback inbox: discovery, authentication, rejection, ACP adapter and shutdown', async t => {
  const { listen } = require('../desktop/agent-inbox');
  const seen = [];
  const inbox = await listen(async text => { seen.push(text); return text === 'deny' ? null : 'reply: ' + text; });
  t.after(() => inbox.close());
  const { url, token } = inbox;
  const card = await (await fetch(new URL('/.well-known/agent-card.json', url))).json();
  assert.equal(card.supportedInterfaces[0].url, url);
  assert(!JSON.stringify(card).includes(token));
  const a = { protocol: 'a2a', url, token };
  await assert.rejects(send({ ...a, token: 'bad' }, 'test', signal()), /401/);
  const browser = await fetch(url, { method: 'POST', headers: { origin: 'https://example.test', authorization: `Bearer ${token}` } });
  assert.equal(browser.status, 403);
  assert.deepEqual(seen, []);
  await assert.rejects(send(a, 'deny', signal()));
  for (const version of ['1.0', '0.3']) assert.equal(await send({ ...a, version }, 'hello', signal()), 'reply: hello');
  const acp = { ...peer, args: [require.resolve('../desktop/agent-wire.cjs')], env: { OPENGHOST_AGENT_URL: url, OPENGHOST_AGENT_TOKEN: token } };
  assert.equal(await send(acp, 'ACP', signal()), 'reply: ACP');
  assert.deepEqual(seen, ['deny', 'hello', 'hello', 'ACP']);
  inbox.close();
  await assert.rejects(send(a, 'closed', signal()));
 });
 test('disconnect cancels a pending question; duplicate requests cannot queue', async t => {
  const { listen } = require('../desktop/agent-inbox');
  const started = Promise.withResolvers(), stopped = Promise.withResolvers();
  const inbox = await listen((text, stop) => new Promise(resolve => {
   started.resolve();
   stop.addEventListener('abort', () => { stopped.resolve(); resolve(null); }, { once: true });
  }));
  t.after(() => inbox.close());
  const a = { protocol: 'a2a', url: inbox.url, token: inbox.token }, ctrl = new AbortController();
  const run = assert.rejects(send(a, 'wait', ctrl.signal));
  await started.promise;
  await assert.rejects(send(a, 'duplicate', signal()));
  ctrl.abort(); await run; await stopped.promise;
 });
 test('A2A 1.0 and 0.3 messages and task results; no following redirects', async t => {
  let calls = 0;
  const server = http.createServer(async (req, res) => {
   calls++;
   if (req.url === '/redirect') return res.writeHead(307, { location: '/other' }).end();
   let body = ''; for await (const chunk of req) body += chunk;
   const { id, method, params } = JSON.parse(body), legacy = method === 'message/send';
   assert.equal(req.headers.authorization, 'Bearer fixture');
   assert.equal(params.message.role, legacy ? 'user' : 'ROLE_USER');
   const text = params.message.parts[0].text;
   const result = legacy ? { kind: 'task', status: { state: 'completed' }, artifacts: [{ parts: [{ kind: 'text', text }] }] } : { message: { role: 'ROLE_AGENT', parts: [{ text }] } };
   res.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`, a = { protocol: 'a2a', url, token: 'fixture' };
  for (const version of ['1.0','0.3']) assert.equal(await send({ ...a, version }, '你好', signal()), '你好');
  await assert.rejects(send({ ...a, url: url + '/redirect' }, 'test', signal()));
  assert.equal(calls, 3);
 });
}
