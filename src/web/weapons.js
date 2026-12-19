// Presentation of native weapon timelines; original game design © Sublab Games.
export function weaponPresentation(ctx,game) {
 const color=id=>game.state(12)===1&&id===1?'#666666':['#ff0000','#00ff00','#0000ff'][id];
 const hex=n=>'#'+Math.trunc(n).toString(16).padStart(6,'0');
 return {
  rays(){
   const z=game.state(2)/50;
   for(let id=0;id<game.state(5);id++)if(game.ray(id,0)&&game.ray(id,3)>0&&game.ray(id,8)){
    const x=game.ray(id,5),y=game.ray(id,6),count=game.ray(id,8);
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    for(const [turn,factor] of [[90,1],[-90,.5]]){
     const angle=(game.tank(id,2)+turn)*Math.PI/180,dx=Math.cos(angle)*750*z,dy=Math.sin(angle)*750*z;
     const gradient=ctx.createLinearGradient(x-dx,y-dy,x+dx,y+dy);
     for(let i=0;i<10;i++)gradient.addColorStop(Math.max(0,Math.min(1,game.ray_gradient(id,i,0)/255)),hex(game.ray_gradient(id,i,1)));
     ctx.strokeStyle=gradient;ctx.lineWidth=game.ray(id,3)*z*factor;ctx.beginPath();ctx.moveTo(x,y);
     for(let i=0;i<count;i++)ctx.lineTo(game.ray_point(id,i,0),game.ray_point(id,i,1));ctx.stroke();
    }ctx.restore();
   }
   for(let i=0;i<8192;i++)if(game.beam(i,0)>0&&game.beam(i,6)===11){ctx.strokeStyle=color(game.beam(i,5));ctx.lineWidth=game.beam(i,8)||z;ctx.beginPath();ctx.moveTo(game.beam(i,1),game.beam(i,2));ctx.lineTo(game.beam(i,3),game.beam(i,4));ctx.stroke();}
  },
  signals(){
   const z=game.state(2)/50;
   for(let id=0;id<game.state(5);id++)if(game.signal(id,0)){
    const size=game.signal(id,4)*z;if(size<=0)continue;
    ctx.save();ctx.translate(game.signal(id,1),game.signal(id,2));ctx.rotate(game.signal(id,3));ctx.globalAlpha=game.signal(id,6)/100;
    const gradient=ctx.createRadialGradient(0,0,0,0,0,2*size),rgb=color(id);
    for(let i=0;i<11;i++){const alpha=Math.max(0,Math.min(1,game.signal_gradient(id,i,1)/100));gradient.addColorStop(Math.max(0,Math.min(1,game.signal_gradient(id,i,0)/255)),`${rgb}${Math.round(alpha*255).toString(16).padStart(2,'0')}`);}
    ctx.fillStyle=gradient;const half=game.signal(id,5)/2;ctx.beginPath();ctx.moveTo(0,0);
    for(let a=half;a>-half;a-=.2)ctx.lineTo(Math.cos(a)*size,Math.sin(a)*size);
    ctx.lineTo(Math.cos(-half)*size,Math.sin(-half)*size);ctx.closePath();ctx.fill();ctx.restore();
   }
  }
 };
}
