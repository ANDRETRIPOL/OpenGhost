'use strict';

// A helper of desktop/voice-engine.js: it waits at the desk for a step cut in pieces, and does its share of them.
const { parentPort, workerData } = require('node:worker_threads');
const { module: program, memory, desk, top, tls } = workerData;
const x = new WebAssembly.Instance(program, { env: { memory, now: () => performance.now() / 1000, parallel_for: () => { throw new Error('A helper has no helpers'); } } }).exports;
x.__stack_pointer.value = top;
x.__wasm_init_tls(tls);
parentPort.postMessage('up');
for (let seen = 0; ;) {
 for (let k = 0; Atomics.load(desk, 0) === seen; k++) if (k > 2000) Atomics.wait(desk, 0, seen);
 seen = Atomics.load(desk, 0);
 const count = desk[1], task = desk[4], context = desk[5];
 for (let i; (i = Atomics.add(desk, 2, 1)) < count;) x.tinyasr_web_task(task, context, i);
 Atomics.add(desk, 3, 1);
 Atomics.notify(desk, 3);
}
