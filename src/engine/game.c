/* Unofficial native port of TankTrouble Classic v4.03.
 * Original game, rules and assets © Sublab Games / Mads Purup and contributors.
 */
typedef unsigned int u32;
#define EXPORT __attribute__((visibility("default")))
#define IMPORT(name) __attribute__((import_module("env"), import_name(name)))
IMPORT("sin") double msin(double);
IMPORT("cos") double mcos(double);
IMPORT("atan2") double matan2(double,double);
IMPORT("sqrt") double msqrt(double);
IMPORT("sound") void sound(int);
#define PI 3.14159265358979323846
#define MAX_W 12
#define MAX_H 10
#define MAX_P 512
#define MAX_LINES 8192
#define MAX_FX 1024
#define MAX_CRATES 10
#define FWD 1
#define BACK 2
#define LEFT 4
#define RIGHT 8
#define FIRE 16
enum { BULLET, LASER, FRAG, GATLING, HOMING, DEATH_RAY, MINE, REMOTE, FRAGMENT };
typedef struct { double x,y; } Point;
typedef struct { double x,y,a; int alive,weapon,bullets,trigger,input,score,mines,locked,charge,spin,burst,burstTicks,frag,control,hit,gatlingState,animWeapon,animFrame,animPlaying; } Tank;
typedef struct { double x,y,vx,vy,a,alpha; int active,type,owner,life,age,deadly,phase,timer,target,born; } Projectile;
typedef struct { double x,y,x2,y2; int life,total,owner,type,born; double width; } Line;
typedef struct { double x,y,vx,vy,r; int life,total,color; double alpha,expansion; int type,born; } Effect;
typedef struct { double x,y,vx,vy,angle,spin,alpha; Point points[4]; int active,owner,age,moving,born,turret; } Debris;
typedef struct { double x,y,size,speed,a; int active,type,landed,cell; } Crate;
static Tank tanks[3];
static Projectile projectiles[MAX_P];
static Line lines[MAX_LINES];
static Effect effects[MAX_FX];
static Debris debris[24];
static double shake,shakeX,shakeY;
static int roundFrame;
static Crate crates[MAX_CRATES];
static int grid[MAX_W][MAX_H][3], reachable[120], reachableCount, visited[120], deadEnds[120];
static double distances[120][120];
static int width,height,players,mode,frame,roundNumber,aliveCount,endCount,frozen,paused;
static int maxBullets=5,maxCrates=3,weaponMask=254,smooth=1,newMouse=0;
static double scale,ox,oy,halfWall,crateTimer,crateModifier=1,mouseX,mouseY;
static int mouseFire;
static u32 rngState=1;
static int lineHead,fxHead;
static void start_ray(int id);
static void start_signal(int id,int projectile);
static double dabs(double n) { return n<0?-n:n; }
static double min(double a,double b) { return a<b?a:b; }
static double max(double a,double b) { return a>b?a:b; }
static int floori(double v) { int i=(int)v; return i>v?i-1:i; }
static double radians(double a) { return a*PI/180; }
static double wrap(double a) { while(a>180)a-=360; while(a<=-180)a+=360; return a; }
static double distance(double x,double y) { return msqrt(x*x+y*y); }
static u32 next_random(void) { u32 v=rngState; v^=v<<13;v^=v>>17;v^=v<<5; return rngState=v; }
static double random01(void) { return next_random()/4294967296.0; }
static int randomi(int n) { return n>0?(int)(random01()*n):0; }
static int cell(int x,int y) { return x+y*width; }
static int valid(int x,int y) { return x>=0&&y>=0&&x<width&&y<height; }
static int neighbors(int n,int *out) {
 int x=n%width,y=n/width,c=0;
 if(x>0&&!grid[x][y][2])out[c++]=n-1;
 if(x<width-1&&!grid[x+1][y][2])out[c++]=n+1;
 if(y>0&&!grid[x][y-1][1])out[c++]=n-width;
 if(y<height-1&&!grid[x][y][1])out[c++]=n+width;
 return c;
}
static void generate_grid(int w,int h) {
 width=w;height=h;
 int temp[MAX_W+1][MAX_H+1];
 for(int x=0;x<=w;x++)for(int y=0;y<=h;y++)temp[x][y]=randomi(4);
 for(int x=0;x<w;x++)for(int y=0;y<h;y++) {
  grid[x][y][0]=1;
  grid[x][y][1]=(temp[x][y+1]==2||temp[x+1][y+1]==0);
  grid[x][y][2]=(temp[x][y]==1||temp[x][y+1]==3);
 }
}
static void flood(int start) {
 int stack[120],len=0; reachableCount=0;
 for(int i=0;i<120;i++)visited[i]=0;
 stack[len++]=start;visited[start]=1;
 while(len) {
  int n=stack[--len];reachable[reachableCount++]=n;
  int ns[4],c=neighbors(n,ns);
  for(int j=0;j<c;j++)if(!visited[ns[j]]) { visited[ns[j]]=1;stack[len++]=ns[j]; }
 }
}
/* Diagonal movement is allowed only when all four adjoining walls are open.
 * The original uses first-visit weighted BFS (not Dijkstra); preserve that. */
static int diagonal_neighbors(int n,int *out) {
 int x=n%width,y=n/width,c=0;
 if(x>0&&y<height-1&&!grid[x][y][1]&&!grid[x][y][2]&&!grid[x-1][y][1]&&!grid[x][y+1][2])out[c++]=n-1+width;
 if(x<width-1&&y<height-1&&!grid[x][y][1]&&!grid[x+1][y][2]&&!grid[x+1][y][1]&&!grid[x+1][y+1][2])out[c++]=n+1+width;
 if(x>0&&y>0&&!grid[x][y][2]&&!grid[x][y-1][1]&&!grid[x][y-1][2]&&!grid[x-1][y-1][1])out[c++]=n-1-width;
 if(x<width-1&&y>0&&!grid[x+1][y][2]&&!grid[x][y-1][1]&&!grid[x+1][y-1][1]&&!grid[x+1][y-1][2])out[c++]=n+1-width;
 return c;
}
static void calculate_distances(void) {
 for(int start=0;start<width*height;start++) {
  int queue[120],head=0,tail=0;queue[tail++]=start;
  for(int i=0;i<width*height;i++)distances[start][i]=1000;
  distances[start][start]=0;
  while(head<tail) {
   int n=queue[head++],ns[8],count=neighbors(n,ns),cardinal=count;
   count+=diagonal_neighbors(n,ns+count);
   for(int j=0;j<count;j++)if(distances[start][ns[j]]==1000) {
    distances[start][ns[j]]=distances[start][n]+(j<cardinal?1:1.4142135623730951);queue[tail++]=ns[j];
   }
  }
 }
}
static void calculate_dead_ends(void) {
 int stack[1000],len=0;
 for(int i=0;i<120;i++)deadEnds[i]=0;
 for(int i=0;i<reachableCount;i++)stack[len++]=reachable[i];
 while(len) {
  int n=stack[--len];if(deadEnds[n])continue;
  int ns[4],count=neighbors(n,ns),open=0,neighbor=n,penalty=5;
  for(int j=0;j<count;j++) {
   if(!deadEnds[ns[j]]){open++;neighbor=ns[j];}
   else penalty=(int)max(1,min(deadEnds[ns[j]]-1,penalty));
  }
  if(open<=1){deadEnds[n]=penalty;if(open==1&&len<1000)stack[len++]=neighbor;}
 }
}
static int shortest_path(int from,int to,int *path) {
 if(from<0||to<0||from>=width*height||to>=width*height||distances[from][to]>=1000)return 0;
 int reversed[120],len=0,current=to;
 do {
  if(len>=120)return 0;reversed[len++]=current;
  int ns[8],count=diagonal_neighbors(current,ns);count+=neighbors(current,ns+count);
  int next=current;double best=distances[from][current];
  for(int i=0;i<count;i++)if(distances[from][ns[i]]<best){best=distances[from][ns[i]];next=ns[i];}
  if(next==current&&current!=from)return 0;current=next;
 }while(current!=from);
 for(int i=0;i<len;i++)path[i]=reversed[len-1-i];return len;
}
static int gradient_path(const double *dist,int from,int maxLength,int *path) {
 int n=from,len=0;double best=dist[n]-deadEnds[n];
 do {
  int ns[8],count=diagonal_neighbors(n,ns);count+=neighbors(n,ns+count);
  int next=n;
  for(int i=0;i<count;i++)if(dist[ns[i]]-deadEnds[ns[i]]>best){best=dist[ns[i]]-deadEnds[ns[i]];next=ns[i];}
  path[len++]=next;if(next==n)break;n=next;
 }while(len<maxLength);
 return len;
}
static int point_wall(double x,double y) {
 int gx=floori(x/scale),gy=floori(y/scale);
 double xmax=floori(width*scale),ymax=floori(height*scale);
 if(x>=-halfWall&&x<=xmax+halfWall&&(dabs(y)<=halfWall||dabs(y-ymax)<=halfWall))return 1;
 if(y>=-halfWall&&y<=ymax+halfWall&&(dabs(x)<=halfWall||dabs(x-xmax)<=halfWall))return 1;
 for(int cx=gx-1;cx<=gx+1;cx++)for(int cy=gy-1;cy<=gy+1;cy++)if(valid(cx,cy)) {
  double x1=floori(cx*scale),y1=floori(cy*scale),x2=floori((cx+1)*scale),y2=floori((cy+1)*scale);
  if(grid[cx][cy][1]&&x>=x1-halfWall&&x<=x2+halfWall&&dabs(y-y2)<=halfWall)return 1;
  if(grid[cx][cy][2]&&y>=y1-halfWall&&y<=y2+halfWall&&dabs(x-x1)<=halfWall)return 1;
 }
 return 0;
}
static Point rotate_point(Tank *t,double x,double y,double expansion) {
 double s=msin(radians(t->a)),c=mcos(radians(t->a)),z=0.0055*scale*expansion;
 return (Point){ t->x+(x*c-y*s)*z,t->y+(x*s+y*c)*z };
}
static int default_turret(Tank *t) {const int frames[8]={1,5,7,13,17,20,35,37};return t->weapon==HOMING&&t->locked?18:t->weapon==REMOTE&&t->locked?38:frames[t->weapon];}
static int visual_frame(Tank *t) {if(t->weapon==HOMING&&t->locked)return 18;if(t->weapon==REMOTE&&t->locked)return 38;return t->animFrame>0&&t->animWeapon==t->weapon?t->animFrame:default_turret(t);}
static void animate_turret(Tank *t) {
 if(t->animWeapon!=t->weapon||!t->animFrame){t->animWeapon=t->weapon;t->animFrame=default_turret(t);t->animPlaying=0;}
 if(t->animPlaying){t->animFrame++;if(t->animFrame==4){t->animFrame=1;t->animPlaying=0;}else if(t->animFrame==12){t->animFrame=7;t->animPlaying=0;}else if(t->animFrame==16)t->animFrame=13;else if(t->animFrame==31)t->animPlaying=0;}
 if(t->weapon==HOMING&&t->locked)t->animFrame=18;
 if(t->weapon==REMOTE&&t->locked)t->animFrame=38;
}
#include "weapon_geometry.h"
static int hit_points(Tank *t,int side,Point *out) {
 int count=0;
 if(side==0) {
  count=weapon_front_count[t->weapon];for(int i=0;i<count;i++)out[i]=weapon_front[t->weapon][i];
  if((t->weapon==HOMING||t->weapon==REMOTE)&&t->locked){count=5;out[4]=(Point){0,-40.5};}
 }else if(side==1)for(int i=0;i<5;i++)out[count++]=(Point){-30.5+i*15.25,40.5};
 else for(int i=0;i<5;i++)out[count++]=(Point){side==2?-30.5:30.5,-27+i*13.5};
 return count;
}
static int side_hit(Tank *t,int side,double expand) {
 Point points[8];int count=hit_points(t,side,points);
 for(int i=0;i<count;i++){Point p=rotate_point(t,points[i].x,points[i].y,expand);if(point_wall(p.x,p.y))return 1;}
 return 0;
}
static int tank_wall(Tank *t) { return side_hit(t,0,1)||side_hit(t,1,1)||side_hit(t,2,1)||side_hit(t,3,1); }
// Quarter-pixel silhouettes supplied by the renderer before the first tick.
static unsigned char masks[43][360*560/8];
EXPORT unsigned char *collision_masks(void) { return masks[0]; }
static int tank_hit(Tank *t,double x,double y) {
 double a=radians(-t->a),c=mcos(a),s=msin(a),dx=x-t->x,dy=y-t->y,z=0.0055*scale;
 double lx=(dx*c-dy*s)/z,ly=(dx*s+dy*c)/z;
 int mx=floori((lx+45)*4),my=floori((ly+85)*4);
 if(mx<0||mx>=360||my<0||my>=560)return 0;
 int bit=my*360+mx;
 return (masks[visual_frame(t)-1][bit>>3]>>(bit&7))&1;
}
static void translate(Tank *t,double angle,double amount) { t->x+=mcos(radians(angle))*amount;t->y+=msin(radians(angle))*amount; }
static void clear_front_back(Tank *t) {
 int front=side_hit(t,0,1.1),back=side_hit(t,1,1.1);
 double bs=2.5*scale/50/5;
 if(front&&!back)translate(t,t->a-90,-bs);
 else if(back&&!front)translate(t,t->a-90,4*scale/50/5);
 else if(front&&back)translate(t,t->a+(side_hit(t,2,1.4)?0:-180),bs);
}
static void skid_marks(Tank *t,double step);
static void move_tank(Tank *t,int input,int mouse) {
 double forward=4*scale/50,backup=2.5*scale/50;
 double step=((input&FWD?forward:0)-(input&BACK?backup:0))/5;
 double turn=((input&RIGHT?10:0)-(input&LEFT?10:0))/5;
 double oldX=t->x,oldY=t->y,oldRot=t->a;int hit=0;
 for(int i=0;i<5;i++){t->a=wrap(t->a+turn);translate(t,t->a-90,step);}
 if(tank_wall(t)) {
  t->x=oldX;t->y=oldY;
  if(!mouse||newMouse)t->a=oldRot;
  for(int i=0;i<5;i++) {
   if(!mouse||newMouse) {
    oldRot=t->a;t->a=wrap(t->a+turn);
    if(tank_wall(t)){t->a=oldRot;hit=1;}
   } else if(tank_wall(t)){if(!smooth)t->a=oldRot;hit=1;}
   oldX=t->x;oldY=t->y;translate(t,t->a-90,step);
   if((step>0&&side_hit(t,0,1))||(step<0&&side_hit(t,1,1))) {t->x=oldX;t->y=oldY;hit=1;}
  }
  if(smooth&&hit)for(int i=0;i<2;i++) {
   if(mouse&&!newMouse)clear_front_back(t);
   else if(t->a==oldRot) {
    if(side_hit(t,2,1.4)) {if(step==0)translate(t,t->a,backup/5);t->a+=step<0?-2:2;}
    else if(side_hit(t,3,1.4)){if(step==0)translate(t,t->a-180,backup/5);t->a-=step<0?-2:2;}
    else t->a+=random01()<=0.5?1:-1;
    clear_front_back(t);
    if(tank_wall(t)){t->a=oldRot;if(tank_wall(t)){t->x=oldX;t->y=oldY;}}
   }
   if(side_hit(t,2,1)&&!side_hit(t,3,1.1))translate(t,t->a,backup/5);
   else if(side_hit(t,3,1)&&!side_hit(t,2,1.1))translate(t,t->a-180,backup/5);
  }
  if(smooth&&hit)skid_marks(t,step);
 }
 double offset=(360+t->a)-floori((360+t->a)/10)*10;
 if(!hit&&offset!=0&&(!mouse||newMouse)) {
  double before=t->a;t->a=wrap(t->a+(offset<5?-offset:10-offset));
  if(tank_wall(t))t->a=before;
 }
 t->a=wrap(t->a);t->hit=hit;
}
static void line(double x,double y,double x2,double y2,int owner,int type,int life) {
 Line *p=&lines[lineHead++%MAX_LINES];*p=(Line){x,y,x2,y2,life,life,owner,type,frame,0};
}
static void effect(double x,double y,int color,int amount) {
 for(int i=0;i<amount;i++) {
  Effect *p=&effects[fxHead++%MAX_FX];
  *p=(Effect){x,y,(random01()*2-1)*scale/25,(random01()*2-1)*scale/25,scale*(0.02+random01()*0.06),15+randomi(25),40,color,0,0,0,frame};
 }
}
static void smoke(double x,double y,double vx,double vy,double size,int gray,double alpha,int type) {
 Effect *p=&effects[fxHead++%MAX_FX];
 *p=(Effect){.x=x,.y=y,.vx=vx,.vy=vy,.r=size,.life=1,.total=100,.color=gray,.alpha=alpha,.expansion=1,.type=type,.born=frame};
}
/* GameTank's two smoke puffs and optional rubble when smooth collision pushes
 * a moving/turning tank away from a wall. Movement here is one of five steps. */
static void skid_marks(Tank *t,double step) {
 double z=scale/50,c=mcos(radians(t->a-90)),s=msin(radians(t->a-90));
 for(int i=0;i<2;i++) {
  double alpha=40+randomi(20),move=step==0?(random01()<=.5?.5:-.5)*z:-step;
  double vx=move*c*3+(random01()*2-1)*z,vy=move*s*3+(random01()*2-1)*z;
  double x=t->x+vx*(random01()*3+1)+(random01()*2-1)*z;
  double y=t->y+vy*(random01()*3+1)+(random01()*2-1)*z;
  smoke(x,y,vx,vy,10*z,0xaaaaaa,alpha,3);
 }
 if(random01()>.3) {
  double size=random01()*2+1,move=step==0?(random01()<=.5?.5:-.5)*z:-step;
  double vx=move*c*5+(random01()*2-1)*z,vy=move*s*5+(random01()*2-1)*z;
  double x=t->x+vx*(random01()*3+1)+(random01()*2-1)*z-vy*(random01()-.5)*4;
  double y=t->y+vy*(random01()*3+1)+(random01()*2-1)*z+vx*(random01()-.5)*4;
  smoke(x,y,vx,vy,size,0x4d4d4d,100,4);
 }
}
static void kill_tank(int id) {
 Tank *t=&tanks[id];if(!t->alive)return;
 if(t->gatlingState){sound(-7);sound(-25);sound(-26);t->gatlingState=0;}
 t->alive=0;aliveCount--;endCount=125;shake=min(8,shake+7);sound(1);sound(18);
 for(int i=0;i<10;i++) {
  int gray=(int)floori(randomi(4)+.5)*0x111111;double alpha=40+randomi(20);
  double vx=(random01()*2-1)*scale/50,vy=(random01()*2-1)*scale/50;
  double x=t->x+vx*(randomi(6)+1)+(randomi(2)-1)*scale/50;
  double y=t->y+vy*(randomi(6)+1)+(randomi(2)-1)*scale/50;
  smoke(x,y,vx,vy,15*scale/50,gray,alpha,1);
 }
 for(int i=0;i<8;i++) {
  Debris *p=&debris[id*8+i];double dir=random01()*2*PI,speed=random01()*3+1;
  *p=(Debris){.vx=mcos(dir)*speed/1.5*scale/50,.vy=msin(dir)*speed/1.5*scale/50,.spin=random01()*120-60,.active=1,.moving=1,.alpha=100,.owner=id,.born=frame};
  p->turret=random01()<=.4;Point center={0,0};
  for(int j=0;j<4;j++){p->points[j]=(Point){randomi(10)-5,randomi(10)-5};center.x+=p->points[j].x/4;center.y+=p->points[j].y/4;}
  for(int j=0;j<4;j++){p->points[j].x=(p->points[j].x-center.x)*scale/50;p->points[j].y=(p->points[j].y-center.y)*scale/50;}
  p->x=t->x+p->vx*(randomi(5)+2);p->y=t->y+p->vy*(randomi(5)+2);p->angle=randomi(360);
 }
}
static void update_effects(void) {
 for(int i=0;i<24;i++)if(debris[i].active&&debris[i].born!=frame) {
  Debris *p=&debris[i];p->age++;
  if(p->moving) {
   if(p->age%3)smoke(p->x,p->y,(random01()-.5)*scale/50,(random01()-.5)*scale/50,3*scale/50,(int)floori(randomi(4)+.5)*0x111111,30,2);
   p->x+=p->vx;p->y+=p->vy;p->vx*=.97;p->vy*=.97;p->spin*=.97;p->angle+=p->spin;
   double c=mcos(radians(p->angle)),sn=msin(radians(p->angle));
   for(int j=0;j<4;j++)if(point_wall(p->x+p->points[j].x*c-p->points[j].y*sn,p->y+p->points[j].x*sn+p->points[j].y*c))p->moving=0;
  }
  if(!p->moving||(dabs(p->vx)<.5&&dabs(p->vy)<.5))p->alpha-=5;
  if(p->alpha<=0)p->active=0;
 }
 for(int i=0;i<MAX_FX;i++)if(effects[i].life>0&&effects[i].born!=frame) {
  Effect *p=&effects[i];
  if(p->type==3||p->type==4) {
   if(p->type==3){p->expansion+=.02;p->alpha-=4-random01()*2;}
   else if(p->vx<.5&&p->vy<.5)p->alpha-=15-random01()*10;
   p->vx*=.85;p->vy*=.85;p->x+=p->vx;p->y+=p->vy;
   if(p->type==4&&point_wall(p->x,p->y))p->vx=p->vy=0;
   if(p->alpha<=0)p->life=0;
  }else if(p->type==6||p->type==7||p->type==8) {
   if(p->type==8){if(--p->total<=0)p->alpha-=25;}
   else {p->expansion+=.02;p->alpha-=p->type==6?4-random01()*4:15-random01()*2;}
   double damping=p->type==7?.93:.95;
   if(p->type==8){p->x+=p->vx;p->y+=p->vy;p->vx*=damping;p->vy*=damping;}
   else {p->vx*=damping;p->vy*=damping;p->x+=p->vx;p->y+=p->vy;}
   if(p->type==7&&point_wall(p->x,p->y)){p->vx*=.25;p->vy*=.25;}
   if(p->alpha<=0)p->life=0;
  }else if(p->type) {
   p->expansion+=.02;p->alpha-=(p->type==5?4:3)-random01()*(p->type==1?2:3);
   p->vx*=p->type==1?.93:.9;p->vy*=p->type==1?.93:.9;p->x+=p->vx;p->y+=p->vy;
   if(p->alpha<=0)p->life=0;
  }else{p->x+=p->vx;p->y+=p->vy;p->vx*=.93;p->vy*=.93;p->r*=1.02;p->life--;}
 }
}
static int steps_for(int type) { return type==LASER?70:type==HOMING||type==REMOTE?5:type==MINE?4:7; }
static int add_projectile(int type,int owner,double x,double y,double angle,double speed,int life,int deadly) {
 for(int i=0;i<MAX_P;i++)if(!projectiles[i].active) {
  Projectile *p=&projectiles[i];double a=radians(angle-90),v=speed*scale/50/steps_for(type);
  *p=(Projectile){.x=x,.y=y,.vx=mcos(a)*v,.vy=msin(a)*v,.a=angle,.alpha=100,.active=1,.type=type,.owner=owner,.life=life,.deadly=deadly,.born=frame,.target=-1};return i;
 }
 return -1;
}
static void remove_projectile(int index) {
 Projectile *p=&projectiles[index];if(!p->active)return;p->active=0;
 Tank *t=&tanks[p->owner];
 if(p->type==BULLET&&t->bullets>0)t->bullets--;
 if((p->type==REMOTE&&t->control==index)||(p->type==HOMING&&t->locked==HOMING+1)) {t->locked=0;t->weapon=BULLET;t->control=-1;}
}
static void detonate(int index) {
 Projectile p=projectiles[index];remove_projectile(index);
 if(p.type==FRAG){tanks[p.owner].frag=-1;tanks[p.owner].weapon=BULLET;}
 for(int i=0;i<40;i++) {
  double a=randomi(360),rot=randomi(360);(void)rot;randomi(25);random01();
  int j=add_projectile(FRAGMENT,p.owner,p.x,p.y,a,4+4.5-random01()*4.5,1000,0);
  if(j>=0)projectiles[j].vy=msin(radians(a-90))*(4+4.5-random01()*4.5)*scale/50/7;
 }
 for(int i=0;i<10;i++) {
  int gray=randomi(4)*0x111111;double alpha=40+randomi(20),z=scale/50;
  double vx=(random01()*2-1)*z,vy=(random01()*2-1)*z;
  double x=p.x+vx*(randomi(6)+1)+(randomi(2)-1)*z,y=p.y+vy*(randomi(6)+1)+(randomi(2)-1)*z;
  smoke(x,y,vx,vy,15*z,gray,alpha,1);
 }
 shake=p.type==FRAG?max(8,shake+7):min(8,shake+7);
 if(p.type==MINE)sound(-12);
 sound(4);sound(4);sound(4);
}
static int player_color(int id) {return mode==1&&id==1?0x666666:id==0?0xff0000:id==1?0x00ff00:0x0000ff;}
static int player_base_color(int id) {return mode==1&&id==1?0x262626:player_color(id);}
static void launch_smoke(Tank *t) {
 double z=scale/50,a=radians(t->a-90);
 for(int i=0;i<15;i++) {
  int gray=(randomi(4)+6)*0x111111;
  double vx=(2*random01()-1)*z-random01()*mcos(a)*scale*.1;
  double vy=(2*random01()-1)*z-random01()*msin(a)*scale*.1;
  smoke(t->x+mcos(a)*scale*2/16,t->y+msin(a)*scale*2/16,vx,vy,8*z,gray,40,5);
 }
}
static void missile_smoke(Projectile *p,int expired) {
 double z=scale/50,length=distance(p->vx,p->vy);if(length==0)length=1;
 for(int i=0;i<(expired?(p->type==GATLING?10:20):5);i++) {
  int color=expired?randomi(4)*0x111111:p->type==HOMING&&p->target>=0&&random01()>.5?player_base_color(p->target):(randomi(4)+6)*0x111111;
  double vx=expired?p->vx*steps_for(p->type)+.5*(random01()*8-4)*z:-p->vx+(random01()-.5)*z;
  double vy=expired?p->vy*steps_for(p->type)+.5*(random01()*8-4)*z:-p->vy+(random01()-.5)*z;
  double x=expired?p->x:p->x+(-8*p->vx/length+5*random01()-2.5)*z;
  double y=expired?p->y:p->y+(-8*p->vy/length+5*random01()-2.5)*z;
  smoke(x,y,vx,vy,(expired?(p->type==GATLING?2:5):4)*z,color,expired?10+randomi(20):20,expired?7:6);
 }
}
static Point bounce(Projectile *p) {
 double px=p->x,py=p->y;p->x+=p->vx;p->y+=p->vy;
 if(point_wall(p->x,p->y)) {
  int invertX=point_wall(px-p->vx,py+p->vy),invertY=point_wall(px+p->vx,py-p->vy);
  if(invertX&&!invertY){p->vy=-p->vy;if(p->type==REMOTE)p->a=wrap(180-p->a);}
  else if(invertY&&!invertX){p->vx=-p->vx;if(p->type==REMOTE)p->a=wrap(-p->a);}
  else {p->vx=-p->vx;p->vy=-p->vy;if(p->type==REMOTE)p->a=wrap(p->a+180);}
  p->x=px+p->vx;p->y=py+p->vy;
  if(p->type!=LASER)sound(2);
 }
 return (Point){px,py};
}
static void fire_weapon(int id) {
 Tank *t=&tanks[id];double a=radians(t->a-90),x=t->x+mcos(a)*scale*4.5/16,y=t->y+msin(a)*scale*4.5/16;
 int index=-1;
 switch(t->weapon) {
 case BULLET: if(t->bullets>=maxBullets)return;
  t->animPlaying=1;index=add_projectile(BULLET,id,x,y,t->a,4.5,250,0);if(index>=0)t->bullets++;sound(0);break;
 case LASER: index=add_projectile(LASER,id,x,y,t->a,70,8,7);t->locked=LASER+1;sound(3);break;
 case FRAG:
  if(t->frag>=0&&projectiles[t->frag].active){detonate(t->frag);return;}
  t->animPlaying=1;t->frag=add_projectile(FRAG,id,x,y,t->a,4.5,250,0);sound(5);break;
 case GATLING:
  if(t->gatlingState)return;t->animPlaying=1;t->gatlingState=1;t->burst=20;t->spin=0;t->burstTicks=0;sound(6);break;
 case HOMING: if(t->locked)return;index=add_projectile(HOMING,id,x,y,t->a,4.5,250,0);t->locked=HOMING+1;launch_smoke(t);sound(7);break;
 case DEATH_RAY: t->animPlaying=1;t->charge=15;t->locked=DEATH_RAY+1;start_ray(id);sound(8);break;
 case MINE:
  add_projectile(MINE,id,t->x,t->y,t->a+180,5.5,100000,20);
  t->mines++;if(t->mines>=3)t->weapon=BULLET;sound(0);break;
 case REMOTE: index=add_projectile(REMOTE,id,x,y,t->a,4.5,250,0);t->control=index;t->locked=REMOTE+1;launch_smoke(t);if(index>=0)start_signal(id,index);sound(7);break;
 }
 (void)index;
}
static int next_cell(int from,int to) {int path[120],len=shortest_path(from,to,path);return len?path[0]:from;}
static Point homing_target(Projectile *p) {
 Point aim={p->x,p->y};
 int x=floori(p->x/scale),y=floori(p->y/scale);if(!valid(x,y))return aim;
 int here=cell(x,y),best=-1;double bestDist=1000;
 for(int i=0;i<players;i++)if(tanks[i].alive) {
  int tx=floori(tanks[i].x/scale),ty=floori(tanks[i].y/scale);if(!valid(tx,ty))continue;
  double d=distances[here][cell(tx,ty)];
  if(d<bestDist||(d==bestDist&&i!=p->owner)){best=i;bestDist=d;}
 }
 if(best<0){p->target=-1;return aim;}
 if(p->target!=best)sound(12);p->target=best;
 if(++p->timer>(bestDist+1)*4){p->timer=0;sound(21);}
 Tank *target=&tanks[best];double tx=target->x,ty=target->y;
 if(bestDist>0){int next=next_cell(here,cell(floori(tx/scale),floori(ty/scale)));tx=(next%width+0.5)*scale;ty=(next/width+0.5)*scale;}
 return (Point){tx,ty};
}
static void projectiles_update(void) {
 for(int i=0;i<MAX_P;i++) {
  Projectile *p=&projectiles[i];if(!p->active||p->born==frame)continue;
  Tank *owner=&tanks[p->owner];p->age++;
  if(p->type==FRAG&&!owner->alive){detonate(i);continue;}
  if(p->type==MINE) {
   if(p->phase==0) {
    for(int s=0;s<4;s++)bounce(p);
    p->vx*=0.75;p->vy*=0.75;
    if(dabs(p->vx)<0.15&&dabs(p->vy)<0.15){
     p->vx=p->vy=0;p->phase=1;sound(9);
     for(int cloud=0;cloud<5;cloud++){
      double z=scale/50,alpha=40+randomi(20),vx=(random01()*2-1)*z,vy=(random01()*2-1)*z;
      double x=p->x+vx*(random01()*3+1)+(random01()*2-1)*z,y=p->y+vy*(random01()*3+1)+(random01()*2-1)*z;
      smoke(x,y,vx,vy,10*z,0xaaaaaa,alpha,3);
     }
    }
   }
   if(!p->deadly) {
    int occupied=0;
    for(int t=0;t<players;t++)if(tanks[t].alive)for(double angle=0;angle<2*PI;angle+=0.5) {
     double ringRadius=25*0.25*scale/50;
     double dx=p->x+mcos(angle)*ringRadius-tanks[t].x,dy=p->y+msin(angle)*ringRadius-tanks[t].y;
     double a=radians(-tanks[t].a),z=0.0055*scale;
     if(dabs((dx*mcos(a)-dy*msin(a))/z)<=30.5&&dabs((dx*msin(a)+dy*mcos(a))/z)<=40.5)occupied=1;
    }
    if(p->phase<2&&occupied){p->phase=2;sound(-21);sound(10);}
    else if(p->phase==2&&!occupied){p->phase=3;p->timer=6;sound(11);}
    if(p->phase==3&&--p->timer<=0){detonate(i);continue;}
   }
   if(p->deadly>0)p->deadly--;
   if(p->deadly==1)sound(20);
   if(!p->deadly&&p->phase<2)p->alpha=max(0,p->alpha-10);
   else if(p->phase>=2)p->alpha=min(100,p->alpha+10);
   continue;
  }
  if(p->type==REMOTE) {
   if(owner->alive){
   if(mode==3&&p->owner==2)p->a=wrap(matan2(mouseY-p->y,mouseX-p->x)*180/PI+90);
   else p->a=wrap(p->a+(owner->input&RIGHT?15:0)-(owner->input&LEFT?15:0));
   }
   p->vx+=0.35*mcos(radians(p->a-90))*4.5/5*scale/50;
   p->vy+=0.35*msin(radians(p->a-90))*4.5/5*scale/50;
   double v=4.5/5*scale/50,len=distance(p->vx,p->vy);
   if(len>v){p->vx*=v/len;p->vy*=v/len;}
  }
  if(p->type==FRAGMENT&&p->phase==1){if(--p->life<=0)remove_projectile(i);continue;}
  int steps=steps_for(p->type);
  Point homingAim={p->x,p->y};if(p->type==HOMING&&p->age>50)homingAim=homing_target(p);
  for(int s=0;s<steps;s++) {
   Point previous;
   if(p->type==FRAGMENT) {
    previous=(Point){p->x,p->y};p->x+=p->vx;p->y+=p->vy;
    if(point_wall(p->x,p->y)){sound(random01()>.5?26:27);p->phase=1;p->life=20;break;}
   } else previous=bounce(p);
   if(p->type==HOMING&&p->age>50&&p->target>=0) {
    p->vx+=(homingAim.x<p->x?-1:1)*.12/5;p->vy+=(homingAim.y<p->y?-1:1)*.12/5;
    double length=distance(p->vx,p->vy),v=4.5/5*scale/50;
    if(length>v){p->vx*=v/length;p->vy*=v/length;}
   }
   if(p->type==LASER) {
    line(previous.x,previous.y,p->x,p->y,p->owner,LASER,8);
    if(p->deadly>0)p->deadly--;
    if(!p->deadly)for(int t=0;t<players;t++)if(tanks[t].alive&&tank_hit(&tanks[t],p->x,p->y)){kill_tank(t);p->life=1;s=steps;}
   }
  }
  if(p->type!=LASER&&p->deadly==0&&p->active)for(int t=0;t<players;t++)if(tanks[t].alive&&tank_hit(&tanks[t],p->x,p->y)) {
   kill_tank(t);if(p->type==FRAG)detonate(i);else remove_projectile(i);break;
  }
  if(!p->active)continue;
  if(p->type!=LASER&&p->deadly>0)p->deadly--;
  if(p->type==HOMING||p->type==REMOTE)missile_smoke(p,0);
  if(--p->life<=0) {
   if(p->type==FRAG)detonate(i);
   else {if(p->type==LASER){owner->locked=0;owner->weapon=BULLET;}if(p->type==BULLET||p->type==HOMING||p->type==REMOTE||p->type==GATLING){if(p->type!=GATLING)sound(23);missile_smoke(p,1);}remove_projectile(i);}
  }
 }
}
#include "ai.inc"
/* Original death ray arc construction: target a forward tank along a circle
 * with a minimum 650-pixel radius at SCALE=50; pass through maze walls. */
static void ray_target(int owner,Point origin,Point direction,Point *target,Point *center,double *radius,double *start,int *straight,int *left) {
 double best=1e33;*straight=1;target->x=1e33;
 for(int j=0;j<players;j++)if(j!=owner&&tanks[j].alive) {
  Point delta={tanks[j].x-origin.x,tanks[j].y-origin.y};
  double d=delta.x*delta.x+delta.y*delta.y;
  if(direction.x*delta.x+direction.y*delta.y>0&&d<=best) {
   best=d;*target=(Point){tanks[j].x,tanks[j].y};
   Point normal={direction.y,-direction.x};
   *straight=dabs(normal.x*delta.x+normal.y*delta.y)<=0.00001;
   if(!*straight) {
    double n=distance(normal.x,normal.y);normal.x/=n;normal.y/=n;
    double r=d/(2*normal.x*delta.x+2*normal.y*delta.y);
    if(r>0){r=max(650*scale/50,r);*left=1;}else{r=min(-650*scale/50,r);*left=0;}
    *center=(Point){origin.x+normal.x*r,origin.y+normal.y*r};
    *radius=distance(center->x-origin.x,center->y-origin.y);
    *start=matan2(origin.y-center->y,origin.x-center->x);
   }
  }
 }
}
static double segment_distance(double x,double y,Line *p) {
 double vx=p->x2-p->x,vy=p->y2-p->y,length=vx*vx+vy*vy;
 double u=length>0?((x-p->x)*vx+(y-p->y)*vy)/length:0;u=max(0,min(1,u));
 return distance(x-p->x-vx*u,y-p->y-vy*u);
}
#include "death_ray.inc"
#include "signals.inc"
static void update_tanks(void) {
 for(int i=0;i<players;i++) {
  Tank *t=&tanks[i];if(!t->alive)continue;animate_turret(t);
  int input=t->input,mouse=mode==3&&i==2;
  int controlLocked=t->locked==LASER+1||t->locked==DEATH_RAY+1||t->locked==REMOTE+1;
  if(mode==1&&i==1&&!controlLocked)input=ai_input(i);
  if(mouse&&!controlLocked) {
   double dx=mouseX-t->x,dy=mouseY-t->y,len=distance(dx,dy);
   double desired=wrap(matan2(dy,dx)*180/PI+90);
   input=mouseFire?FIRE:0;
   if(newMouse) {
    desired=floori(desired/10+0.5)*10;
    double raw=dabs(desired-t->a);int reverse=len<120&&raw>90&&raw<270;
    if(reverse)desired=wrap(desired+180);
    double delta=wrap(desired-t->a);if(delta>9)input|=RIGHT;else if(delta<-9)input|=LEFT;
    raw=dabs(desired-t->a);if(len>60&&(raw<45||raw>315))input|=reverse?BACK:FWD;
   }
   else {t->a=desired;if(len>60)input|=FWD;}
  }
  if(!controlLocked) {
   move_tank(t,input,mouse);
   if(input&FIRE) {if(t->trigger){t->trigger=0;fire_weapon(i);}}
   else t->trigger=1;
  }
  if(t->gatlingState) {
   if(t->gatlingState==1&&t->trigger){t->gatlingState=2;sound(-7);sound(-25);sound(1000+t->spin);t->spin+=35;}
   if(t->gatlingState==1) {
    if(t->spin<10)t->spin++;
    if(t->spin==9){sound(-7);sound(24);}
    if(t->spin==10&&++t->burstTicks%3==0&&t->burst>0) {
     double a=t->a+random01()*11-5.5;
     add_projectile(GATLING,i,t->x+mcos(radians(t->a-90))*scale*4.5/16,t->y+msin(radians(t->a-90))*scale*4.5/16,a,5.5,125,2);t->burst--;sound(14);
    }
   }else if(--t->spin<=0){t->gatlingState=0;t->weapon=BULLET;}
  }
 }
}
static void update_aimers(void) {
 for(int i=0;i<MAX_LINES;i++)if(lines[i].type==9)lines[i].life=0;
 for(int id=0;id<players;id++)if(tanks[id].alive&&tanks[id].weapon==LASER&&!tanks[id].locked) {
  Tank *t=&tanks[id];double a=radians(t->a-90);
  Projectile p={.x=t->x+mcos(a)*scale*4.5/16,.y=t->y+msin(a)*scale*4.5/16,.vx=mcos(a)*2*scale/50,.vy=msin(a)*2*scale/50,.type=LASER};
  for(int j=0;j<100;j++) {
   Point previous=bounce(&p);int hit=0;
   if(j>=6&&j%2==0)for(int k=0;k<players;k++)if(tanks[k].alive&&tank_hit(&tanks[k],p.x,p.y))hit=1;
   if(random01()>0.7)line(previous.x,previous.y,p.x,p.y,id,9,2);
   if(hit)break;
  }
 }
}
static void spawn_crate(void) {
 if(!weaponMask)return;
 int count=0,slot=-1;
 for(int i=0;i<MAX_CRATES;i++)if(crates[i].active)count++;else if(slot<0)slot=i;
 if(count>=maxCrates||slot<0)return;
 int pos=-1;
 for(int tries=0;tries<5;tries++) {
  int c=reachable[randomi(reachableCount)],ok=1;
  for(int j=0;j<players;j++)if(tanks[j].alive&&dabs(c%width-floori(tanks[j].x/scale))+dabs(c/width-floori(tanks[j].y/scale))<=1)ok=0;
  for(int j=0;j<MAX_CRATES;j++)if(crates[j].active&&crates[j].cell==c)ok=0;
  if(ok){pos=c;break;}
 }
 if(pos<0)return;
 int allowed[7],n=0;
 for(int w=1;w<=7;w++)if((weaponMask&(1<<w))&&(mode!=1||w==LASER))allowed[n++]=w;
 if(!n)return;
 crates[slot]=(Crate){.x=(pos%width+0.5)*scale,.y=(pos/width+0.5)*scale,.speed=scale/5,.a=random01()*90-45,.active=1,.type=allowed[randomi(n)],.cell=pos};sound(15);
}
static void update_crates(void) {
 if(--crateTimer<=0){crateTimer=(350+randomi(200)+2000.0/reachableCount)*crateModifier;spawn_crate();}
 for(int i=0;i<MAX_CRATES;i++)if(crates[i].active) {
  Crate *c=&crates[i];
  for(int j=0;j<players;j++)if(tanks[j].alive&&tanks[j].weapon==BULLET&&dabs(c->x-tanks[j].x)<scale*0.3&&dabs(c->y-tanks[j].y)<scale*0.4) {
   tanks[j].weapon=c->type;tanks[j].mines=0;tanks[j].frag=-1;c->active=0;sound(16);break;
  }
  if(!c->landed) {
   c->size+=c->speed;if(c->size>scale*1.5)c->speed-=scale/20;
   if(c->size<scale*1.5&&c->speed<0){c->size=scale*1.5;c->speed=0;c->landed=1;effect(c->x,c->y,-1,10);sound(17);}
  }
 }
}
static void setup_round(void) {
 for(int i=0;i<3;i++){rays[i].enabled=signals[i].enabled=0;}sound(-9);sound(-14);sound(-7);sound(-25);sound(-26);
 roundFrame=0;shake=shakeX=shakeY=0;for(int i=0;i<24;i++)debris[i].active=0;
 for(int i=0;i<MAX_P;i++)projectiles[i].active=0;
 for(int i=0;i<MAX_LINES;i++)lines[i].life=0;
 for(int i=0;i<MAX_FX;i++)effects[i].life=0;
 for(int i=0;i<MAX_CRATES;i++)crates[i].active=0;
 do {generate_grid(4+randomi(9),4+randomi(7));flood(cell(randomi(width),randomi(height)));}while(reachableCount<2*players);
 scale=min(400/(height+0.125),692/(width+0.125));halfWall=floori(scale/16);
 double mw=min(692,floori(width*scale)+2*halfWall+2);
 ox=10+halfWall+1+floori(692.0/2-mw/2);oy=10+halfWall+1;
 calculate_distances();calculate_dead_ends();ai_reset();
 int used[120]={0};
 for(int i=0;i<players;i++) {
  int pos=0;if(i)do{pos=randomi(reachableCount);}while(used[pos]);used[pos]=1;
  int c=reachable[pos],score=tanks[i].score;
  tanks[i]=(Tank){.x=(c%width+0.5)*scale,.y=(c/width+0.5)*scale,.a=randomi(36)*10,.alive=1,.trigger=1,.score=score,.frag=-1,.control=-1};
 }
 aliveCount=players;endCount=-1;frozen=0;crateTimer=(350+randomi(200))*crateModifier;roundNumber++;
}
EXPORT void init(u32 seed,int gameMode) {
 rngState=seed?seed:1;mode=gameMode<1||gameMode>3?2:gameMode;players=mode==3?3:2;frame=0;roundNumber=0;paused=0;
 for(int i=0;i<3;i++)tanks[i]=(Tank){0};setup_round();
}
EXPORT void input(int id,int bits) { if(id>=0&&id<players)tanks[id].input=bits; }
EXPORT void pointer(double x,double y,int fire) { mouseX=x-ox;mouseY=y-oy;mouseFire=fire; }
EXPORT void pause_game(int p) { paused=p; }
EXPORT void settings(int bullets,int cratesLimit,int mask,double modifier,int smoothCollision,int mouseControl) {
 maxBullets=bullets<1?1:bullets>10?10:bullets;maxCrates=cratesLimit<0?0:cratesLimit>10?10:cratesLimit;
 weaponMask=mask&254;crateModifier=max(0.1,min(10,modifier));smooth=smoothCollision!=0;newMouse=mouseControl!=0;
}
EXPORT void tick(void) {
 if(paused)return;frame++;if(!frozen)roundFrame++;
 if(!frozen) {
  update_crates();update_tanks();projectiles_update();update_rays();update_signals();update_aimers();
  update_effects();
  for(int i=0;i<MAX_LINES;i++)if(lines[i].life>0&&lines[i].born!=frame)lines[i].life--;

 }
 if(shake>=0){shakeX=randomi((int)shake)-shake/2;shakeY=randomi((int)shake)-shake/2;shake-=.5;}
 if(aliveCount<=1&&endCount>=0) {
  endCount--;
  if(endCount==50){sound(-9);sound(-14);sound(-7);sound(-25);sound(-26);frozen=1;for(int i=0;i<players;i++)if(tanks[i].alive)tanks[i].score++;}
  if(endCount<=-5)setup_round();
  if(endCount==0)endCount=-2;
 }
 else if(endCount<=-2){if(--endCount<=-7)setup_round();}
}
/* Read-only rendering ABI; no game decisions live in JavaScript. */
EXPORT double state(int f) {
 switch(f){case 0:return width;case 1:return height;case 2:return scale;case 3:return ox;case 4:return oy;case 5:return players;case 6:return frame;case 7:return roundNumber;case 8:return aliveCount;case 9:return endCount;case 10:return frozen;case 11:return halfWall;case 12:return mode;case 13:return reachableCount;case 14:return paused;case 15:return mouseX+ox;case 16:return mouseY+oy;case 17:return newMouse;case 18:return shakeX;case 19:return shakeY;case 20:return endCount<=-2;case 21:return roundFrame;case 22:return MAX_FX;}return 0;
}
EXPORT int maze(int x,int y,int f) {return valid(x,y)&&f>=0&&f<3?grid[x][y][f]:0;}
EXPORT double tank(int id,int f) {
 if(id<0||id>=players)return 0;Tank *t=&tanks[id];
 switch(f){case 0:return t->x;case 1:return t->y;case 2:return t->a;case 3:return t->alive;case 4:return t->weapon;case 5:return t->bullets;case 6:return t->score;case 7:return t->locked;case 8:return t->charge;case 9:return t->spin;case 10:return visual_frame(t);}return 0;
}
EXPORT double projectile(int id,int f) {
 if(id<0||id>=MAX_P)return 0;Projectile *p=&projectiles[id];
  switch(f){case 0:return p->active;case 1:return p->x;case 2:return p->y;case 3:return p->type;case 4:return p->owner;case 5:return p->a;case 6:return p->life;case 7:return p->phase;case 8:return p->vx;case 9:return p->vy;case 10:return p->age;case 11:return p->target;case 12:return p->deadly;case 13:return p->alpha;case 14:return p->type==MINE&&p->deadly<2?2+((p->age-19)%20>=10):1;}return 0;
}
EXPORT double beam(int id,int f) {
 if(id<0||id>=MAX_LINES)return 0;Line *p=&lines[id];
 switch(f){case 0:return p->life;case 1:return p->x;case 2:return p->y;case 3:return p->x2;case 4:return p->y2;case 5:return p->owner;case 6:return p->type;case 7:return p->total;case 8:return p->width;}return 0;
}
EXPORT double fx(int id,int f) {
 if(id<0||id>=MAX_FX)return 0;Effect *p=&effects[id];
 switch(f){case 0:return p->life;case 1:return p->x;case 2:return p->y;case 3:return p->r;case 4:return p->color;case 5:return p->total;case 6:return p->type;case 7:return p->type==8&&p->total<=0?min(100,p->alpha+25):p->alpha;case 8:return p->expansion;}return 0;
}
EXPORT double wreckage(int id,int f) {if(id<0||id>=24)return 0;Debris *p=&debris[id];switch(f){case 0:return p->active;case 1:return p->x;case 2:return p->y;case 3:return p->angle;case 4:return p->alpha;case 5:return p->owner;case 14:return p->turret;}if(f>=6&&f<14)return (f%2==0)?p->points[(f-6)/2].x:p->points[(f-6)/2].y;return 0;}
EXPORT double crate(int id,int f) {
 if(id<0||id>=MAX_CRATES)return 0;Crate *c=&crates[id];
 switch(f){case 0:return c->active;case 1:return c->x;case 2:return c->y;case 3:return c->type;case 4:return c->size;case 5:return c->a;}return 0;
}
#ifdef TESTING
EXPORT double test_geometry(int id,int side,int index,int axis){Point points[8];int count=hit_points(&tanks[id],side,points);return index<0?count:index<count?(axis?points[index].y:points[index].x):0;}
EXPORT void test_grid(u32 seed,int w,int h) {rngState=seed?seed:1;generate_grid(w,h);scale=50;halfWall=3;calculate_distances();}
EXPORT int test_wall(double x,double y){return point_wall(x,y);}
EXPORT double test_distance(int from,int to){return distances[from][to];}
EXPORT int test_path(int from,int to,int index){int path[120],len=shortest_path(from,to,path);return index<0?len:index<len?path[index]:-1;}
EXPORT void test_place(int id,double x,double y,double a){tanks[id].x=x;tanks[id].y=y;tanks[id].a=a;}
EXPORT void test_weapon(int id,int type){tanks[id].weapon=type;tanks[id].locked=0;tanks[id].frag=-1;tanks[id].mines=0;}
EXPORT void test_kill(int id){kill_tank(id);}
EXPORT void test_life(int id,int life){if(id>=0&&id<MAX_P)projectiles[id].life=life;}
EXPORT void test_spawn_crate(void){spawn_crate();}
EXPORT void test_empty_arena(void){roundFrame=0;width=8;height=6;scale=50;halfWall=3;ox=10;oy=10;for(int x=0;x<width;x++)for(int y=0;y<height;y++){grid[x][y][0]=1;grid[x][y][1]=grid[x][y][2]=0;}flood(0);calculate_distances();for(int i=0;i<MAX_P;i++)projectiles[i].active=0;for(int i=0;i<players;i++){tanks[i].bullets=0;tanks[i].alive=1;tanks[i].locked=0;tanks[i].weapon=BULLET;tanks[i].trigger=1;tanks[i].input=0;}aliveCount=players;endCount=-1;frozen=0;}
#endif
/* Freestanding compiler support: no libc or browser runtime is required. */
void *memset(void *dst,int value,unsigned long size){unsigned char *p=dst;for(unsigned long i=0;i<size;i++)p[i]=(unsigned char)value;return dst;}
void *memcpy(void *dst,const void *src,unsigned long size){unsigned char *d=dst;const unsigned char *s=src;for(unsigned long i=0;i<size;i++)d[i]=s[i];return dst;}
