/* DefineSprite_44_rCSignal's outgoing radial-wave timeline. */
typedef struct {int enabled,projectile,born,age;double fractions[11],alphas[11],x,y,angle,size,angleSize,alpha;} Signal;
static Signal signals[3];
static void start_signal(int id,int projectile) {
 Signal *s=&signals[id];*s=(Signal){.enabled=1,.projectile=projectile,.born=frame,.angleSize=PI/2,.alpha=100};
 for(int i=1;i<10;i++)s->fractions[i]=1;s->fractions[10]=250;s->alphas[2]=s->alphas[5]=s->alphas[8]=80;
}
static void update_signals(void) {
 for(int id=0;id<players;id++) {
  Signal *s=&signals[id];if(!s->enabled||s->born==frame)continue;Tank *t=&tanks[id];Projectile *p=&projectiles[s->projectile];
  s->age++;s->x=t->x-mcos(radians(t->a-90))*10*scale/50;s->y=t->y-msin(radians(t->a-90))*10*scale/50;
  if(!t->alive||!p->active||p->type!=REMOTE){s->angleSize-=.1;s->alpha-=10;if(s->alpha<=0){s->enabled=0;continue;}}
  if(p->active){s->angle=matan2(p->y-t->y,p->x-t->x);s->size=min(70,distance(p->x-t->x,p->y-t->y));}
  double *f=s->fractions,*a=s->alphas;
  if(f[9]>10&&f[9]<15)sound(22);
  f[9]+=5;if(f[9]>10)f[8]+=5;if(f[8]>10){f[7]+=5;a[8]-=3;}
  if(f[7]>20)f[6]+=5;if(f[6]>10)f[5]+=5;if(f[5]>10){f[4]+=5;a[5]-=3;}
  if(f[4]>20)f[3]+=5;if(f[3]>10)f[2]+=5;if(f[2]>10){f[1]+=5;a[2]-=3;}
  if(f[1]>130){for(int j=1;j<10;j++)f[j]=1;a[2]=a[5]=a[8]=80;}
 }
}
EXPORT double signal(int id,int field){if(id<0||id>=players)return 0;Signal *s=&signals[id];switch(field){case 0:return s->enabled;case 1:return s->x;case 2:return s->y;case 3:return s->angle;case 4:return s->size;case 5:return s->angleSize;case 6:return s->alpha;case 7:return s->age;}return 0;}
EXPORT double signal_gradient(int id,int point,int field){return id>=0&&id<players&&point>=0&&point<11?(field?signals[id].alphas[point]:signals[id].fractions[point]):0;}
