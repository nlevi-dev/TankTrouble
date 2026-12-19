import {fetchAsset} from './resources.js';
// Original settings artwork and slider behavior; browser controls provide keyboard access.
export async function createClassicSettings(dialog,form,onSwitch=()=>{}) {
 const art=document.createElement('div');art.className='classic-settings-art';art.innerHTML=await fetchAsset('assets/interface/settings-panel.svg').then(r=>r.text());form.prepend(art);
 const svg=art.firstElementChild;svg.setAttribute('viewBox','0 0 294.2 246');
 const ids=new Map([...svg.querySelectorAll('[id]')].map(e=>[e.id,'panel-'+e.id]));
 for(const el of svg.querySelectorAll('*'))for(const attr of [...el.attributes]) {
  let value=attr.value;if(attr.name==='id')value=ids.get(value);
  else{value=value.replace(/url\(#([^)]*)\)/g,(_,id)=>`url(#${ids.get(id)||id})`);if(attr.localName==='href'&&value.startsWith('#'))value='#'+ids.get(value.slice(1));}
  if(value!==attr.value){if(attr.namespaceURI)el.setAttributeNS(attr.namespaceURI,attr.name,value);else el.setAttribute(attr.name,value);}
 }
 const spec=[['laser',1,-104.75,-80],['frag',2,-104.75,-60],['gatling',3,25.25,-80],['homing',4,25.25,-60],['deathRay',5,-104.75,-40],['mine',6,25.25,-40],['remote',7,-104.75,-20],['newMouseControl','mouse',-104.8,33],['smoothCollision','smooth',-104.8,52]];
 const sliders=spec.map(([id,value,x,y])=>{
  const root=svg.querySelector(`#panel-${id}Slider`),ref=root.getAttributeNS('http://www.w3.org/1999/xlink','href');
  const symbol=svg.querySelector(ref),knob=symbol.querySelector('[id="panel-slider"]'),color=symbol.querySelector('[id="panel-color"]');
  const input=value==='mouse'||value==='smooth'?form.elements[value]:form.querySelector(`[name="weapon"][value="${value}"]`);
  const label=input.parentElement;label.classList.add('classic-toggle');label.style.left=`${(149.7+x-21)/294.2*100}%`;label.style.top=`${(128.5+y-6)/246*100}%`;
  const slider={input,knob,color,x:input.checked?-21:0,lastX:input.checked?-21:0,grab:false,slide:false,startX:0,startKnob:0};
  input.addEventListener('pointerdown',event=>{if(input.disabled)return;event.preventDefault();input.focus();input.setPointerCapture(event.pointerId);slider.grab=true;slider.slide=false;slider.startX=event.clientX;slider.startKnob=slider.x;});
  input.addEventListener('pointermove',event=>{if(!slider.grab)return;const delta=(event.clientX-slider.startX)/(dialog.getBoundingClientRect().width/294.2);if(Math.abs(delta)>2)slider.slide=true;if(slider.slide)slider.x=Math.min(0,Math.max(-21,slider.startKnob+delta));});
  input.addEventListener('pointerup',()=>{if(!slider.grab)return;input.checked=slider.slide?slider.x<-10.5:!input.checked;slider.grab=false;slider.slide=false;input.dispatchEvent(new Event('change',{bubbles:true}));});
  input.addEventListener('pointercancel',()=>{slider.grab=false;slider.slide=false;});
  input.addEventListener('click',event=>{if(event.detail)event.preventDefault();});
  return slider;
 });
 let elapsed=0,currentMode=2;
 function render(slider){slider.knob.setAttribute('transform',`translate(${slider.x} -6)`);slider.color.setAttribute('transform',`translate(${slider.x+10.5} -6)`);}
 function sync(){elapsed=0;for(const slider of sliders){slider.x=slider.lastX=slider.input.checked?-21:0;slider.grab=slider.slide=false;render(slider);}}
 function setMode(mode){
  currentMode=mode;
  for(const slider of sliders){
   slider.locked=mode===1&&slider.input.name==='weapon'&&slider.input.value!=='1';
   slider.input.disabled=false;slider.input.dataset.locked=String(slider.locked);
   if(mode===1&&slider.input.name==='weapon')slider.input.checked=slider.input.value==='1';
  }
  sync();
 }
 return {
  setMode,
  show(mode){if(currentMode!==mode)setMode(mode);for(const slider of sliders)if(slider.locked)slider.input.checked=false;sync();},
  update(ms){
   if(!dialog.open)return;elapsed+=ms;
   while(elapsed>=40){
    elapsed-=40;
    for(const slider of sliders){
     const previous=slider.lastX,target=slider.input.checked?-21:0;
     if(!slider.grab)slider.x+=(target-slider.x)*.8;
     if(slider.x<-20)slider.x=-21;if(slider.x>-1)slider.x=0;
     render(slider);
     if(previous!==slider.x&&(slider.x===0||slider.x===-21))onSwitch();
     slider.lastX=slider.x;
    }
    // The original solo panel rejects unavailable weapons after its child
    // sliders advance, producing a brief movement toward ON then back OFF.
    for(const slider of sliders)if(slider.locked)slider.input.checked=false;
   }
  }
 };
}
