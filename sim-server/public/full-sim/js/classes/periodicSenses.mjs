import { binRuns, nearestImage } from '../engine/topology.mjs';
import { sightPosition } from './organSenses.mjs';

// Bins contain each real point once. Points on an arm may sit outside
// the fundamental rectangle, so even an interior observer may need a
// translated image. The extent is measured during the existing grid pass.
export function nearJoin(grid, x, y, radius, config) {
  const reach = radius + (grid.seamDepth || 0);
  return x < reach || y < reach || x + reach >= config.WORLD_WIDTH || y + reach >= config.WORLD_HEIGHT;
}

const runs = [],
  ray = { x: 0, y: 0 };

// Live bucket bounds include all original endpoints and integrated
// positions. Only a single continuous image can exclude this interval.
// A half-world cut or a bucket mixing both seam images gets gap zero.
function gap(lo, hi, origin, span) {
  if (hi - lo >= span * .5) return 0;
  const a = nearestImage(lo, origin, span), b = nearestImage(hi, origin, span);
  return a > b ? 0 : Math.max(0, a - origin, origin - b);
}

// The optical pass runs synchronously. Retain only scalars on the eye,
// never references to an animal, a particle or a sleeping embryo. Return
// a winning loose particle to the caller without observing audit rays.
export function seamSight(body, eye, food, config, fluid, light, gain, observer) {
  const grid = body.spatialGrid,
    split = grid.pointCounts, bounds = split && grid.contactBounds;
  const { x, y } = eye.pos;
  const { WORLD_WIDTH: width, WORLD_HEIGHT: height, EYE_DETECTION_RADIUS: radius } = config;
  // Match the original fixed-radius bin stencil. A far endpoint that
  // moved in from an unsearched bin first appears on the next rebuild.
  const span = radius;
  const n = binRuns(runs, x - span, y - span, x + span, y + span, width, height, config.GRID_CELL_SIZE);
  let best = radius * radius,
    rocks,
    selected,
    tx,
    ty;
  for (let row = 0; row < n; row += 2) {
    for (let cell = runs[row]; cell <= runs[row + 1]; cell++) {
      const bucket = grid[cell];
      if (!bucket?.length) continue;
      const first = split && food ? split[cell] : 0;
      const end = split && !food ? split[cell] : bucket.length;
      if (first >= end) continue;
      if (bounds && !food) {
        const k = 5 * cell;
        const dx = gap(bounds[k], bounds[k+1], x, width);
        const dy = gap(bounds[k+2], bounds[k+3], y, height);
        if (dx * dx + dy * dy >= best) continue;
      }
      for (let j = first; j < end; j++) {
        const item = bucket[j];
        // The contact pass keeps these coordinates live. Read full mesh
        // references only when the candidate can beat the first winner.
        const pos = bounds ? item : (food ? item.particleRef : item.pointRef)?.pos;
        if (!pos) continue;
        ray.x = nearestImage(pos.x, x, width);
        ray.y = nearestImage(pos.y, y, height);
        const dx = ray.x - x,
          dy = ray.y - y;
        const d2 = dx * dx + dy * dy;
        if (!(d2 < best)) continue;
        const target = food ? item.particleRef : item.pointRef;
        if (food ? target.life <= 0 : item.bodyRef === body || item.bodyRef.isUnstable || target.detached)
          continue;
        rocks ??= fluid?.reefs?.visible?.(x - radius, y - radius, x + radius, y + radius);
        if (!sightPosition(eye, ray, fluid, rocks, light, gain, target)) continue;
        tx = ray.x;
        ty = ray.y;
        best = d2;
        selected = target;
      }
    }
  }
  const seed = food && grid.seedSight?.(eye, best, fluid, light, gain);
  if (seed) {
    tx = seed.x;
    ty = seed.y;
    best = (tx - x) ** 2 + (ty - y) ** 2;
    eye.eyeSeedCoat = seed.coat;
  }
  if (!selected && !seed) return;
  eye.seesTarget = true;
  eye.nearestTargetMagnitude = Math.sqrt(best) / radius;
  eye.nearestTargetDirection = Math.atan2(ty - y, tx - x);
  if (food && !seed) return selected;
  if (!food) observer?.tissue?.(body, eye, selected);
}
