(() => {
'use strict';

// The two spaces of the app: Chat (plain conversation with web search, no agent tools or browser, pill composer)
// and Ghost (the full agent workspace). The switcher sits flat and borderless in the sidebar header between Search
// and New chat, with a whisper-thin spring-animated hairline that stretches elastically as it glides between words,
// leans subtly toward hover, and coordinates sidebar, thread and composer shape transitions.
const STORAGE = 'openghost.workspace';
const MODES = ['chat', 'ghost'];
// When each of the two was last left, for the answers that have come there since.
const LEFT = 'openghost.workspace.left';
const BAR_SPRING = [440, 30];
const MAGNET_SPRING = [320, 28];
const PRESS_SPRING = [520, 34];
const LEAF_SPRING = [170, 26];
const LEAF_REST = 10;
const MAGNET_PULL = 2.4;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// The space the app was left in. Someone who opens it for the first time begins in Chat, where a question is all it takes;
// whoever used it before there were two spaces stays in Ghost, which is what they had.
const readStored = () => {
 try {
  const saved = localStorage.getItem(STORAGE);
  return saved ? (saved === 'chat' ? 'chat' : 'ghost') : window.Theme?.first ? 'chat' : 'ghost';
 } catch {
  return 'ghost';
 }
};

const readLeft = () => {
 let saved = null;
 try { saved = JSON.parse(localStorage.getItem(LEFT)); } catch {}
 return Object.fromEntries(MODES.map(name => [name, Number(saved?.[name]) || Date.now()]));
};

function stepSpring(state, goal, [k, c], dt) {
 const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
 for (let i = 0; i < steps; i++) {
  state[1] += ((goal - state[0]) * k - state[1] * c) * h;
  state[0] += state[1] * h;
 }
 if (Math.abs(goal - state[0]) < 0.02 && Math.abs(state[1]) < 0.08) {
  state[0] = goal;
  state[1] = 0;
  return false;
 }
 return true;
}

class WorkspaceMode {
 // Keep a Chat-mode pill composer single-row for one-line input and smoothly morph it into a two-row rounded capsule
 // once text wraps or contains newlines, gliding back into the pill when cleared or shortened.
 static watchComposer(composer) {
  if (!composer || composer.__chatWatch) return;
  composer.__chatWatch = true;
  const field = composer.querySelector('.composer-field');
  const input = composer.querySelector('.composer-input');
  const mirror = composer.querySelector('.composer-mirror');
  const placeholder = composer.querySelector('.composer-placeholder');
  const add = composer.querySelector('.composer-add');
  const pair = composer.querySelector('.composer-pair');
  const actions = composer.querySelector('.composer-actions');
  const model = composer.querySelector('.composer-model');
  if (!field || !input) return;
  const COLLAPSE_HYSTERESIS = 24;
  let ruler = null;
  let morph = [];
  let lastValue = input.value;

  // Critically-damped spring for the Chat-mode ECO leaf beside the model name: sits closer at rest and glides left
  // when the model pill is hovered, focused or open, preserving velocity so rapid hover/unhover never jerks.
  let leaf = [LEAF_REST, 0];
  let leafRaf = 0;
  let leafLast = 0;
  let leafHover = false;
  let leafFocus = false;
  const isPlain = () => document.documentElement.dataset.workspace === 'chat' && !document.documentElement.classList.contains('is-quick');
  // With the compare sign standing between them, the model's hover no longer reaches the leaf: it stays put.
  const leafGoal = () => (composer.querySelector('.composer-multi-add')?.offsetWidth || !(leafHover || leafFocus || model?.hasAttribute('expanded'))) ? LEAF_REST : 0;
  const paintLeaf = () => {
   if (!pair) return;
   if (!isPlain()) { pair.style.translate = ''; return; }
   pair.style.translate = `${leaf[0].toFixed(2)}px 0`;
  };
  const tickLeaf = now => {
   leafRaf = 0;
   if (!pair || !isPlain()) { if (pair) pair.style.translate = ''; return; }
   const dt = Math.min(0.05, Math.max(0.001, (now - leafLast) / 1000));
   leafLast = now;
   const moving = stepSpring(leaf, leafGoal(), LEAF_SPRING, dt);
   paintLeaf();
   if (moving) leafRaf = requestAnimationFrame(tickLeaf);
  };
  const wakeLeaf = (instant = false) => {
   if (!pair) return;
   if (!isPlain()) {
    cancelAnimationFrame(leafRaf);
    leafRaf = 0;
    pair.style.translate = '';
    return;
   }
   const goal = leafGoal();
   if (instant || reducedMotion()) {
    cancelAnimationFrame(leafRaf);
    leafRaf = 0;
    leaf = [goal, 0];
    paintLeaf();
    return;
   }
   if (!leafRaf) {
    leafLast = performance.now();
    leafRaf = requestAnimationFrame(tickLeaf);
   }
  };
  if (pair && model) {
   model.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { leafHover = true; wakeLeaf(); } });
   model.addEventListener('pointerleave', () => { leafHover = false; wakeLeaf(); });
   model.addEventListener('focusin', () => { leafFocus = model.matches(':focus-visible'); wakeLeaf(); });
   model.addEventListener('focusout', () => { leafFocus = false; wakeLeaf(); });
   new MutationObserver(() => wakeLeaf()).observe(model, { attributes: true, attributeFilter: ['expanded'] });
  }

  const stopMorph = () => {
   for (const a of morph) a.cancel();
   morph = [];
   composer.style.overflow = '';
  };

  const syncMirrorScroll = () => {
   if (mirror) mirror.scrollTop = input.scrollTop;
  };

  // Measure the real single-row slot width from live chrome (add, ECO leaf, Compare, model name, effort, send)
  // rather than a static guess, so long model names or the Compare label never cause expand/collapse oscillation.
  const outerWidth = el => {
   if (!el || !el.offsetWidth) return 0;
   const s = getComputedStyle(el);
   return el.offsetWidth + (parseFloat(s.marginLeft) || 0) + (parseFloat(s.marginRight) || 0);
  };

  const singleTextBudget = () => {
   const boxW = composer.clientWidth;
   if (!boxW) return 0;
   const csBox = getComputedStyle(composer);
   const padBox = (parseFloat(csBox.paddingLeft) || 0) + (parseFloat(csBox.paddingRight) || 0);
   const gap = parseFloat(csBox.columnGap) || 0;
   const mini = !!composer.closest('.mini');
   const gaps = gap * (mini ? 2 : 3);
   const taken = outerWidth(add) + (mini ? 0 : outerWidth(pair)) + outerWidth(actions);
   const slotW = Math.max(0, boxW - padBox - gaps - taken);
   const csIn = getComputedStyle(input);
   const padIn = (parseFloat(csIn.paddingLeft) || 0) + (parseFloat(csIn.paddingRight) || 0);
   return Math.max(0, slotW - padIn);
  };

  const measureCanvas = text => {
   if (!text) return 0;
   if (ruler === null) {
    const canvas = document.createElement?.('canvas');
    ruler = canvas?.getContext?.('2d') || false;
   }
   if (!ruler) return text.length * 10;
   const cs = getComputedStyle(input);
   ruler.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
   return ruler.measureText(text).width;
  };

  const measureRange = (node, lineH) => {
   if (!node || !node.firstChild || !document.createRange) return 0;
   const range = document.createRange();
   range.selectNodeContents(node);
   const rect = range.getBoundingClientRect();
   if (rect.height > lineH * 1.45) return Infinity;
   return rect.width;
  };

  const singleLineWidth = (value, lineH) => {
   let w = measureCanvas(value);
   const line = mirror && !field.classList.contains('is-plain') ? mirror.querySelector('.composer-mirror-lines > div') : null;
   if (line && line.textContent === value) {
    const domW = measureRange(line, lineH);
    if (domW > w) w = domW;
   }
   return w;
  };

  const fitsSingleRow = (value, lineH) => {
   const budget = singleTextBudget();
   if (budget <= 0) return false;
   const limit = Math.max(0, budget - COLLAPSE_HYSTERESIS);
   if (!value) {
    if (!field.classList.contains('is-predicted') || !placeholder) return true;
    if (placeholder.offsetHeight > lineH * 1.45) return false;
    return measureRange(placeholder, lineH) <= limit;
   }
   if (value.includes('\n')) return false;
   if (input.scrollHeight > lineH * 1.35) return false;
   return singleLineWidth(value, lineH) <= limit;
  };

  const wrappedNow = () => {
   const lineH = parseFloat(getComputedStyle(input).lineHeight) || 24;
   if (input.value) return input.scrollHeight > lineH * 1.45;
   return field.classList.contains('is-predicted') && !!placeholder && placeholder.offsetHeight > lineH * 1.45;
  };

  const applyState = (next, animate, info = null) => {
   const was = composer.classList.contains('is-chat-multiline');
   if (was === next) return;
   const sh = field.__smoothHeight || null;
   if (!animate || reducedMotion() || !composer.isConnected || !composer.offsetHeight) {
    stopMorph();
    composer.classList.toggle('is-chat-multiline', next);
    if (!next && !info?.force && wrappedNow()) composer.classList.add('is-chat-multiline');
    sh?.snapTo?.();
    syncMirrorScroll();
    return;
   }

   // Expanding 1-row pill -> 2-row capsule: let SmoothHeight's spring drive the field's height directly (identical
   // physics to Ghost mode, zero fighting or empty gaps) while WAAPI smoothly opens the structural chrome.
   if (next) {
    stopMorph();
    const csBoxBefore = getComputedStyle(composer);
    const csFieldBefore = getComputedStyle(field);
    const padBefore = parseFloat(csBoxBefore.paddingTop) || 8;
    const mtBefore = parseFloat(csFieldBefore.marginTop) || 5;
    const lineH = parseFloat(getComputedStyle(input).lineHeight) || 24;
    const btnH = add?.offsetHeight || parseFloat(csBoxBefore.getPropertyValue('--composer-button-size')) || 34;
    const boxBefore = composer.getBoundingClientRect();
    const fieldBefore = field.getBoundingClientRect();

    composer.classList.add('is-chat-multiline');
    syncMirrorScroll();
    requestAnimationFrame(syncMirrorScroll);

    const padAfter = parseFloat(getComputedStyle(composer).paddingTop) || 15;
    const mbAfter = parseFloat(getComputedStyle(field).marginBottom) || 12;
    const targetFieldH = input.getBoundingClientRect().height;
    const rawStartH = sh && sh.h !== null ? sh.h : lineH;
    const startFieldH = Math.min(rawStartH, Math.max(lineH, targetFieldH));
    const timing = { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
    const active = [];

    const fromEmpty = !!info?.wasEmpty;
    if (fromEmpty) {
     // Pasting or inserting multiline text into an empty pill: no text was visible beside +, so reveal smoothly
     // straight down from 0px above the buttons — zero horizontal text slide and zero overlap with + or Send.
     sh?.startFrom?.(0, targetFieldH);
     if (Math.abs(padBefore - padAfter) > 0.5) {
      active.push(composer.animate([{ paddingTop: `${padBefore}px` }, { paddingTop: `${padAfter}px` }], timing));
     }
     if (mbAfter > 0.5) {
      active.push(field.animate([{ marginBottom: '0px' }, { marginBottom: `${mbAfter}px` }], timing));
     }
    } else {
     // Existing single line wrapping or breaking onto line 2: keep the line anchored at its exact visual pixel and
     // glide it cleanly over + as the controls settle below and SmoothHeight springs the new lines open.
     sh?.startFrom?.(startFieldH, targetFieldH);
     const boxAfter = composer.getBoundingClientRect();
     const fieldAfter = field.getBoundingClientRect();
     const dx = (fieldBefore.left - boxBefore.left) - (fieldAfter.left - boxAfter.left);
     const rowBefore = Math.max(btnH, mtBefore + startFieldH);
     const mbStart = rowBefore - btnH - (mtBefore + startFieldH);
     const rightClip = Math.max(0, fieldAfter.width - fieldBefore.width);
     if (Math.abs(padBefore - padAfter) > 0.5) {
      active.push(composer.animate([{ paddingTop: `${padBefore}px` }, { paddingTop: `${padAfter}px` }], timing));
     }
     const from = {
      marginTop: `${mtBefore.toFixed(1)}px`,
      marginBottom: `${mbStart.toFixed(1)}px`,
      transform: Math.abs(dx) >= 0.5 ? `translate3d(${dx.toFixed(1)}px, 0, 0)` : 'none',
     };
     const to = {
      marginTop: '0px',
      marginBottom: `${mbAfter.toFixed(1)}px`,
      transform: 'none',
     };
     if (rightClip > 2) {
      from.clipPath = `inset(-4px ${rightClip.toFixed(1)}px -4px 0px)`;
      to.clipPath = 'inset(-4px 0px -4px 0px)';
     }
     active.push(field.animate([from, to], timing));
    }

    morph = active;
    if (active.length) {
     Promise.allSettled(active.map(a => a.finished)).then(() => {
      if (morph === active) morph = [];
     });
    }
    return;
   }

   // Collapsing 2-row capsule -> 1-row pill: measure using SmoothHeight's live pre-edit height so clearing 6-8 lines
   // collapses smoothly from the full capsule height without snapping first.
   stopMorph();
   const liveFieldH = sh && sh.h !== null ? sh.h : null;
   if (liveFieldH !== null) field.style.height = `${liveFieldH}px`;
   const boxBefore = composer.getBoundingClientRect();
   const fieldBefore = field.getBoundingClientRect();

   composer.classList.remove('is-chat-multiline');
   if (!info?.force && wrappedNow()) {
    // Safety net: if the single-row slot still wraps (e.g. font fallback or zoom rounding), stay expanded rather than oscillate.
    composer.classList.add('is-chat-multiline');
    field.style.height = '';
    sh?.snapTo?.();
    syncMirrorScroll();
    return;
   }
   sh?.snapTo?.();
   syncMirrorScroll();

   const boxAfter = composer.getBoundingClientRect();
   const fieldAfter = field.getBoundingClientRect();
   const timing = { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
   const active = [];

   if (Math.abs(boxBefore.height - boxAfter.height) > 0.5) {
    active.push(composer.animate([
     { height: `${boxBefore.height.toFixed(1)}px` },
     { height: `${boxAfter.height.toFixed(1)}px` },
    ], timing));
   }

   if (input.value && fieldBefore.width && fieldAfter.width) {
    const dx = (fieldBefore.left - boxBefore.left) - (fieldAfter.left - boxAfter.left);
    const dy = (fieldBefore.top - boxBefore.top) - (fieldAfter.top - boxAfter.top);
    if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
     active.push(field.animate([
      { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
      { transform: 'none' },
     ], timing));
    }
   }

   morph = active;
   if (active.length) {
    Promise.allSettled(active.map(a => a.finished)).then(() => {
     if (morph === active) {
      morph = [];
      composer.style.overflow = '';
     }
    });
   }
  };

  const sync = (animate = true, fromInput = false) => {
   const value = input.value;
   const prev = lastValue;
   lastValue = value;
   const plain = document.documentElement.dataset.workspace === 'chat' && !document.documentElement.classList.contains('is-quick');
   if (!plain) { applyState(false, false, { force: true }); return; }
   if (composer.classList.contains('is-asking') || composer.classList.contains('is-unconnected')) return;
   const lineH = parseFloat(getComputedStyle(input).lineHeight) || 24;
   const already = composer.classList.contains('is-chat-multiline');
   let next = already;
   if (!value) {
    // Let ComposerText's ghost-letter clear dissolve in place before collapsing the capsule back into a pill.
    if (already && animate && field.classList.contains('is-clearing')) return;
    next = already ? !fitsSingleRow('', lineH) : (field.classList.contains('is-predicted') && !!placeholder && placeholder.offsetHeight > lineH * 1.45);
   } else if (value.includes('\n')) {
    next = true;
   } else if (!already) {
    if (input.scrollHeight > lineH * 1.45) next = true;
   } else if (fitsSingleRow(value, lineH)) {
    next = false;
   }
   // Spoken into, the field has its words over the row of the dust (voice-scene.js).
   if (composer.classList.contains('is-dictating')) next = true;
   const info = fromInput ? { wasEmpty: !prev, inserted: Math.max(0, value.length - prev.length) } : { wasEmpty: !prev, inserted: 0 };
   applyState(next, animate, info);
  };

  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; sync(true, false); }); };
  input.addEventListener('input', () => sync(true, true));
  new ResizeObserver(schedule).observe(input);
  if (placeholder) new ResizeObserver(schedule).observe(placeholder);
  new MutationObserver(schedule).observe(field, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => { sync(false, false); wakeLeaf(true); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-workspace'] });
  composer.__syncChatMultiline = (animate = false) => { sync(animate, false); wakeLeaf(false); };
  sync(false, false);
  wakeLeaf(true);
 }

 constructor({ root, app, main, composer, chat, library, chatList, splitView = null, spotlight = null, onBeforeSwitch = null, onAfterSwitch = null }) {
  Object.assign(this, { root, app, main, composer, chat, library, chatList, splitView, spotlight, onBeforeSwitch, onAfterSwitch });
  this.mode = readStored();
  this.ready = false;
  this.last = { chat: '', ghost: '' };
  this.left = readLeft();
  this.hoverMode = '';
  this.pressed = false;
  this.raf = 0;
  this.lastTime = 0;
  this.x = [0, 0];
  this.w = [0, 0];
  this.magnet = [0, 0];
  this.press = [0, 0];
  this.placed = false;
  this.tick = this.tick.bind(this);
  this.build();
  WorkspaceMode.watchComposer(composer);
  this.apply(this.mode, { animate: false, restore: false });
  this.ready = true;
 }

 get isChat() {
  return this.mode === 'chat';
 }

 build() {
  const root = this.root;
  root.hidden = false;
  root.setAttribute('role', 'tablist');
  root.setAttribute('aria-label', I18n.t('workspace.label'));
  root.innerHTML = `
   <button type="button" class="workspace-tab" data-mode="chat" role="tab" aria-selected="false" title="${I18n.t('workspace.chat.hint')}">
    <span class="workspace-tab-label">${I18n.t('workspace.chat')}</span>
    <span class="workspace-tab-wave" aria-hidden="true"><span class="workspace-tab-label">${I18n.t('workspace.chat')}</span></span>
    <span class="workspace-tab-answer" aria-hidden="true">${AnswerSign.cloud('chat')}</span>
   </button>
   <button type="button" class="workspace-tab" data-mode="ghost" role="tab" aria-selected="false" title="${I18n.t('workspace.ghost.hint')}">
    <span class="workspace-tab-label">${I18n.t('workspace.ghost')}</span>
    <span class="workspace-tab-wave" aria-hidden="true"><span class="workspace-tab-label">${I18n.t('workspace.ghost')}</span></span>
    <span class="workspace-tab-answer" aria-hidden="true">${AnswerSign.cloud('ghost')}</span>
   </button>
   <span class="workspace-indicator" aria-hidden="true"></span>`;
  this.bar = root.querySelector('.workspace-indicator');
  this.tabs = {
   chat: root.querySelector('[data-mode="chat"]'),
   ghost: root.querySelector('[data-mode="ghost"]'),
  };

  root.addEventListener('click', event => {
   const tab = event.target.closest('.workspace-tab');
   if (!tab) return;
   this.set(tab.dataset.mode, { animate: true });
  });

  root.addEventListener('keydown', event => {
   if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
   event.preventDefault();
   const next = event.key === 'Home' ? 'chat' : event.key === 'End' ? 'ghost' : this.mode === 'chat' ? 'ghost' : 'chat';
   this.set(next, { animate: true });
   this.tabs[next]?.focus({ preventScroll: true });
  });

  root.addEventListener('pointermove', event => {
   const tab = event.target.closest('.workspace-tab');
   const over = tab && tab.dataset.mode !== this.mode ? tab.dataset.mode : '';
   if (over !== this.hoverMode) {
    this.hoverMode = over;
    this.wake();
   }
  });

  root.addEventListener('pointerleave', () => {
   if (!this.hoverMode && !this.pressed) return;
   this.hoverMode = '';
   this.pressed = false;
   this.wake();
  });

  root.addEventListener('pointerdown', event => {
   if (event.button !== 0) return;
   this.pressed = true;
   this.wake();
  });

  window.addEventListener('pointerup', () => {
   if (!this.pressed) return;
   this.pressed = false;
   this.wake();
  });

  let resizeRaf = 0;
  new ResizeObserver(() => {
   if (resizeRaf) return;
   resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; this.snapBar(); });
  }).observe(root);
 }

 targetBox(mode = this.mode) {
  const tab = this.tabs[mode];
  if (!tab) return null;
  const x = tab.offsetLeft, w = tab.offsetWidth;
  if (!w) return null;
  return { x, w };
 }

 snapBar() {
  const box = this.targetBox();
  if (!box) return;
  this.x = [box.x, 0];
  this.w = [box.w, 0];
  this.magnet = [0, 0];
  this.press = [0, 0];
  this.placed = true;
  this.paintBar(0);
 }

 paintBar(speed) {
  const stretch = reducedMotion() ? 0 : Math.min(0.42, speed * 0.00055);
  const p = reducedMotion() ? 0 : this.press[0];
  const sx = (1 + stretch) * (1 - p * 0.08);
  const left = this.x[0] + this.magnet[0];
  this.bar.style.width = `${Math.max(0, this.w[0]).toFixed(2)}px`;
  this.bar.style.transform = `translate3d(${left.toFixed(2)}px, 0, 0) scaleX(${sx.toFixed(4)})`;
 }

 wake() {
  if (!this.placed) this.snapBar();
  if (reducedMotion()) {
   const box = this.targetBox();
   if (box) { this.x = [box.x, 0]; this.w = [box.w, 0]; }
   this.magnet = [0, 0];
   this.press = [0, 0];
   this.paintBar(0);
   return;
  }
  if (this.raf) return;
  this.lastTime = performance.now();
  this.raf = requestAnimationFrame(this.tick);
 }

 tick(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
  this.lastTime = now;
  const box = this.targetBox();
  if (!box) { this.raf = 0; return; }
  const magnetGoal = !this.hoverMode ? 0 : this.hoverMode === 'ghost' ? MAGNET_PULL : -MAGNET_PULL;
  const pressGoal = this.pressed ? 1 : 0;
  let moving = false;
  moving = stepSpring(this.x, box.x, BAR_SPRING, dt) || moving;
  moving = stepSpring(this.w, box.w, BAR_SPRING, dt) || moving;
  moving = stepSpring(this.magnet, magnetGoal, MAGNET_SPRING, dt) || moving;
  moving = stepSpring(this.press, pressGoal, PRESS_SPRING, dt) || moving;
  this.paintBar(Math.abs(this.x[1]));
  this.raf = moving ? requestAnimationFrame(this.tick) : 0;
 }

 bloomTab(mode, direction) {
  if (reducedMotion()) return;
  const label = this.tabs[mode]?.querySelector('.workspace-tab-label');
  if (!label) return;
  for (const a of label.getAnimations()) a.cancel();
  label.animate([
   { opacity: 0.55, filter: 'blur(1.5px)', transform: `translateX(${direction > 0 ? -2.5 : 2.5}px)` },
   { opacity: 1, filter: 'blur(0px)', transform: 'none' },
  ], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
 }

 set(mode, { animate = true, restore = true } = {}) {
  const next = mode === 'chat' ? 'chat' : 'ghost';
  if (next === this.mode && this.ready) return;
  this.apply(next, { animate, restore });
 }

 // Switch workspace silently when opening a specific conversation from the other space (e.g. from a notification).
 followRecord(record) {
  if (!record) return;
  const want = record.kind === 'chat' ? 'chat' : 'ghost';
  if (want !== this.mode) this.apply(want, { animate: true, restore: false });
 }

 apply(next, { animate = true, restore = true } = {}) {
  const prev = this.mode, changed = next !== prev;
  const direction = next === 'ghost' ? 1 : -1;
  const motion = animate && changed && !reducedMotion();

  if (this.ready && changed) {
   this.left[prev] = Date.now();
   try { localStorage.setItem(LEFT, JSON.stringify(this.left)); } catch {}
   this.last[prev] = this.chat.activeId || '';
   this.onBeforeSwitch?.(prev, next);
  }

  // Measure composer height and corners before DOM mode change for a distortion-free shape morph.
  const composerBefore = motion && this.composer?.isConnected ? {
   rect: this.composer.getBoundingClientRect(),
   radius: getComputedStyle(this.composer).borderRadius,
   ghost: this.main?.querySelector('.welcome')?.getBoundingClientRect().top,
  } : null;

  this.mode = next;
  this.hoverMode = '';
  try { localStorage.setItem(STORAGE, next); } catch {}
  document.documentElement.dataset.workspace = next;
  this.app.classList.toggle('is-chat-mode', next === 'chat');
  this.root.dataset.mode = next;
  for (const name of MODES) {
   const on = name === next;
   this.tabs[name].classList.toggle('is-active', on);
   this.tabs[name].setAttribute('aria-selected', String(on));
   this.tabs[name].tabIndex = on ? 0 : -1;
  }

  this.chat.workspaceMode = next;
  this.splitView?.setWorkspace?.(next);
  this.chatList?.setWorkspace?.(next);
  this.spotlight?.syncChips?.();
  this.composer?.__syncChatMultiline?.(false);

  if (!this.placed || !motion) this.snapBar();
  else {
   this.wake();
   this.bloomTab(next, direction);
  }

  if (this.ready && changed && restore) {
   const fits = record => !!record && (next === 'chat' ? record.kind === 'chat' : record.kind !== 'chat');
   const wanted = this.last[next] && fits(this.library.chat(this.last[next])) ? this.last[next] : '';
   if (wanted) {
    if (this.splitView) this.splitView.select(wanted);
    else this.chat.open(wanted);
   } else {
    if (this.splitView) this.splitView.newChat();
    else this.chat.newChat();
   }
  } else if (!this.ready && this.chat.isDraft) {
   this.chat.newChat();
  }

  this.onAfterSwitch?.(prev, next);
  this.sync();

  if (motion) this.animateWorkspace(direction, composerBefore);
 }

 animateWorkspace(direction, composerBefore) {
  // 1. Directional slide + subtle blur on sidebar chat rows matching Chat (left) <-> Ghost (right).
  const list = this.chatList?.list;
  if (list) {
   for (const a of list.getAnimations()) a.cancel();
   list.animate([
    { opacity: 0.35, transform: `translateX(${direction * 12}px)`, filter: 'blur(2.5px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0px)' },
   ], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }

  // 2. Soft horizontal cross-breathe on the conversation: its words alone. The view round them holds the fades at the
  // chat's edges, a copy of its ground with its picture and texture; moved with them, that copy came out past the
  // chat's round corner and the picture jerked under everything.
  const thread = this.main?.querySelector('.thread-view > .thread');
  if (thread) {
   for (const a of thread.getAnimations()) if (a.id === 'workspace') a.cancel();
   thread.animate([
    { opacity: 0.68, transform: `translateX(${direction * 8}px)` },
    { opacity: 1, transform: 'none' },
   ], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', id: 'workspace' });
  }

  // 3. Smooth distortion-free box morph between Ghost two-row composer and Chat single-row pill. Nothing is clipped:
  // what stands round the field (the lines under it, the offer and the folder over it) belongs to it and goes along.
  if (composerBefore && this.composer?.isConnected) {
   // Measured as it will stand: a part of it still on its way from one space's margins to the other's made it taller for
   // a moment, and it jumped at the end.
   clearTimeout(this.morphing);
   this.composer.__morphing = false;
   const welcome = this.main?.querySelector('.welcome');
   for (const a of welcome?.getAnimations() || []) if (a.id === 'workspace') a.cancel();
   for (const el of [this.composer, ...this.composer.children]) for (const a of el.getAnimations()) if (a instanceof CSSTransition && /^margin/.test(a.transitionProperty)) a.finish();
   for (const a of this.composer.getAnimations()) a.cancel();
   this.composer.__updateSpace?.();
   const after = this.composer.getBoundingClientRect();
   const afterRadius = getComputedStyle(this.composer).borderRadius;
   const dy = (composerBefore.rect.top + composerBefore.rect.height / 2) - (after.top + after.height / 2);
   if (Math.abs(dy) > 0.5 || Math.abs(composerBefore.rect.height - after.height) > 0.5 || composerBefore.radius !== afterRadius) {
    const timing = { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
    this.composer.animate([
     { height: `${composerBefore.rect.height.toFixed(1)}px`, transform: `translate3d(0, ${dy.toFixed(1)}px, 0)`, borderRadius: composerBefore.radius },
     { height: `${after.height.toFixed(1)}px`, transform: 'none', borderRadius: afterRadius },
    ], timing);
    // The ghost over an empty chat goes with the field, by one motion of its own.
    this.composer.__morphing = true;
    this.morphing = setTimeout(() => { this.composer.__morphing = false; this.composer.__updateSpace?.(); }, timing.duration + 40);
    const rise = welcome && composerBefore.ghost != null ? composerBefore.ghost - welcome.getBoundingClientRect().top : 0;
    if (Math.abs(rise) > 0.5 && welcome.classList.contains('is-shown')) welcome.animate([{ translate: `0 ${rise.toFixed(1)}px` }, { translate: '0 0' }], { ...timing, id: 'workspace' });
    // The row of buttons of the taller field keeps to its foot as it grows, in the same pace, so it never sticks out.
    const grown = after.height - composerBefore.rect.height, buttons = this.composer.querySelector('.composer-toolbar');
    if (direction > 0 && grown > 0.5 && buttons) {
     for (const a of buttons.getAnimations()) if (a.id === 'workspace') a.cancel();
     buttons.animate([{ transform: `translateY(${-grown.toFixed(1)}px)` }, { transform: 'none' }], { ...timing, id: 'workspace' });
     buttons.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 60, easing: 'ease-out', fill: 'backwards', id: 'workspace' });
    }
    const folder = direction > 0 ? this.composer.querySelector('.composer-folder') : null;
    folder?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, delay: 120, easing: 'ease-out', fill: 'backwards' });
   }
  }
 }

 sync() {
  const current = this.chat.active?.record;
  if (current) {
   const kind = current.kind === 'chat' ? 'chat' : 'ghost';
   this.last[kind] = current.id;
  } else if (this.chat.isDraft) {
   this.last[this.mode] = '';
  }
  let chatBusy = false, ghostBusy = false;
  for (const conv of this.chat.conversations.values()) {
   const busy = !!conv.turn || (window.Helpers?.working(conv).length || 0) > 0 || this.chat.jobsRunning?.(conv);
   if (!busy) continue;
   if (conv.record?.kind === 'chat' || conv.kind === 'chat') chatBusy = true;
   else ghostBusy = true;
  }
  // The other mode's name: a soft light runs along it while something works there, and a cloud stands over it when an
  // answer has come there since the user left it. What was already waiting then has been seen in its list.
  const other = this.mode === 'chat' ? 'ghost' : 'chat', since = this.left[other];
  const answer = this.library.chats.some(chat => chat.unread && (chat.kind === 'chat' ? 'chat' : 'ghost') === other && (chat.unreadAt || 0) > since);
  for (const name of MODES) {
   this.tabs[name].classList.toggle('has-activity', name === other && (name === 'chat' ? chatBusy : ghostBusy));
   this.tabs[name].classList.toggle('has-answer', name === other && answer);
  }
  this.composer?.__syncChatMultiline?.(false);
  if (!this.placed) requestAnimationFrame(() => this.snapBar());
 }
}

window.WorkspaceMode = WorkspaceMode;
})();
