import { indexBins } from './residentBins.mjs';

// Each eye receives its closest candidates in order. The extra count
// distinguishes a complete list from one that needs a full optical retry.
export const SIGHT_COUNT = 6;
const distances = new Float64Array(SIGHT_COUNT);

// Food and tissue have separate resident indices. Rocks, dye, light,
// pigmentation and competition from seeds stay on the simulation thread.
export function searchSight({ food, xy, owners, eyes, results, from, to, start, end,
  width, height, cols, size, radius, remaining, grid, indexed }) {
  const { heads, next, stride, ranks } = grid;
  const aliases = indexBins(grid, xy, owners, start, end, food, cols, size, width, height);
  if (food) Atomics.store(indexed, 0, 1);
  const r2 = radius * radius;
  for (let j = from; j < to; j++) {
    const eye = eyes[j], slot = (SIGHT_COUNT + 1) * eye;
    const x = xy[2 * eye], y = xy[2 * eye + 1], self = owners[eye];
    if (!(x >= radius && y >= radius && x + radius < width && y + radius < height)) {
      results[slot] = -1;
      continue;
    }
    const left = Math.floor((x - radius) / size), right = Math.floor((x + radius) / size);
    const top = Math.floor((y - radius) / size), bottom = Math.floor((y + radius) / size);
    let count = 0;
    for (let row = top * cols; row <= bottom * cols; row += cols) {
      for (let k = row + left; k <= row + right; k++) {
        for (let i = heads[k] - 1; i >= 0; i = next[i] - 1) {
          const id = start + (stride ? ranks[i] : i);
          if (aliases && (xy[2 * id] < 0 || xy[2 * id] >= width ||
              xy[2 * id + 1] < 0 || xy[2 * id + 1] >= height)) continue;
          if (!food && owners[id] === self) continue;
          const dx = x - xy[id * 2], dy = y - xy[id * 2 + 1];
          const d = dx * dx + dy * dy;
          if (!(d < r2)) continue;
          let rank = count;
          if (count >= SIGHT_COUNT) {
            count = SIGHT_COUNT + 1;
            rank = SIGHT_COUNT - 1;
            if (d >= distances[rank]) continue;
          } else count++;
          // Strict comparison keeps the first grid hit at equal distance.
          while (rank && d < distances[rank - 1]) {
            distances[rank] = distances[rank - 1];
            results[slot + 1 + rank] = results[slot + rank];
            rank--;
          }
          distances[rank] = d;
          results[slot + 1 + rank] = id;
        }
      }
    }
    results[slot] = count;
  }
  Atomics.sub(remaining, 0, 1);
}
