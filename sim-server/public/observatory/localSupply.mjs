import config from '../full-sim/js/config.js';
import { looseStock } from '../full-sim/js/classes/plankton.mjs';
import { binRuns, wrapDelta } from '../full-sim/js/engine/topology.mjs';

export const radii = Object.freeze([12, 24, 48]);
const squared = radii.map(r => r * r);

// Sample during the creature pass, while the grid still describes the
// particles' positions. Stock is remaining material before digestion.
// A disk contributes its full stock to every circle containing its center.
export function sampleSupply(w, x, y, runs = [], size = config.GRID_CELL_SIZE, visit) {
  const { width, height } = w, grid = w.state.spatialGrid;
  if (!grid?.pointCounts || !(size > 0) || !Number.isFinite(size) ||
      (grid.stationaryFoodCellSize !== undefined && grid.stationaryFoodCellSize !== size))
    throw new Error('Local supply requires the active feeding grid.');
  const stock = [0, 0, 0], counts = [0, 0, 0], reach = radii[2];
  const n = binRuns(runs, x - reach, y - reach, x + reach, y + reach, width, height, size);
  for (let j = 0; j < n; j += 2) {
    for (let cell = runs[j]; cell <= runs[j + 1]; cell++) {
      const bucket = grid[cell];
      for (let k = grid.pointCounts[cell]; k < bucket.length; k++) {
        const p = bucket[k].particleRef;
        if (!p || p.isEaten || !(p.life > 0)) continue;
        const dx = wrapDelta(p.pos.x - x, width), dy = wrapDelta(p.pos.y - y, height);
        const d2 = dx * dx + dy * dy;
        if (d2 > squared[2]) continue;
        const energy = looseStock(p);
        if (!(energy > 0) || !Number.isFinite(energy)) throw new Error('Invalid live loose food stock.');
        for (let i = 2; i >= 0 && d2 <= squared[i]; i--) {
          stock[i] += energy;
          counts[i]++;
        }
        visit?.(p, energy);
      }
    }
  }
  return { x, y, stock, counts };
}
