/* Native state for DefineSprite_95_deathRay. Original design © Sublab Games. */
#define RAY_POINTS 2048
#define RAY_HITS 512
typedef struct {
 int enabled,active,warmup,life,born,age,count,hitCount,nextWhite;
 double x,y,angle,thickness;Point direction,points[RAY_POINTS],hits[RAY_HITS];
 int colors[10];double fractions[10];
} Ray;
static Ray rays[3];
static void start_ray(int id) {
 Tank *t=&tanks[id];Ray *r=&rays[id];double a=radians(t->a-90);
 *r=(Ray){.enabled=1,.warmup=15,.life=30,.born=frame,.x=t->x+mcos(a)*scale*4.5/16,.y=t->y+msin(a)*scale*4.5/16,.angle=t->a,.direction={mcos(a)*scale/16,msin(a)*scale/16},.nextWhite=1};
 for(int i=0;i<10;i++){r->colors[i]=i%2?player_color(id):0xffffff;r->fractions[i]=i*25;}
}
static int ray_inside(Point p,double margin) {
 return p.x-margin>=-halfWall-1&&p.y-margin>=-halfWall-1&&p.x+margin<=floori(width*scale)+halfWall+1&&p.y+margin<=floori(height*scale)+halfWall+1;
}
static void ray_path(int id) {
 Ray *r=&rays[id];Point pos={r->x,r->y},direction=r->direction,target,center={0,0};
 double radius=1,start=0;int straight=1,left=0,counter=0,inWall=0;
 ray_target(id,pos,direction,&target,&center,&radius,&start,&straight,&left);
 while(ray_inside(pos,0)&&r->count<RAY_POINTS) {
  Point toTarget={target.x-pos.x,target.y-pos.y},next=direction;
  if(!straight) {
   double speed=distance(direction.x,direction.y),a=start+counter*(left?-1:1)*speed/radius;
   next=(Point){msin(a)*speed,-mcos(a)*speed};if(!left){next.x=-next.x;next.y=-next.y;}
  }
  direction=next;pos.x+=next.x;pos.y+=next.y;counter++;r->points[r->count++]=pos;
  if(target.x!=1e33&&next.x*toTarget.x+next.y*toTarget.y<=0){ray_target(id,pos,next,&target,&center,&radius,&start,&straight,&left);counter=0;}
  int hit=point_wall(pos.x,pos.y);
  if(hit!=inWall&&r->hitCount<RAY_HITS)r->hits[r->hitCount++]=pos;
  inWall=hit;
 }
 while(r->count&&!ray_inside(r->points[r->count-1],3*scale/50))r->count--;
}
static void ray_particles(int id) {
 Ray *r=&rays[id];double z=scale/50;
 for(int h=0;h<r->hitCount;h++) {
  Point p=r->hits[h];
  if(random01()<=.5){
   random01();random01();double stroke=(random01()+1)*z;random01();
   for(int j=0;j<8;j++){Point next={p.x+(random01()*10-5)*z,p.y+(random01()*10-5)*z};line(p.x,p.y,next.x,next.y,id,11,1);lines[(lineHead-1)%MAX_LINES].width=stroke;p=next;}
  }
 }
 for(int h=0;h<r->hitCount;h++)if(random01()<=.5){
  double angle=random01()*360,speed=(.5+2*random01())*z,size=(random01()*2+1)*z;
  smoke(r->hits[h].x,r->hits[h].y,mcos(angle)*speed,msin(angle)*speed,size,0x4d4d4d,100,8);effects[(fxHead-1)%MAX_FX].total=12;
 }
}
static void ray_hit_tanks(int id) {
 Ray *r=&rays[id];Point previous={r->x,r->y};
 for(int j=0;j<r->count;j++){
  Point next=r->points[j];Line segment={.x=previous.x,.y=previous.y,.x2=next.x,.y2=next.y};
  for(int i=0;i<players;i++)if(i!=id&&tanks[i].alive) {
   for(int side=0;side<3&&tanks[i].alive;side++){
    Point points[8];int count=hit_points(&tanks[i],side,points);
    for(int k=0;k<count;k++){Point sample=rotate_point(&tanks[i],points[k].x,points[k].y,1);if(segment_distance(sample.x,sample.y,&segment)<=r->thickness*scale/50/2){kill_tank(i);break;}}
   }
  }
  previous=next;
 }
}
static void update_rays(void) {
 for(int id=0;id<players;id++){
  Ray *r=&rays[id];Tank *t=&tanks[id];if(!r->enabled||r->born==frame)continue;
  if(!t->alive){r->enabled=0;sound(-9);sound(-14);continue;}
  r->age++;
  if(r->warmup>0)r->warmup--;
  t->charge=max(0,r->warmup);
  if(r->warmup==0){sound(-9);sound(13);ray_path(id);r->active=1;r->warmup=-1;}
  if(r->active){r->thickness=min(5,r->thickness+1);ray_particles(id);ray_hit_tanks(id);}
  else if(r->warmup<0){r->thickness-=3;if(r->thickness<=0){r->enabled=0;t->locked=0;t->weapon=BULLET;}}
  if(r->fractions[0]<=0){
   for(int j=0;j<9;j++){r->fractions[j]=r->fractions[j+1];r->colors[j]=r->colors[j+1];}
   r->fractions[9]=250;r->colors[9]=r->nextWhite?0xffffff:player_color(id);r->nextWhite=!r->nextWhite;
  }
  for(int j=0;j<10;j++)r->fractions[j]-=5;
  if(r->active&&--r->life==0)r->active=0;
 }
}
EXPORT double ray(int id,int field) {
 if(id<0||id>=players)return 0;Ray *r=&rays[id];
 switch(field){case 0:return r->enabled;case 1:return r->warmup;case 2:return r->life;case 3:return r->thickness;case 4:return r->age;case 5:return r->x;case 6:return r->y;case 7:return r->angle;case 8:return r->count;case 9:return r->active;case 10:return r->hitCount;}return 0;
}
EXPORT double ray_point(int id,int point,int axis){return id>=0&&id<players&&point>=0&&point<rays[id].count?(axis?rays[id].points[point].y:rays[id].points[point].x):0;}
EXPORT double ray_gradient(int id,int point,int field){return id>=0&&id<players&&point>=0&&point<10?(field?rays[id].colors[point]:rays[id].fractions[point]):0;}
