'use strict';
// A command the user's message sent to the background (Send now) is no longer ended by the time the agent gave it for its
// own waiting. The real desktop/tools.js with real commands of this system's shell.
const os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const Module = require('node:module'), load = Module._load;
// Electron and the parts of the main process that need its windows are stood in for; the commands are real.
Module._load = function (name, parent, ...rest) {
 if (name === 'electron') return { app: { getPath: () => path.join(os.tmpdir(), 'og-background-profile') }, net: {}, BrowserWindow: function () {} };
 if (/tools\.js$/.test(parent?.filename || '') && name.startsWith('./')) return {};
 return load.call(this, name, parent, ...rest);
};
const Tools = require(path.join(__dirname, '..', 'desktop', 'tools.js'));
let count = 0;
const check = (name, pass) => { assert.ok(pass, name); count++; console.log('ok  ' + name); };
const shell = { win32: 'run_powershell', darwin: 'run_zsh' }[process.platform] || 'run_bash';
const slow = process.platform === 'win32' ? 'Start-Sleep -Seconds 5; Write-Output finished' : 'sleep 5; echo finished';
const run = (id, timeout) => Tools.runTool(id, shell, { command: slow, timeout }, os.tmpdir(), null);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
 const here = run('t-here', 3), away = run('t-away', 3), early = run('t-early', 3), ended = run('t-end', 3);
 Tools.background('t-early');
 Tools.background('no-such-command');
 await wait(900);
 Tools.background('t-away');
 Tools.background('t-end');
 await wait(400);
 Tools.cancel('t-end');
 const [a, b, c, d] = await Promise.all([here, away, early, ended]);
 check('A command the agent waits for is stopped at its time', a.timedOut === true && a.timeout === 3 && !/finished/.test(a.output));
 check('One gone to the background runs to its end', b.timedOut === false && b.code === 0 && /finished/.test(b.output));
 check('Also when it was sent there before it had started', c.timedOut === false && c.code === 0 && /finished/.test(c.output));
 check('It still has a limit of its own, an hour', b.timeout === 3600);
 check('End stops it all the same', d.cancelled === true && !/finished/.test(d.output));
 console.log(`\n${count} checks passed`);
 process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
