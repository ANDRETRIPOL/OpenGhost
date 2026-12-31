(() => {
'use strict';

// The microphone in the message field. Under the pointer its head comes up a little from its cradle.
class VoiceButton extends IconButton {
 constructor(){
  super(`
   <svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="30 30 60 60" fill="none" aria-hidden="true">
    <g class="glyph" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
     <rect class="head" x="51" y="37" width="18" height="28" rx="9"/>
     <g class="cradle"><path d="M42.5 57.5a17.5 17.5 0 0 0 35 0"/><path d="M60 75v7.5"/></g>
    </g>
   </svg>`,{lift:[210,20]},`.glyph{stroke-width:calc(var(--icon-stroke,6)*.9)}`);
  this.head=this.shadowRoot.querySelector('.head');this.cradle=this.shadowRoot.querySelector('.cradle');
 }
 defaultLabel(){return I18n.t('voice.start')}
 activate(){this.dispatchEvent(new CustomEvent('voice',{bubbles:true,composed:true}))}
 targets(hover,reduced){return {lift:reduced?0:hover}}
 render(v){this.head.setAttribute('transform',`translate(0 ${-v.lift*2.6})`);this.cradle.setAttribute('transform',`translate(0 ${v.lift*1.2})`)}
}
// The same sign for a pencil, on a sheet of 60 by 60: the dust stands in it (voice-dust.js).
VoiceButton.draw=pen=>{
 pen.lineWidth=5.4;pen.lineCap=pen.lineJoin='round';pen.beginPath();pen.roundRect(21,7,18,28,9);pen.stroke();
 pen.stroke(new Path2D('M12.5 27.5a17.5 17.5 0 0 0 35 0M30 45v7.5'));
};
window.VoiceButton=VoiceButton;
if(!customElements.get('voice-button'))customElements.define('voice-button',VoiceButton);
})();
