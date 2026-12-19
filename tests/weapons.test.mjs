import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makeGame,press} from './helpers.mjs';

test('death ray cancels charge and releases its beam when the owner dies',async()=>{
 for(const delay of [4,20]){
  const {game,sounds}=await makeGame();game.init(42,2);game.test_empty_arena();game.test_place(0,100,150,90);game.test_place(1,350,250,0);game.test_weapon(0,5);
  press(game,0,16);press(game,0,0,delay);assert.equal(game.ray(0,0),1);
  sounds.length=0;game.test_kill(0);game.tick();assert.equal(game.ray(0,0),0);assert.ok(sounds.includes(-9)&&sounds.includes(-14),'both charge and fire recordings are stopped');
 }
});

test('death-ray lock holds position and heading for keyboard and both mouse controls',async()=>{
 for(const controls of ['keyboard','mouse','fair-mouse']){
  const {game}=await makeGame();const id=controls==='keyboard'?0:2;
  game.init(42,id===2?3:2);game.test_empty_arena();game.settings(5,0,254,1,1,controls==='fair-mouse'?1:0);
  for(let i=0;i<game.state(5);i++)game.test_place(i,50+i*100,250,0);
  game.test_place(id,100,150,90);game.test_weapon(id,5);
  if(id===2)game.pointer(310,160,1);else game.input(id,1|8|16);
  game.tick();const before=[game.tank(id,0),game.tank(id,1),game.tank(id,2)];assert.equal(game.ray(id,0),1);
  let ticks=0;
  while(game.ray(id,0)&&ticks++<50){
   if(id===2)game.pointer(ticks%2?10:700,ticks%3?450:10,1);else game.input(id,1|8);
   game.tick();assert.deepEqual([game.tank(id,0),game.tank(id,1),game.tank(id,2)],before,`${controls}: held throughout charge, beam and decay`);
  }
  assert.equal(game.ray(id,0),0);assert.equal(ticks,46);
  game.tick();assert.notDeepEqual([game.tank(id,0),game.tank(id,1),game.tank(id,2)],before,`${controls}: resumes after the ray finishes`);
 }
});

test('all forty fragments from frag bombs and mines play one wall-impact sound each',async()=>{
 for(const weapon of [2,6]){
  const {game,sounds}=await makeGame();game.init(42,2);game.test_empty_arena();game.settings(5,0,254,1,1,0);
  game.test_place(0,100,150,90);game.test_place(1,350,250,0);game.test_weapon(0,weapon);press(game,0,16);
  if(weapon===2){press(game,0,0);press(game,0,16);}
  else {
   press(game,0,0,19);game.test_place(0,game.projectile(0,1),game.projectile(0,2),90);press(game,0,0,2);
   game.test_place(0,250,50,0);press(game,0,0,6);
  }
  for(let i=0;i<2;i++)game.test_place(i,-1000,-1000,0);
  press(game,0,0,110);
  assert.equal(sounds.filter(id=>id===26||id===27).length,40,`weapon ${weapon}: each fragment impacts once`);
  assert.ok(sounds.includes(26)&&sounds.includes(27),'uses both original impact recordings');
  press(game,0,0,30);assert.equal(sounds.filter(id=>id===26||id===27).length,40,'fading fragments do not repeat their sound');
 }
});

test('mine switches to its green/red arming loop at the original frame and freezes with simulation',async()=>{
 const {game}=await makeGame();game.init(42,2);game.test_empty_arena();game.test_place(0,100,150,90);game.test_place(1,350,250,0);game.test_weapon(0,6);
 press(game,0,16);assert.equal(game.projectile(0,14),1);
 press(game,0,0,18);assert.equal(game.projectile(0,14),1);
 press(game,0,0);assert.equal(game.projectile(0,14),2,'activation starts green');
 press(game,0,0,9);assert.equal(game.projectile(0,14),2);
 press(game,0,0);assert.equal(game.projectile(0,14),3,'the second ten-frame drawing is red');
 game.pause_game(1);press(game,0,0,25);assert.equal(game.projectile(0,14),3);
 game.pause_game(0);press(game,0,0,9);assert.equal(game.projectile(0,14),3);
 press(game,0,0);assert.equal(game.projectile(0,14),2,'twenty-frame animation repeats');
});
