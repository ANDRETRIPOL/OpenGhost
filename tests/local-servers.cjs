'use strict';
// Models behind an address (desktop/local.js) against real HTTP servers that answer as the known ones do: who is taken
// to see pictures and really gets them, and what is said about thinking to a service that knows no "none" and no "auto".
const http = require('node:http'), assert = require('node:assert/strict');
const local = require('../desktop/local.js');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(got, want, name); passed++; };

const PICTURE = [{ type: 'text', text: 'What is it?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }];
const seen = body => JSON.stringify(body).includes('AAAA');

// `pages`: path → what it answers; `refuse(body)`: a [status, message] for a request turned down.
async function serve(pages, refuse = () => null) {
 const got = [];
 const server = http.createServer((request, response) => {
  let text = '';
  request.on('data', piece => { text += piece; });
  request.on('end', () => {
   const send = (status, value) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)); };
   if (request.method === 'POST' && /chat/.test(request.url)) {
    const body = JSON.parse(text), no = refuse(body);
    got.push(body);
    if (no) { send(no[0], { error: { message: no[1] } }); return; }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
    return;
   }
   const page = pages[request.url];
   if (page) send(200, page); else send(404, { error: 'none' });
  });
 });
 await new Promise(done => server.listen(0, '127.0.0.1', done));
 return { address: `http://127.0.0.1:${server.address().port}`, got, close: () => server.close() };
}
const list = { data: [{ id: 'm' }] };
const ask = (model, at, extra = {}) => local.stream({ provider: model.provider, ...at, model: model.api, vision: model.vision, thinking: model.thinking, effort: model.defaultEffort, messages: [{ role: 'user', content: PICTURE }], ...extra });

(async () => {
 // A server on this computer that says nothing of pictures: the model is sent them all the same.
 let server = await serve({ '/v1/models': list });
 let [model] = await local.models({ provider: 'local', key: server.address });
 await ask(model, { key: server.address });
 check('A silent local server: the picture goes to the model', [model.vision, server.got.length, seen(server.got[0])], [true, 1, true]);
 server.close();

 // One that says it sees none is believed, and one that says it does as well.
 for (const sight of [false, true]) {
  server = await serve({ '/v1/models': list, '/props': { default_generation_settings: { n_ctx: 131072 }, modalities: { vision: sight } } });
  [model] = await local.models({ provider: 'local', key: server.address });
  await ask(model, { key: server.address });
  check(`llama.cpp says vision ${sight}`, [model.vision, seen(server.got[0])], [sight, sight]);
  server.close();
 }

 // A blind one turns the picture down, each in its own way: asked again without it, and remembered.
 for (const [status, message] of [[400, 'This model does not support image input'], [500, 'image input is not supported - hint: if this is unexpected, you may need to provide the mmproj'], [422, 'Model m is not multimodal and does not accept images']]) {
  server = await serve({ '/v1/models': list }, body => seen(body) ? [status, message] : null);
  [model] = await local.models({ provider: 'local', key: server.address });
  const answer = await ask(model, { key: server.address });
  const [again] = await local.models({ provider: 'local', key: server.address });
  check(`Turned down with ${status}: answered without the picture`, [answer.content, server.got.map(seen), answer.stale, again.vision], ['ok', [true, false], true, false]);
  server.close();
 }
 server = await serve({ '/v1/models': list }, () => [500, 'out of memory']);
 [model] = await local.models({ provider: 'local', key: server.address });
 await assert.rejects(ask(model, { key: server.address }), /out of memory/); passed++;
 check('A server that failed is not taken for a blind one', server.got.length, 1);
 server.close();

 // A service: real levels alone, and a level is always said.
 server = await serve({ '/v1/models': list }, body => body.reasoning_effort === 'none' ? [400, 'Unsupported reasoning effort: none'] : null);
 const at = { address: `${server.address}/v1`, key: 'k' };
 [model] = await local.models({ provider: 'custom', ...at });
 check('A service has no "auto"', [model.efforts, model.defaultEffort, model.vision], [['none', 'low', 'medium', 'high'], 'medium', true]);
 await ask(model, at);
 await ask(model, at, { effort: 'none' });
 await ask(model, at, { effort: 'none' });
 check('"none" turned down: the least is asked for, not silence, and at once the next time', server.got.map(body => body.reasoning_effort), ['medium', 'none', 'low', 'low']);
 [model] = await local.models({ provider: 'custom', ...at });
 check('and is offered no more', model.efforts, ['low', 'medium', 'high']);
 server.close();

 // A service that takes no word about thinking at all is still answered, and left in peace from then on.
 server = await serve({ '/v1/models': list }, body => body.reasoning_effort ? [400, 'Unknown parameter: reasoning_effort'] : null);
 const mute = { address: `${server.address}/v1`, key: 'k' };
 [model] = await local.models({ provider: 'custom', ...mute });
 const first = await ask(model, mute, { effort: 'none' });
 await ask(model, mute);
 check('A service that knows no levels', [first.content, server.got.map(body => body.reasoning_effort ?? '')], ['ok', ['none', 'low', '', '']]);
 server.close();
 console.log(`local-servers: ${passed} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
