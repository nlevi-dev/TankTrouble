/* Native translation of Classic's goal/action Laika controller.
 * Original logic © Sublab Games and its creators. The standalone solo game
 * only enables laser crates; this controller ports its bullet/laser paths.
 * See the original DefineSprite_32_tankTroubleAI/frame_1/DoAction.as.
 */
enum { AI_IDLE,AI_SHOOT,AI_CRATE,AI_DODGE,AI_LASER,AI_RUN,AI_BACK,AI_DRIVE };
enum { ACT_IDLE,ACT_FIELD,ACT_TURN,ACT_FIRE,ACT_POS,ACT_FORWARD,ACT_BACK,ACT_BACKTURN };
typedef struct {int type,period,continuous,id,cell,target;double priority,x,y,cx,cy,dx,dy,time,dist,maxTime,maxDist;} Goal;
typedef struct {int type,delay,reverse,dir;double x,y,angle;} Action;
typedef struct {int hit;double time,x,y,vx,vy;} Collision;
typedef struct {int result;double time,closest;} Shot;
static Goal aiGoal;
static Action aiActions[128];
static int aiActionCount,aiGoalId;
static double aiAggression;
static void ai_reset(void) { aiGoal=(Goal){.type=AI_IDLE,.period=15,.continuous=1};aiActionCount=0;aiGoalId=1;aiAggression=0.5; }
static int tank_cell(Tank *t) {int x=floori(t->x/scale),y=floori(t->y/scale);return valid(x,y)?cell(x,y):-1;}
static Collision ai_collision(double x,double y,double vx,double vy,int intervals,double maxtime,double lifetime) {
 Projectile p={.x=x,.y=y,.vx=vx,.vy=vy,.type=LASER};
 double time=0; lifetime=min(maxtime,lifetime);
 while(lifetime>0) {
  for(int j=0;j<intervals;j++) {
   int hit=point_wall(p.x+p.vx,p.y+p.vy);bounce(&p);
   if(hit)return (Collision){1,time,p.x,p.y,p.vx,p.vy};
  }
  lifetime--;time++;
 }
 return (Collision){0};
}
static Shot ai_shot(Tank *me,double angle) {
 double a=radians(angle-90);
 Projectile p={.x=me->x+mcos(a)*scale*4.5/16,.y=me->y+msin(a)*scale*4.5/16,.vx=mcos(a)*4.5*scale/50,.vy=msin(a)*4.5*scale/50,.type=LASER};
 double closest=1172,lifetime=250.0/3;
 while(lifetime>0) {
  bounce(&p);
  for(int i=0;i<players;i++)if(tanks[i].alive) {
   if(tank_hit(&tanks[i],p.x,p.y))return (Shot){&tanks[i]==me?-1:1,250.0/3-lifetime,0};
   if(&tanks[i]!=me) {
    double d=dabs(tanks[i].x-p.x)+dabs(tanks[i].y-p.y);
    int x=floori(p.x/scale),y=floori(p.y/scale),tc=tank_cell(&tanks[i]);
    if(d<scale*2&&valid(x,y)&&tc>=0&&distances[tc][cell(x,y)]<=2)closest=min(closest,d);
   }
  }
  lifetime--;
 }
 return (Shot){0,250.0/3,closest};
}
static void ai_update_goal(Goal candidate) {if(aiGoal.priority<candidate.priority)aiGoal=candidate;}
static Goal ai_candidate(int type,double priority,int period) {return (Goal){.type=type,.priority=priority,.period=period,.id=aiGoalId++};}
static Goal ai_dodge(Tank *me,int here) {
 Goal goal={0};double closestDistance=4*scale;
 for(int i=0;i<MAX_P;i++) {
  Projectile *p=&projectiles[i];if(!p->active||p->type!=BULLET)continue;
  int x=floori(p->x/scale),y=floori(p->y/scale);if(!valid(x,y)||distances[here][cell(x,y)]>75*4.5/50)continue;
  double bx=p->x,by=p->y,vx=p->vx*7,vy=p->vy*7;
  for(int pass=0;pass<2;pass++) {
   double time=(vx*vx+vy*vy)>0?((me->x-bx)*vx+(me->y-by)*vy)/(vx*vx+vy*vy):1e33;
   if(time>(pass?0:-1)&&time<75) {
    double cx=bx+time*vx,cy=by+time*vy,dx=me->x-cx,dy=me->y-cy,d=distance(dx,dy);
    if(d<closestDistance) {
     Collision perpendicular=d>0?ai_collision(cx,cy,dx/d,dy/d,1,floori(d)+1,floori(d)+1):(Collision){0};
     double ax=pass?cx-bx:bx+vx-cx,ay=pass?cy-by:by+vy-cy,len=distance(ax,ay);
     Collision along=len>0?ai_collision(pass?bx:cx,pass?by:cy,ax/len,ay/len,1,floori(len)+1,floori(len)+1):(Collision){0};
     if(!perpendicular.hit&&!along.hit) {
      closestDistance=d;goal=ai_candidate(AI_DODGE,1,10);
      goal.x=p->x;goal.y=p->y;goal.cx=cx;goal.cy=cy;goal.dx=vx;goal.dy=vy;goal.dist=d;goal.time=time;goal.maxTime=75;goal.maxDist=4*scale;
     }
    }
   }
   if(pass||closestDistance<=scale/4)break;
   Collision wall=ai_collision(p->x,p->y,p->vx,p->vy,7,12,p->life);
   if(!wall.hit)break;
   bx=wall.x;by=wall.y;vx=wall.vx*7;vy=wall.vy*7;
  }
 }
 return goal;
}
static int ai_decisions(Tank *me) {
 if(aiGoal.period>0){aiGoal.period--;return aiGoal.continuous;}
 aiGoal.priority*=0.9;int oldId=aiGoal.id,here=tank_cell(me);if(here<0)return 0;
 if(aliveCount>1&&me->weapon==BULLET) {
  double closest=10;Goal candidate={0};
  for(int i=0;i<MAX_CRATES;i++)if(crates[i].active) {
   double d=distances[here][crates[i].cell];
   if(d<=closest){closest=d;candidate=ai_candidate(AI_CRATE,(10-d)/10*(maxBullets-me->bullets)/maxBullets,10);candidate.cell=crates[i].cell;}
  }
  ai_update_goal(candidate);
 }
 ai_update_goal(ai_dodge(me,here));
 // The original aimer projects one frame's 200-pixel trajectory, then Laika
 // treats a hit on itself or an endpoint within two cells as a laser threat.
 double laserDistance=2;Goal laserGoal={0};
 for(int i=0;i<players;i++)if(&tanks[i]!=me&&tanks[i].alive&&tanks[i].weapon==LASER&&!tanks[i].locked) {
  Tank *owner=&tanks[i];double a=radians(owner->a-90);
  Projectile aim={.x=owner->x+mcos(a)*scale*4.5/16,.y=owner->y+msin(a)*scale*4.5/16,.vx=mcos(a)*2*scale/50,.vy=msin(a)*2*scale/50,.type=LASER};
  int hit=-1;
  for(int j=0;j<100;j++){bounce(&aim);if(j>=7)for(int k=0;k<players;k++)if(tanks[k].alive&&tank_hit(&tanks[k],aim.x,aim.y)){hit=k;j=100;break;}}
  int x=floori(aim.x/scale),y=floori(aim.y/scale);
  if(hit>=0&&&tanks[hit]==me){laserDistance=0;laserGoal=ai_candidate(AI_LASER,1,10);laserGoal.target=i;laserGoal.dx=aim.vx;laserGoal.dy=aim.vy;}
  else if(hit<0&&valid(x,y)&&distances[here][cell(x,y)]<=laserDistance) {
   laserDistance=distances[here][cell(x,y)];laserGoal=ai_candidate(AI_LASER,1,10);laserGoal.target=i;laserGoal.dx=aim.vx;laserGoal.dy=aim.vy;
  }
 }
 ai_update_goal(laserGoal);
 if((me->weapon==BULLET||me->weapon==LASER)&&(me->bullets<maxBullets||me->weapon==LASER)) {
  for(int i=0;i<players;i++)if(&tanks[i]!=me&&tanks[i].alive) {
   int target=tank_cell(&tanks[i]),path[120],len=shortest_path(here,target,path);
   if(len&&len<7) {Goal g=ai_candidate(AI_SHOOT,len>2?(7-len)/7.0*aiAggression:1,10);g.target=i;ai_update_goal(g);}
  }
 }
 if(aliveCount>1&&me->weapon==BULLET&&me->bullets==maxBullets) {
  double d=0;
  for(int i=0;i<players;i++)if(&tanks[i]!=me&&tanks[i].alive&&tanks[i].bullets!=maxBullets) {int tc=tank_cell(&tanks[i]);if(tc>=0)d+=distances[tc][here];}
  if(d<10)ai_update_goal(ai_candidate(AI_RUN,(10-d)/10*0.7,10));
 }
 ai_update_goal(ai_candidate(AI_BACK,me->hit?1/0.9:0,5));
 if(aliveCount>1) {
  int target=randomi(players);while((&tanks[target]==me)||!tanks[target].alive)target=randomi(players);
  Goal g=ai_candidate(AI_DRIVE,0.1,10);g.cell=tank_cell(&tanks[target]);ai_update_goal(g);
 }
 if(oldId!=aiGoal.id) {if(aiGoal.type==AI_SHOOT)aiAggression=max(0,aiAggression-0.2);return 1;}
 aiAggression=min(0.5,aiAggression+0.01);return aiGoal.continuous;
}
static void ai_push(Action a) {if(aiActionCount<128)aiActions[aiActionCount++]=a;}
static void ai_follow_path(int *path,int len) {
 if(!len)return;
 for(int i=len-1;i>=1;i--)ai_push((Action){.type=ACT_FIELD,.x=path[i]%width,.y=path[i]/width});
 ai_push((Action){.type=ACT_POS,.x=(path[0]%width+0.5)*scale,.y=(path[0]/width+0.5)*scale,.reverse=len<=2});
}
static void ai_retaliate(Tank *me) {
 if(aiAggression<0.25||me->bullets>=maxBullets)return;
 Shot s=ai_shot(me,me->a);
 if(s.result==1||(s.result==0&&s.closest<scale)){ai_push((Action){.type=ACT_FIRE,.delay=1});aiAggression=max(0,aiAggression-0.2);}
}
static void ai_plan(Tank *me) {
 aiActionCount=0;int here=tank_cell(me),path[120],len=0;if(here<0)return;
 switch(aiGoal.type) {
 case AI_SHOOT: {
  Tank *target=&tanks[aiGoal.target];double chosen=me->a,testAngle=me->a,bestTime=250,closest=1172;int good=0;
  double dx=target->x-me->x,dy=target->y-me->y,d=distance(dx,dy);
  Collision direct=d>0?ai_collision(me->x,me->y,dx/d,dy/d,1,floori(d)+1,floori(d)+1):(Collision){0};
  if(!direct.hit){good=1;closest=0;chosen=wrap(matan2(dy,dx)*180/PI+90);}
  if(!good)for(int i=1;i<=3;i++) {
   Shot s=ai_shot(me,testAngle);
   if(s.result==1){good=1;if(s.time<bestTime){bestTime=s.time;closest=0;chosen=testAngle;}}
   else if(s.result==0&&!good&&s.closest<closest){closest=s.closest;chosen=testAngle;}
   testAngle=wrap(testAngle+(random01()<0.5?1:-1)*10*i*i);
  }
  if(good||closest<2*scale/(me->weapon==LASER?2:1)) {ai_push((Action){.type=ACT_FIRE,.delay=5});ai_push((Action){.type=ACT_TURN,.angle=chosen});}
  else if(chosen!=me->a)ai_push((Action){.type=ACT_TURN,.angle=chosen});
  else ai_push((Action){.type=ACT_TURN,.angle=wrap(me->a+180)});
  break;
 }
 case AI_DRIVE:len=shortest_path(here,aiGoal.cell,path);ai_follow_path(path,len);break;
 case AI_CRATE:
  len=shortest_path(here,aiGoal.cell,path);
  if(len)ai_push((Action){.type=ACT_POS,.x=(path[len-1]%width+0.5)*scale,.y=(path[len-1]/width+0.5)*scale,.reverse=1});
  ai_follow_path(path,len);break;
 case AI_RUN: {
  double dist[120]={0};
  for(int i=0;i<players;i++)if(&tanks[i]!=me&&tanks[i].alive&&tanks[i].bullets!=maxBullets) {
   int tc=tank_cell(&tanks[i]);if(tc>=0)for(int j=0;j<width*height;j++)dist[j]+=distances[tc][j];
  }
  len=gradient_path(dist,here,5,path);ai_follow_path(path,len);break;
 }
 case AI_BACK:
  ai_push((Action){.type=ACT_POS,.x=(here%width+0.5)*scale,.y=(here/width+0.5)*scale});
  if(side_hit(me,0,1.1)) {
   if(side_hit(me,1,1.1))ai_push((Action){.type=ACT_BACKTURN,.delay=5,.dir=side_hit(me,2,1.3)?-1:1});
   else ai_push((Action){.type=ACT_BACK,.delay=3});
  } else if(side_hit(me,1,1.1))ai_push((Action){.type=ACT_FORWARD,.delay=3});
  else ai_push((Action){.type=ACT_BACK,.delay=3});
  break;
 case AI_DODGE: {
  int x=floori(aiGoal.x/scale),y=floori(aiGoal.y/scale);if(!valid(x,y))break;
  len=gradient_path(distances[cell(x,y)],here,5,path);
  if((aiGoal.time<aiGoal.maxTime/3&&aiGoal.dist<aiGoal.maxDist/5)||len<=1) {
   double angle=wrap(matan2(aiGoal.dy,aiGoal.dx)*180/PI+90);
   double delta=dabs(angle-me->a);if(delta>90&&delta<270)angle=wrap(angle+180);
   angle=floori(angle/10+0.5)*10;ai_push((Action){.type=ACT_TURN,.angle=angle});
   if(aiGoal.dist<scale/4) {
    double length=distance(aiGoal.dx,aiGoal.dy);if(length<=0)break;
    Point n={-aiGoal.dy/length,aiGoal.dx/length};
    Point p1={aiGoal.cx+n.x*scale/2,aiGoal.cy+n.y*scale/2},p2={aiGoal.cx-n.x*scale/2,aiGoal.cy-n.y*scale/2};
    Point chosen=distance(me->x-p1.x,me->y-p1.y)<distance(me->x-p2.x,me->y-p2.y)?p1:p2;
    ai_push((Action){.type=ACT_POS,.x=chosen.x,.y=chosen.y,.reverse=1});
   }
  }else ai_follow_path(path,len);
  ai_retaliate(me);break;
 }
 case AI_LASER: {
  int tc=tank_cell(&tanks[aiGoal.target]);if(tc>=0){len=gradient_path(distances[tc],here,2,path);ai_follow_path(path,len);}ai_retaliate(me);break;
 }
 case AI_IDLE:ai_push((Action){.type=ACT_IDLE});break;
 }
}
static int ai_actions(Tank *me) {
 if(!aiActionCount){aiGoal.period=0;return 0;}
 Action action=aiActions[--aiActionCount];int keep=0;
 switch(action.type) {
 case ACT_FIELD:keep=dabs(me->x-(action.x+0.5)*scale)>scale/3||dabs(me->y-(action.y+0.5)*scale)>scale/3;break;
 case ACT_TURN:keep=dabs(me->a-action.angle)>=10;break;
 case ACT_FIRE:case ACT_FORWARD:case ACT_BACK:case ACT_BACKTURN:if(action.delay!=0){action.delay--;keep=1;}break;
 case ACT_POS:keep=dabs(me->x-action.x)>scale/4||dabs(me->y-action.y)>scale/4;break;
 case ACT_IDLE:keep=1;break;
 }
 if(keep)ai_push(action);
 if(!aiActionCount){aiGoal.period=0;return 0;}
 action=aiActions[aiActionCount-1];int bits=0;
 if(action.type==ACT_FIRE)return FIRE;
 if(action.type==ACT_FORWARD)return FWD;
 if(action.type==ACT_BACK)return BACK;
 if(action.type==ACT_BACKTURN)return BACK|(action.dir<0?LEFT:RIGHT);
 if(action.type==ACT_IDLE)return 0;
 double angle=action.angle;
 if(action.type==ACT_FIELD) {
  int x=floori(me->x/scale),y=floori(me->y/scale);
  angle=x>action.x?-90:x<action.x?90:y>action.y?0:y<action.y?180:me->a;
  double delta=dabs(angle-me->a);if(!(delta>90&&delta<270))bits|=FWD;
 } else if(action.type==ACT_POS) {
  double dx=action.x-me->x,dy=action.y-me->y;angle=wrap(matan2(dy,dx)*180/PI+90);
  double delta=dabs(angle-me->a);int reverse=delta>90&&delta<270&&action.reverse;
  if(reverse)angle=wrap(angle+180);
  angle=floori(angle/10+0.5)*10;
  delta=dabs(angle-me->a);if(!(delta>45&&delta<315))bits|=reverse?BACK:FWD;
 }
 double delta=wrap(angle-me->a);if(delta>0)bits|=RIGHT;else if(delta<0)bits|=LEFT;
 return bits;
}
static int ai_input(int id) {Tank *me=&tanks[id];if(ai_decisions(me))ai_plan(me);return ai_actions(me);}
