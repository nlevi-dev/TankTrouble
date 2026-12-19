import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {makeGame,seeded,press,activeProjectiles} from './helpers.mjs';

test('seeded rounds are repeatable and spawn distinct reachable tanks',async()=>{
 const {game:a}=await makeGame(),{game:b}=await makeGame();
 for(let seed=1;seed<80;seed++)for(const mode of [1,2,3]) {
  a.init(seed,mode);b.init(seed,mode);
  for(let f=0;f<15;f++)assert.equal(a.state(f),b.state(f));
  assert.ok(a.state(0)>=4&&a.state(0)<=12);assert.ok(a.state(1)>=4&&a.state(1)<=10);
  assert.ok(a.state(13)>=2*a.state(5));
  const cells=[];
  for(let i=0;i<a.state(5);i++) {
   const x=Math.floor(a.tank(i,0)/a.state(2)),y=Math.floor(a.tank(i,1)/a.state(2));
   assert.equal(a.test_wall(a.tank(i,0),a.tank(i,1)),0);
   const cell=x+y*a.state(0);assert.ok(!cells.includes(cell));cells.push(cell);
   assert.ok(a.test_distance(cells[0],cell)<1000);
  }
 }
});
async function emptyGame() {
 const result=await makeGame();const {game}=result;game.init(777,2);game.test_empty_arena();
 game.test_place(0,100,150,90);game.test_place(1,350,250,0);return result;
}
test('forward/reverse speeds and ten-degree steering match GameTank constants',async()=>{
 const {game}=await emptyGame();
 press(game,0,1);assert.ok(Math.abs(game.tank(0,0)-104)<1e-8);assert.ok(Math.abs(game.tank(0,1)-150)<1e-8);
 press(game,0,2);assert.ok(Math.abs(game.tank(0,0)-101.5)<1e-8);
 press(game,0,8);assert.equal(game.tank(0,2),100);
});
test('one shot per trigger release, at most five ordinary bullets',async()=>{
 const {game}=await emptyGame();
 press(game,0,16,5);assert.equal(game.tank(0,5),1);
 for(let i=0;i<8;i++){press(game,0,0);press(game,0,16);}
 assert.equal(game.tank(0,5),5);assert.equal(activeProjectiles(game,0).length,5);
});
test('ordinary bullets ricochet and can destroy their owner',async()=>{
 const {game}=await emptyGame();game.test_place(0,300,150,90);game.test_place(1,50,250,0);
 press(game,0,16);press(game,0,0,80);
 assert.equal(game.tank(0,3),0);assert.equal(game.tank(1,3),1);
});
test('125-frame end, 50-frame freeze and five-frame reset retain scores',async()=>{
 const {game}=await emptyGame();game.test_kill(1);
 for(let i=0;i<74;i++)game.tick();assert.equal(game.state(10),0);assert.equal(game.tank(0,6),0);
 game.tick();assert.equal(game.state(10),1);assert.equal(game.tank(0,6),1);
 for(let i=0;i<55;i++)game.tick();assert.equal(game.state(7),2);assert.equal(game.tank(0,6),1);
});
test('draws award nobody a point; pausing stops simulation',async()=>{
 const {game}=await emptyGame();game.test_kill(0);game.test_kill(1);
 for(let i=0;i<75;i++)game.tick();assert.equal(game.tank(0,6),0);assert.equal(game.tank(1,6),0);
 const frame=game.state(6);game.pause_game(1);for(let i=0;i<100;i++)game.tick();assert.equal(game.state(6),frame);
});
test('all seven special weapons execute in native Wasm',async()=>{
 for(let weapon=1;weapon<=7;weapon++) {
  const {game,sounds}=await emptyGame();game.test_weapon(0,weapon);press(game,0,16);
  if(weapon===5){press(game,0,0,15);assert.ok(sounds.includes(13),'death ray fires after charging');}
  else if(weapon===3){press(game,0,16,15);assert.ok(activeProjectiles(game,3).length>0,'gatling spins up');}
  else assert.ok(activeProjectiles(game,weapon).length>0,`weapon ${weapon}`);
 }
});
test('frag second press creates forty native fragments',async()=>{
 const {game}=await emptyGame();game.test_weapon(0,2);press(game,0,16);press(game,0,0);press(game,0,16);
 assert.equal(activeProjectiles(game,8).length,40);assert.equal(game.tank(0,4),0);
});
test('third mine restores the ordinary weapon',async()=>{
 const {game}=await emptyGame();game.test_weapon(0,6);
 for(let i=0;i<3;i++){press(game,0,16);press(game,0,0);}
 assert.equal(activeProjectiles(game,6).length,3);assert.equal(game.tank(0,4),0);
});
test('release binary exposes simulation but no testing mutation API',async()=>{
 const {game}=await makeGame(false);assert.equal(typeof game.tick,'function');assert.equal(game.test_weapon,undefined);
});

test('death ray damages targets through walls after its charge',async()=>{
 const {game}=await emptyGame();game.test_place(0,100,150,90);game.test_place(1,300,150,0);game.test_weapon(0,5);
 press(game,0,16);press(game,0,0,15);assert.equal(game.tank(1,3),0);assert.equal(game.tank(0,3),1);
});

test('all player modes survive long seeded simulations and round changes',async()=>{
 for(const mode of [1,2,3]) {
  const {game}=await makeGame();game.init(12345,mode);const rng=seeded(9981+mode);
  for(let f=0;f<3500;f++) {
   if(f%7===0)for(let id=0;id<game.state(5);id++)game.input(id,Math.floor(rng()*32));
   if(mode===3)game.pointer(20+rng()*670,20+rng()*370,f%15===0?1:0);
   game.tick();
   if(f%100===0)for(let id=0;id<game.state(5);id++)for(let field=0;field<10;field++)assert.ok(Number.isFinite(game.tank(id,field)),`mode ${mode}, frame ${f}, tank ${id}, field ${field}`);
  }
  assert.ok(game.state(7)>1,`mode ${mode} advances rounds`);
 }
});

test('all weapon movement samples match measurements from the running original',async()=>{
 const fixture=JSON.parse(await readFile('tests/fixtures/weapon-geometry.json','utf8'));
 const {game}=await emptyGame();
 for(const [weapon,name] of ['bullet','laser','frag','gatling','homing','deathRay','mine','remote'].entries()) {
  game.test_weapon(0,weapon);const expected=fixture.weapons[name].front;
  assert.equal(game.test_geometry(0,0,-1,0),expected.length);
  for(let i=0;i<expected.length;i++)for(let axis=0;axis<2;axis++)assert.equal(game.test_geometry(0,0,i,axis),expected[i][axis]);
 }
});
test('homing missiles cannot be fired again before the first missile expires',async()=>{
 const {game}=await emptyGame();game.test_weapon(0,4);press(game,0,16);press(game,0,0);press(game,0,16);
 assert.equal(activeProjectiles(game,4).length,1);
});
test('native turret recoil advances and returns to the original idle frame',async()=>{
 const {game}=await emptyGame();press(game,0,16);assert.equal(game.tank(0,10),1);
 press(game,0,0);assert.equal(game.tank(0,10),2);press(game,0,0);assert.equal(game.tank(0,10),3);press(game,0,0);assert.equal(game.tank(0,10),1);
});
test('explosion smoke and debris persist then fade without changing survivor state',async()=>{
 const {game,sounds}=await emptyGame();game.test_kill(0);
 const count=fn=>Array.from({length:fn===game.fx?256:24},(_,i)=>i).filter(i=>fn(i,0)).length;
 assert.equal(count(game.fx),10);assert.equal(count(game.wreckage),8);assert.ok(sounds.includes(1)&&sounds.includes(18));
 press(game,1,0,60);assert.ok(count(game.wreckage)<8);assert.equal(game.tank(1,3),1);
 press(game,1,0,70);assert.equal(count(game.wreckage),0);
});
test('pushing into walls creates skid smoke and rubble only with smooth collisions',async()=>{
 for(const smooth of [0,1]){
  const {game}=await emptyGame();game.settings(5,0,254,1,smooth,0);
  game.test_place(0,20,150,-90);press(game,0,1,16);
  assert.ok(game.tank(0,0)>10,'wall stops the tank');
  const types=()=>Array.from({length:256},(_,i)=>game.fx(i,0)?game.fx(i,6):0);
  assert.equal(types().includes(3),Boolean(smooth),'smooth contact emits smoke');
  assert.equal(types().includes(4),Boolean(smooth),'smooth contact scatters rubble');
  press(game,0,0,70);assert.ok(!types().some(t=>t===3||t===4),'wall effects fade after input stops');
 }
});
