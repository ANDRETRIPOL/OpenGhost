(() => {
'use strict';

const HOVER_TILT = 14;

class SearchButton extends IconButton {
 constructor(){
  super(`
   <svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="30 30 60 60" fill="none" aria-hidden="true">
    <g class="glyph">
     <g class="lens" stroke="currentColor" stroke-linecap="round">
      <circle cx="54.5" cy="54.5" r="15.5"/>
      <path d="M65.5 65.5 81 81"/>
      <circle class="read" cx="54.5" cy="54.5" r="15.5" pathLength="100" transform="rotate(-90 54.5 54.5)"/>
      <path class="star" d="M54.5 45.800C55.300 51.900 57.100 53.700 63.200 54.500 57.100 55.300 55.300 57.100 54.500 63.200 53.700 57.100 51.900 55.300 45.800 54.500 51.900 53.700 53.700 51.900 54.500 45.800Z"/>
     </g>
    </g>
   </svg>`,{tilt:[230,27]},`button{border-radius:50%}.lens{stroke-width:var(--icon-stroke,6)}
   /* The chats being read: the rim of the magnifier is the scale. It stands back, and a warm light goes round it as far as
      the reading has come; inside, a star breathes. */
   .lens>circle:first-child{transition:opacity .6s ease}.read{stroke:rgb(var(--read-rgb,217,178,122));stroke-dasharray:0 100;opacity:0;transition:stroke-dasharray .9s cubic-bezier(.3,.7,.3,1),opacity .6s ease}
   .star{fill:rgb(var(--read-rgb,217,178,122));stroke:none;opacity:0;transform:scale(.4);transform-origin:54.5px 54.5px;transition:opacity .8s ease,transform .8s cubic-bezier(.34,1.5,.5,1)}
   :host([reading]) .lens>circle:first-child{opacity:.26}:host([reading]) .read{opacity:1}:host([reading]) .star{opacity:1;transform:none;animation:breathe 2.4s ease-in-out .8s infinite alternate}
   @keyframes breathe{from{opacity:1;transform:none}to{opacity:.4;transform:scale(.62) rotate(18deg)}}@media (prefers-reduced-motion:reduce){:host([reading]) .star{animation:none}}`);
  this.ring=this.shadowRoot.querySelector('.read');
  this.lens=this.shadowRoot.querySelector('.lens');
 }
 // How far the reading has come, 0 to 1, or null when nothing is read.
 set progress(share){
  const on=share!==null&&share!==undefined;
  if(on){this.ring.style.strokeDasharray=`${(Math.max(.02,Math.min(1,share))*100).toFixed(1)} 100`;this.setAttribute('reading','');clearTimeout(this.rest)}
  else if(this.hasAttribute('reading')){this.ring.style.strokeDasharray='100 0';clearTimeout(this.rest);this.rest=setTimeout(()=>this.removeAttribute('reading'),1100)}
  this.title=on?`${I18n.t('search.sense.reading')}: ${Math.floor(share*100)}%`:'';
 }
 defaultLabel(){return I18n.t('search')}
 activate(e){this.dispatchEvent(new CustomEvent('search-open',{bubbles:true,composed:true,detail:{pointerType:e.pointerType||''}}))}
 targets(hover,reduced){return {tilt:reduced?0:hover}}
 render(v){this.lens.setAttribute('transform',`rotate(${-HOVER_TILT*v.tilt} 54.5 54.5)`)}
}
if(!customElements.get('search-button'))customElements.define('search-button',SearchButton);
})();
