'use strict';
// Every provider can tell OpenGhost's requests (desktop/identity.js): the real modules ask a server on this computer,
// and what they said of themselves is read there.
const assert = require('node:assert/strict');
const http = require('node:http'), Module = require('node:module');
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'electron' ? { app: { getPath: () => require('node:os').tmpdir(), getVersion: () => '1' }, ipcMain: { handle() {}, on() {} }, net: {}, protocol: {}, dialog: {}, shell: {} } : load.call(this, name, ...rest); };
const { HOME, USER_AGENT, OPENROUTER, setup } = require('../desktop/identity');
let passed = 0;
const check = (name, got, want = true) => { assert.deepEqual(got, want, name); passed++; };

(async () => {
 const seen = [];
 const server = http.createServer((request, response) => { seen.push(request.headers); request.resume(); response.writeHead(401, { 'Content-Type': 'application/json' }); response.end('{"error":{"message":"no"}}'); });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const url = `http://127.0.0.1:${server.address().port}`;
 const ask = { key: 'sk-test', model: 'm', messages: [{ role: 'user', content: 'hi' }], provider: 'x', maxTokens: 10 };

 check('The name has the app and its version', /^OpenGhost\/\d+\.\d+\.\d+ \(/.test(USER_AGENT));
 await require('../desktop/anthropic').stream({ ...ask, model: 'claude-opus-5-6' }, { baseURL: url }).catch(() => {});
 check('Claude hears OpenGhost, not the library', [seen.length > 0, seen.at(-1)?.['user-agent']], [true, USER_AGENT]);
 check('With the key where it was', seen.at(-1)['x-api-key'], 'sk-test');
 await require('../desktop/openrouter').stream(ask, { apiUrl: url }).catch(() => {});
 const router = seen.at(-1);
 check('OpenRouter hears the app’s own address and name', [router['http-referer'], router['x-openrouter-title'], router['x-title'], router.authorization], [HOME, 'OpenGhost', 'OpenGhost', 'Bearer sk-test']);
 check('The address is the one of the site', [HOME, OPENROUTER['HTTP-Referer']], ['https://openghost.tech', 'https://openghost.tech']);
 let filter = null, listener = null;
 setup({ webRequest: { onBeforeSendHeaders: (a, b) => { filter = a; listener = b; } } });
 let out = null;
 listener({ requestHeaders: { Authorization: 'Bearer k', 'User-Agent': 'Mozilla/5.0' } }, value => { out = value; });
 check('DeepSeek’s requests are named on their way out, and only those', [filter.urls, out.requestHeaders], [['https://api.deepseek.com/*'], { Authorization: 'Bearer k', 'User-Agent': USER_AGENT }]);
 server.closeAllConnections();
 server.close();
 console.log(`All ${passed} checks of the app's name passed`);
 // Left to end by itself: Node on Windows trips over sockets still closing when it is told to go at once.
})().catch(error => { console.error(error); process.exit(1); });
