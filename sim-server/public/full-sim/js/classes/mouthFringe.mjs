// A mouth samples loose particles at its current pose before the motor
// draw. After integration, the same filaments can catch loose grains.
// A particle still has to intersect this particular mouth's fringe.
import { NodeType } from './constants.js';
import { binRuns, wrapDelta } from '../engine/topology.mjs';
import { MAX_PARTICLE_RADIUS } from './Particle.js';

export const FRINGE_RULES = 135;
export const CILIA_RULES = 205;
export const LONG_FRINGE_RULES = 206;
export function feedingRadius(radius, gene, rules) {
  return rules >= CILIA_RULES && gene > 0 ? radius + fringeReach(radius, gene, rules) : radius;
}
export const FRINGE_SLOT = 13;
export const FRINGE_LABEL = 'Mouth fringe';

// Keep the same gene and its existing maintenance bill. Its full-scale
// expression spans two cell radii. Sensing and interception share the rim.
export const fringeReach = (radius, gene, rules) =>
  (rules >= LONG_FRINGE_RULES ? 2 : 1) * radius * gene;
export const fringeUpkeep = gene => .08 * gene * gene;

// Overlap with the mouth itself saturates even with no extension. Partial
// deflection outside it falls to zero at the edge of the sensing fringe.
const runs = [];
export function fringeSignal(point, gene, grid, config) {
  if (!grid || !(gene >= 0)) return 0;
  const x = point.pos.x, y = point.pos.y, r = point.radius;
  const extension = fringeReach(r, gene, config.EVOLUTION_RULES);
  const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
  const range = r + extension + MAX_PARTICLE_RADIUS;
  const size = config.GRID_CELL_SIZE;
  // Most mouths need a single interior bucket. Visit each seam bin
  // exactly once, even if the final row or column is short.
  const seam = x < range || x+range >= width || y < range || y+range >= height;
  const n = seam ? binRuns(runs, x-range, y-range, x+range, y+range, width, height, size) : 0;
  const columns = Math.ceil(width/size);
  const first = seam ? 0 : Math.floor((x-range)/size);
  const last = seam ? 0 : Math.floor((x+range)/size);
  const top = seam ? 0 : Math.floor((y-range)/size);
  const bottom = seam ? n-1 : Math.floor((y+range)/size);
  const split = grid.pointCounts;
  let signal = 0;
  for (let j = top; j <= bottom; j += seam ? 2 : 1) {
    const end = seam ? runs[j+1] : j*columns + last;
    for (let i = seam ? runs[j] : j*columns + first; i <= end; i++) {
      const bucket = grid[i];
      if (!bucket?.length) continue;
      for (let k = split ? split[i] : 0; k < bucket.length; k++) {
        const p = bucket[k].particleRef;
        if (!p || !(p.life > 0) || p.isEaten) continue;
        let dx = x-p.pos.x, dy = y-p.pos.y;
        if (seam) {
          dx = wrapDelta(dx, width);
          dy = wrapDelta(dy, height);
        }
        const d2 = dx*dx + dy*dy, reach = r + p.radius;
        if (d2 <= reach*reach) return 1;
        if (extension && d2 < (reach+extension)**2)
          signal = Math.max(signal, 1 - (Math.sqrt(d2)-reach)/extension);
      }
    }
  }
  return signal;
}

// Each mouth keeps an independent policy input. Only the one-dimensional
// estimate of whole-body feedback pools these readings across mouths.
export function strongestFringe(points, input, stride) {
  let signal = 0, at = input.length - points.length*stride + FRINGE_SLOT;
  for (let i = 0; i < points.length; i++, at += stride)
    if (points[i].nodeType === NodeType.EATER) signal = Math.max(signal, input[at]);
  return signal;
}
