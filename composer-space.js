(() => {
'use strict';

// The room the composer takes at the bottom of a chat, told to the chat as `--composer-space` whenever the composer
// changes height. The property does not pass down by itself (styles.css): only the few elements that stand clear of the
// composer take it, so a composer growing by a line, frame after frame, no longer has every message of a long chat
// styled anew.
const NAME = '--composer-space';

function watch(main, composer) {
 let told = '';
 const tell = () => {
  // While the field changes shape between Chat and Ghost (workspace-mode.js) the room is told once, as it will be.
  if (composer.__morphing) return;
  const gap = parseFloat(getComputedStyle(main).getPropertyValue('--composer-bottom-gap')) || 0;
  const roster = composer.querySelector('.multi-roster');
  const pill = composer.querySelector('.approval-pill:not(.is-leaving)');
  const rosterExtra = roster && !roster.hidden && roster.offsetHeight > 0 ? roster.offsetHeight : 0;
  const pillExtra = pill && !pill.hidden && pill.offsetHeight > 0 ? pill.offsetHeight + 10 : 0;
  const room = `${Math.ceil(composer.offsetHeight + rosterExtra + pillExtra + gap)}px`;
  // Told by two watchers at once, or for a change that came to nothing, the same room is no news.
  if (room === told) return;
  told = room;
  main.style.setProperty(NAME, room);
  main.dispatchEvent(new Event('composer-space'));
 };
 const size = new ResizeObserver(tell);
 size.observe(composer);
 const seen = new WeakSet([composer]);
 const attach = () => {
  for (const sel of ['.multi-roster', '.approval-pill']) {
   const node = composer.querySelector(sel);
   if (node && !seen.has(node)) { seen.add(node); size.observe(node); }
  }
 };
 attach();
 const mut = new MutationObserver(() => { attach(); tell(); });
 mut.observe(composer, { childList: true });
 composer.__updateSpace = tell;
 return { disconnect() { size.disconnect(); mut.disconnect(); } };
}

window.ComposerSpace = { watch };
})();
