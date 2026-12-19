import {fetchAsset} from './resources.js';
import { weaponPresentation } from './weapons.js';
// Presentation only. Original SVG art © Sublab Games and its creators.
export const COLORS = ['#ff0000', '#00ff00', '#0000ff'];
const WEAPONS = ['bullet', 'laser', 'frag', 'gatling', 'homing', 'deathRay', 'mine', 'remote'];
const TURRET = [1, 5, 7, 13, 17, 20, 35, 37];
export async function createRenderer(canvas, game) {
  const ctx=canvas.getContext('2d');
  const background=document.createElement('canvas');background.width=712;background.height=490;
  const bg=background.getContext('2d'),walls=document.createElement('canvas'),wall=walls.getContext('2d');walls.width=712;walls.height=490;
  const weapons=weaponPresentation(ctx,game);
  const sprites=await (await fetchAsset('assets/sprites.json')).json();
  const loaded=new Map();let pixelRatio=1;
  function resize() {
    const box=canvas.getBoundingClientRect(),width=Math.round(box.width*devicePixelRatio),height=Math.round(box.height*devicePixelRatio);
    if(width&&height&&(canvas.width!==width||canvas.height!==height)) {
      canvas.width=width;canvas.height=height;
      background.width=walls.width=width;background.height=walls.height=height;lastRound=-1;
    }
    pixelRatio=canvas.width/712;
    const verticalRatio=canvas.height/490;
    // Both rounded backing dimensions must include the complete logical stage.
    for(const context of [ctx,bg,wall])context.setTransform(pixelRatio,0,0,verticalRatio,0,0);
  }
  async function load(key,color) {
    const info=sprites[key];if(!info||!info.width||!info.height)return;
    const svg=await (await fetchAsset(info.url)).text();
    let data=color?svg.replaceAll('fill="#ffffff"',`fill="${color}"`):svg;
    const outlines=[];
    if(key.startsWith('tank/')) {
      const doc=new DOMParser().parseFromString(data,'image/svg+xml'),root=doc.documentElement;
      function visit(node,matrix) {
        const local=node.getAttribute('transform');if(local)matrix=matrix.multiply(new DOMMatrix(local));
        if(node.localName==='use'){const target=doc.getElementById((node.getAttributeNS('http://www.w3.org/1999/xlink','href')||'').slice(1));if(target)visit(target,matrix);}
        else if(node.localName==='path'&&node.hasAttribute('data-stroke-width')) {
          const path=new Path2D();path.addPath(new Path2D(node.getAttribute('d')),matrix);
          outlines.push({path,width:Number(node.getAttribute('data-stroke-width')),cache:new Map()});
        }else for(const child of node.children)visit(child,matrix);
      }
      for(const child of root.firstElementChild.children)visit(child,new DOMMatrix());
      for(const path of root.querySelectorAll('path[stroke]'))path.setAttribute('stroke','none');
      data=new XMLSerializer().serializeToString(doc);
    }
    const image=await decodeSVG(data);
    loaded.set(`${key}:${color||''}`,{image,outlines,...info});
  }
  const allColors=[...COLORS,'#262626','#666666'];
  await Promise.all(allColors.flatMap(color=>[
    load('tank/base',color),load('score/tank',color),
    ...Array.from({length:43},(_,i)=>i+1).map(frame=>load(`tank/turret-${frame}`,color))
  ]).concat(WEAPONS.slice(1).map(weapon=>load(`crate/${weapon}`)),...['bullet','frag','gatling','homing','mine','remote','fragment'].flatMap(name=>allColors.map(color=>load(`projectile/${name}`,color)))));
  await Promise.all([3,5,10,14,16,18,21,28].flatMap(char=>([10,28].includes(char)?[1,2,3]:[1]).map(frame=>load(`laika/${char}-${frame}`))));
  await Promise.all(['body-outline','body-fill'].map(name=>load(`laika/${name}`)));
  await Promise.all(allColors.flatMap(color=>['mine-armed-on','mine-armed-off'].map(name=>load(`projectile/${name}`,color))));
  const laikaRig=await (await fetchAsset('assets/laika/rig.json')).json(),cylinderClip=new Path2D(laikaRig.cylinderClip);
  await Promise.all([load('score/laika'),...[1,2,3].map(frame=>load(`laika/28-${frame}-blink`))]);
  await Promise.all(['cross-1','circle-1','circle-2'].map(key=>load(`interface/${key}`)));
  await buildMasks(game,sprites);
  await document.fonts.load('bold 18px Eurostile');await document.fonts.ready;
  function sprite(key,color,x,y,angle,size) {
    const p=loaded.get(`${key}:${color||''}`);if(!p)return;
    ctx.save();ctx.translate(x,y);ctx.rotate(angle*Math.PI/180);ctx.save();ctx.scale(size,size);
    ctx.drawImage(p.image,-p.originX,-p.originY);ctx.restore();
    // Keep Flash's hairlines visible after sprite and responsive stage scaling.
    for(const outline of p.outlines) {
      let path=outline.cache.get(size);if(!path){path=new Path2D();path.addPath(outline.path,new DOMMatrix().scale(size));outline.cache.set(size,path);}
      ctx.strokeStyle='#000';ctx.lineWidth=Math.max(outline.width*size,1);ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(path);
    }
    ctx.restore();
  }
  let lastRound=-1,dogFrame=-1,dogCounter=0,dogRotation=0,dogBobbing=0,dogEmote='idle',eye=0,previousAlive=[true,true];
  function maze() {
    const width=game.state(0),height=game.state(1),scale=game.state(2),half=game.state(11);
    const w=Math.floor(width*scale),h=Math.floor(height*scale);
    bg.clearRect(0,0,712,490);bg.fillStyle='#fff';bg.fillRect(0,0,712,490);
    bg.save();bg.translate(game.state(3),game.state(4));
    bg.fillStyle='#000';bg.fillRect(-half-1,-half-1,w+2*half+2,h+2*half+2);
    // Requested deviation: a continuous floor with no decorative tile grid.
    bg.fillStyle='#e6e6e6';bg.fillRect(0,0,w,h);
    bg.restore();wall.clearRect(0,0,712,490);wall.save();wall.translate(game.state(3),game.state(4));
    // Match point_wall's integer bounds exactly, including square end caps.
    wall.fillStyle='#4d4d4d';wall.beginPath();
    wall.rect(-half,-half,w+2*half,2*half);wall.rect(-half,h-half,w+2*half,2*half);
    wall.rect(-half,-half,2*half,h+2*half);wall.rect(w-half,-half,2*half,h+2*half);
    for(let x=0;x<width;x++)for(let y=0;y<height;y++) {
      const x1=Math.floor(x*scale),y1=Math.floor(y*scale),x2=Math.floor((x+1)*scale),y2=Math.floor((y+1)*scale);
      if(game.maze(x,y,1))wall.rect(x1-half,y2-half,x2-x1+2*half,2*half);
      if(game.maze(x,y,2))wall.rect(x1-half,y1-half,2*half,y2-y1+2*half);
    }
    wall.fill();wall.restore();
  }
  function drawEffects(belowWalls) {
    for(let i=0;i<game.state(22);i++)if(game.fx(i,0)>0&&([3,4,8].includes(game.fx(i,6))===belowWalls)) {
      const original=game.fx(i,6)>0;
      ctx.strokeStyle=original?'#'+Math.trunc(game.fx(i,4)).toString(16).padStart(6,'0'):'#444';
      ctx.globalAlpha=original?game.fx(i,7)/100:game.fx(i,0)/game.fx(i,5)*.4;
      const x=game.fx(i,1),y=game.fx(i,2),size=original?game.fx(i,8):1;
      ctx.lineWidth=original?game.fx(i,3)*size:game.fx(i,3)*2;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(game.fx(i,6)===8?size:0),y+(game.fx(i,6)===8?0:size));ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function drawMines(){
    for(let i=0;i<512;i++)if(game.projectile(i,0)&&game.projectile(i,3)===6){
      ctx.globalAlpha=game.projectile(i,13)/100;
      const frame=game.projectile(i,14),key=frame===2?'mine-armed-on':frame===3?'mine-armed-off':'mine';
      sprite(`projectile/${key}`,game.state(12)===1&&game.projectile(i,4)===1?'#666666':COLORS[game.projectile(i,4)],game.projectile(i,1),game.projectile(i,2),game.projectile(i,5),.25*game.state(2)/50);
    }ctx.globalAlpha=1;
  }
  function draw(settings=false) {
    resize();const round=game.state(7);if(round!==lastRound){maze();lastRound=round;dogCounter=dogRotation=dogBobbing=0;dogEmote='idle';previousAlive=[true,true];}
    const scale=game.state(2),players=game.state(5),solo=game.state(12)===1;
    const colors=solo?['#ff0000','#666666']:COLORS;
    ctx.clearRect(0,0,712,490);ctx.fillStyle='#fff';ctx.fillRect(0,0,712,490);
    if(!settings) {
    if(!game.state(20))ctx.drawImage(background,game.state(18),game.state(19),712,490);
    ctx.save();ctx.translate(game.state(3)+game.state(18),game.state(4)+game.state(19));
    if(!game.state(20)){weapons.rays();drawEffects(true);drawMines();}
    ctx.restore();if(!game.state(20))ctx.drawImage(walls,game.state(18),game.state(19),712,490);
    ctx.save();ctx.translate(game.state(3)+game.state(18),game.state(4)+game.state(19));
    if(!game.state(20)) {
    for(let i=0;i<24;i++)if(game.wreckage(i,0)) {
      ctx.save();ctx.translate(game.wreckage(i,1),game.wreckage(i,2));ctx.rotate(game.wreckage(i,3)*Math.PI/180);ctx.globalAlpha=game.wreckage(i,4)/100;
      ctx.fillStyle=solo&&game.wreckage(i,5)===1?(game.wreckage(i,14)?'#666666':'#262626'):colors[game.wreckage(i,5)];ctx.strokeStyle='#000';ctx.lineWidth=1/pixelRatio;ctx.beginPath();
      for(let j=0;j<4;j++){const x=game.wreckage(i,6+j*2),y=game.wreckage(i,7+j*2);if(j)ctx.lineTo(x,y);else ctx.moveTo(x,y);}ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
    }
    for(let i=0;i<10;i++)if(game.crate(i,0))sprite(`crate/${WEAPONS[game.crate(i,3)]}`,'',game.crate(i,1),game.crate(i,2),game.crate(i,5),game.crate(i,4)/100);
    // Beam samples are produced by the native simulation, including ricochets.
    for(let i=0;i<8192;i++)if(game.beam(i,0)>0&&game.beam(i,6)!==11) {
      ctx.globalAlpha=game.beam(i,6)===9?.75:Math.min(1,game.beam(i,0)/4);
      ctx.strokeStyle=colors[game.beam(i,5)];ctx.lineWidth=(game.beam(i,6)===5?5:2)*scale/50;
      ctx.beginPath();ctx.moveTo(game.beam(i,1),game.beam(i,2));ctx.lineTo(game.beam(i,3),game.beam(i,4));ctx.stroke();
    }
    ctx.globalAlpha=1;
    for(let i=0;i<players;i++)if(game.tank(i,3)) {
      const x=game.tank(i,0),y=game.tank(i,1),a=game.tank(i,2),weapon=game.tank(i,4),color=colors[i];
      // Solo colors are still drawn with the original tank art.
      const loadedColor=color;
      sprite('tank/base',solo&&i===1?'#262626':loadedColor,x,y,a,scale*0.0055);
      const turret=game.tank(i,10);
      sprite(`tank/turret-${turret}`,loadedColor,x,y,a,scale*0.0055);
      if(game.state(21)<60) {
        ctx.globalAlpha=Math.min(1,(60-(game.state(21)))/10);
        ctx.font='bold 18px Eurostile, Arial';ctx.textAlign='center';ctx.fillStyle=solo&&i===1?'#262626':color;
        ctx.save();ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=5*pixelRatio;ctx.shadowOffsetY=3*pixelRatio;ctx.fillText(solo&&i===1?'Laika':`Player ${i+1}`,x,Math.max(10,y-.55*scale)-4);ctx.restore();ctx.globalAlpha=1;
      }

    }
    for(let i=0;i<512;i++)if(game.projectile(i,0)) {
      const type=game.projectile(i,3);if(type===1||type===6)continue;
      const x=game.projectile(i,1),y=game.projectile(i,2),owner=game.projectile(i,4);
      const projectileNames={0:'bullet',2:'frag',3:'gatling',4:'homing',6:'mine',7:'remote',8:'fragment'};
      const angle=type===7?game.projectile(i,5):type===4?Math.atan2(game.projectile(i,9),game.projectile(i,8))*180/Math.PI+90:game.projectile(i,5);
      if(type===6&&game.projectile(i,7)<2)ctx.globalAlpha=Math.max(0,1-Math.max(0,game.projectile(i,10)-20)/10);
      if(type===8&&game.projectile(i,7))ctx.globalAlpha=Math.min(1,game.projectile(i,6)/20);
      sprite(`projectile/${projectileNames[type]}`,colors[owner],x,y,angle,(type===6?.25:type===8?1.7:1)*scale/50);
      ctx.globalAlpha=1;
    }
    drawEffects(false);weapons.signals();
    }
    ctx.globalAlpha=1;ctx.restore();
    if(game.state(12)===3) {
      const mx=game.state(15),my=game.state(16),tx=game.tank(2,0)+game.state(3)+game.state(18),ty=game.tank(2,1)+game.state(4)+game.state(19);
      const dx=mx-tx,dy=my-ty,length=Math.hypot(dx,dy),alive=game.tank(2,3);
      sprite('interface/cross-1','',mx,my,0,1);
      sprite(`interface/circle-${game.state(17)&&length>120&&alive?2:1}`,'',alive&&length>60?tx+dx/length*60:mx,alive&&length>60?ty+dy/length*60:my,0,1);
    }
    }
    if(solo) {
      if(game.state(6)!==dogFrame) {
        dogFrame=game.state(6);
        for(let id=0;id<2;id++){const alive=Boolean(game.tank(id,3));if(previousAlive[id]&&!alive){dogEmote=id===1?'growl':'scoff';dogCounter=0;}previousAlive[id]=alive;}
        let rotation=0,bobbing=dogCounter;
        if(dogEmote==='growl'){rotation=Math.PI/2+Math.random();bobbing=Math.PI/2+Math.random();if(dogCounter>4){dogEmote='idle';dogCounter=0;}}
        else if(dogEmote==='scoff'){rotation=Math.PI/2;bobbing=Math.PI/2+dogCounter*10;if(dogCounter>3){dogEmote='idle';dogCounter=0;}}
        dogRotation+=(rotation-dogRotation)*.3;dogBobbing+=(bobbing-dogBobbing)*.3;dogCounter+=.1;
        if(Math.random()<1/30)eye=Math.floor(Math.random()*3);if(eye>0)eye--;
      }
      const a=Math.sin(dogRotation),b=Math.sin(dogBobbing),head=dogEmote==='growl'?3:dogEmote==='scoff'?2:1;
      ctx.save();ctx.translate(530,422);ctx.scale(-.4,.4);
      sprite('laika/body-outline','',0,0,0,1);
      sprite('laika/3-1','',-17.25,-32.45+4*b,-2*a,1);
      sprite('laika/5-1','',-17.25,-32.45+3*b,4*a,1);
      sprite(`laika/10-${head}`,'',-17.25,-32.45+2*b,10*a,1);
      sprite('laika/body-fill','',0,0,0,1);
      ctx.save();ctx.clip(cylinderClip);
      sprite('laika/14-1','',-8.25,7.95+4*b,3*a,1);
      ctx.restore();
      sprite('laika/16-1','',-17.25,-32.45+4*b,-2*a,1);
      sprite('laika/18-1','',-17.25,-32.45+3*b,4*a,1);
      sprite(`laika/28-${head}${eye>0?'-blink':''}`,'',-17.25,-32.45+2*b,10*a,1);
      ctx.restore();
    }
    // Classic's scoreboards sit below the maze, within the 712×490 stage.
    for(let i=0;i<players;i++) {
      const x=players===3?[166,346,566][i]:[196,536][i],y=455;
      const flip=(players===2&&i===1)||(players===3&&i===2);
      const color=solo?(i===0?COLORS[0]:'#666666'):COLORS[i];
      ctx.save();ctx.translate(x-12,y+3);ctx.scale(flip?-1:1,1);sprite(solo&&i===1?'score/laika':'score/tank',solo&&i===1?'':color,0,0,0,1);ctx.restore();
      ctx.letterSpacing='1px';ctx.font='bold 18px Eurostile, Arial';ctx.fillStyle='#373737';ctx.textAlign=flip?'right':'left';ctx.fillText(String(game.tank(i,6)),x+(flip?-53.9:32.4),y+16);
      // Leave room for descenders below the label instead of clipping at row 490.
      ctx.font='bold 14px Eurostile, Arial';ctx.textAlign='center';ctx.fillStyle='#373737';ctx.fillText(solo&&i===1?'Laika':`Player ${i+1}`,x-12,y+30);ctx.letterSpacing='0px';
    }

  }
  return {draw,reset(){lastRound=-1;}};
}

async function decodeSVG(data) {
  const url=URL.createObjectURL(new Blob([data],{type:'image/svg+xml'}));
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}

// Use the same registration point and resolution as tank_hit in the engine.
// Rasterize each pair of body and turret paths once, independent of screen DPI.
async function buildMasks(game,sprites) {
  const width=360, height=560, bytes=width*height/8;
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const masks=new Uint8Array(game.memory.buffer,game.collision_masks(),43*bytes);
  masks.fill(0);
  async function raster(key) {
    const {url,originX,originY,width,height}=sprites[key];
    const svg=await (await fetchAsset(url)).text();
    const image=await decodeSVG(svg);
    return () => ctx.drawImage(image,-originX,-originY,width,height);
  }
  ctx.setTransform(4,0,0,4,45*4,85*4);
  const base=await raster('tank/base');
  for(let frame=1;frame<=43;frame++) {
    const turret=await raster('tank/turret-'+frame);
    ctx.clearRect(-45,-85,90,140);
    base();
    turret();
    const pixels=ctx.getImageData(0,0,width,height).data;
    const offset=(frame-1)*bytes;
    for(let i=0;i<width*height;i++)
      if(pixels[i*4+3]>127)masks[offset+(i>>3)]|=1<<(i&7);
  }
}
