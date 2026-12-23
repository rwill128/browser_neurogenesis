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

// Particle feeding follows the ordinary node mouths in the same turn.
// The grid still owns each grain. A second surface can only eat what the
// first one left behind, including the reduction in the grain's radius.
export function feedLinks(body, field, config, dyeState, dyeScale) {
  const grid = body.spatialGrid;
  if (!grid || !field?.depthField || !body.surfaceGenes) return;
  const { WORLD_WIDTH:w, WORLD_HEIGHT:h, GRID_CELL_SIZE:size } = config;
  const split = grid.pointCounts;
  for (const edge of body.springs) {
    if (!(edge.mouth > 0) || edge.detached || edge.fray >= 1) continue;
    const { p1:a, p2:b } = edge;
    if (a.detached || b.detached) continue;
    const dx = b.pos.x-a.pos.x, dy = b.pos.y-a.pos.y;
    const length = Math.sqrt(dx*dx+dy*dy);
    const gap = length-a.radius-b.radius;
    if (!(gap > 0)) continue;
    const radius = linkRadius(edge);
    // A stretched span has the same amount of tissue spread more thinly.
    const pores = edge.mouth * (1-(edge.fray ?? 0)) *
      (1-.75*(edge.coat ?? edge.armor ?? 0)) * (1-.45*(edge.barb ?? 0)) *
      (1-.65*(edge.photo ?? 0)) * Math.min(1, gap/(2*radius), edge.restLength/length);
    if (!(pores > 0)) continue;
    const x = a.pos.x, y = a.pos.y;
    const first = a.radius/length, last = 1-b.radius/length;
    const pad = radius + MAX_PARTICLE_RADIUS;
    const n = binRuns(runs,x+dx*(dx<0?last:first)-pad,y+dy*(dy<0?last:first)-pad,
      x+dx*(dx<0?first:last)+pad,y+dy*(dy<0?first:last)+pad,w,h,size);
    for (let row=0; row<n; row+=2) for (let k=runs[row]; k<=runs[row+1]; k++) {
      const bucket=grid[k];
      if (!bucket) continue;
      const start=split ? split[k] : 0;
      for (let j=bucket.length-1; j>=start; --j) {
        const grain=bucket[j].particleRef;
        if (!grain || !(grain.life>0) || grain.isEaten) continue;
        const u=nearestImage(grain.pos.x,x+.5*dx,w)-x;
        const v=nearestImage(grain.pos.y,y+.5*dy,h)-y;
        const t=(u*dx+v*dy)/(dx*dx+dy*dy);
        if (t<first || t>last) continue;
        const ex=u-t*dx, ey=v-t*dy, reach=radius+grain.radius;
        if (ex*ex+ey*ey>reach*reach) continue;
        const px=x+t*dx, py=y+t*dy;
        if (covered(body,a,b,px,py)) continue;
        // Ambient amber acts at the pore, regardless of endpoint identity.
        const i=field.IX(Math.floor(px/field.scaleX),Math.floor(py/field.scaleY));
        const amber=field.densityR ? reactionStrength('Amber',field.densityR[i],field.densityG[i],field.densityB[i]) : 0;
        const supply=(1-t)*feedingActivity(a)+t*feedingActivity(b);
        const activity=pores*supply*(1-amber*(1-(body.chemistry?.Amber ?? 0))**2);
        if (!(activity>0)) continue;
        noteFeeding(body,TOUCH);
        grid.observeFood?.linkContact?.(body,edge,grain,t);
        const before=body.creatureEnergy;
        if (before>=body.currentMaxEnergy || grid.blockLooseUptake?.(body,edge,grain)) continue;
        dyeScale ??= body._resolveDyeEffectScale(dyeState,{
          affinityKey:'EATER',weight:Math.max(0,Number(config.DYE_EATER_EFFECT_WEIGHT)||.65),
        });
        const yieldPerWhole=config.ENERGY_PER_PARTICLE *
          transport(body.surfaceGenes,body.tunedDepth,field.depthField[i],foodConcentration(grain))*dyeScale;
        const meal=takeFood(grain,yieldPerWhole,before,body.currentMaxEnergy,activity);
        if (!(meal>0)) continue;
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
      }
    }
  }
}
