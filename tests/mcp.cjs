'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { setTimeout: wait } = require('node:timers/promises');
const { Server, parse } = require('../desktop/mcp');
const name = 'mcp__test__echo';
const config = { command: process.execPath, args: [__filename, 'serve'], tool_timeout_sec: 1 };
const gone = pid => { try { process.kill(pid, 0); return false; } catch (e) { return e.code === 'ESRCH'; } };

function reply({ method, params }) {
 if (method === 'initialize') return { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } };
 if (method === 'tools/list') return { tools: [{ name: params.cursor ? 'extra.tool' : 'echo', inputSchema: { type: 'object', properties: { text: { type: 'string' } } } }], ...(!params.cursor && { nextCursor: 'page2' }) };
 if (method === 'tools/call') return { content: [{ type: 'text', text: JSON.stringify({ pid: process.pid, name: params.name, ...params.arguments }) }] };
}

if (process.argv[2] === 'serve') {
 require('node:readline').createInterface({ input: process.stdin }).on('line', async line => {
  const request = JSON.parse(line);
  if (request.id === undefined || process.env.MCP_TEST_STALL) return;
  const text = request.params?.arguments?.text;
  if (text === 'crash') process.exit(1);
  if (text === 'stall') return;
  if (text === 'slow') await wait(250);
  if (text === 'slower') await wait(750);
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: reply(request) }) + '\n');
 });
} else {
 const test = require('node:test');
 test('only explicit, valid settings; no duplicate targets, project executables or invalid limits', () => {
  for (const bad of [null, {}, { a: {} }, { a: config, b: config }, { a: { command: 'node', args: 'a' } }, { a: { url: 'file:///tmp/no' } }, { a: { url: 'https://example.test', command: 'node' } }, { a: { command: 'node', tool_timeout_sec: -1 } }]) {
   const text = JSON.stringify({ mcpServers: bad });
   if (bad && !Object.keys(bad).length) assert.deepEqual(parse(text), {});
   else assert.throws(() => parse(text));
  }
  assert.deepEqual(parse(JSON.stringify({ mcp_servers: { a: config } })).a, config);
 });
 test('stdio: one process for 24 calls, idle release, cancellation, crash, timeout and fresh connection', async t => {
  const server = new Server('test', config, { idle: 100 });
  t.after(() => server.close());
  await server.use();
  assert.equal(server.tools.length, 2);
  const more = server.tools[1].name;
  assert.match(more, /^[\w-]{1,64}$/);
  assert.equal(JSON.parse(await server.use(more, {})).name, 'extra.tool');
  const invoke = async (text, signal) => JSON.parse(await server.use(name, { text }, signal));
  const first = (await invoke('first')).pid;
  await wait(190); assert(!server.entry && gone(first));
  const batch = await Promise.all(Array.from({ length: 24 }, (_, i) => invoke(String(i))));
  assert.equal(new Set(batch.map(x => x.pid)).size, 1);
  assert(batch.every((x, i) => x.text === String(i)));
  const pid = batch[0].pid;
  const slow = invoke('slow');
  const cancel = new AbortController();
  const other = invoke('stall', cancel.signal);
  await wait(20); cancel.abort(); await assert.rejects(other);
  assert.equal((await slow).pid, pid);
  await assert.rejects(invoke('crash')); await server.close(); assert(gone(pid));
  const second = (await invoke('new')).pid;
  await assert.rejects(invoke('stall')); assert(gone(second));
  const third = (await invoke('again')).pid;
  const stop = new AbortController();
  const pending = invoke('stall', stop.signal); await wait(20); stop.abort();
  await assert.rejects(pending); await server.close(); assert(gone(third));
  assert(!server.entry);
 });
 test('a timed-out chat drains the session only after a concurrent reply finishes', async t => {
  const server = new Server('test', config);
  t.after(() => server.close());
  await server.use();
  const pid = JSON.parse(await server.use(name, { text: 'first' })).pid;
  const expired = assert.rejects(server.use(name, { text: 'stall' }), { code: -32001 });
  await wait(700);
  const [, reply] = await Promise.all([expired, server.use(name, { text: 'slower' })]);
  assert.equal(JSON.parse(reply).pid, pid);
  assert(!server.entry && gone(pid));
 });
 test('stopping a launcher also closes the server it spawned', { skip: process.platform === 'win32' }, async t => {
  const server = new Server('test', { command: '/bin/sh', args: ['-c', '"$@"; wait', 'fixture', process.execPath, __filename, 'serve'] });
  t.after(() => server.close());
  await server.use();
  const { pid } = JSON.parse(await server.use(name, {}));
  await server.close();
  assert(gone(pid));
 });
 test('startup failure and blocked tools do not leave a connection', async () => {
  for (const c of [{ command: 'missing-server-for-openghost-test' }, { ...config, startup_timeout_sec: 1, env: { MCP_TEST_STALL: '1' } }]) {
   const server = new Server('test', c);
   await assert.rejects(server.use()); await server.close(); assert(!server.entry && server.error);
  }
  const blocked = new Server('test', { ...config, disabled_tools: ['echo'] }, { tools: [{ name, tool: 'echo' }] });
  await assert.rejects(blocked.use(name, {})); assert(!blocked.entry);
 });
 test('Ghost sees only allowed tools, asks outside Full and forwards cancellation', async () => {
  const vm = require('node:vm'), fs = require('node:fs');
  let update, called, cancelled, resolve;
  const mcp = { state: async () => ({ servers: [] }), onChange: fn => { update = fn; },
   call: (id, tool, args) => { called = [id, tool, args]; return new Promise(r => { resolve = r; }); },
   cancel: id => { cancelled = id; resolve('cancelled'); } };
  const window = { openghost: { tools: {}, platform: 'linux', mcp } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../agent-tools.js'), 'utf8'), { window, I18n: { t: k => k } });
  await wait(0);
  const api = window.AgentTools, count = api.schemas.length;
  update({ servers: [{ enabled: true, tools: [{ name, allowed: true, parameters: { type: 'object' } }, { name: 'mcp__test__hidden', allowed: false }] }] });
  assert.equal(api.schemas.length, count + 1);
  assert.equal(api.schemas.at(-1).function.name, name);
  for (const mode of ['ask', 'auto', 'full']) assert.equal(api.needsApproval(name, {}, { mode }), mode !== 'full');
  assert.equal(api.approvalRule(name, {}), null);
  const result = api.run(name, { text: 'sample' }, { id: 'id' });
  assert.deepEqual(called, ['id', name, { text: 'sample' }]);
  api.cancel('id'); assert.equal(await result, 'cancelled'); assert.equal(cancelled, 'id');
  update({ servers: [] }); assert.equal(api.schemas.length, count);
  assert.match(await api.run(name, {}, { id: 'id' }), /^Error:/);
 });
 test('Streamable HTTP: same session, 2 pages, custom header, exactly one call per request, DELETE at close', async t => {
  let starts = 0, calls = 0, deletes = 0;
  const httpd = http.createServer(async (req, res) => {
   assert.equal(req.headers.authorization, 'Bearer fixture');
   if (req.method === 'GET') return res.writeHead(405).end();
   if (req.method === 'DELETE') { deletes++; return res.writeHead(204).end(); }
   let body = ''; for await (const chunk of req) body += chunk;
   const request = JSON.parse(body);
   if (request.method === 'initialize') { starts++; res.setHeader('mcp-session-id', 'lab'); }
   else assert.equal(req.headers['mcp-session-id'], 'lab');
   if (request.id === undefined) return res.writeHead(202).end();
   if (request.method === 'tools/call') calls++;
   const payload = JSON.stringify({ jsonrpc: '2.0', id: request.id, result: reply(request) });
   if (request.method === 'tools/call') res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`event: message\ndata: ${payload}\n\n`);
   else res.writeHead(200, { 'content-type': 'application/json' }).end(payload);
  });
  await new Promise(resolve => httpd.listen(0, '127.0.0.1', resolve));
  const server = new Server('test', { url: `http://127.0.0.1:${httpd.address().port}/mcp`, headers: { Authorization: 'Bearer fixture' } });
  t.after(async () => { await server.close(); httpd.close(); httpd.closeAllConnections(); });
  await server.use();
  for (const text of ['one', 'two']) assert.equal(JSON.parse(await server.use(name, { text })).text, text);
  await Promise.all([server.close(), server.close()]);
  assert.deepEqual([starts, calls, deletes], [1, 2, 1]);
 });
}
