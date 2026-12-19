import {readFile} from 'node:fs/promises';
export async function makeGame(testing=true) {
 const sounds=[];
 const {instance}=await WebAssembly.instantiate(await readFile(testing?'build/game-test.wasm':'build/game.wasm'),{env:{sin:Math.sin,cos:Math.cos,atan2:Math.atan2,sqrt:Math.sqrt,sound:id=>sounds.push(id)}});
 // Synthetic rectangular body for simulation tests that run without artwork.
 const game=instance.exports;
 const masks=new Uint8Array(game.memory.buffer,game.collision_masks(),43*360*560/8);
 for(let y=178;y<502;y++)masks.fill(255,y*45+7,y*45+38);
 for(let i=1;i<43;i++)masks.copyWithin(i*45*560,0,45*560);
 return {game,sounds};
}
export function seeded(seed) { let state=seed>>>0||1;return()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return(state>>>0)/4294967296;}; }
export function press(game,id,bits,frames=1) {game.input(id,bits);for(let i=0;i<frames;i++)game.tick();}
export function activeProjectiles(game,type) {return Array.from({length:512},(_,i)=>i).filter(i=>game.projectile(i,0)&&(type===undefined||game.projectile(i,3)===type));}
