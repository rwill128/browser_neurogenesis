// Each fresh motor decision can sample one nearby cell via a working fang.
// The opening grid is shared with collisions. No body-wide search, target
// lock, knowledge of remaining energy, future movement or penetration odds.
import { NodeType as N } from './constants.js';
import { tissueActivity } from './dyeChemistry.mjs';
import { kinReason, sparesKin } from '../engine/kinRecognition.mjs';
import { binRuns, wrapDelta } from '../engine/topology.mjs';

export const PREY_RANGE = 96;
const runs = [];

export function preyCourse(body, g, config) {
  const grid = body.spatialGrid;
  if (!g.preySense || !body.numPredatorNodes || !grid || !(g.preyApproach || g.preyCross)) return null;
  const {WORLD_WIDTH:w, WORLD_HEIGHT:h, GRID_CELL_SIZE:size} = config;
  let best = PREY_RANGE ** 2, fang, target, dx, dy;
  for (const p of body.massPoints) {
    if (p.nodeType !== N.PREDATOR || p.thorn || p.detached || !(tissueActivity(p) > 0)) continue;
    const {x,y} = p.pos, reach = Math.sqrt(best);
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
          if (!(d2 < best) || item.preyVX === undefined) continue;
          if (spare) {
            if (other !== prior) {
              prior = other;
              skip = kinReason(body,other);
            }
            if (skip) continue;
          }
          best = d2;
          dx = a;
          dy = b;
          target = item;
          fang = p;
        }
      }
    }
  }
  if (!target) return null;
  // Verlet velocity is a displacement per tick. The tooth aims at present
  // tissue even when locomotion leads, trails or crosses the target.
  const x = dx + g.preyLead * wrapDelta(target.preyVX,w);
  const y = dy + g.preyLead * wrapDelta(target.preyVY,h);
  const gain = Math.hypot(g.preyApproach,g.preyCross);
  const scale = 1 / (Math.max(1,gain) * Math.sqrt(fang.radius ** 2 + x*x + y*y));
  const cue = {
    fang, owner:target.bodyRef, point:target.pointRef, dx, dy,
    x: scale * (x*g.preyApproach - y*g.preyCross),
    y: scale * (y*g.preyApproach + x*g.preyCross),
    keep: 1 - Math.min(1,gain),
  };
  // Offline comparisons can remove the signal after sampling, leaving
  // predation, ordinary senses and the prey's own motion untouched.
  grid.observePrey?.course?.(body,cue);
  return cue.off ? null : cue;
}

// A mixed feeder gets the same single stroke. Allocate in proportion to
// the expressed steering weights. Opposite observations can cancel.
export function shareCourses(body, food, prey) {
  if (!prey) {
    body.spatialGrid?.watchPrey?.(body);
    return food;
  }
  const watch = body.spatialGrid?.watchPrey;
  if (!food) {
    watch?.(body,prey.fang,prey.owner,prey.point,prey);
    return prey;
  }
  const weight = 2 - prey.keep - food.keep;
  const scale = 1 / Math.max(1,weight);
  if (watch) watch(body,prey.fang,prey.owner,prey.point,{x:prey.x*scale,y:prey.y*scale,dx:prey.dx,dy:prey.dy});
  return { x:(food.x+prey.x)*scale, y:(food.y+prey.y)*scale, keep:Math.max(0,1-weight) };
}
