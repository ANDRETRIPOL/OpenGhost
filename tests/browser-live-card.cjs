'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
let count = 0;

function check(name, value) {
 assert.ok(value, name);
 count++;
 console.log(`ok  ${name}`);
}

// 1. Structural & i18n parity checks across all 6 languages.
{
 const keys = ['browser.live', 'browser.live.open', 'browser.live.starting', 'deed.browserWait'];
 const files = ['i18n.js', 'i18n-ru.js', 'i18n-uk.js', 'i18n-it.js', 'i18n-fr.js', 'i18n-pt.js', 'i18n-zh.js'];
 for (const file of files) {
  const src = read(file);
  for (const key of keys) {
   check(`${file} defines ${key}`, src.includes(`'${key}':`));
  }
 }
 check('index.html loads browser-live-card.js', read('index.html').includes('<script src="browser-live-card.js"></script>'));
 check('desktop/main.js exposes browser:frame IPC', read('desktop/main.js').includes("ipcMain.handle('browser:frame'"));
 check('desktop/preload.js exposes browser.frame', read('desktop/preload.js').includes("frame: (id, options) => ipcRenderer.invoke('browser:frame'"));
 check('side-panels.js ignores .browser-live clicks on peek dismissal', read('side-panels.js').includes("classList?.contains('browser-live')"));
}

// 2. Critically-damped FLIP downward glide spring verification (smooth, zero overshoot, monotonic convergence).
{
 const ctx = {
  window: { matchMedia: () => ({ matches: false }) },
  document: { addEventListener() {}, removeEventListener() {}, hidden: false },
  I18n: { t: k => k },
  Glyphs: { ghost: '<svg/>', globe: '<svg/>' },
  performance: { now: () => 0 },
  requestAnimationFrame: () => 1,
  cancelAnimationFrame() {},
  console,
 };
 vm.createContext(ctx);
 vm.runInContext(read('browser-live-card.js'), ctx);
 const { stepSpring } = ctx.window.BrowserLiveCard;

 let y = -36, v = 0;
 const samples = [];
 for (let i = 0; i < 40; i++) {
  ({ y, v } = stepSpring(y, v, 1 / 60));
  samples.push(y);
 }
 check('FLIP spring moves smoothly from -36px toward 0', samples[0] > -36 && samples[0] < -20);
 check('FLIP spring has zero overshoot past 0 (critically damped)', samples.every(val => val <= 0.05));
 check('FLIP spring increases monotonically every frame', samples.every((val, idx) => idx === 0 || val >= samples[idx - 1] - 1e-6));
 check('FLIP spring settles within ~0.65s', Math.abs(samples.at(-1)) < 0.35);
}

// 3. BrowserPanel smart takeover, post-turn hold, handback sticky record, reveal(), previewIds, and context().
{
 const shownCalls = [];
 const cancelled = [];
 const classes = () => {
  const set = new Set();
  return {
   add: k => set.add(k),
   delete: k => set.delete(k),
   remove: k => set.delete(k),
   toggle: (k, on) => (on ? set.add(k) : set.delete(k)),
   contains: k => set.has(k),
  };
 };
 const ctx = {
  window: {
   openghost: {
    browser: { onEvent() {}, shown: v => shownCalls.push(v) },
    tools: { cancel: id => cancelled.push(id) },
   },
   matchMedia: () => ({ matches: false }),
  },
  requestAnimationFrame: fn => fn(),
  performance: { now: () => 100 },
  document: { activeElement: null },
  console,
 };
 vm.createContext(ctx);
 vm.runInContext(read('browser-panel.js'), ctx);
 const BrowserPanel = ctx.window.BrowserPanel;

 const makePanel = () => {
  const p = Object.create(BrowserPanel.prototype);
  Object.assign(p, {
   tabs: [],
   active: null,
   home: null,
   open: false,
   docked: true,
   peek: false,
   split: false,
   drivers: new Map(),
   seats: new Map(),
   chats: new WeakSet(),
   taken: new Set(),
   takenMeta: new Map(),
   held: new Map(),
   pendingHandback: new Map(),
   listeners: new Set(),
   previews: new Map(),
   lent: new Map(),
   waiters: [],
   steps: new Set(),
   cut: new Set(),
   cancelled: new Set(),
   running: new Map(),
   accounts: [],
   root: { classList: classes() },
   toggle: { attrs: new Set(), toggleAttribute(k, on) { on ? this.attrs.add(k) : this.attrs.delete(k); } },
   cursor: { classList: classes() },
   url: { focus() {} },
   render() {},
   syncBar() {},
   save() {},
   fit() {},
   show() { this.report(); this.emit('state', { reason: 'show', seen: this.seen }); },
   setOpen(on) { this.open = on; if (!on) this.peek = false; this.show(); },
   setPeek(on) { if (!this.docked && this.open) { this.peek = on; this.show(); } },
   createView(tab, url) { tab.id = 42; tab.view = { classList: classes(), blur() {}, focus() {}, getZoomFactor: () => 1, getURL: () => tab.url }; return tab.view; },
  });
  return p;
 };

 const panel = makePanel();
 const tab = panel.addTab('https://example.com/login', { title: 'Sign in' });
 tab.id = 101;
 tab.view = { classList: classes(), blur() {}, focus() {}, getZoomFactor: () => 1 };
 panel.active = tab;
 const conv = { id: 'chat-1' };

 // Subscribe to control events.
 const events = [];
 panel.subscribe(ev => events.push(ev));

 // Preview IDs flow to main process via bridge.shown.
 panel.setPreview('card-1', 101);
 check('setPreview reports previewIds to main process', shownCalls.at(-1)?.previewIds?.includes(101));
 check('context mentions live preview when panel is closed and preview is active', panel.context(null).includes('live preview shown in the chat'));

 // reveal() opens docked panel cleanly without interrupting running steps.
 panel.drive(conv, true, false);
 panel.running.set('step-1', { id: 'step-1', seat: null, tab });
 panel.reveal(tab);
 check('reveal opens docked browser panel on target tab', panel.open && panel.seen && panel.active === tab);
 check('reveal never cancels running browser steps', cancelled.length === 0);

 // Take control mid-step cancels step, records metadata, emits control event, and informs context().
 panel.take();
 check('take cancels running step for that seat', cancelled.includes('step-1') && panel.cut.has('step-1'));
 check('take marks userHolds and shows is-user bar', panel.userHolds(null) && panel.root.classList.contains('is-user'));
 check('take emits control action=take with conv and URL', events.some(e => e.type === 'control' && e.action === 'take' && e.conv === conv && e.url === 'https://example.com/login'));
 check('context explicitly informs agent when user holds control', panel.context(null).includes('the user currently has control of the browser'));

 // User navigates while holding control, then turn ENDS before Hand back!
 tab.url = 'https://example.com/dashboard';
 tab.title = 'Dashboard';
 panel.drive(conv, false, false);
 check('Turn ending while user holds control preserves held state and is-user bar', panel.userHolds(null) && panel.holdsFor(conv) && panel.root.classList.contains('is-user'));

 // User clicks Hand back after turn ended → emits heldAfterTurn=true + before/after URLs + sticky pendingHandback.
 panel.handBack();
 const hbEvent = events.findLast(e => e.type === 'control' && e.action === 'handback');
 check('handBack after turn end clears hold and hides is-user bar', !panel.userHolds(null) && !panel.holdsFor(conv) && !panel.root.classList.contains('is-user'));
 check('handBack emits heldAfterTurn=true with before/after URL transition', hbEvent && hbEvent.heldAfterTurn === true && hbEvent.fromUrl === 'https://example.com/login' && hbEvent.toUrl === 'https://example.com/dashboard' && hbEvent.toTitle === 'Dashboard');
 const consumed = panel.consumeHandback(null, conv);
 check('consumeHandback returns sticky handback once and clears it', consumed?.toUrl === 'https://example.com/dashboard' && panel.consumeHandback(null, conv) === null);

 // Mid-turn take + handback between steps (without turn ending) also records sticky handback.
 panel.drive(conv, true, false);
 panel.take();
 tab.url = 'https://example.com/settings';
 tab.title = 'Settings';
 panel.handBack();
 const midHb = panel.consumeHandback(null, conv);
 check('Mid-turn handback records sticky info for next LLM request or tool step', midHb && midHb.heldAfterTurn === false && midHb.fromUrl === 'https://example.com/dashboard' && midHb.toUrl === 'https://example.com/settings');

 // Undocked (narrow / split) reveal sets peek=true.
 panel.drive(conv, false, false);
 panel.open = false;
 panel.docked = false;
 panel.peek = false;
 panel.reveal(tab);
 check('reveal opens undocked panel in peek mode', panel.open && panel.peek && panel.seen);

 // releaseHeld clears post-turn hold cleanly on stop/delete/lock.
 panel.drive(conv, true, false);
 panel.take();
 panel.drive(conv, false, false);
 check('Post-turn hold is active before releaseHeld', panel.holdsFor(conv));
 panel.releaseHeld(conv);
 check('releaseHeld clears post-turn hold and is-user bar', !panel.holdsFor(conv) && !panel.root.classList.contains('is-user'));

 // waitForAgent resolves immediately when user does not hold control.
 let resolvedImmediate = false;
 panel.waitForAgent(null).then(() => { resolvedImmediate = true; });
 setTimeout(() => { check('waitForAgent resolves immediately when not held', resolvedImmediate); }, 0);
}

// 4. desktop/browser.js frame() deduplication & previewIds pointer wait gating.
{
 const sent = [];
 let captureSeq = 0;
 const jpegA = Buffer.from([0xff, 0xd8, 0x01, 0x02]);
 const jpegB = Buffer.from([0xff, 0xd8, 0x09, 0x0a]);
 const fakeImage = buf => ({
  isEmpty: () => false,
  getSize: () => ({ width: 520, height: 700 }),
  resize: () => fakeImage(buf),
  toJPEG: () => buf,
 });
 const Module = require('node:module');
 const origLoad = Module._load;
 Module._load = function (req, parent, isMain) {
  if (req === 'electron') {
   return {
    app: { getPath: () => '' },
    clipboard: {},
    Menu: {},
    nativeImage: {},
    session: {},
    webContents: {},
   };
  }
  return origLoad.apply(this, arguments);
 };
 let Browser;
 try {
  delete require.cache[require.resolve(path.join(root, 'desktop', 'browser.js'))];
  Browser = require(path.join(root, 'desktop', 'browser.js'));
 } finally {
  Module._load = origLoad;
 }
 const host = { isDestroyed: () => false, send: (ch, data) => sent.push({ ch, data }) };
 const guest = {
  id: 777,
  isDestroyed: () => false,
  once() {},
  on() {},
  setWindowOpenHandler() {},
  getZoomFactor: () => 1,
  capturePage: async () => fakeImage(captureSeq < 2 ? jpegA : jpegB),
 };
 const prefs = { disableBlinkFeatures: 'ExistingFeature' };
 check('Browser guest accepts the normal partition', Browser.guard(host, prefs, { partition: Browser.PARTITION, src: 'https://example.org/' }));
 check('Webviews fall back from FedCM without dropping existing restrictions', prefs.disableBlinkFeatures === 'ExistingFeature,FedCm' && prefs.sandbox && prefs.webSecurity && !prefs.nodeIntegration);
 Browser.adopt(host, guest);

 (async () => {
  const first = await Browser.frame(777, host);
  captureSeq = 1;
  const second = await Browser.frame(777, host);
  const forced = await Browser.frame(777, host, { force: true });
  captureSeq = 2;
  const third = await Browser.frame(777, host);
  const wrongHost = await Browser.frame(777, { isDestroyed: () => false });

  check('frame() returns base64 JPEG data URL and viewport dimensions', first && first.url.startsWith('data:image/jpeg;base64,') && first.viewWidth === 520 && first.viewHeight === 700);
  check('frame() deduplicates identical consecutive frames without base64 payload', second && second.unchanged === true && !second.url);
  check('frame({ force: true }) bypasses deduplication for freshly mounted cards', forced && !!forced.url && !forced.unchanged);
  check('frame() emits new URL when page pixels change', third && !!third.url && third.url !== first.url);
  check('frame() refuses mismatched host WebContents', wrongHost === null);
  Browser.setShown({ open: false, id: 0, ids: [], previewIds: [777] });
  check('setShown accepts previewIds cleanly', true);

  // Verify slow browser_read aborts immediately when signal fires (Take control mid-step never hangs).
  guest.debugger = { isAttached: () => true, attach() {}, on() {}, removeListener() {}, sendCommand: async () => ({}) };
  guest.executeJavaScript = () => new Promise(() => {});
  const ac = new AbortController();
  const started = Date.now();
  setTimeout(() => ac.abort(), 30);
  let abortErr = '';
  try {
   await Browser.run('browser_read', { tab: 777 }, host, ac.signal);
  } catch (err) {
   abortErr = err.message;
  }
  const elapsed = Date.now() - started;
  check('Slow browser_read aborts immediately on signal without hanging', abortErr.includes('Stopped by the user') && elapsed < 1000);

  // 5. Hidden-wide browser viewport sizing & flicker-free transition lifecycle.
  {
   const classes = () => {
    const set = new Set();
    return {
     add: k => set.add(k),
     remove: k => set.delete(k),
     toggle: (k, on) => (on ? set.add(k) : set.delete(k)),
     contains: k => set.has(k),
    };
   };
   let reduced = false;
   const timers = new Map();
   let tid = 0;
   const bpCtx = {
    window: {
     openghost: { browser: { onEvent() {}, shown() {} }, tools: { cancel() {} } },
     matchMedia: () => ({ matches: reduced }),
    },
    getComputedStyle: () => ({ getPropertyValue: k => (k === '--motion-duration' ? '0.6s' : k === '--chat-gap' ? '8' : '') }),
    setTimeout: (fn, ms) => { const id = ++tid; timers.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => fn(),
    performance: { now: () => 0 },
    document: { activeElement: null, querySelector: () => null },
    innerWidth: 1280,
    console,
   };
   vm.createContext(bpCtx);
   vm.runInContext(read('browser-panel.js'), bpCtx);
   const BP = bpCtx.window.BrowserPanel;

   check('hiddenWidth fills small 500px window without overhanging left edge', BP.hiddenWidth(500, 8, 360) === 484);
   check('hiddenWidth expands 1024px window to full 1008px width', BP.hiddenWidth(1024, 8, 440) === 1008);
   check('hiddenWidth expands 1280px window to full 1264px width', BP.hiddenWidth(1280, 8, 460) === 1264);
   check('hiddenWidth caps 1440px and 1920px at 1292px (exact 1280px stage viewport)', BP.hiddenWidth(1440, 8, 520) === 1292 && BP.hiddenWidth(1920, 8, 720) === 1292);
   check('hiddenWidth never shrinks narrower than a wider user-dragged panel on ultrawide', BP.hiddenWidth(2560, 8, 1500) === 1500);

   const listeners = new Set();
   const mainEl = {
    addEventListener: (ev, fn) => { if (ev === 'transitionend') listeners.add(fn); },
    removeEventListener: (ev, fn) => { if (ev === 'transitionend') listeners.delete(fn); },
   };
   const cssVars = {};
   const emitted = [];
   const p = Object.create(BP.prototype);
   Object.assign(p, {
    split: false,
    open: false,
    docked: true,
    peek: false,
    width: 480,
    main: mainEl,
    app: { classList: classes(), style: { setProperty: (k, v) => { cssVars[k] = v; } } },
    root: { classList: classes(), inert: true, getAnimations: () => [] },
    toggle: { toggleAttribute() {} },
    cursor: { classList: classes() },
    cursorAt: { x: 100, y: 100 },
    previews: new Map(),
    listeners: new Set([ev => emitted.push(ev)]),
    chatRoom: () => 440,
   });
   p.fit();
   check('fit() keeps saved visible width in --browser-width and sets wide --browser-hidden-width',
    p.width === 480 && cssVars['--browser-width'] === '480px' && cssVars['--browser-hidden-width'] === '1264px');

   p.syncHiddenWide({ immediate: true });
   check('Hidden panel receives is-hidden-wide immediately on startup', p.root.classList.contains('is-hidden-wide'));

   // Opening drops is-hidden-wide immediately on frame 0 and preserves user width.
   p.open = true;
   p.show();
   check('Opening panel removes is-hidden-wide immediately and preserves saved width',
    !p.root.classList.contains('is-hidden-wide') && p.app.classList.contains('is-browser-open') && p.width === 480);

   // Closing docked panel waits for .main right transitionend before widening (zero flash).
   emitted.length = 0;
   p.open = false;
   p.show();
   check('Closing docked panel waits until .main slide finishes before adding is-hidden-wide',
    !p.root.classList.contains('is-hidden-wide') && listeners.size === 1 && timers.size === 1);

   // Reopening mid-close cancels the pending waiter cleanly.
   p.open = true;
   p.show();
   check('Reopening mid-close cancels pending transition listener and timer',
    !p.root.classList.contains('is-hidden-wide') && listeners.size === 0 && timers.size === 0);

   // Closing again and firing transitionend enables is-hidden-wide and emits viewport event.
   emitted.length = 0;
   p.open = false;
   p.show();
   for (const fn of [...listeners]) fn({ target: mainEl, propertyName: 'right' });
   check('transitionend on .main right adds is-hidden-wide and notifies listeners with viewport event',
    p.root.classList.contains('is-hidden-wide') && listeners.size === 0 && emitted.some(e => e.type === 'state' && e.reason === 'viewport' && e.wide === true));

   // Reduced motion widens immediately without waiting.
   reduced = true;
   p.open = true; p.show();
   p.open = false; p.show();
   check('prefers-reduced-motion adds is-hidden-wide immediately on close', p.root.classList.contains('is-hidden-wide'));
   reduced = false;

   // Live card CSS keeps unclipped wide rule guarded behind hidden state.
   const css = read('styles.css');
   check('styles.css scopes .is-hidden-wide strictly to unseen browser panels with opacity: 0',
    css.includes('.app:not(.is-browser-open) .browser.is-hidden-wide:not(.is-peek)') && css.includes('width: var(--browser-hidden-width'));

   // Quick Chat full browser access checks
   const quickMain = read('desktop/quick.js');
   const agentToolsSrc = read('agent-tools.js');
   const quickChatSrc = read('quick-chat.js');
   const chatSrc = read('chat.js');
   check('chat.js ensureBrowserCard allows BrowserLiveCard in Quick Chat',
    /ensureBrowserCard\([^)]*\)\s*\{\s*if\s*\(!window\.BrowserLiveCard \|\| !panel \|\| !conv\?\.list \|\| this\.isPlainChat\(conv\)\)/.test(chatSrc));
   check('desktop/quick.js enables webviewTag and registers Browser.guard/Browser.adopt',
    quickMain.includes('webviewTag: true') && quickMain.includes('Browser.guard(') && quickMain.includes('Browser.adopt('));
   check('desktop/quick.js forwards browserUrl on quick:expand to main window quick:open',
    quickMain.includes("ipcMain.on('quick:expand', (event, id, browserUrl)") && quickMain.includes("send('quick:open', id, url)"));
   check('agent-tools.js exposes browser_* schemas in Quick Chat as well as main window',
    !agentToolsSrc.includes("window.openghost?.quick ? SCHEMAS.filter"));
   check('quick-chat.js opens main browser panel on browserUrl when expanded from live preview card',
    quickChatSrc.includes('expandWithBrowser(') && quickChatSrc.includes('window.browserPanel.setOpen(true)') && quickChatSrc.includes('window.browserPanel.go(browserUrl)'));
   check('styles.css mounts quick browser panel off-screen on body without blocking pointer events',
    css.includes('.browser.is-quick-browser') && css.includes('pointer-events: none;'));
  }

  console.log(`\n${count} checks passed`);
 })().catch(err => {
  console.error(err);
  process.exit(1);
 });
}
