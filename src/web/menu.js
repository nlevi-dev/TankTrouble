import {fetchAsset} from './resources.js';
// Native DOM presentation of the original menu animation (25 FPS).
export async function createMenu(container) {
 const [art,data]=await Promise.all([fetchAsset('assets/interface/menu.svg').then(r=>r.text()),fetchAsset('assets/interface/menu.json').then(r=>r.json())]);
 const holder=document.createElement('div');holder.className='menu-art';holder.innerHTML=art;
 // SVG exports use common ids such as 'settings'; scope them away from app controls.
 const ids=new Map([...holder.querySelectorAll('[id]')].map(e=>[e.id,'menu-'+e.id]));
 for(const element of holder.querySelectorAll('*'))for(const attribute of [...element.attributes]) {
  let value=attribute.value;
  if(attribute.name==='id')value=ids.get(value);
  else {
   value=value.replace(/url\(#([^)]*)\)/g,(_,id)=>`url(#${ids.get(id)||id})`);
   if(attribute.localName==='href'&&value.startsWith('#'))value='#'+(ids.get(value.slice(1))||value.slice(1));
  }
  if(value!==attribute.value){if(attribute.namespaceURI)element.setAttributeNS(attribute.namespaceURI,attribute.name,value);else element.setAttribute(attribute.name,value);}
 }
 for(const item of data)item.normal='#menu-'+item.normal.slice(1);

 holder.firstElementChild.setAttribute('viewBox','0 0 712 490');holder.firstElementChild.setAttribute('aria-hidden','true');container.prepend(holder);
 const svg=holder.firstElementChild;let elapsed=0;
 const modes=data.map(item=>({ ...item,phase:Math.random()*3.14,x:[142,356,570][item.mode-1],y:280,rot:0,scale:80,help:-item.helpHeight,dog:201.59,delay:5,hover:false,down:false,
   art:svg.querySelector(`[data-menu-mode="${item.mode}"]`),button:svg.querySelector(`[data-menu-button="${item.mode}"]`),panel:svg.querySelector(`[data-menu-help="${item.mode}"]`),
   hit:container.querySelector(`[data-mode="${item.mode}"]`)
 }));
 for(const item of modes) {
  item.hit.addEventListener('pointerenter',()=>item.hover=true);item.hit.addEventListener('pointerleave',()=>{item.hover=false;item.down=false;});
  item.hit.addEventListener('focus',()=>item.hover=true);item.hit.addEventListener('blur',()=>item.hover=false);
  item.hit.addEventListener('pointerdown',()=>item.down=true);item.hit.addEventListener('pointerup',()=>item.down=false);
 }
 const dog=svg.querySelector('[data-menu-laika]');
 const bones=Object.fromEntries(['head','headOutline','neckA','neckAOutline','neckB','neckBOutline','cylinder'].map(name=>[name,svg.querySelector('#menu-'+name)]));
 let emote='idle',counter=0,rotation=0,bobbing=0,targetRotation=0,targetBob=0,eye=0,emoteDelay=0,emoteReady=false,dogTicks=0;
 function expression(name){emote=name;counter=0;while(targetRotation>Math.PI*2){targetRotation-=Math.PI*2;rotation-=Math.PI*2;}while(targetBob>Math.PI*2){targetBob-=Math.PI*2;bobbing-=Math.PI*2;}}
 function animateDog(hover) {
  if(hover){
   if(emoteReady){emoteReady=false;expression(Math.random()>.5?'growl':'scoff');emoteDelay=120+Math.random()*120;}
   if(emoteDelay>0)emoteDelay--;else emoteReady=true;
  }
  let head=1;targetRotation=0;targetBob=counter;
  if(emote==='growl'){targetRotation=Math.PI/2+Math.random();targetBob=Math.PI/2+Math.random();head=3;if(counter>4)expression('idle');}
  else if(emote==='scoff'){targetRotation=Math.PI/2;targetBob=Math.PI/2+counter*10;head=2;if(counter>3)expression('idle');}
  counter+=.1;
  if(Math.floor(Math.random()*30)===0)eye=Math.floor(Math.random()*3);
  const blink=eye>0;if(blink)eye--;
  rotation+=(targetRotation-rotation)*.3;bobbing+=(targetBob-bobbing)*.3;
  const a=Math.sin(rotation),b=Math.sin(bobbing);
  for(const name of ['head','headOutline'])bones[name]?.setAttribute('transform',`translate(-17.25 ${-32.45+2*b}) rotate(${10*a})`);
  for(const name of ['neckA','neckAOutline'])bones[name]?.setAttribute('transform',`translate(-17.25 ${-32.45+3*b}) rotate(${4*a})`);
  for(const name of ['neckB','neckBOutline'])bones[name]?.setAttribute('transform',`translate(-17.25 ${-32.45+4*b}) rotate(${-2*a})`);
  bones.cylinder?.setAttribute('transform',`translate(-8.25 ${7.95+4*b}) rotate(${3*a})`);
  bones.head?.setAttributeNS('http://www.w3.org/1999/xlink','href',`#menu-laika28_${head}_${blink?'blink_':''}frame`);
  bones.headOutline?.setAttributeNS('http://www.w3.org/1999/xlink','href',`#menu-laika10_${head}_frame`);
  dogTicks++;
 }
 return {update(ms){if(container.hidden)return;elapsed+=ms;while(elapsed>=40){elapsed-=40;
  animateDog(modes[0].hover);
  for(const item of modes) {
   item.phase+=.075;const baseX=[142,356,570][item.mode-1];
   const targetX=baseX+(item.hover?0:Math.sin(item.phase*.77)*2.5),targetY=280+(item.hover?0:Math.cos(item.phase*.37)*2.5);
   const targetRot=item.hover?0:Math.sin(item.phase*.47)*2.5,targetScale=item.hover?(item.down?100:110):80+Math.cos(item.phase*.27)*2.5;
   item.x+=(targetX-item.x)*.7;item.y+=(targetY-item.y)*.7;item.rot+=(targetRot-item.rot)*.7;item.scale+=(targetScale-item.scale)*.9;
   if(item.hover){if(item.delay>0)item.delay--;}else item.delay=5;
   const show=item.hover&&item.delay===0;item.help+=((show?0:-item.helpHeight)-item.help)*.7;
   item.art.setAttribute('transform',`translate(${item.x} ${item.y}) rotate(${item.rot}) scale(${item.scale/100})`);
   item.button.setAttributeNS('http://www.w3.org/1999/xlink','href',item.hover?`#menu-hover${item.mode}_button`:item.normal);
   item.panel.setAttribute('transform',`translate(0 ${item.help})`);
   if(item.mode===1&&dog){item.dog+=((show?-42:201.59)-item.dog)*.7;dog.setAttribute('transform',`translate(35.95 ${item.dog}) scale(-.7859 .7859)`);}
  }
 }},snapshot(){return modes.map(({mode,scale,help,hover})=>({mode,scale,help,hover,...(mode===1?{laika:{emote,headTransform:bones.head?.getAttribute('transform'),ticks:dogTicks}}:{})}));}};
}
