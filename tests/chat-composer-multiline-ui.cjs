'use strict';
// Real Electron UI test for Chat-mode pill composer single-row <-> multiline transitions.
// Reproduces the exact boundary where long chrome (ECO + Compare word + long model name) makes the
// single-row slot narrower than a static guess: verifies zero oscillation, zero overlap with + or
// right-side controls, clean collapse when shortened, boundary predictions, and Ghost mode isolation.
const { app, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = process.env.OPENGHOST_ROOT || path.resolve(__dirname, '..');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'og-chat-composer-'));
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
setTimeout(() => finish(Error('Chat composer UI check timeout')), 90000);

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
  win.webContents.on('console-message', e => {
    if (e.level === 'error') report.errors.push(e.message);
  });
  const js = code => win.webContents.executeJavaScript(code);

  for (let k = 0; k < 150; k++) {
    const ready = await js("!!window.workspaceMode && !!window.chat && !document.documentElement.classList.contains('is-splash')");
    if (ready) break;
    await wait(100);
  }
  await wait(300);

  // Set Russian UI + light theme + connected model "DeepSeek-V4.1-Flash" with Compare ("Сравнить") visible.
  await js(`(async () => {
    await library.ready;
    localStorage.setItem('openghost.lang', 'ru');
    I18n.set('ru');
    Theme.set('light');
    workspaceMode.apply('chat', { animate: false, restore: false });
    settings.keys.deepseek = 'sk-fixture';
    const customModel = { id: 'deepseek-v41-flash', provider: 'deepseek', api: 'deepseek-v41-flash', name: 'DeepSeek-V4.1-Flash', efforts: ['low', 'medium', 'high', 'max'], defaultEffort: 'high' };
    if (!settings.models.some(m => m.id === customModel.id)) settings.models.unshift(customModel);
    settings.model = customModel.id;
    settings.show(customModel.id);
    if (chat.active) { chat.active.model = customModel.id; chat.active.effort = 'high'; }
    syncAll();
    // Ensure composer is connected and shows Compare with label ("Сравнить"), matching an active Chat session.
    composer.classList.remove('is-unconnected', 'has-invite', 'has-multi');
    const mb = composer.querySelector('.composer-model');
    if (mb) mb.setAttribute('label', customModel.name);
    const compare = composer.querySelector('.composer-multi-add');
    if (compare) {
      compare.hidden = false;
      if (!compare.querySelector('.composer-multi-word')) {
        const w = document.createElement('span');
        w.className = 'composer-multi-word';
        w.textContent = I18n.t('multi.compare') || 'Сравнить';
        compare.append(w);
      }
    }
    composer.__syncChatMultiline?.(false);
    window.__mlToggles = 0;
    window.__mlPrev = composer.classList.contains('is-chat-multiline');
    new MutationObserver(() => {
      const cur = composer.classList.contains('is-chat-multiline');
      if (cur !== window.__mlPrev) {
        window.__mlPrev = cur;
        window.__mlToggles++;
      }
    }).observe(composer, { attributes: true, attributeFilter: ['class'] });
    return true;
  })()`);
  await wait(400);

  const inspect = () => js(`(() => {
    const c = document.querySelector('.composer');
    const f = c.querySelector('.composer-field');
    const i = c.querySelector('.composer-input');
    const a = c.querySelector('.composer-add');
    const p = c.querySelector('.composer-pair');
    const act = c.querySelector('.composer-actions');
    const cr = c.getBoundingClientRect();
    const fr = f.getBoundingClientRect();
    const ar = a.getBoundingClientRect();
    const pr = p ? p.getBoundingClientRect() : null;
    const actr = act.getBoundingClientRect();
    const overlap = (r1, r2) => {
      if (!r1 || !r2 || !r1.width || !r1.height || !r2.width || !r2.height) return false;
      return r1.left < r2.right - 1 && r1.right > r2.left + 1 && r1.top < r2.bottom - 1 && r1.bottom > r2.top + 1;
    };
    const lineH = parseFloat(getComputedStyle(i).lineHeight) || 24;
    return {
      value: i.value,
      multiline: c.classList.contains('is-chat-multiline'),
      toggles: window.__mlToggles,
      composerW: Math.round(cr.width),
      composerH: Math.round(cr.height),
      fieldRect: { left: Math.round(fr.left), right: Math.round(fr.right), top: Math.round(fr.top), bottom: Math.round(fr.bottom), width: Math.round(fr.width), height: Math.round(fr.height) },
      addRect: { left: Math.round(ar.left), right: Math.round(ar.right), top: Math.round(ar.top), bottom: Math.round(ar.bottom) },
      pairRect: pr ? { left: Math.round(pr.left), right: Math.round(pr.right), top: Math.round(pr.top), bottom: Math.round(pr.bottom) } : null,
      actionsRect: { left: Math.round(actr.left), right: Math.round(actr.right), top: Math.round(actr.top), bottom: Math.round(actr.bottom) },
      overlapAdd: overlap(fr, ar),
      overlapPair: overlap(fr, pr),
      overlapActions: overlap(fr, actr),
      scrollH: Math.round(i.scrollHeight),
      lineH,
      wrapped: i.scrollHeight > lineH * 1.45,
      overflowStyle: c.style.overflow || '',
    };
  })()`);

  const setText = async text => {
    await js(`(() => {
      const i = document.querySelector('.composer-input');
      i.focus();
      i.value = ${JSON.stringify(text)};
      i.setSelectionRange(i.value.length, i.value.length);
      i.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  };

  const resetToggles = () => js('window.__mlToggles = 0; 0');

  const typeString = async str => {
    for (let idx = 1; idx <= str.length; idx++) {
      await setText(str.slice(0, idx));
      await wait(18);
    }
  };

  const snap = async name => {
    const box = await js(`(() => {
      const r = document.querySelector('.composer').getBoundingClientRect();
      return { x: Math.max(0, Math.round(r.left - 24)), y: Math.max(0, Math.round(r.top - 64)), width: Math.round(r.width + 48), height: Math.round(r.height + 88) };
    })()`);
    const img = await win.webContents.capturePage(box);
    const file = path.join(shotsDir, `${name}.png`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, img.toPNG());
    report.screenshots.push(file);
  };

  // Scenario 1: Exact user video string — type character by character across the wrap boundary.
  await setText('');
  await wait(250);
  await typeString('а мы можем с тобой затест');
  await wait(350);
  const sShort = await inspect();
  report.metrics.shortSingleRow = sShort;
  check('Short Russian phrase fits cleanly without overlap', !sShort.overlapAdd && !sShort.overlapPair && !sShort.overlapActions, sShort);

  // Now type through "затести" -> "затестить" -> "затестить т" (the exact video crash zone!).
  for (const next of ['а мы можем с тобой затести', 'а мы можем с тобой затестит', 'а мы можем с тобой затестить', 'а мы можем с тобой затестить ', 'а мы можем с тобой затестить т']) {
    await setText(next);
    await wait(60);
  }
  await wait(450); // Let expand animation settle.
  await resetToggles();
  await wait(600); // Idle dwell: MUST have 0 toggles!
  const sCrashZone = await inspect();
  report.metrics.crashZone = sCrashZone;
  await snap('composer-boundary-expanded');
  check('Boundary text ("а мы можем с тобой затестить т") expands to multiline', sCrashZone.multiline, sCrashZone);
  check('Zero oscillation during idle dwell at boundary', sCrashZone.toggles === 0, sCrashZone);
  check('Zero overlap between text field and + / pair / actions at boundary', !sCrashZone.overlapAdd && !sCrashZone.overlapPair && !sCrashZone.overlapActions, sCrashZone);
  check('Expanded text sits strictly above + and toolbar', sCrashZone.fieldRect.bottom <= sCrashZone.addRect.top + 1 && sCrashZone.fieldRect.bottom <= sCrashZone.actionsRect.top + 1, sCrashZone);

  // Also test the exact 28-char phrase ("а мы можем с тобой затестить") and 27-char ("... затестит").
  for (const phrase of ['а мы можем с тобой затестить', 'а мы можем с тобой затестит']) {
    await setText(phrase);
    await wait(450);
    await resetToggles();
    await wait(500);
    const st = await inspect();
    check(`No oscillation or overlap for "${phrase}"`, st.toggles === 0 && !st.overlapAdd && !st.overlapPair && !st.overlapActions && !( !st.multiline && st.wrapped ), st);
  }

  // Scenario 2: Delete back to short text -> collapses cleanly back to single-row pill!
  await setText('привет');
  await wait(450);
  await resetToggles();
  await wait(400);
  const sCollapsed = await inspect();
  report.metrics.collapsed = sCollapsed;
  await snap('composer-collapsed-short');
  check('Shortening back to "привет" collapses cleanly to single-row pill', !sCollapsed.multiline && !sCollapsed.wrapped, sCollapsed);
  check('Collapsed pill has zero oscillation and zero overlap', sCollapsed.toggles === 0 && !sCollapsed.overlapAdd && !sCollapsed.overlapPair && !sCollapsed.overlapActions, sCollapsed);
  check('Composer does not retain overflow:clip after collapse', sCollapsed.overflowStyle === '', sCollapsed);

  // Scenario 3: Very long model name ("Qwen4-35b-безцензуры-локально" — fills full 210px max-width alongside Compare).
  await js(`(() => {
    const longM = { id: 'qwen-long', provider: 'deepseek', api: 'qwen-long', name: 'Qwen4-35b-безцензуры-локально', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' };
    settings.models.unshift(longM);
    settings.model = longM.id;
    settings.show(longM.id);
    if (chat.active) { chat.active.model = longM.id; if (chat.active.record) chat.active.record.model = longM.id; }
    document.querySelector('.composer-model')?.setName?.(longM.name);
    const compare = composer.querySelector('.composer-multi-add');
    if (compare) compare.hidden = false;
    composer.__syncChatMultiline?.(false);
  })()`);
  await wait(200);
  await setText('проверка очень длинной модели в чате');
  await wait(450);
  await resetToggles();
  await wait(500);
  const sLongModel = await inspect();
  report.metrics.longModel = sLongModel;
  check('Long model name boundary expands cleanly with zero oscillation and zero overlap', sLongModel.multiline && sLongModel.toggles === 0 && !sLongModel.overlapAdd && !sLongModel.overlapPair && !sLongModel.overlapActions, sLongModel);

  // Mid-collapse reversal: trigger collapse with short text, then 80ms later (mid-animation) type boundary text again.
  await setText('hi');
  await wait(80);
  await setText('проверка очень длинной модели в чате');
  await wait(450);
  await resetToggles();
  await wait(400);
  const sReversal = await inspect();
  report.metrics.reversal = sReversal;
  check('Mid-collapse reversal re-expands cleanly with zero oscillation and zero overlap', sReversal.multiline && sReversal.toggles === 0 && !sReversal.overlapAdd && !sReversal.overlapPair && !sReversal.overlapActions, sReversal);

  // Scenario 4: Boundary prediction (empty input, is-predicted wrapping in single-row width but 1 line in wide view).
  await setText('');
  await wait(450);
  await js(`(() => {
    const f = document.querySelector('.composer-field');
    const ph = f.querySelector('.composer-placeholder');
    f.classList.add('is-predicted');
    ph.innerHTML = 'А можешь привести пример кода на Python прямо сейчас?<span class="composer-key">Tab</span>';
    composer.__syncChatMultiline?.(true);
  })()`);
  await wait(450);
  await resetToggles();
  await wait(500);
  const sPred = await inspect();
  report.metrics.prediction = sPred;
  check('Boundary prediction expands cleanly with zero oscillation and zero overlap', sPred.multiline && sPred.toggles === 0 && !sPred.overlapAdd && !sPred.overlapPair && !sPred.overlapActions, sPred);
  await js(`(() => {
    const f = document.querySelector('.composer-field');
    const ph = f.querySelector('.composer-placeholder');
    f.classList.remove('is-predicted');
    ph.textContent = I18n.t('composer.placeholder');
    composer.__syncChatMultiline?.(false);
  })()`);
  await wait(300);

  // Scenario 5: Narrow window (760px) boundary typing.
  win.setContentSize(760, 820);
  await wait(350);
  await setText('короткий тест на узком окне');
  await wait(450);
  await resetToggles();
  await wait(500);
  const sNarrow = await inspect();
  report.metrics.narrow = sNarrow;
  check('Narrow window (760px) has zero oscillation and zero overlap', sNarrow.toggles === 0 && !sNarrow.overlapAdd && !sNarrow.overlapPair && !sNarrow.overlapActions && !(!sNarrow.multiline && sNarrow.wrapped), sNarrow);

  // Scenario 6: Switching to Ghost mode removes is-chat-multiline cleanly.
  await js("workspaceMode.apply('ghost', { animate: false, restore: false }); 0");
  await wait(250);
  const sGhost = await inspect();
  report.metrics.ghost = sGhost;
  check('Ghost mode never keeps is-chat-multiline', !sGhost.multiline, sGhost);
  check('Zero renderer console errors', report.errors.length === 0, report.errors);
}).then(() => finish(), finish);
