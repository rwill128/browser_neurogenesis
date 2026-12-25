import { similarSurfaces } from '../engine/kinRecognition.mjs';
import { binRuns, wrapDelta } from '../engine/topology.mjs';
import { localPower } from './tissuePower.mjs';

export const SPACING_RANGE = 96;
export const MAX_SPACING_GAP = 72;
const runs = [];

// One wrapped search per motor decision. Search the whole outline, including
// long limbs, but visit each grid bin once. Each candidate competes on the
// closest surface gap. A large neighbor doesn't get a vote for every cell.
export function spacingCourse(body, g, config) {
  const grid = body.spatialGrid;
  if (!grid || !g.spacingSense || !(g.spacingWeight > 0)) return null;
  const {WORLD_WIDTH:w, WORLD_HEIGHT:h, GRID_CELL_SIZE:size} = config;
  const points = body.massPoints;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const p of points) {
    if (p.detached || !(localPower(p) > 0)) continue;
    const {x,y} = p.pos, r = p.radius;
    left = Math.min(left,x-r);
    right = Math.max(right,x+r);
    top = Math.min(top,y-r);
    bottom = Math.max(bottom,y+r);
  }
  if (left === Infinity) return null;
  const reach = SPACING_RANGE + grid.openingRadius;
  const n = binRuns(runs,left-reach,top-reach,right+reach,bottom+reach,w,h,size);
  let best = SPACING_RANGE, target, point, dx, dy, distance, prior, eligible;
  search: for (let j=0; j<n; j+=2) {
    for (let i=runs[j]; i<=runs[j+1]; i++) {
      const end = grid.pointCounts[i];
      for (let k=0; k<end; k++) {
        const entry = grid[i][k], owner = entry.bodyRef;
        // Opening poses are shared with prey sensing. A worker may have
        // moved the other body or removed the cell since the grid was built.
        if (owner === body || entry.preyVX === undefined) continue;
        if (prior !== owner) {
          prior = owner;
          eligible = similarSurfaces(body,owner) === g.spacingSimilar;
        }
        if (!eligible) continue;
        const r = entry.radius0;
        for (const p of points) {
          if (p.detached || !(localPower(p) > 0)) continue;
          const contact = r + p.radius, limit = best + contact;
          const x = wrapDelta(entry.x0-p.pos.x,w);
          if (Math.abs(x) >= limit) continue;
          const y = wrapDelta(entry.y0-p.pos.y,h);
          const d2 = x*x + y*y;
          if (d2 >= limit*limit) continue;
          distance = Math.sqrt(d2);
          best = Math.max(0,distance-contact);
          dx = x;
          dy = y;
          point = p;
          target = entry;
          if (best === 0) break search;
        }
      }
    }
  }
  if (!target) return null;
  // A signed error tapers the stroke to zero at the desired gap. The
  // response is a motor request only. Contact, drag and inertia still apply.
  const preferred = g.spacingGap, weight = g.spacingWeight;
  const error = best - preferred;
  const scale = distance > 0 ? weight * error / (distance * Math.sqrt(error*error + 12*12)) : 0;
  const cue = {point,owner:target.bodyRef,other:target.pointRef,gap:best,preferred,
    similar:g.spacingSimilar,weight,x:dx*scale,y:dy*scale};
  grid.observeSpacing?.course?.(body,cue);
  return cue.off ? null : cue;
}

// The remaining share retains the ordinary balance of feeding, pursuit
// and self-directed motion. With no matching neighbor nothing is reserved.
export function mixSpacing(course, cue) {
  if (!cue) return course;
  const rest = 1 - cue.weight;
  return {x:cue.x + rest*(course?.x ?? 0), y:cue.y + rest*(course?.y ?? 0),
    keep:rest*(course?.keep ?? 1)};
}
