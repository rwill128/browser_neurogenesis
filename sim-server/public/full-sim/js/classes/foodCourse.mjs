// A mouth can sample the position and velocity of one nearby meal.
// Search once per body on fresh motor commands, using the feeding grid. There
// is no ray cast, target lock, saved particle reference or access to future flow.
import { NodeType as N } from './constants.js';
import { feedingActivity } from './dyeChemistry.mjs';
import { openingOffer } from './appetite.mjs';
import { looseStock } from './plankton.mjs';
import { binRuns, wrapDelta } from '../engine/topology.mjs';

export const FOOD_RANGE = 96;
export const SEED_COURSE_RULES = 215;
const runs = [];

// The owner of the opening bins can hand just the winning signal to
// another lane. Only a live mouth can select a meal. No stock moves here.
export function foodTarget(body, config, result) {
  const grid = body.spatialGrid;
  const {WORLD_WIDTH:w, WORLD_HEIGHT:h, GRID_CELL_SIZE:size} = config;
  // During integration the food suffix contains the opening live disks.
  // An earlier animal can empty one, setting life to zero and isEaten,
  // but its position and velocity stay fixed until the drift pass. Workers
  // and later local turns must sample the same opening signal. Feeding
  // itself checks live stock again, so the same food cannot be paid twice.
  const opening = grid.stationaryFoodCellSize === size;
  const packed = opening && grid.contactBounds;
  const seedCourse = grid.seedCourse;
  let limit = FOOD_RANGE ** 2, mouth, target, dx, dy, seed = false;
  for (const p of body.massPoints) {
    if (p.nodeType !== N.EATER || p.detached || !feedingActivity(p)) continue;
    const {x,y} = p.pos, reach = Math.sqrt(limit);
    const n = binRuns(runs,x-reach,y-reach,x+reach,y+reach,w,h,size);
    for (let j = 0; j < n; j += 2) {
      for (let i = runs[j]; i <= runs[j+1]; i++) {
        const bucket = grid[i];
        if (!bucket?.length) continue;
        for (let k = grid.pointCounts?.[i] ?? 0; k < bucket.length; k++) {
          // The indexed opening coordinates stay fixed through integration.
          // Read stock only for a particle close enough to win the search.
          const entry = bucket[k], q = entry.particleRef;
          if (!q) continue;
          const pos = packed ? entry : q.pos;
          const a = wrapDelta(pos.x-x,w), b = wrapDelta(pos.y-y,h);
          const d2 = a*a + b*b;
          if (d2 >= limit) continue;
          if (!(looseStock(q) > 0) && !(opening && q.isEaten && q.life === 0)) continue;
          limit = d2;
          mouth = p;
          target = q;
          seed = false;
          dx = a;
          dy = b;
        }
      }
    }
    // Compare with the same mouth and the same shortest distance across
    // every earlier mouth. Reuse the particle query's wrapped bin ranges.
    if (seedCourse && limit > 0) {
      const mote = seedCourse(body, p, runs, n, limit);
      if (mote) {
        dx = wrapDelta(mote.x-x,w);
        dy = wrapDelta(mote.y-y,h);
        limit = dx*dx + dy*dy;
        mouth = p;
        target = mote;
        seed = true;
      }
    }
  }
  if (!mouth) return;
  const cue = result ?? {};
  cue.mouth = mouth;
  cue.target = target;
  cue.seed = seed;
  cue.dx = dx;
  cue.dy = dy;
  cue.vx = seed ? target.vx : target.vel.x;
  cue.vy = seed ? target.vy : target.vel.y;
  return cue;
}

export function foodOffer(body, target, seed) {
  return seed ? body.spatialGrid.seedCourse.offer?.(body,target) ?? 0 :
    openingOffer(target,target.walkAge,target.detritusEnergy ?? target.planktonEnergy * (target.foodFraction ?? 1));
}

export function foodCourse(body, g, dt, config, prey, share = 1) {
  const grid = body.spatialGrid;
  if (!g.foodSense || !grid || !body.numEaterNodes || !(g.foodApproach || g.foodCross)) {
    grid?.observeFood?.noCourse?.(body);
    grid?.watchCourse?.(body);
    return;
  }
  // A null worker sample is a completed search with no target.
  const cue = grid.foodSample === undefined ? foodTarget(body,config) : grid.foodSample;
  if (!cue) {
    grid.observeFood?.noCourse?.(body);
    grid.watchCourse?.(body);
    return;
  }
  const {mouth,target,seed,dx,dy,vx,vy} = cue;
  // Both food and seeds advance by velocity * 100 * dt. Aim using a
  // signed prediction horizon. The orthogonal term can turn a straight
  // approach into a crossing or an orbit. Ease off near the mouth.
  const lead = g.foodLead * dt * 100;
  const vector = foodVector(g, dx + lead * vx, dy + lead * vy, mouth.radius);
  // Particle observers track individual grains through recycling. A seed
  // ends that sequence and has its own identity and contact ledger.
  if (seed) {
    grid.observeFood?.noCourse?.(body);
    grid.observeFood?.seedCourse?.(body,mouth,target,vector);
  } else grid.observeFood?.course?.(body,mouth,target,vector);
  if (vector.off) {
    if (!seed) grid.observeFood?.noCourse?.(body);
    grid.watchCourse?.(body);
    return;
  }
  // Defer both arrows until the two actual contributions are known.
  if (g.mealBias !== undefined && prey && prey.keep < 1 && vector.keep < 1) {
    const offer = cue.offer ?? foodOffer(body,target,seed);
    return {x:vector.x,y:vector.y,keep:vector.keep,mouth,target,seed,offer};
  }
  if (grid.watchCourse) {
    const weight = prey ? 2 - vector.keep - prey.keep : 1;
    const scale = share / Math.max(1,weight);
    grid.watchCourse(body, mouth, target, scale === 1 ? vector : {x:vector.x*scale,y:vector.y*scale}, seed);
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
