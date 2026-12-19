import {assetURL, fetchAsset} from './resources.js';
import { createAudioPlayer } from './audio.js';
import { createRenderer } from './renderer.js';
import { createMenu } from './menu.js';
import { createClassicSettings } from './classic-settings.js';

export async function startGame() {
// Browser glue: input, Canvas presentation and audio. Game rules are in game.wasm.
const $=selector=>document.querySelector(selector);
const canvas=$('#game'),status=$('#status'),menu=$('#game-menu'),dialog=$('#settings-dialog');
let game,renderer,menuUI,classicSettings,joining=false,joined=[],running=false,mode=2,muted=false;
let settingsRequested=false,watchedRound=0;
let gearTimeline=[],gearTime=0,joiningTime=0,joiningDemo=1;
const pressed=new Set(),audio=createAudioPlayer();
const sound=id=>audio.play(id),unlockAudio=()=>audio.unlock();
function releaseInput() {
  pressed.clear();pointerHeld=false;pointerFire=0;
  if(game)for(let i=0;i<3;i++)game.input(i,0);
}
function requestSettings() {
 settingsRequested=!settingsRequested;
 gearTime=0;$('#stage-settings img').style.transform='';
 $('#stage-settings img').src=assetURL(`assets/interface/settings-${settingsRequested?2:1}.svg`);
 status.textContent=settingsRequested?(running?'Settings will open between rounds.':'Settings will open before the next battle.'):'Settings request cancelled.';
}
function showRequestedSettings() {
 if(!settingsRequested)return;
 settingsRequested=false;$('#stage-settings img').style.transform='';$('#stage-settings img').src=assetURL('assets/interface/settings-1.svg');openSettings();
}
function chooseMode(newMode) {
 mode=newMode;joining=true;joiningTime=0;joiningDemo=1;running=false;joined=Array(mode===3?3:mode===1?1:2).fill(false);menu.hidden=true;
 const panel=$('#joining');panel.hidden=false;panel.innerHTML='';
 const positions=mode===3?[[156.15,180.1],[356.15,180.1],[556.15,180.1]]:mode===1?[[356,180.1]]:[[236,180],[476.15,180.1]];
 positions.forEach(([x,y],i)=>{
  const el=document.createElement('div');el.className='join-control';el.dataset.player=i;el.dataset.joined='false';el.dataset.controls=mode===1?2:i+1;el.dataset.demoFrame='1';
  el.style.left=`${x/712*100}%`;el.style.top=`${y/490*100}%`;el.style.backgroundImage=`url("${assetURL(`assets/interface/controls-${mode===1?2:i+1}.svg`)}")`;
  el.innerHTML=`<span class="join-name">Player ${i+1}</span><span class="join-press">${i===2?'Press left':mode===1||i===1?'Press M':'Press Q'}</span>`;
  panel.append(el);
 });
 status.textContent=mode===1?'Press M to join.':mode===2?'Press Q and M to join.':'Press Q, M and click the mouse to join.';
 unlockAudio();
}
function joinPlayer(id) {
 if(!joining||id>=joined.length||joined[id])return;joined[id]=true;sound(19);
 const el=$(`#joining [data-player="${id}"]`);el.dataset.joined='true';el.dataset.demoFrame='1';
 el.style.backgroundImage=`url("${assetURL(`assets/interface/controls-${mode===1?2:id+1}-${['red','green','blue'][id]}.svg`)}")`;
 if(joined.every(Boolean)){joining=false;$('#joining').hidden=true;start(mode);}
}
function start(newMode) {
  mode=newMode;const suppliedSeed=new URL(location.href).searchParams.get('seed');
  const seed=suppliedSeed===null?crypto.getRandomValues(new Uint32Array(1))[0]:Number(suppliedSeed);
  classicSettings.setMode(mode);game.init(seed>>>0,mode);applySettings();renderer.reset();running=true;
  menu.hidden=true;$('#joining').hidden=true;$('.stage-wrap').classList.toggle('mouse-player',mode===3);releaseInput();
  canvas.focus();status.textContent=mode===1?'Arrows to move · M to fire.':mode===2?'Player 1: ESDF / Q · Player 2: arrows / M.':'Player 1: ESDF / Q · Player 2: arrows / M · Player 3: mouse / click.';
  watchedRound=game.state(7);unlockAudio();showRequestedSettings();
}
function applySettings() {
  const form=$('#settings-form'),data=new FormData(form);
  const selected=data.getAll('weapon').filter(value=>mode!==1||value==='1');
  let mask=0;for(const value of selected)mask|=1<<Number(value);
  game.settings(Number(data.get('bullets')),Number(data.get('crates')),mask,Number(data.get('frequency')),data.has('smooth')?1:0,data.has('mouse')?1:0);
}
// Remove settings saved by earlier versions; each load uses the form defaults.
try {localStorage.removeItem('tanktrouble-settings');}catch{}
for(const button of document.querySelectorAll('[data-mode]'))button.addEventListener('click',()=>chooseMode(Number(button.dataset.mode)));
function toggleSound() {
 muted=!muted;audio.mute(muted);$('#stage-sound').setAttribute('aria-pressed',String(muted));$('#stage-sound img').src=assetURL(`assets/interface/sound-${muted?1:2}.svg`);if(!muted)unlockAudio();
}
function openSettings() {
 game.pause_game(1);releaseInput();renderer.draw(true);$('#settings-blank').hidden=false;classicSettings.show(mode);dialog.show();
}
$('#settings-form').addEventListener('submit',event=>{event.preventDefault();applySettings();dialog.close();});
$('#defaults').addEventListener('click',()=>$('#settings-form').reset());
dialog.addEventListener('close',()=>{$('#settings-blank').hidden=true;game.pause_game(0);releaseInput();canvas.focus();});
dialog.addEventListener('cancel',event=>event.preventDefault());
const allKeys=new Set(['KeyE','KeyD','KeyS','KeyF','KeyQ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyM']);
window.addEventListener('keydown',event=>{
  if(dialog.open)return;
  if(event.code==='Space'&&!event.repeat){event.preventDefault();requestSettings();return;}
  if(event.code==='KeyA'&&!event.repeat){toggleSound();return;}
  if(joining){if(event.code==='KeyQ'&&mode!==1)joinPlayer(0);if(event.code==='KeyM')joinPlayer(mode===1?0:1);event.preventDefault();return;}
  if(!running||dialog.open||!allKeys.has(event.code))return;
  event.preventDefault();pressed.add(event.code);
});
window.addEventListener('keyup',event=>{pressed.delete(event.code);});
window.addEventListener('blur',releaseInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseInput();});
let pointerX=356,pointerY=245,pointerFire=0,pointerHeld=false;
function updatePointer(event) {
 const box=canvas.getBoundingClientRect();pointerX=(event.clientX-box.left)*712/box.width;pointerY=(event.clientY-box.top)*490/box.height;
 pointerFire=pointerHeld&&!dialog.open&&event.clientX>=box.left&&event.clientX<box.right&&event.clientY>=box.top&&event.clientY<box.bottom?1:0;
}
window.addEventListener('pointermove',event=>{updatePointer(event);game?.pointer(pointerX,pointerY,pointerFire);});
$('#joining').addEventListener('pointerdown',event=>{if(mode===3&&event.button===0)joinPlayer(2);});
$('#stage-settings').addEventListener('click',requestSettings);
$('#stage-sound').addEventListener('click',toggleSound);
canvas.addEventListener('pointerdown',event=>{if(running&&!dialog.open&&event.button===0){event.preventDefault();canvas.focus();pointerHeld=true;updatePointer(event);unlockAudio();}});
window.addEventListener('pointerup',()=>{pointerHeld=false;pointerFire=0;});
canvas.addEventListener('pointercancel',()=>{pointerHeld=false;pointerFire=0;});
$('#settings-blank').addEventListener('pointerdown',event=>event.preventDefault());
canvas.addEventListener('contextmenu',event=>event.preventDefault());
function keyboard(keys) {return keys.reduce((bits,key,index)=>bits|(pressed.has(key)?1<<index:0),0);}
let previous=performance.now(),accumulator=0;
function animate(now) {
  const elapsed=Math.min(200,now-previous);previous=now;menuUI?.update(elapsed);classicSettings?.update(elapsed);
  if(joining){
    joiningTime+=elapsed;const frame=Math.floor(joiningTime/40)%24<12?1:13;
    if(frame!==joiningDemo){joiningDemo=frame;for(const el of $('#joining').children)if(el.dataset.joined==='false'){el.dataset.demoFrame=String(frame);el.style.backgroundImage=`url("${assetURL(`assets/interface/controls-${el.dataset.controls}${frame===13?'-pressed':''}.svg`)}")`;}}
  }
  if(settingsRequested&&gearTimeline.length){gearTime+=elapsed;$('#stage-settings img').style.transform=`matrix(${gearTimeline[Math.floor(gearTime/40)%gearTimeline.length].join(',')})`;}
  if(running&&!dialog.open) {
    accumulator+=elapsed;
    while(accumulator>=40) {
      game.input(0,keyboard(mode===1?['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyM']:['KeyE','KeyD','KeyS','KeyF','KeyQ']));
      game.input(1,mode===1?0:keyboard(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyM']));
      game.pointer(pointerX,pointerY,pointerFire);game.tick();accumulator-=40;
      if(game.state(7)!==watchedRound){watchedRound=game.state(7);releaseInput();showRequestedSettings();if(dialog.open)break;}
    }
    renderer.draw();
  } else {accumulator=0;if(running&&dialog.open)renderer.draw(true);}
  requestAnimationFrame(animate);
}
try {
  const imports={env:{sin:Math.sin,cos:Math.cos,atan2:Math.atan2,sqrt:Math.sqrt,sound}};
  const result=await WebAssembly.instantiateStreaming(fetchAsset('game.wasm'),imports);
  game=result.instance.exports;game.init(1,2);
  gearTimeline=await (await fetchAsset('assets/interface/settings-timeline.json')).json();
  await Promise.all([1,2,3].flatMap(frame=>['','-pressed'].map(async state=>{const img=new Image();img.src=assetURL(`assets/interface/controls-${frame}${state}.svg`);await img.decode();})));
  $('#settings-form').reset();
  classicSettings=await createClassicSettings(dialog,$('#settings-form'),()=>sound(16));renderer=await createRenderer(canvas,game);menuUI=await createMenu(menu);renderer.draw();applySettings();
  $('#loading').hidden=true;menu.hidden=false;
  // Read-only public diagnostics for comparing seeded native runs.
  window.tankTrouble=Object.freeze({get mode(){return mode;},menuSnapshot(){return menuUI.snapshot();},get joining(){return joining;},snapshot(){return{pointer:{x:pointerX,y:pointerY,fire:pointerFire},settingsRequested,settingsOpen:dialog.open,round:game.state(7),frame:game.state(6),width:game.state(0),height:game.state(1),scale:game.state(2),paused:Boolean(game.state(14)),tanks:Array.from({length:game.state(5)},(_,i)=>({x:game.tank(i,0),y:game.tank(i,1),angle:game.tank(i,2),alive:Boolean(game.tank(i,3)),weapon:game.tank(i,4),score:game.tank(i,6)}))};}});
  requestAnimationFrame(animate);
} catch(error) {
  $('#loading').textContent=`Unable to start: ${error.message}`;status.textContent='Reload the page to try again.';console.error(error);
}

}
