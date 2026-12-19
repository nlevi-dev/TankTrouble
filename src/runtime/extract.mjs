import {movie} from './swf.mjs';
import {artwork, menu} from './art.mjs';
import {readFont} from './font.mjs';
import {shape} from './shapes.mjs';
import {sound, SOUND_FILES} from './sound.mjs';

// Symbol ids, frame numbers and registration boxes for Classic 4.03. These
// coordinates keep each animation aligned across frames with different bounds.
export async function extract(sources, files) {
  const [main,game,tank,crate,dog] = await Promise.all(sources.map(movie));
  const font = readFont(main.symbols.get(main.exports.get('Eurostile')));
  const library = {main,game,tank,crate,dog,font};
  const sprites = {}, timing = {}, encoder = new TextEncoder();
  function json(path, value) {
    files.set('assets/' + path + '.json', {type:'application/json',bytes:encoder.encode(JSON.stringify(value))});
  }
  function sprite(key, source, id, box, frame = 1, options) {
    const [width,height,originX,originY] = box;
    const url = 'assets/' + key + '.svg';
    const svg = artwork(library,source,id,frame,box,options);
    files.set(url, {type:'image/svg+xml',bytes:encoder.encode(svg)});
    sprites[key] = {width,height,originX,originY,url};
  }

  files.set('assets/fonts/Eurostile.otf', {type:'font/otf',bytes:font.bytes});
  SOUND_FILES.forEach((name, event) => {
    const {type,bytes,timing:clip} = sound(main.symbols.get(parseInt(name,10)));
    files.set('assets/audio/' + name,{type,bytes});
    if ([6,24,25].includes(event)) timing[event] = clip;
  });
  json('audio-timing',timing);

  sprite('tank/base',game,4,[61,81,30.5,40.5]);
  for (let frame=1; frame<=game.frames(68).length; frame++)
    sprite('tank/turret-'+frame,game,68,[75.25,109.5,37.5,76.05],frame);
  for (const [i,name] of ['laser','frag','gatling','homing','elToro','deathRay','mine','remote'].entries())
    sprite('crate/'+name,crate,13,[20,20,10,10],i+1);
  const missileBox = [7.7,10.5,3.8,6], mineBox = [61.5,53.25,30.75,23.55];
  for (const [name,id,box] of [
    ['bullet',98,[5,5,2.5,2.5]], ['frag',93,[7,7,3.45,3.5]], ['gatling',89,[2.5,2.5,1.25,1.25]],
    ['homing',87,missileBox], ['remote',75,missileBox], ['fragment',92,[2.85,2.5,1.5,1.65]],
    ['mine',83,mineBox]
  ]) sprite('projectile/'+name,main,id,box);
  for (const off of [false,true])
    sprite('projectile/mine-armed-'+(off?'off':'on'),main,83,mineBox,2,{off});
  for (const solo of [false,true])
    sprite('score/'+(solo?'laika':'tank'),tank,513,[130.6,70.2,64.6,48.15],1,{solo});

  const parts = {
    3:[26.7,20.55,19.85,8.4], 5:[29.05,18.8,23.55,12.8], 10:[115.3,128.45,30.75,107.35],
    14:[24.6,60.15,13,30], 16:[20.7,14.55,16.85,5.4], 18:[23.05,12.8,20.55,9.8],
    21:[13.3,12.45,6.65,6.25], 28:[109.3,122.45,27.75,104.35]
  };
  for (const [part,box] of Object.entries(parts)) {
    const id = Number(part);
    for (let i=1; i<=([10,28].includes(id)?3:1); i++) {
      sprite(`laika/${part}-${i}`,dog,id,box,i);
      if (id === 28) sprite(`laika/28-${i}-blink`,dog,id,box,i,{blink:true});
    }
  }
  sprite('laika/body-outline',dog,1,[102.5,158.7,69,42.25]);
  sprite('laika/body-fill',dog,11,[96.5,152.7,66,39.25]);
  json('laika/rig',{cylinderClip:shape(dog.symbols.get(12),[]).match(/ d="([^"]+)"/)[1]});

  sprite('interface/cross-1',main,100,[20,20,10,10]);
  for (const i of [1,2]) {
    sprite('interface/circle-'+i,main,103,[10.45,10.45,5.2,5.2],i);
    sprite('interface/settings-'+i,main,283,[21.3,21.3,10.65,10.65],i);
    sprite('interface/sound-'+i,main,336,[188.5,188.5,92.5,94.25],i);
  }
  for (const i of [1,2,3]) {
    const key = 'interface/controls-'+i, box = [250,118,125,60];
    sprite(key,main,371,box,i);
    sprite(key+'-pressed',main,371,box,i,{pressed:true});
    for (const [label,color] of [['red','#ff0000'],['green','#00ff00'],['blue','#0000ff']])
      sprite(key+'-'+label,main,371,box,i,{color});
  }
  sprite('interface/settings-panel',main,135,[294.2,246,149.7,128.5]);
  json('interface/settings-timeline',main.frames(281).map(frame => frame[0].matrix));
  sprite('interface/menu',main,0,[712,490,0,0]);
  sprite('interface/joining',main,0,[712,490,0,0],1,{joining:true});
  json('interface/menu',menu);
  json('sprites',sprites);
}
