'use strict';
// Real Electron UI verification for the zero-lag hardware SVG custom cursor (custom-cursor.js / custom-cursor.css).
// Observes Chromium's actual OS cursor-changed events (type, scale, size, hotspot, PNG bytes) across:
// - Shadow DOM buttons (<add-button>), normal buttons, links, sidebar draggable chat rows, modal <dialog>:
//   asserts type === 'custom' everywhere (ZERO 'pointer' hand-cursor leaks!).
// - Composer textarea & message prose: asserts smooth multi-frame morph from arrow (frame 0) -> vertical bar (frame N),
//   and smooth morph back -> arrow on links & empty margins.
// - Inverted contrast over dark user message bubbles (.message-bubble).
// - Selection drag lock without flicker.
// - Light <-> dark theme switching.
const { app, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = process.env.OPENGHOST_ROOT || path.resolve(__dirname, '..');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'og-custom-cursor-'));
const shotsDir = process.env.SHOTS_DIR || output;
const report = { output, checks: [], errors: [], screenshots: [], metrics: {} };
let finished = false;

for (const flag of ['disable-backgrounding-occluded-windows', 'disable-background-timer-throttling', 'disable-renderer-backgrounding']) {
  app.commandLine.appendSwitch(flag);
}
for (const name of ['profile', 'session']) fs.mkdirSync(path.join(output, name));
app.setPath('userData', path.join(output, 'profile'));
app.setPath('sessionData', path.join(output, 'session'));
shell.writeShortcutLink = () => true;

function finish(error) {
  if (finished) return;
  finished = true;
  if (error) report.error = String(error.stack || error);
  try { fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); } catch {}
  console.log(JSON.stringify({
    output,
    checks: report.checks.length,
    metrics: report.metrics,
    screenshots: report.screenshots,
    errors: report.errors,
    error: report.error || null,
  }));
  app.exit(error ? 1 : 0);
}

process.on('uncaughtException', finish);
process.on('unhandledRejection', finish);
setTimeout(() => finish(Error('Custom cursor UI check timeout')), 90000);

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, cond, extra) => {
  assert.ok(cond, extra ? `${name}: ${JSON.stringify(extra)}` : name);
  report.checks.push(name);
};

let main = () => null;
const update = require(path.join(root, 'desktop/update.js'));
const setup = update.setup;
update.setup = host => { main = host.window; return setup(host); };
require(path.join(root, 'desktop/main.js'));

app.whenReady().then(async () => {
  let win;
  for (let k = 0; k < 200; k++) {
    win = main();
    if (win && !win.webContents.isLoading()) break;
    await wait(50);
  }
  assert.ok(win, 'Main window created');
  win.setContentSize(1200, 860);
  win.show();
  win.focus();
  win.setIgnoreMouseEvents(true);
  win.webContents.on('console-message', e => {
    if (e.level === 'error') report.errors.push(e.message);
  });

  // Track EVERY actual OS hardware cursor change sent by Chromium!
  const hwEvents = [];
  let lastHwImage = null;
  win.webContents.on('cursor-changed', (_e, type, image, scale, size, hotspot) => {
    const empty = !image || image.isEmpty();
    if (!empty) lastHwImage = image;
    hwEvents.push({
      t: Math.round(performance.now()),
      type,
      scale,
      size,
      hotspot,
      pngLen: empty ? 0 : image.toPNG().length,
    });
  });

  const js = code => win.webContents.executeJavaScript(code);

  for (let k = 0; k < 150; k++) {
    const ready = await js("!!window.customCursor && !!window.workspaceMode && !document.documentElement.classList.contains('is-splash')");
    if (ready) break;
    await wait(100);
  }
  await wait(350);

  // Check 1: Hardware cursor mode active immediately on startup with valid SVG frames.
  const initial = await js(`({
    hwClass: document.documentElement.classList.contains('og-cursor-hw'),
    baseVar: document.documentElement.style.getPropertyValue('--og-cursor-base').slice(0, 48),
    steps: CustomCursor.STEPS,
    path0: CustomCursor.morphPath(0, 22),
    pathMid: CustomCursor.morphPath(0.5, 22),
    path1: CustomCursor.morphPath(1, 22),
  })`);
  report.metrics.initial = initial;
  check('Hardware cursor class and SVG base cursor are active at startup',
    initial.hwClass && initial.baseVar.includes('data:image/svg+xml'), initial);
  check('Morph paths generate valid SVG commands at t=0, 0.5, 1',
    [initial.path0, initial.pathMid, initial.path1].every(d => d.startsWith('M') && d.endsWith('Z') && !d.includes('NaN')),
    initial);

  // Prepare light-theme Chat screen with sidebar chat row (draggable="true"), user bubble, heading, prose, and link.
  await js(`(async () => {
    await library.ready;
    Theme.set('light');
    workspaceMode.apply('chat', { animate: false, restore: false });
    settings.keys.deepseek = 'sk-fixture';
    const m = { id: 'deepseek:chat', provider: 'deepseek', api: 'deepseek-chat', name: 'DeepSeek', efforts: ['low', 'medium', 'high'], defaultEffort: 'high' };
    if (!settings.models.some(x => x.id === m.id)) settings.models.unshift(m);
    settings.model = m.id;
    settings.show(m.id);
    const rec = { id: 'cursor-sidebar-chat', kind: 'chat', folder: '', title: 'Тестовый чат в сайдбаре', model: m.id, updated: Date.now() };
    library.chats = [rec, ...library.chats.filter(c => c.id !== rec.id)];
    syncAll();
    connectCard?.sync?.();
    composer.querySelector('.connect-card')?.remove();
    for (const part of composer.children) part.inert = false;
    composer.classList.remove('is-unconnected', 'has-invite');
    main.classList.remove('is-empty');
    composer.getAnimations().forEach(a => a.finish());
    const list = chat.active?.list || document.querySelector('.thread-list:not(.is-parked)');
    list.classList.remove('is-parked');
    list.innerHTML = \`
      <div class="message user" style="display:flex;justify-content:flex-end;margin:16px 0">
        <div class="message-bubble is-md" id="test-bubble"><div class="user-md"><p id="test-bubble-p">Привет! Проверим <strong id="test-bubble-b">плавный цвет</strong> на тёмном пузыре.</p></div></div>
      </div>
      <div class="message assistant" style="margin:16px 0">
        <div class="message-content" id="test-msg">
          <h2 id="test-h2" style="font-size:26px;line-height:1.3;margin:0 0 12px">Большой заголовок статьи</h2>
          <p id="test-p" style="font-size:15px;line-height:1.6;margin:0 0 12px">Обычный текст сообщения для проверки плавного превращения в полоску и рядом <a id="test-link" href="#demo">кликабельная ссылка</a>.</p>
          <p id="test-short" style="font-size:15px;line-height:1.6;margin:0">Короткая строка</p>
        </div>
      </div>
    \`;
    return true;
  })()`);
  for (let k = 0; k < 50; k++) {
    if (await js("!document.documentElement.classList.contains('is-theme-fade') && !document.documentElement.classList.contains('is-theme-reveal')")) break;
    await wait(60);
  }
  await wait(120);

  const move = async (x, y) => {
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
    await wait(35);
  };

  const state = () => js(`(() => {
    const c = window.customCursor;
    const addBtn = document.querySelector('.composer-add')?.shadowRoot?.querySelector('button');
    return {
      theme: c.theme,
      textMode: c.textMode,
      selecting: c.selecting,
      inverted: c.inverted,
      morph: Number(c.morph[0].toFixed(3)),
      morphGoal: c.morphGoal,
      frameIndex: c.frameIndex,
      colorIndex: c.colorIndex,
      shadowBtnCursor: addBtn ? getComputedStyle(addBtn).cursor.slice(0, 32) : '',
    };
  })()`);

  const saveHwCursor = name => {
    if (!lastHwImage || lastHwImage.isEmpty()) return;
    const file = path.join(shotsDir, `${name}.png`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, lastHwImage.toPNG());
    report.screenshots.push(file);
  };

  // Check 2: Hover Shadow DOM + button, workspace tab, and draggable sidebar chat row -> ALWAYS custom arrow, NEVER 'pointer' hand!
  hwEvents.length = 0;
  const targets = await js(`(() => {
    const center = sel => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, draggable: el.draggable }; };
    const ci = document.querySelector('.composer-input');
    const cr = ci.getBoundingClientRect();
    const pt = { x: cr.left + 40, y: cr.top + cr.height / 2 };
    const hit = document.elementFromPoint(pt.x, pt.y);
    return {
      addBtn: center('.composer-add'),
      tab: center('.workspace-tab'),
      sidebarRow: center('[draggable="true"]'),
      composerInput: { ...pt, w: cr.width, h: cr.height, disabled: ci.disabled, inert: ci.closest('[inert]') !== null, hit: hit ? hit.tagName + '.' + hit.className : null },
    };
  })()`);
  report.metrics.targets = targets;

  for (const [label, pt] of [['Shadow DOM + button', targets.addBtn], ['Workspace tab', targets.tab], ['Draggable sidebar chat row', targets.sidebarRow]]) {
    if (!pt) continue;
    hwEvents.length = 0;
    await move(pt.x, pt.y);
    await wait(120);
    const st = await state();
    const leakedPointer = hwEvents.some(e => e.type === 'pointer' || e.type === 'hand');
    check(`${label} keeps custom hardware arrow with zero system hand leak`,
      !leakedPointer && !st.textMode && st.frameIndex === 0 && st.shadowBtnCursor.includes('data:image/svg+xml'),
      { label, pt, st, hwEvents });
  }
  saveHwCursor('hw-arrow-light');

  // Check 3: Move into .composer-input -> smooth multi-frame morph to hardware vertical bar!
  hwEvents.length = 0;
  await move(targets.composerInput.x, targets.composerInput.y);
  for (let k = 1; k <= 8; k++) {
    await move(targets.composerInput.x + k * 2, targets.composerInput.y);
  }
  await wait(260);
  const sInp = await state();
  const inpCustomFrames = new Set(hwEvents.filter(e => e.type === 'custom').map(e => e.pngLen)).size;
  const inpLeakedHand = hwEvents.some(e => e.type === 'pointer' || e.type === 'hand' || e.type === 'text');
  report.metrics.composerInput = { sInp, inpCustomFrames, hwEventCount: hwEvents.length };
  check('Hovering .composer-input smoothly morphs hardware cursor across multiple frames to bar',
    sInp.textMode && sInp.frameIndex === initial.steps && inpCustomFrames >= 4 && !inpLeakedHand,
    report.metrics.composerInput);
  saveHwCursor('hw-bar-light');

  // Check 4: Prose text, inline link (back to arrow, NEVER system hand!), empty margin (arrow), user bubble (inverted bar).
  const pts = await js(`(() => {
    const centerChar = (el, idx = 4) => {
      const node = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
      const r = document.createRange();
      r.setStart(node, idx); r.setEnd(node, idx + 1);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    };
    const linkR = document.querySelector('#test-link').getBoundingClientRect();
    const shortR = document.querySelector('#test-short').getBoundingClientRect();
    return {
      prose: centerChar(document.querySelector('#test-p'), 5),
      shortEnd: (() => {
        const el = document.querySelector('#test-short');
        const node = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim());
        const r = document.createRange();
        r.setStart(node, 0); r.setEnd(node, node.nodeValue.trimEnd().length);
        const b = r.getBoundingClientRect();
        return { x: b.right, y: b.top + b.height / 2, insideX: b.right - 12 };
      })(),
      belowMsg: (() => { const r = document.querySelector('#test-msg').closest('.message').getBoundingClientRect(); return { x: r.left + 40, y: r.bottom + 14 }; })(),
      bubblePad: (() => { const r = document.querySelector('#test-bubble').getBoundingClientRect(); return { x: r.left + 8, y: r.top + r.height / 2 }; })(),
      bubble: centerChar(document.querySelector('#test-bubble-p'), 5),
      bubbleBold: centerChar(document.querySelector('#test-bubble-b'), 4),
      link: { x: linkR.left + linkR.width / 2, y: linkR.top + linkR.height / 2 },
      emptyRight: { x: shortR.right - 20, y: shortR.top + shortR.height / 2 },
    };
  })()`);

  await move(pts.prose.x, pts.prose.y);
  await wait(340);
  const sProse = await state();
  report.metrics.prose = sProse;
  check('Hovering body prose morphs to vertical bar', sProse.textMode && sProse.frameIndex === initial.steps && !sProse.inverted, sProse);

  // Check phantom bounce #1: leaving .message into .thread gap must settle cleanly to arrow with ZERO re-bounce back toward bar!
  const exitFrames = [];
  await move(pts.belowMsg.x, pts.belowMsg.y);
  for (let k = 0; k < 8; k++) {
    exitFrames.push((await state()).frameIndex);
    await wait(30);
  }
  const exitBounced = exitFrames.some((v, i) => i > 0 && v > exitFrames[i - 1]);
  report.metrics.exitBelowMsg = { exitFrames, exitBounced };
  check('Moving off message into outer .thread gap never phantom-bounces back toward bar',
    !exitBounced && exitFrames[exitFrames.length - 1] === 0, report.metrics.exitBelowMsg);

  // Check phantom bounce #2: edge hysteresis — leave short line, settle to arrow, then tremor 4 px outside edge -> stays arrow!
  await move(pts.shortEnd.insideX, pts.shortEnd.y);
  await wait(320);
  const onShort = await state();
  await move(pts.shortEnd.x + 12, pts.shortEnd.y);
  await wait(320);
  const afterLeaveShort = await state();
  // Tremor 4 px right of text edge (outside new 1.5 px enter threshold, inside old 6 px jitter zone).
  await move(pts.shortEnd.x + 4, pts.shortEnd.y);
  await wait(120);
  const atEdge4px = await state();
  report.metrics.edgeHysteresis = { onShort: onShort.frameIndex, afterLeaveShort: afterLeaveShort.frameIndex, atEdge4px: atEdge4px.frameIndex };
  check('Edge hysteresis prevents phantom bar re-trigger 4 px outside text after leaving',
    onShort.frameIndex === initial.steps && afterLeaveShort.frameIndex === 0 && atEdge4px.frameIndex === 0 && !atEdge4px.textMode,
    report.metrics.edgeHysteresis);

  hwEvents.length = 0;
  await move(pts.link.x, pts.link.y);
  await wait(360);
  const sLink = await state();
  const linkLeakedHand = hwEvents.some(e => e.type === 'pointer' || e.type === 'hand');
  report.metrics.link = { sLink, linkLeakedHand, types: [...new Set(hwEvents.map(e => e.type))] };
  check('Hovering inline link morphs smoothly back to custom arrow with ZERO system hand',
    !sLink.textMode && sLink.frameIndex === 0 && !linkLeakedHand, report.metrics.link);

  await move(pts.emptyRight.x, pts.emptyRight.y);
  await wait(250);
  const sMargin = await state();
  check('Hovering empty whitespace right of short line stays arrow', !sMargin.textMode && sMargin.frameIndex === 0, sMargin);

  // Fast sweep onto text and immediately away: must not get stuck in bar mode or leak hand/text cursors.
  hwEvents.length = 0;
  await win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(pts.prose.x), y: Math.round(pts.prose.y) });
  await wait(22);
  await win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(pts.emptyRight.x), y: Math.round(pts.emptyRight.y) });
  await wait(16);
  await win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(targets.addBtn.x), y: Math.round(targets.addBtn.y) });
  await wait(260);
  const sFast = await state();
  const fastLeaked = hwEvents.some(e => e.type === 'pointer' || e.type === 'hand' || e.type === 'text');
  report.metrics.fastSweep = { sFast, fastLeaked, events: hwEvents.length };
  check('Fast sweep onto text and immediately off settles cleanly to arrow with zero leaks',
    !sFast.textMode && sFast.frameIndex === 0 && !fastLeaked, report.metrics.fastSweep);

  // Smooth multi-step color transition entering .message-bubble AND moving across nested <p> -> <strong> without blinking back!
  await move(pts.emptyRight.x, pts.emptyRight.y);
  await wait(120);
  const colorSamples = [];
  await move(pts.bubblePad.x, pts.bubblePad.y);
  for (let k = 0; k < 6; k++) {
    colorSamples.push((await state()).colorIndex);
    await wait(35);
  }
  await move(pts.bubble.x, pts.bubble.y);
  colorSamples.push((await state()).colorIndex);
  await move(pts.bubbleBold.x, pts.bubbleBold.y);
  await wait(300);
  const sBubble = await state();
  colorSamples.push(sBubble.colorIndex);
  // Check colorIndex is monotonically non-decreasing (NEVER blinks back down to 0 while crossing nested children inside bubble!).
  let colorDipped = false;
  for (let i = 1; i < colorSamples.length; i++) {
    if (colorSamples[i] < colorSamples[i - 1]) colorDipped = true;
  }
  const uniqueColors = new Set(colorSamples).size;
  report.metrics.bubble = { sBubble, colorSamples, colorDipped, uniqueColors };
  check('Hovering dark user message bubble blends color smoothly across nested children with ZERO backward blink',
    sBubble.textMode && sBubble.frameIndex === initial.steps && sBubble.inverted && sBubble.colorIndex === 6 && !colorDipped && uniqueColors >= 3,
    report.metrics.bubble);

  // Check 5: Selection drag lock (press on prose, drag onto empty margin -> stays bar).
  await move(pts.prose.x, pts.prose.y);
  await wait(280);
  await win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(pts.prose.x), y: Math.round(pts.prose.y), button: 'left', clickCount: 1 });
  await wait(40);
  await move(pts.emptyRight.x, pts.emptyRight.y);
  await wait(160);
  const sDrag = await state();
  check('Dragging text selection across empty margin keeps bar locked', sDrag.selecting && sDrag.textMode && sDrag.frameIndex === initial.steps, sDrag);
  await win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(pts.emptyRight.x), y: Math.round(pts.emptyRight.y), button: 'left', clickCount: 1 });
  await wait(350);
  const sAfterDrag = await state();
  check('Releasing selection over empty margin smoothly morphs back to arrow', !sAfterDrag.selecting && !sAfterDrag.textMode && sAfterDrag.frameIndex === 0, sAfterDrag);

  // Check 6: cursors that mean something stay: measured on every handle the app has, and as the real hardware cursor on one.
  const meant = await js(`(() => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="mini"><i class="mini-grip"></i></div><i class="cal-grip"></i><i class="cal-block"></i><i class="cal-block is-feed"></i><i class="annotator-draw"></i><i class="bk-chart"><b class="inner"></b></i><i class="bk-plot"></i><i class="ds-grip"></i><i class="economy-knob"></i><i class="effort-thumb"></i><i class="attachment-preview"></i><i class="media is-openable"></i><i class="split-divider"></i><button class="plain">x</button><a class="link" href="#x">x</a><input class="field">';
    document.body.append(host);
    const of = sel => { const c = getComputedStyle(host.querySelector(sel) || document.querySelector(sel)).cursor; return c.startsWith('url(') ? 'arrow' : c; };
    const out = {};
    for (const sel of ['.mini-grip', '.cal-grip', '.cal-block', '.cal-block.is-feed', '.annotator-draw', '.bk-chart', '.bk-chart .inner', '.bk-plot', '.ds-grip', '.economy-knob', '.effort-thumb', '.attachment-preview', '.media.is-openable', '.split-divider', '.sidebar-resize', '.browser-resize', '.plain', '.link', '.field']) out[sel] = of(sel);
    host.remove();
    return out;
  })()`);
  report.metrics.meant = meant;
  assert.deepEqual(meant, {
    '.mini-grip': 'nwse-resize', '.cal-grip': 'ns-resize', '.cal-block': 'grab', '.cal-block.is-feed': 'arrow', '.annotator-draw': 'crosshair',
    '.bk-chart': 'ew-resize', '.bk-chart .inner': 'ew-resize', '.bk-plot': 'ew-resize', '.ds-grip': 'grab', '.economy-knob': 'grab',
    '.effort-thumb': 'grab', '.attachment-preview': 'zoom-in', '.media.is-openable': 'zoom-in', '.split-divider': 'col-resize',
    '.sidebar-resize': 'col-resize', '.browser-resize': 'col-resize', '.plain': 'arrow', '.link': 'arrow', '.field': 'arrow',
  });
  report.checks.push('Resize, grab, crosshair and zoom cursors stay, and the hand still gives way to the arrow');

  const edge = await js(`(() => { const r = document.querySelector('.sidebar-resize').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  hwEvents.length = 0;
  await move(edge.x, edge.y);
  await wait(150);
  check('The edge of the sidebar shows the real resize cursor', hwEvents.at(-1)?.type === 'col-resize' || hwEvents.at(-1)?.type === 'column-resize' || /resize/.test(hwEvents.at(-1)?.type || ''), hwEvents);
  await move(pts.emptyRight.x, pts.emptyRight.y);
  await wait(200);
  const back = await state();
  const arrowLen = hwEvents.at(-1)?.pngLen || 0;
  check('Leaving the edge brings the arrow back', hwEvents.at(-1)?.type === 'custom' && back.frameIndex === 0 && !back.textMode, { back, last: hwEvents.at(-1) });

  // Check 7: a very long answer. The morph restyles the block under the pointer, not the answer, and going from one
  // paragraph to the next never flashes the arrow.
  const long = await js(`(() => {
    const m = document.createElement('div');
    m.className = 'message assistant';
    m.id = 'test-long';
    m.innerHTML = '<div class="message-content">' + Array.from({ length: 1500 }, (_, k) => '<p style="font-size:15px;line-height:1.6;margin:0 0 12px">Абзац номер ' + k + ' с <strong>жирным</strong> словом и <code>кодом</code> внутри строки</p>').join('') + '</div>';
    document.querySelector('#test-msg').closest('.thread-list').append(m);
    const p = m.querySelectorAll('p')[700];
    p.scrollIntoView({ block: 'center' });
    const at = el => { const r = document.createRange(); r.setStart(el.firstChild, 3); r.setEnd(el.firstChild, 4); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
    window.__paint = [];
    const c = window.customCursor, paint = c.setOverride.bind(c);
    c.setOverride = (zone, css) => { const a = performance.now(); paint(zone, css); getComputedStyle(p).cursor; window.__paint.push({ ms: performance.now() - a, reach: zone.parts.reduce((n, el) => n + el.getElementsByTagName('*').length + 1, 0), wide: !!zone.wide }); };
    return { a: at(p), b: at(p.nextElementSibling.nextElementSibling) };
  })()`);
  await wait(300);
  hwEvents.length = 0;
  await move(long.a.x, long.a.y);
  await move(long.a.x + 1, long.a.y);
  await wait(420);
  const onLong = await state();
  const paint = await js('window.__paint.slice()');
  report.metrics.long = { paints: paint.length, worst: +Math.max(...paint.map(p => p.ms)).toFixed(1), middle: +paint.map(p => p.ms).sort((a, b) => a - b)[paint.length >> 1].toFixed(1), reach: Math.max(...paint.map(p => p.reach)) };
  check('On an answer of 6000 elements the cursor still morphs, and touches only a few blocks',
    onLong.textMode && onLong.frameIndex === initial.steps && paint.length > 4 && paint.every(p => p.wide && p.reach < 40), report.metrics.long);
  hwEvents.length = 0;
  for (let y = long.a.y; y <= long.b.y; y += 5) {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(long.a.x), y: Math.round(y) });
    await wait(17);
  }
  await wait(250);
  const cross = await state();
  report.metrics.cross = { arrowLen, lens: hwEvents.map(e => e.pngLen) };
  check('Going down over paragraphs never flashes the arrow',
    arrowLen > 0 && cross.textMode && cross.frameIndex === initial.steps && !hwEvents.some(e => e.pngLen === arrowLen), { cross, ...report.metrics.cross });
  await js("document.querySelector('#test-long').remove(); 0");
  await wait(120);

  // Check 8: Open Settings modal <dialog> -> still custom hardware arrow (zero hand leak on Settings tabs!).
  await js('settings.open(); 0');
  await wait(300);
  hwEvents.length = 0;
  const tabPt = await js(`(() => { const r = document.querySelector('dialog.settings .settings-tab').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await move(tabPt.x, tabPt.y);
  await wait(150);
  const settingsLeakedHand = hwEvents.some(e => e.type === 'pointer' || e.type === 'hand');
  check('Settings modal <dialog> tabs use custom hardware arrow with zero hand leak', !settingsLeakedHand, { hwEvents });
  await js('settings.dialog.close(); 0');
  await wait(200);

  // Check 9: Theme switch light -> dark updates hardware cursor palette cleanly.
  await js("Theme.set('dark'); 0");
  await wait(120);
  for (let k = 0; k < 50; k++) {
    if (await js("!document.documentElement.classList.contains('is-theme-fade') && !document.documentElement.classList.contains('is-theme-reveal')")) break;
    await wait(60);
  }
  await move(targets.addBtn.x, targets.addBtn.y);
  await wait(120);
  const sDark = await state();
  check('Switching to dark theme updates hardware cursor theme cleanly', sDark.theme === 'dark' && sDark.frameIndex === 0, sDark);
  saveHwCursor('hw-arrow-dark');

  check('Zero renderer console errors', report.errors.length === 0, report.errors);
}).then(() => finish(), finish);
