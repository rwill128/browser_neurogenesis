import { NodeType } from '../classes/constants.js';
import { MIN_MUCUS } from '../classes/filterGenes.mjs';
import { MAX_PARTICLE_RADIUS, takeFood } from '../classes/Particle.js';
import { looseStock } from '../classes/plankton.mjs';
import { tissueActivity, feedingActivity } from '../classes/dyeChemistry.mjs';
import { receiveMeal } from '../classes/uptake.mjs';
import { ATE, noteFeeding } from '../classes/firstMeals.mjs';
import { packMeal } from '../classes/provisions.mjs';
import { transport } from '../classes/membrane.mjs';
import { availableLocal, creditLocal, settleLocal, spendLocal } from './localEnergy.mjs';
import { binRuns, nearestImage, wrap } from './topology.mjs';
import { DEPLOYED, filterMidpoint } from './filterShape.mjs';
import { currentAt } from './currentAt.mjs';
import { mulberry32 } from './random.mjs';
import { withRandomSource } from './randomScope.mjs';

// A single filament between two living mouths. Anatomy sets its span. It
// never connects organisms or grants a reward for cell count. Cargo has
// already left the plankton stock but still belongs to the outside world.
export { DEPLOYED };
const MAX_LOAD = 240;
const clamp = (v,bound) => Math.max(-bound,Math.min(bound,v));
const mouth = p => p.nodeType === NodeType.EATER && !p.detached;
const emptyWeb = () => ({
  a:-1, b:-1, rest:0, bow:0, integrity:0, load:0,
  caught:0, meals:0, tears:0, cost:0, spilled:0, tornAt:-1,
});

function attach(body, gene) {
  const cells = body.massPoints;
  let a=-1, b=-1, span=0, longest=0;
  // Secretion sets how far a bridge can be drawn before it parts.
  for (let i=0;i<cells.length;i++) {
    const p=cells[i];
    if (!mouth(p) || !tissueActivity(p)) continue;
    for (let j=i+1;j<cells.length;j++) {
      const q=cells[j];
      if (!mouth(q) || !tissueActivity(q)) continue;
      const d=Math.hypot(q.pos.x-p.pos.x,q.pos.y-p.pos.y);
      const gap=d-p.radius-q.radius;
      if (gap>longest && d<=8+44*gene) {
        span=d; longest=gap; a=i; b=j;
      }
    }
  }
  if (a<0) return;
  const web=body.filterWeb ??= emptyWeb();
  web.a=a; web.b=b; web.rest=span;
  return web;
}

// A line has no fishing radius of its own. Contact requires the actual
// food disk to cover part of one of the two halves of the bent filament.
function touches(x,y,r,a,b) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return (x-a.x-dx*t)**2+(y-a.y-dy*t)**2<=r*r;
}

function recoil(p,dx,dy) {
  if (p.isGrabbing || p.isFixed) return;
  p.prevPos.x-=dx;
  p.prevPos.y-=dy;
}

function swallow(body,web,p,field,tick,flow,share) {
  const i=field.IX(Math.floor(p.pos.x/field.scaleX),Math.floor(p.pos.y/field.scaleY));
  // Retained material is already finite. Pore performance governs rate,
  // never creates more energy than remains in the web.
  const speed=transport(body.surfaceGenes,body.tunedDepth,field.depthField[i],1);
  const before=body.creatureEnergy;
  const meal=Math.min(flow*speed*feedingActivity(p),share,web.load,body.currentMaxEnergy-before);
  if (!(meal>0 && before+meal>before)) return;
  web.load-=meal;
  web.meals+=meal;
  body.creatureEnergy+=meal;
  body.energyGainedFromEating+=meal;
  packMeal(body,'particles',meal);
  creditLocal(body,p,body.creatureEnergy-before);
  noteFeeding(body,ATE);
  receiveMeal(p,meal,tick,'plankton');
}

// Keep a reference to the opening array during a body update. Shedding
// compacts that array by replacement. Never let a new bud inherit cargo
// simply because it occupies the old mouth's index.
export function reindexFilter(body,old,pass) {
  const web=body.filterWeb;
  if (!web || web.a<0 || old===body.massPoints) return;
  const a=old[web.a], b=old[web.b];
  const i=body.massPoints.indexOf(a), j=body.massPoints.indexOf(b);
  if (i<0 || j<0) {
    pass.release(body,web,a,b);
    web.a=web.b=-1;
    web.integrity=web.rest=web.bow=0;
  } else { web.a=i; web.b=j; }
}

export class FilterPass {
  constructor(state,config,dt,scatter) {
    this.state=state;
    this.config=config;
    this.dt=dt;
    this.scatter=scatter;
    this.tick=state.simulationStep;
    this.runs=[];
    this.mid={}; this.water={}; this.scratch={};
    this.onTear=(body,web,cutter,fang)=>this.tear(body,web,cutter,fang);
  }

  release(body,web,a,b) {
    const amount=web.load;
    if (!(amount>0)) return;
    web.spilled+=amount;
    web.load=0;
    // The same scatter path as shed tissue. Keep its random draws
    // independent of all births, controls, particle walks and mutations.
    const mid=filterMidpoint(a,b,web.bow);
    const seed=Math.imul(body.id+1,1664525)^this.tick^Math.imul(web.tears,1013904223);
    const point={pos:mid,prevPos:{
      x:mid.x+((a.prevPos.x-a.pos.x)+(b.prevPos.x-b.pos.x))*.5,
      y:mid.y+((a.prevPos.y-a.pos.y)+(b.prevPos.y-b.pos.y))*.5,
    }};
    const particles=this.state.particles, before=particles?.length;
    if (this.scatter && Number.isFinite(mid.x+mid.y+point.prevPos.x+point.prevPos.y))
      withRandomSource(mulberry32(seed),()=>this.scatter(point,amount));
    this.state.spatialGrid.observeFilterRelease?.(body,web,amount,mid,
      particles?.length>before ? particles[before] : undefined);
  }

  tear(body,web,cutter,fang) {
    const a=body.massPoints[web.a], b=body.massPoints[web.b];
    const dx=b.pos.x-a.pos.x, dy=b.pos.y-a.pos.y;
    const kick=Math.min(.13,(Math.abs(web.bow)+Math.max(0,Math.hypot(dx,dy)-web.rest))*.02)/
      (Math.hypot(dx,dy)||1);
    this.release(body,web,a,b);
    recoil(a,-dx*kick,-dy*kick);
    recoil(b,dx*kick,dy*kick);
    web.integrity=web.bow=0;
    web.tears++;
    web.tornAt=this.tick;
    this.state.spatialGrid.observeFilterTear?.(body,web,cutter,fang);
  }

  collect(body,web,a,b,mid,capacity) {
    const {WORLD_WIDTH:w,WORLD_HEIGHT:h,GRID_CELL_SIZE:size}=this.config;
    const grid=this.state.spatialGrid, r=MAX_PARTICLE_RADIUS, runs=this.runs;
    const n=binRuns(runs,Math.min(a.x,b.x,mid.x)-r,Math.min(a.y,b.y,mid.y)-r,
      Math.max(a.x,b.x,mid.x)+r,Math.max(a.y,b.y,mid.y)+r,w,h,size);
    for(let t=0;t<n;t+=2) for(let i=runs[t];i<=runs[t+1];i++){
      const bucket=grid[i];
      if (!bucket) continue;
      for(let j=grid.pointCounts?.[i]??0;j<bucket.length;j++){
        const p=bucket[j].particleRef;
        if (!p || p.isEaten || !(p.life>0)) continue;
        const x=nearestImage(p.pos.x,a.x,w), y=nearestImage(p.pos.y,a.y,h);
        if (!touches(x,y,p.radius,a,mid) && !touches(x,y,p.radius,mid,b)) continue;
        if (body.massPoints.some(q=>(x-q.pos.x)**2+(y-q.pos.y)**2<=(p.radius+q.radius)**2)) continue;
        const stock=looseStock(p);
        if (!(stock>0)) continue;
        const taken=takeFood(p,stock/(p.foodFraction??1),web.load,capacity);
        if (!taken) continue;
        web.load=Math.min(capacity,web.load+taken);
        web.caught++;
        grid.observeFilterCatch?.(body,web,p,taken);
        if (web.load>=capacity) return;
      }
    }
  }

  update(body) {
    const {state,dt,tick}=this;
    const field=state.fluidField, grid=state.spatialGrid, gene=body.surfaceGenes?.mucus;
    if (!(gene>=MIN_MUCUS) || !field) return;
    let web=body.filterWeb;
    if (body.isUnstable) {
      if (web?.load>0) this.release(body,web,body.massPoints[web.a],body.massPoints[web.b]);
      return;
    }
    if (!web && body.numEaterNodes<2) return;
    const trial=grid.filterTrial?.(body);
    if (trial==='absent') return;
    if (!web || web.a<0) web=attach(body,gene);
    if (!web) return;
    const a=body.massPoints[web.a], b=body.massPoints[web.b];
    const dx=b.pos.x-a.pos.x, dy=b.pos.y-a.pos.y, d=Math.hypot(dx,dy);
    if (!(d>1e-6)) return;
    const nx=-dy/d, ny=dx/d;
    const mid=filterMidpoint(a,b,web.bow,this.mid);
    const width=this.config.WORLD_WIDTH, height=this.config.WORLD_HEIGHT;
    const water=this.water;
    currentAt(field,{x:wrap(mid.x,width),y:wrap(mid.y,height)},0,water);
    const ux=((a.pos.x-a.prevPos.x)+(b.pos.x-b.prevPos.x))*.5;
    const uy=((a.pos.y-a.prevPos.y)+(b.pos.y-b.prevPos.y))*.5;
    const normal=clamp((water.x*dt*100-ux)*nx+(water.y*dt*100-uy)*ny,2);
    const capacity=Math.min(MAX_LOAD,web.rest*(3+7*gene));
    const fullness=web.load/capacity;
    const up=web.integrity>=DEPLOYED;
    const canRepair=web.tornAt<0 || tick-web.tornAt>30;
    if (!up && !canRepair) return;
    const activity=Math.min(tissueActivity(a),tissueActivity(b));
    // Both glands have to fund the same strand. Dead or amber-inhibited
    // mouths stop secretion. Repair takes material proportional to length.
    settleLocal(body,this.scratch);
    const rate=(.45+gene)*dt*activity;
    const repair=canRepair ? Math.min(1-web.integrity,rate) : 0;
    const price=web.rest*(dt*.018*gene*web.integrity+.13*repair);
    const bill=Math.min(price*.5,availableLocal(body,a),availableLocal(body,b),.45*body.creatureEnergy);
    const paid=price>0?2*bill/price:0;
    if (bill>0) {
      spendLocal(body,a,bill); spendLocal(body,b,bill);
      body.creatureEnergy-=2*bill;
      web.cost+=2*bill;
    }
    const decay=(1-paid*activity)*dt*.3;
    web.integrity=Math.min(1,Math.max(0,web.integrity+repair*paid-decay));
    if (web.integrity<DEPLOYED) {
      if (up) this.tear(body,web);
      return;
    }
    const drag=(.25+.75*gene)*web.integrity*(1+fullness);
    web.bow=clamp(web.bow+(clamp(normal*.68,.42)*d*drag-web.bow)*Math.min(1,dt*10),Math.min(d*.48,128));
    filterMidpoint(a,b,web.bow,mid);
    const length=Math.hypot(d,2*web.bow);
    const strain=Math.max(0,length/web.rest-1);
    // A rock between the two endpoints fouls the line, even if the
    // mouths can both clear it. Query only the local reef tiles.
    const rocks=field.reefs?.visible?.(Math.min(a.pos.x,b.pos.x,mid.x),Math.min(a.pos.y,b.pos.y,mid.y),
      Math.max(a.pos.x,b.pos.x,mid.x),Math.max(a.pos.y,b.pos.y,mid.y));
    if (strain>.42+.46*gene || rocks?.some(r=>touches(r.x,r.y,r.radius,a.pos,mid) ||
      touches(r.x,r.y,r.radius,mid,b.pos))) {
      this.tear(body,web);
      web.a=web.b=-1; web.rest=0;
      return;
    }
    // A Verlet impulse changes the next displacement at both supports.
    // Project water velocity onto the normal. An edge-on span has no drag.
    const impulse=normal*Math.min(.25,d*.0045*drag);
    const tension=Math.min(.08,web.integrity*strain*.15);
    recoil(a,nx*impulse+ny*tension,ny*impulse-nx*tension);
    recoil(b,nx*impulse-ny*tension,ny*impulse+nx*tension);
    if (web.load>0) {
      const flow=dt*(15+25*gene)/(1+.027*length);
      const half=Math.min(web.load,body.currentMaxEnergy-body.creatureEnergy)*.5;
      swallow(body,web,a,field,tick,flow,half);
      swallow(body,web,b,field,tick,flow,half);
    }
    if (web.load<capacity && trial!=='sealed' && activity>0)
      this.collect(body,web,a.pos,b.pos,mid,capacity);
  }
}
