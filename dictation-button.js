(() => {
 'use strict';
 class DictationButton extends window.IconButton {
  static get observedAttributes(){return [...super.observedAttributes,'data-phase'];}
  constructor(){
   super('<svg class="icon" viewBox="30 30 60 60" fill="none" aria-hidden="true"><g class="glyph"><g class="mic" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><rect x="51" y="35" width="18" height="32" rx="9"/><path d="M43 57v5a17 17 0 0 0 34 0v-5M60 79v8m-8 0h16"/></g><rect class="stop" x="48" y="48" width="24" height="24" rx="5" fill="currentColor"/><circle class="spinner" cx="60" cy="60" r="20" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-dasharray="86 126"/></g></svg>',{shape:[240,26]},'.mic,.stop,.spinner{transform-box:fill-box;transform-origin:center;transition:opacity .16s ease,transform .28s var(--motion-easing,cubic-bezier(.32,.72,0,1));pointer-events:none}.stop,.spinner{opacity:0;transform:scale(.62)}button{border-radius:calc(var(--icon-button-size,34px)/2);transition:color .2s ease,background-color .2s ease}button:hover,button:focus-visible{background:rgba(var(--fg-rgb),.06)}:host([data-phase=recording]) button{background:rgb(var(--send-end-bg,var(--danger-rgb)));color:rgb(var(--send-end-ink,255,255,255))}:host([data-phase=recording]) .mic,:host([data-phase=starting]) .mic,:host([data-phase=recognizing]) .mic{opacity:0;transform:scale(.7)}:host([data-phase=recording]) .stop{opacity:1;transform:scale(1)}:host([data-phase=starting]) .spinner,:host([data-phase=recognizing]) .spinner{opacity:1;transform:scale(1);animation:dictation-spin 1.15s linear infinite}:host([data-phase=starting]) button,:host([data-phase=recognizing]) button{background:rgba(var(--fg-rgb),.07)}@keyframes dictation-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.mic,.stop,.spinner,button{transition:none!important;animation:none!important}}');
  }
  get disabled(){return this.hasAttribute('disabled');}
  set disabled(v){this.toggleAttribute('disabled',!!v);}
  defaultLabel(){return this.getAttribute('label')||'Dictation';}
  sync(){if(this.button){const phase=this.dataset.phase;this.button.setAttribute('aria-pressed',String(phase==='recording'));}}
 }
 customElements.define('dictation-button',DictationButton);
})();