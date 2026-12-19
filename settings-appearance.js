(() => {
'use strict';

// Settings → Appearance: the themes as small windows of the app itself, painted with the real theme colors.
// Picking one spreads the new theme from that window over the whole app.
const CHOICES = ['light', 'dark', 'system'];
const CHECK = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 6.3l2.3 2.3 4.6-4.9"/></svg>';

const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const within = (el, { clientX: x, clientY: y }) => {
 const box = el.getBoundingClientRect();
 return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
};

function preview(theme) {
 return `
  <span class="theme-preview" data-theme="${theme}">
   <span class="theme-preview-side"><i></i><i></i><i></i><i></i></span>
   <span class="theme-preview-chat">
    <span class="theme-preview-bubble"></span>
    <span class="theme-preview-ghost">${Glyphs.ghost}</span>
    <span class="theme-preview-line"></span>
    <span class="theme-preview-line is-short"></span>
    <span class="theme-preview-composer"><span class="theme-preview-send"></span></span>
   </span>
  </span>`;
}

function option(choice) {
 const art = choice === 'system' ? `${preview('light')}${preview('dark')}` : preview(choice);
 return `
  <button type="button" class="theme-option" role="radio" data-choice="${choice}" aria-checked="false" tabindex="-1">
   <span class="theme-frame${choice === 'system' ? ' is-split' : ''}">${art}<span class="theme-check">${CHECK}</span></span>
   <span class="theme-label">${escapeHtml(I18n.t(`settings.theme.${choice}`))}</span>
  </button>`;
}

class AppearanceSettings {
 constructor(root) {
  this.root = root;
  root.innerHTML = `
   <p class="settings-lead">${escapeHtml(I18n.t('settings.appearance.lead'))}</p>
   <div class="theme-options" role="radiogroup" aria-label="${escapeHtml(I18n.t('settings.theme'))}">${CHOICES.map(option).join('')}</div>`;
  this.options = [...root.querySelectorAll('.theme-option')];
  this.held = null;
  for (const item of this.options) item.addEventListener('click', event => this.pick(item, event));
  root.querySelector('.theme-options').addEventListener('keydown', event => this.onKey(event));
  // Mid-transition a click reaches only <html>, so the card under the pointer is found by where it landed.
  document.addEventListener('click', event => {
   if (event.target !== document.documentElement || !Theme.moving) return;
   const item = this.options.find(option => within(option.querySelector('.theme-frame'), event));
   if (item) this.pick(item, event);
  });
  // For the same reason the card under the pointer loses its hover while the theme spreads, at the hand's slightest move,
  // and would sink and rise again once the theme is in. The card picked by the pointer keeps the hover's look instead,
  // until the pointer is seen off it or leaves the window.
  document.addEventListener('pointermove', event => { if (this.held && !within(this.held, event)) this.hold(null); });
  document.addEventListener('pointerout', event => { if (!event.relatedTarget) this.hold(null); });
  this.paint();
  if (window.Look) {
   new CustomThemeSettings(root);
   new LookSettings(root);
  }
  if (window.Backdrops) new PictureSettings(root);
  if (window.openghost?.size) new SizeSettings(root, window.openghost.size);
 }

 paint() {
  for (const item of this.options) {
   const on = item.dataset.choice === Theme.choice;
   item.setAttribute('aria-checked', String(on));
   item.tabIndex = on ? 0 : -1;
  }
 }

 pick(item, event = null) {
  if (item.dataset.choice === Theme.choice) return;
  // A click from the keyboard has no pointer to keep the hover for.
  if (event?.detail && within(item, event)) this.hold(item);
  const box = item.querySelector('.theme-frame').getBoundingClientRect();
  Theme.set(item.dataset.choice, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
  this.paint();
 }

 hold(item) {
  if (item === this.held) return;
  this.held?.classList.remove('is-held');
  this.held = item;
  item?.classList.add('is-held');
 }

 onKey(event) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const at = this.options.findIndex(item => item.dataset.choice === Theme.choice);
  const next = this.options[(at + step + this.options.length) % this.options.length];
  next.focus();
  this.pick(next);
 }
}

// Settings → Appearance, under the themes: custom themes stored in ~/OpenGhost/themes/*.json (and watched live so
// an agent can write or update a theme on the fly), followed by the four built-in colour layers: app shell/panels
// (`chrome`), system controls/accents (`accent`), chat ground (`ground`), and user messages (`bubble`).
const LOOK_PARTS = ['chrome', 'accent', 'ground', 'bubble'];

class CustomThemeSettings {
 constructor(root) {
  root.insertAdjacentHTML('beforeend', `
   <div class="settings-row custom-themes-row">
    <div class="custom-themes-head">
     <span class="settings-label" id="custom-themes-label">${escapeHtml(I18n.t('settings.customThemes'))}</span>
     <div class="custom-themes-actions">
      <button type="button" class="custom-themes-folder">${escapeHtml(I18n.t('settings.customThemes.folder'))}</button>
     </div>
    </div>
    <div class="custom-themes-grid" role="radiogroup" aria-labelledby="custom-themes-label"></div>
    <p class="custom-themes-hint">${escapeHtml(I18n.t('settings.customThemes.hint'))} <code>/openghost-themes</code></p>
   </div>`);
  this.row = root.querySelector('.custom-themes-row');
  this.grid = this.row.querySelector('.custom-themes-grid');
  this.row.querySelector('.custom-themes-folder').addEventListener('click', () => Look.openThemesFolder());
  this.grid.addEventListener('click', event => {
   const del = event.target.closest('.custom-theme-remove');
   if (del) {
    event.stopPropagation();
    Look.removeCustom(del.dataset.id);
    return;
   }
   const card = event.target.closest('.custom-theme-card');
   if (card) Look.setCustom(card.dataset.id);
  });
  Look.onChange(() => this.render());
  this.render();
 }

 cardHtml(item, active) {
  const isDefault = !item;
  const id = isDefault ? '' : item.id;
  const name = isDefault ? I18n.t('look.stock') : item.name;
  const light = isDefault ? Look.theme === 'light' : item.base === 'light';
  const styleParts = [];
  if (!isDefault) {
   if (item.app?.bg) styleParts.push(`--ct-app:${item.app.bg}`);
   if (item.chat?.bg) styleParts.push(`--ct-chat:${item.chat.bg}`);
   if (item.chat?.bubbleBg) styleParts.push(`--ct-bubble:${item.chat.bubbleBg}`);
   const acc = item.app?.accent && item.app.accent !== 'neutral' ? item.app.accent : '';
   if (acc) styleParts.push(`--ct-accent:${acc}`);
   const notes = item.app?.notesBg || (item.app?.accent === 'neutral' ? (light ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.22)') : acc);
   if (notes) styleParts.push(`--ct-notes:${notes}`);
   styleParts.push(`--ct-fg:${light ? '0, 0, 0' : '255, 255, 255'}`);
  }
  const style = styleParts.length ? ` style="${escapeHtml(styleParts.join(';'))}"` : '';
  const removeBtn = isDefault ? '' : `<button type="button" class="custom-theme-remove" data-id="${escapeHtml(id)}" aria-label="${escapeHtml(I18n.t('button.close'))}">${CROSS}</button>`;
  return `
   <div class="custom-theme-card" role="radio" tabindex="${active ? '0' : '-1'}" data-id="${escapeHtml(id)}" aria-checked="${String(active)}" title="${escapeHtml(name)}">
    <span class="custom-theme-preview"${style}>
     <span class="custom-theme-side"><i></i><i></i><i></i><i></i></span>
     <span class="custom-theme-pill"></span>
     <span class="custom-theme-chat">
      <span class="custom-theme-bubble"></span>
      <span class="custom-theme-lines"><i></i><i></i></span>
     </span>
    </span>
    ${removeBtn}
    <span class="custom-theme-name">${escapeHtml(name)}</span>
   </div>`;
 }

 render() {
  const items = Look.customThemes?.() || [];
  const active = Look.activeCustom?.() || '';
  if (!items.length) {
   this.grid.innerHTML = '';
   this.grid.hidden = true;
   return;
  }
  this.grid.hidden = false;
  this.grid.innerHTML = [
   this.cardHtml(null, !active),
   ...items.map(item => this.cardHtml(item, active === item.id)),
  ].join('');
 }
}

const GLIDE = { duration: 560, step: 28, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

class LookSettings {
 constructor(root) {
  root.insertAdjacentHTML('beforeend', LOOK_PARTS.map(part => `
   <div class="settings-row look-row" data-part="${part}">
    <div class="look-head">
     <span class="settings-label" id="look-${part}">${escapeHtml(I18n.t(`settings.look.${part}`))}</span>
     <span class="look-note"><span class="look-theme"></span><span class="look-name"></span></span>
    </div>
    <div class="look-swatches" role="radiogroup" aria-labelledby="look-${part}"></div>
   </div>`).join(''));
  this.rows = [...root.querySelectorAll('.look-row')];
  for (const row of this.rows) {
   const part = row.dataset.part, box = row.querySelector('.look-swatches');
   box.addEventListener('click', event => {
    const swatch = event.target.closest('.look-swatch');
    if (swatch) Look.set(part, swatch.dataset.id);
   });
   box.addEventListener('keydown', event => this.onKey(event, part, box));
  }
  root.insertAdjacentHTML('beforeend', `
   <div class="settings-row look-row contrast-row">
    <div class="look-head">
     <label class="settings-label" for="look-contrast">${escapeHtml(I18n.t('settings.look.contrast'))}</label>
     <span class="look-note"><span class="look-theme"></span><span class="look-name"></span></span>
    </div>
    <div class="appearance-slider">
     <input id="look-contrast" class="appearance-range" type="range" min="0" max="100" step="1" value="0">
    </div>
   </div>`);
  this.contrastRow = root.querySelector('.contrast-row');
  this.contrastInput = this.contrastRow.querySelector('.appearance-range');
  this.contrastInput.addEventListener('input', () => {
   const val = Number(this.contrastInput.value);
   Look.setContrast(val, { notify: false });
   this.paintContrast(val);
  });
  this.contrastInput.addEventListener('change', () => Look.setContrast(Number(this.contrastInput.value)));
  this.contrastInput.addEventListener('dblclick', () => {
   this.contrastInput.value = '0';
   Look.setContrast(0);
  });
  Look.onChange(() => this.render());
  this.render();
 }

 paintContrast(val) {
  if (!this.contrastRow) return;
  this.contrastInput.value = String(val);
  this.contrastInput.style.setProperty('--pct', `${val}%`);
  this.contrastRow.querySelector('.look-theme').textContent = I18n.t(`settings.look.${Look.theme}`);
  this.contrastRow.querySelector('.look-name').textContent = val === 0 ? I18n.t('look.stock') : `+${val}%`;
 }

 // The swatches are drawn anew when the theme changes (each theme has its own grounds), and only marked otherwise.
 render() {
  const theme = Look.theme;
  for (const row of this.rows) {
   const part = row.dataset.part, box = row.querySelector('.look-swatches'), options = Look.options(part), now = Look.get(part);
   const fresh = box.dataset.theme !== theme;
   if (fresh) {
    box.dataset.theme = theme;
    box.innerHTML = options.map(item => {
     const name = escapeHtml(I18n.t(`look.${item.id}`));
     const paint = item.bg && !(part === 'accent' && item.neutral)
      ? ` style="background: rgb(${item.bg.join(', ')})${item.fg ? `; color: rgb(${item.fg.join(', ')})` : ''}"` : '';
     return `<button type="button" class="look-swatch${item.bg ? '' : ' is-stock'}" role="radio" data-id="${item.id}" aria-label="${name}" title="${name}"${paint}>${part === 'bubble' ? 'Aa' : ''}</button>`;
    }).join('') + '<i class="look-gap" aria-hidden="true" hidden></i>';
   }
   this.arrange(box, part, !fresh);
   for (const swatch of box.querySelectorAll('.look-swatch')) {
    const on = swatch.dataset.id === now;
    swatch.setAttribute('aria-checked', String(on));
    swatch.tabIndex = on ? 0 : -1;
   }
   row.querySelector('.look-theme').textContent = I18n.t(`settings.look.${theme}`);
   row.querySelector('.look-name').textContent = I18n.t(`look.${now}`);
  }
  this.paintContrast(Look.getContrast?.() || 0);
 }

 // The colours that go with what is picked in the other row stand first, right after Default, and a fine line parts
 // them from the rest: pick a ground and the messages that suit it come forward, pick a message and its grounds do.
 // They glide to their places. The row a colour was just picked in keeps its order, so nothing moves under the pointer.
 arrange(box, part, glide) {
  const all = [...box.querySelectorAll('.look-swatch')], gap = box.querySelector('.look-gap');
  const by = id => all.find(swatch => swatch.dataset.id === id);
  const usual = Look.options(part).map(item => by(item.id)), first = Look.suited(part).map(by).filter(Boolean);
  const order = [usual[0], ...first, ...usual.slice(1).filter(swatch => !first.includes(swatch))];
  if (first.length) order.splice(1 + first.length, 0, gap);
  const now = [...box.children].filter(el => el !== gap || !gap.hidden);
  if (order.length === now.length && order.every((el, k) => el === now[k])) return;
  const was = glide && !matchMedia('(prefers-reduced-motion: reduce)').matches ? new Map(all.map(swatch => [swatch, swatch.getBoundingClientRect()])) : null;
  const shown = !gap.hidden;
  gap.hidden = !first.length;
  box.append(...order, ...(first.length ? [] : [gap]));
  if (!was) return;
  for (const swatch of all) swatch.getAnimations().forEach(animation => animation.id === 'look-glide' && animation.cancel());
  all.forEach(swatch => {
   const a = was.get(swatch), b = swatch.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
   if (!dx && !dy) return;
   // Those that come forward set out first, one after another; the rest make room.
   const k = first.indexOf(swatch), delay = k >= 0 ? k * GLIDE.step : first.length * GLIDE.step;
   const flight = swatch.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: GLIDE.duration, delay, easing: GLIDE.easing, fill: 'backwards', id: 'look-glide' });
   // Those that come forward pass over the ones making room.
   swatch.classList.toggle('is-forward', k >= 0);
   const land = () => swatch.classList.remove('is-forward');
   flight.finished.then(land, land);
  });
  if (!gap.hidden && !shown) gap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GLIDE.duration, delay: GLIDE.duration / 2, easing: 'ease', fill: 'backwards' });
 }

 onKey(event, part, box) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const all = [...box.querySelectorAll('.look-swatch')], at = all.findIndex(swatch => swatch.dataset.id === Look.get(part));
  const next = all[(at + step + all.length) % all.length];
  Look.set(part, next.dataset.id);
  next.focus();
 }
}

// Settings → Appearance, under the colours: pictures of the user's own under the chat (backdrops.js). Each is a small
// square, as a chat's photo is in the list of chats; none, the chat's ground alone. Like the colours, the pick is the
// theme's on screen. A picture is taken out with the cross on its corner; the plus adds more, several at once.
const PLUS_SMALL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
const CROSS = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5"/></svg>';
const SAID = 4200;

class PictureSettings {
 constructor(root) {
  root.insertAdjacentHTML('beforeend', `
   <div class="settings-row look-row picture-row">
    <div class="look-head">
     <span class="settings-label" id="look-picture">${escapeHtml(I18n.t('settings.look.picture'))}</span>
     <span class="look-note"><span class="look-theme"></span><span class="look-name"></span></span>
    </div>
    <div class="picture-tiles" role="radiogroup" aria-labelledby="look-picture"></div>
    <div class="picture-dim" hidden>
     <div class="picture-dim-head">
      <label class="picture-dim-label" for="picture-dim-range">${escapeHtml(I18n.t('settings.look.picture.dim'))}</label>
      <span class="picture-dim-value"></span>
     </div>
     <div class="appearance-slider">
      <input id="picture-dim-range" class="appearance-range" type="range" min="0" max="92" step="1" value="70">
     </div>
    </div>
    <p class="settings-hint picture-said" aria-live="polite"></p>
    <input class="picture-file" type="file" accept="image/*" multiple hidden>
   </div>`);
  const row = this.row = root.querySelector('.picture-row');
  this.box = row.querySelector('.picture-tiles');
  this.dimBox = row.querySelector('.picture-dim');
  this.dimInput = row.querySelector('#picture-dim-range');
  this.dimValue = row.querySelector('.picture-dim-value');
  this.file = row.querySelector('.picture-file');
  this.said = row.querySelector('.picture-said');
  this.dimInput.addEventListener('input', () => {
   const val = Number(this.dimInput.value);
   Backdrops.setDim?.(val, { dragging: true });
   this.paintDim(val);
  });
  this.dimInput.addEventListener('change', () => Backdrops.endDim?.());
  this.dimInput.addEventListener('dblclick', () => {
   const def = Backdrops.defaultDim?.() ?? 70;
   Backdrops.setDim?.(def);
   this.paintDim(def);
  });
  this.box.addEventListener('click', event => {
   if (event.target.closest('.picture-remove')) { Backdrops.remove(event.target.closest('.picture-item').dataset.id); return; }
   if (event.target.closest('.picture-add')) { this.file.click(); return; }
   const tile = event.target.closest('.picture-tile');
   if (tile) Backdrops.pick(tile.dataset.id);
  });
  this.box.addEventListener('keydown', event => this.onKey(event));
  this.file.addEventListener('change', () => this.add());
  Backdrops.onChange(() => this.render());
  Backdrops.ready()?.then(() => this.render());
  this.render();
 }

 render() {
  const items = Backdrops.items, now = Backdrops.get(), key = items.map(item => item.id).join(',');
  if (this.box.dataset.key !== key) {
   this.box.dataset.key = key;
   const none = `<button type="button" class="picture-tile is-none" role="radio" data-id="" aria-label="${escapeHtml(I18n.t('look.picture.none'))}" title="${escapeHtml(I18n.t('look.picture.none'))}"></button>`;
   const own = items.map(item => `
    <span class="picture-item" data-id="${escapeHtml(item.id)}">
     <button type="button" class="picture-tile" role="radio" data-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(I18n.t('look.picture.own'))}" style="background-image: url(&quot;${item.thumb}&quot;)"></button>
     <button type="button" class="picture-remove" aria-label="${escapeHtml(I18n.t('look.picture.remove'))}" title="${escapeHtml(I18n.t('look.picture.remove'))}">${CROSS}</button>
    </span>`).join('');
   const add = `<button type="button" class="picture-add" aria-label="${escapeHtml(I18n.t('look.picture.add'))}" title="${escapeHtml(I18n.t('look.picture.add'))}">${PLUS_SMALL}</button>`;
   this.box.innerHTML = none + own + add;
  }
  const full = items.length >= Backdrops.LIMIT.most;
  this.box.querySelector('.picture-add').hidden = full;
  for (const tile of this.box.querySelectorAll('.picture-tile')) {
   const on = tile.dataset.id === now;
   tile.setAttribute('aria-checked', String(on));
   tile.tabIndex = on ? 0 : -1;
  }
  this.row.querySelector('.look-theme').textContent = I18n.t(`settings.look.${Backdrops.theme}`);
  this.row.querySelector('.look-name').textContent = I18n.t(now ? 'look.picture.own' : 'look.picture.none');
  if (this.dimBox) {
   this.dimBox.hidden = !now;
   if (now) this.paintDim(Backdrops.getDim?.() ?? 70);
  }
 }

 paintDim(val) {
  if (!this.dimInput) return;
  this.dimInput.value = String(val);
  this.dimInput.style.setProperty('--pct', `${Math.round((val / 92) * 100)}%`);
  if (this.dimValue) this.dimValue.textContent = `${val}%`;
 }

 async add() {
  const files = [...this.file.files];
  this.file.value = '';
  if (!files.length) return;
  const { added, bad, left } = await Backdrops.add(files);
  const words = [bad ? I18n.t('look.picture.bad', { count: bad }) : '', left ? I18n.t('look.picture.full', { most: Backdrops.LIMIT.most }) : ''].filter(Boolean).join(' ');
  this.say(words);
  return added;
 }

 // A word under the row for a moment: what could not be added.
 say(text) {
  clearTimeout(this.saidTimer);
  this.said.textContent = text;
  this.said.classList.toggle('is-on', !!text);
  if (text) this.saidTimer = setTimeout(() => this.said.classList.remove('is-on'), SAID);
 }

 onKey(event) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step || !event.target.closest('.picture-tile')) return;
  event.preventDefault();
  const all = [...this.box.querySelectorAll('.picture-tile')], at = all.findIndex(tile => tile.dataset.id === Backdrops.get());
  const next = all[(at + step + all.length) % all.length];
  Backdrops.pick(next.dataset.id);
  next.focus();
 }
}

// Settings → Appearance → Size: how large the app is drawn. The main process fits it to the screen by itself (desktop/size.js);
// the steps pick a size by hand, and Fit screen hands it back. The keys Ctrl + / Ctrl − / Ctrl 0 change the same thing.
const MINUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9"/></svg>';
const PLUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9"/></svg>';
const SHIFT = { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

class SizeSettings {
 constructor(root, bridge) {
  this.bridge = bridge;
  this.state = null;
  const mac = window.openghost?.platform === 'darwin', key = mac ? '⌘' : 'Ctrl';
  const hint = I18n.t('settings.size.hint', { plus: `${key} +`, minus: `${key} −`, zero: `${key} 0` });
  root.insertAdjacentHTML('beforeend', `
   <div class="settings-row size-row">
    <div class="settings-text">
     <span class="settings-label" id="size-label">${escapeHtml(I18n.t('settings.size'))}</span>
     <p class="settings-hint">${escapeHtml(hint)}</p>
    </div>
    <div class="size-control" role="group" aria-labelledby="size-label">
     <button type="button" class="settings-button size-auto" aria-pressed="false">${escapeHtml(I18n.t('settings.size.auto'))}</button>
     <button type="button" class="size-step" data-step="-1" aria-label="${escapeHtml(I18n.t('settings.size.smaller'))}">${MINUS}</button>
     <span class="size-value" aria-live="polite"><span class="size-number"></span></span>
     <button type="button" class="size-step" data-step="1" aria-label="${escapeHtml(I18n.t('settings.size.larger'))}">${PLUS}</button>
    </div>
   </div>`);
  const row = root.querySelector('.size-row');
  this.auto = row.querySelector('.size-auto');
  this.value = row.querySelector('.size-value');
  this.steps = [...row.querySelectorAll('.size-step')];
  this.auto.addEventListener('click', () => this.state?.choice !== 'auto' && this.set('auto'));
  for (const button of this.steps) button.addEventListener('click', () => this.step(+button.dataset.step));
  bridge.onChange(state => this.render(state));
  bridge.get().then(state => state && this.render(state), () => {});
 }

 step(direction) {
  const { sizes, zoom } = this.state || {};
  if (!sizes) return;
  const next = direction > 0 ? sizes.find(size => size > zoom + 0.001) : sizes.findLast(size => size < zoom - 0.001);
  if (next) this.set(next);
 }

 set(choice) {
  this.bridge.set(choice).then(state => state && this.render(state), () => {});
 }

 render(state) {
  const before = this.state;
  this.state = state;
  const percent = `${Math.round(state.zoom * 100)}%`, number = this.value.querySelector('.size-number');
  this.auto.setAttribute('aria-pressed', String(state.choice === 'auto'));
  this.auto.classList.toggle('is-primary', state.choice === 'auto');
  this.steps[0].disabled = state.zoom <= state.sizes[0] + 0.001;
  this.steps[1].disabled = state.zoom >= state.sizes.at(-1) - 0.001;
  if (number.textContent === percent) return;
  // The number rolls the way the size went: up for larger, down for smaller.
  if (before && number.textContent && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
   const old = number.cloneNode(true), dir = state.zoom > before.zoom ? -1 : 1;
   old.classList.add('is-leaving');
   number.before(old);
   old.animate({ transform: ['none', `translateY(${dir * 70}%)`], opacity: [1, 0] }, SHIFT).finished.then(() => old.remove(), () => old.remove());
   number.animate({ transform: [`translateY(${-dir * 70}%)`, 'none'], opacity: [0, 1] }, SHIFT);
  }
  number.textContent = percent;
 }
}

window.AppearanceSettings = AppearanceSettings;
})();
