import { MAX_PARTICLE_RADIUS, takeFood } from '../classes/Particle.js';
import { foodConcentration } from '../classes/plankton.mjs';
import { feedingActivity, reactionStrength } from '../classes/dyeChemistry.mjs';
import { transport } from '../classes/membrane.mjs';
import { packMeal } from '../classes/provisions.mjs';
import { noteFeeding, ATE, TOUCH } from '../classes/firstMeals.mjs';
import { openLocal, creditLocal } from './localEnergy.mjs';
import { binRuns, nearestImage } from './topology.mjs';
import { linkRadius } from './linkTissue.mjs';

const runs = [];

// The animation is not part of the inherited tissue or a saved reserve.
// Store the last paid contact on the actual spring, even if it is reindexed.
function mark(edge, t, tick) {
  if (edge.feedTick === undefined) {
    Object.defineProperties(edge, {
      feedTick:{value:tick, writable:true, configurable:true},
      feedAt:{value:t, writable:true, configurable:true},
    });
  } else {
    edge.feedTick = tick;
    edge.feedAt = t;
  }
}

// Test the exposed interval in the same continuous image as the mesh.
// The endpoint disks cover both ends. A third cell can cover a folded jaw.
function covered(body, a, b, x, y) {
  for (const p of body.massPoints) {
    if (p === a || p === b || p.detached) continue;
    const dx = x-p.pos.x, dy = y-p.pos.y;
    if (dx*dx + dy*dy < p.radius*p.radius) return true;
  }
  return false;
}

// Both paths test the same exposed interval in the image nearest the
// midpoint. A worker knows the opening positions, but a previous eater can
// still shrink a grain. Its radius bound can only add candidates.
function search(body, w, h, size, food, visit) {
  const grid = body.spatialGrid, split = grid?.pointCounts;
  for (let i=0; i<body.springs.length; i++) {
    const edge=body.springs[i];
    if (!(edge.mouth > 0) || edge.detached || edge.fray >= 1) continue;
    const { p1:a, p2:b } = edge;
    if (a.detached || b.detached) continue;
    const x=a.pos.x, y=a.pos.y, dx=b.pos.x-x, dy=b.pos.y-y;
    const length=Math.sqrt(dx*dx+dy*dy);
    if (!(length-a.radius-b.radius > 0)) continue;
    const radius=linkRadius(edge);
    const first=a.radius/length, last=1-b.radius/length;
    const pad=radius+MAX_PARTICLE_RADIUS;
    const n=binRuns(runs,x+dx*(dx<0?last:first)-pad,y+dy*(dy<0?last:first)-pad,
      x+dx*(dx<0?first:last)+pad,y+dy*(dy<0?first:last)+pad,w,h,size);
    for (let row=0; row<n; row+=2) for (let k=runs[row]; k<=runs[row+1]; k++) {
      // The worker follows the forward list. Its caller reverses each
      // (spring, bin) run before publishing to match live bucket order.
      const bucket=food ? null : grid[k];
      const start=!food && split ? split[k] : 0;
      let j=food ? food.heads[k]-1 : (bucket?.length ?? 0)-1;
      for (; j>=start; j=food ? food.next[j]-1 : j-1) {
        let grain, gx, gy, reach;
        if (food) {
          grain=food.ranks[j];
          const at=2*(food.n+grain);
          gx=food.xy[at];
          gy=food.xy[at+1];
          reach=pad;
        } else {
          grain=bucket[j].particleRef;
          if (!grain || !(grain.life>0) || grain.isEaten) continue;
          gx=grain.pos.x;
          gy=grain.pos.y;
          reach=radius+grain.radius;
        }
        const u=nearestImage(gx,x+.5*dx,w)-x;
        const v=nearestImage(gy,y+.5*dy,h)-y;
        const t=(u*dx+v*dy)/(dx*dx+dy*dy);
        if (t<first || t>last) continue;
        const ex=u-t*dx, ey=v-t*dy, distSq=ex*ex+ey*ey;
        if (distSq>reach*reach || covered(body,a,b,x+t*dx,y+t*dy)) continue;
        if (visit(i,grain,t,distSq,k) === false) return false;
      }
    }
  }
  return true;
}

export function findLinkMeals(body, food, visit) {
  return search(body, food.width, food.height, food.size, food, visit);
}

// Settle only at the animal's actual turn. An earlier mouth can change its
// available energy, tissue activity, and even the radius of this very grain.
function settle(body, field, config, dyeState, dyeScale, edge, grain, t) {
  const grid=body.spatialGrid, {p1:a,p2:b}=edge;
  const x=a.pos.x, y=a.pos.y, dx=b.pos.x-x, dy=b.pos.y-y;
  const length=Math.sqrt(dx*dx+dy*dy), gap=length-a.radius-b.radius;
  const radius=linkRadius(edge);
  // A stretched span has the same amount of tissue spread more thinly.
  const pores=edge.mouth*(1-(edge.fray ?? 0)) *
    (1-.75*(edge.coat ?? edge.armor ?? 0)) * (1-.45*(edge.barb ?? 0)) *
    (1-.65*(edge.photo ?? 0)) * Math.min(1, gap/(2*radius), edge.restLength/length);
  if (!(pores>0)) return dyeScale;
  const px=x+t*dx, py=y+t*dy;
  // Ambient amber acts at the pore, regardless of endpoint identity.
  const i=field.IX(Math.floor(px/field.scaleX),Math.floor(py/field.scaleY));
  const amber=field.dyes !== false && field.densityR ? reactionStrength('Amber',field.densityR[i],field.densityG[i],field.densityB[i]) : 0;
  const supply=(1-t)*feedingActivity(a)+t*feedingActivity(b);
  const activity=pores*supply*(1-amber*(1-(body.chemistry?.Amber ?? 0))**2);
  if (!(activity>0)) return dyeScale;
  noteFeeding(body,TOUCH);
  grid.observeFood?.linkContact?.(body,edge,grain,t);
  const before=body.creatureEnergy;
  if (before>=body.currentMaxEnergy || grid.blockLooseUptake?.(body,edge,grain)) return dyeScale;
  dyeScale ??= body._resolveDyeEffectScale(dyeState,{
    affinityKey:'EATER',weight:Math.max(0,Number(config.DYE_EATER_EFFECT_WEIGHT)||.65),
  });
  const yieldPerWhole=config.ENERGY_PER_PARTICLE *
    transport(body.surfaceGenes,body.tunedDepth,field.depthField[i],foodConcentration(grain))*dyeScale;
  const meal=takeFood(grain,yieldPerWhole,before,body.currentMaxEnergy,activity);
  if (!(meal>0)) return dyeScale;
  openLocal(body);
  body.creatureEnergy=Math.min(body.currentMaxEnergy,before+meal);
  body.energyGainedFromEating+=meal;
  packMeal(body,'particles',meal);
  const liquid=body.creatureEnergy-before;
  creditLocal(body,a,liquid*(1-t));
  creditLocal(body,b,liquid*t);
  noteFeeding(body,ATE);
  mark(edge,t,grid.surfaceTick);
  grid.observeFood?.linkBite?.(body,edge,grain,meal,t);
  grid.observeLinkMeal?.(body,edge,grain,meal,t);
  return dyeScale;
}

function feedSerial(body, field, config, dyeState, dyeScale) {
  search(body,config.WORLD_WIDTH,config.WORLD_HEIGHT,config.GRID_CELL_SIZE,null,(i,grain,t)=>{
    dyeScale=settle(body,field,config,dyeState,dyeScale,body.springs[i],grain,t);
  });
}

// Node mouths have already had their turn. A missing worker proposal
// retains the ordinary search. An empty accepted proposal proves no hit.
export function feedLinks(body, field, config, dyeState, dyeScale, meals) {
  if (meals && meals.start === meals.end) return;
  if (!body.spatialGrid || !field?.depthField || !body.surfaceGenes) return;
  if (!meals) return feedSerial(body,field,config,dyeState,dyeScale);
  const {data,start,end,particles}=meals;
  for (let j=start; j<end; j+=4) {
    const grain=particles[data[j+1]];
    if (!(grain.life>0) || grain.isEaten) continue;
    const edge=body.springs[data[j]];
    if (!(edge.mouth>0) || edge.detached || edge.fray>=1 || edge.p1.detached || edge.p2.detached) continue;
    const reach=linkRadius(edge)+grain.radius;
    if (data[j+3]>reach*reach) continue;
    dyeScale=settle(body,field,config,dyeState,dyeScale,edge,grain,data[j+2]);
  }
}
