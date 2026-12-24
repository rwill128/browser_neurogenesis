// Each eye receives its closest candidates in order. The extra count
// distinguishes a complete list from one that needs a full optical retry.
export const SIGHT_COUNT = 6;
const distances = new Float64Array(SIGHT_COUNT);
let heads = new Int32Array(0), next = new Int32Array(0);

// One worker builds a private grid for food, another for foreign tissue.
// Only poses and membership are shared. Rocks, dye, light, pigmentation
// and competition from seeds stay on the simulation thread.
export function searchSight({ food, xy, owners, eyes, results, from, to, start, end,
  width, height, cols, rows, size, radius, remaining, foodBins, indexed }) {
  const bins = cols * rows;
  if (heads.length < bins) heads = new Int32Array(bins);
  else heads.fill(0, 0, bins);
  if (next.length < end) next = new Int32Array(Math.ceil(end / 2048) * 2048);

  // Reverse insertion into forward lists reproduces the live bucket order.
  // Only interior eyes use these results. Wrapped images use seamSight.
  for (let id = end - 1; id >= start; id--) {
    if (!food && owners[id] < 0) continue;
    const x = xy[2 * id], y = xy[2 * id + 1];
    const bin = Math.floor(y / size) * cols + Math.floor(x / size);
    // The feeding grid accepts an aliased edge column. Preserve its
    // linear index even if the optical shortlist rejects this image.
    if (foodBins) foodBins[id-start] = bin >= 0 && bin < bins ? bin : -1;
    if (!(x >= 0 && y >= 0 && x < width && y < height)) continue;
    next[id] = heads[bin];
    heads[bin] = id + 1;
  }

  if (foodBins) Atomics.store(indexed,0,1);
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
        for (let id = heads[k] - 1; id >= 0; id = next[id] - 1) {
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
