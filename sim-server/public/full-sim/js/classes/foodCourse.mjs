// A mouth can sample the position and velocity of one nearby loose particle.
// Search once per body on fresh motor commands, using the feeding grid. There
// is no ray cast, target lock, saved particle reference or access to future flow.
import { NodeType as N } from './constants.js';
import { feedingActivity } from './dyeChemistry.mjs';
import { looseStock } from './plankton.mjs';
import { binRuns, wrapDelta } from '../engine/topology.mjs';

export const FOOD_RANGE = 96;
const runs = [];

export function foodCourse(body, g, dt, config, prey) {
  const grid = body.spatialGrid;
  if (!g.foodSense || !grid || !body.numEaterNodes || !(g.foodApproach || g.foodCross)) {
    grid?.observeFood?.noCourse?.(body);
    grid?.watchCourse?.(body);
    return;
  }
  const {WORLD_WIDTH:w, WORLD_HEIGHT:h, GRID_CELL_SIZE:size} = config;
  // During integration the food suffix contains the opening live disks.
  // An earlier animal can empty one, setting life to zero and isEaten,
  // but its position and velocity stay fixed until the drift pass. Workers
  // and later local turns must sample the same opening signal. Feeding
  // itself checks live stock again, so the same food cannot be paid twice.
  const opening = grid.stationaryFoodCellSize === size;
  let limit = FOOD_RANGE ** 2, mouth, grain, dx, dy;
  for (const p of body.massPoints) {
    if (p.nodeType !== N.EATER || p.detached || !feedingActivity(p)) continue;
    const {x,y} = p.pos, reach = Math.sqrt(limit);
    const n = binRuns(runs,x-reach,y-reach,x+reach,y+reach,w,h,size);
    for (let j = 0; j < n; j += 2) {
      for (let i = runs[j]; i <= runs[j+1]; i++) {
        const bucket = grid[i];
        if (!bucket?.length) continue;
        for (let k = grid.pointCounts?.[i] ?? 0; k < bucket.length; k++) {
          const q = bucket[k].particleRef;
          if (!q || (!(looseStock(q) > 0) && !(opening && q.isEaten && q.life === 0))) continue;
          const a = wrapDelta(q.pos.x-x,w), b = wrapDelta(q.pos.y-y,h);
          const d2 = a*a + b*b;
          if (d2 >= limit) continue;
          limit = d2;
          mouth = p;
          grain = q;
          dx = a;
          dy = b;
        }
      }
    }
  }
  if (!mouth) {
    grid.observeFood?.noCourse?.(body);
    grid.watchCourse?.(body);
    return;
  }
  // Particle.update advances by vel * 100 * dt per tick. Aim using a
  // signed prediction horizon. The orthogonal term can turn a straight
  // approach into a crossing or an orbit. Ease off near the mouth.
  const lead = g.foodLead * dt * 100;
  const vector = foodVector(g, dx + lead * grain.vel.x, dy + lead * grain.vel.y, mouth.radius);
  grid.observeFood?.course?.(body,mouth,grain,vector);
  if (vector.off) {
    grid.observeFood?.noCourse?.(body);
    grid.watchCourse?.(body);
    return;
  }
  if (grid.watchCourse) {
    const weight = prey ? 2 - vector.keep - prey.keep : 1;
    grid.watchCourse(body, mouth, grain, weight > 1 ? {x:vector.x/weight,y:vector.y/weight} : vector);
  }
  return vector;
}

export function foodVector(g, x, y, radius) {
  const gain = Math.hypot(g.foodApproach, g.foodCross);
  const scale = 1 / (Math.max(1,gain) * Math.sqrt(radius ** 2 + x*x + y*y));
  return {
    x: scale * (x*g.foodApproach - y*g.foodCross),
    y: scale * (y*g.foodApproach + x*g.foodCross),
    keep: 1 - Math.min(1,gain),
  };
}
