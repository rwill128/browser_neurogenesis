// Each fresh motor decision can sample one nearby cell via a working fang.
// The opening grid is shared with collisions. A remembered animal gets
// another chance only through a currently sensed, eligible cell.
import { mixMeals } from './appetite.mjs';
import { NodeType as N } from './constants.js';
import { tissueActivity } from './dyeChemistry.mjs';
import { kinReason, sparesKin } from '../engine/kinRecognition.mjs';
import { binRuns, wrapDelta } from '../engine/topology.mjs';

export const PREY_RANGE = 96;
const runs = [];

export function preyTarget(body, previous, bias, config) {
  const grid = body.spatialGrid;
  const {WORLD_WIDTH:w, WORLD_HEIGHT:h, GRID_CELL_SIZE:size} = config;
  const range2 = PREY_RANGE ** 2;
  let best = range2, nearest = range2, fang, target, dx, dy;
  for (const p of body.massPoints) {
    if (p.nodeType !== N.PREDATOR || p.thorn || p.detached || !(tissueActivity(p) > 0)) continue;
    // A later fang might be able to see the old target just outside the
    // current best distance. Keep that part of the search, within range.
    const {x,y} = p.pos, reach2 = Math.min(range2, best * bias), reach = Math.sqrt(reach2);
    const spare = sparesKin(p,grid,config.EVOLUTION_RULES);
    const n = binRuns(runs,x-reach,y-reach,x+reach,y+reach,w,h,size);
    let prior, skip;
    for (let j=0; j<n; j+=2) {
      for (let i=runs[j]; i<=runs[j+1]; i++) {
        const bucket = grid[i], end = grid.pointCounts?.[i] ?? bucket?.length ?? 0;
        for (let k=0; k<end; k++) {
          const item = bucket[k], other = item.bodyRef;
          if (!other || other === body) continue;
          // A worker may already have moved this animal or shed the cell.
          // Only the incoming pose and velocity can inform this command.
          const a = wrapDelta(item.x0-x,w), b = wrapDelta(item.y0-y,h);
          const d2 = a*a + b*b;
          if (!(d2 < reach2) || item.preyVX === undefined) continue;
          const score = bias > 1 && other.id === previous ? d2 / bias : d2;
          if (score >= best && d2 >= nearest) continue;
          if (spare) {
            if (other !== prior) {
              prior = other;
              skip = kinReason(body,other);
            }
            if (skip) continue;
          }
          nearest = Math.min(nearest,d2);
          if (score >= best) continue;
          best = score;
          dx = a;
          dy = b;
          target = item;
          fang = p;
        }
      }
    }
  }
  return target ? {fang, target, dx, dy, nearest} : null;
}

export function preyCourse(body, g, config, cells) {
  const grid = body.spatialGrid;
  const remembers = g.targetFidelity !== undefined;
  const previous = remembers ? body.preyTargetId : undefined;
  if (!g.preySense || !body.numPredatorNodes || !grid || !(g.preyApproach || g.preyCross)) {
    if (previous !== undefined) body.preyTargetId = undefined;
    return null;
  }
  const {WORLD_WIDTH:w, WORLD_HEIGHT:h} = config;
  // At one extreme the nearest cell always wins. At the other a
  // challenger must be half as far away as the animal still in sight.
  const bias = previous === undefined || grid.omitTargetFidelity?.(body,previous)
    ? 1 : (1 + g.targetFidelity) ** 2;
  let match = cells?.courses?.prey(cells.slot,body,previous,bias);
  if (match === undefined) match = preyTarget(body,previous,bias,config);
  if (!match) {
    if (previous !== undefined) body.preyTargetId = undefined;
    return null;
  }
  const {fang,target,dx,dy,nearest} = match;
  // Verlet velocity is a displacement per tick. The tooth aims at present
  // tissue even when locomotion leads, trails or crosses the target.
  const vx = wrapDelta(target.preyVX,w), vy = wrapDelta(target.preyVY,h);
  const x = dx + g.preyLead * vx;
  const y = dy + g.preyLead * vy;
  const gain = Math.hypot(g.preyApproach,g.preyCross);
  const scale = 1 / (Math.max(1,gain) * Math.sqrt(fang.radius ** 2 + x*x + y*y));
  const cue = {
    fang, owner:target.bodyRef, point:target.pointRef, dx, dy,
    x: scale * (x*g.preyApproach - y*g.preyCross),
    y: scale * (y*g.preyApproach + x*g.preyCross),
    keep: 1 - Math.min(1,gain),
  };
  if (g.mealBias !== undefined) {
    cue.reserve0 = target.reserve0 ?? target.pointRef?.localReserve ?? 0;
    cue.shell0 = target.shell0 ?? target.pointRef?.shell ?? 0;
  }
  if (remembers) {
    body.preyTargetId = cue.owner.id;
    cue.retained = previous !== undefined && previous === cue.owner.id;
    cue.preferred = cue.retained && dx*dx + dy*dy > nearest;
    cue.vx = vx;
    cue.vy = vy;
  }
  // Offline comparisons can remove the signal after sampling, leaving
  // predation, ordinary senses and the prey's own motion untouched.
  grid.observePrey?.course?.(body,cue);
  return cue.off ? null : cue;
}

// A mixed feeder gets the same single stroke. Allocate in proportion to
// the expressed steering weights. Opposite observations can cancel.
export function shareCourses(body, food, prey, share = 1, g) {
  if (g?.mealBias !== undefined) {
    if (prey && food?.mouth) return mixMeals(body,g,food,prey,share);
    body.spatialGrid?.watchAppetite?.(body,null);
  }
  if (!prey) {
    body.spatialGrid?.watchPrey?.(body);
    return food;
  }
  const watch = body.spatialGrid?.watchPrey;
  const weight = food ? 2 - prey.keep - food.keep : 1;
  const scale = 1 / Math.max(1,weight);
  if (watch) watch(body,prey.fang,prey.owner,prey.point,
    {x:prey.x*scale*share,y:prey.y*scale*share,dx:prey.dx,dy:prey.dy});
  if (!food) return prey;
  return { x:(food.x+prey.x)*scale, y:(food.y+prey.y)*scale, keep:Math.max(0,1-weight) };
}
