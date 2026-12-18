import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';

// Retain whole shelves, not smaller copies of every island. Select a few
// distant centres, favor sites inside their territories and remove sites
// near the boundaries. Measure every gap across the world joins as well.
export function shelfGroups(sites, ridges, seed, { width, height }) {
  const rng = mulberry32(seed ^ 0x542ca383);
  const n = sites.length;
  if (n > 4 && n <= 8) return compactGroup(sites, ridges, { width, height });
  const count = Math.max(4, Math.round(n * 0.48));
  const centres = Math.max(2, Math.round(n / 34));
  const distance = (a, b) => Math.hypot(wrapDelta(a.x - b.x, width), wrapDelta(a.y - b.y, height));
  let best = -1,
    chosen;
  // A few starting positions help avoid a single narrow shortcut joining
  // both sides of a small map. Use centre distances, never organism data.
  for (let trial = 0; trial < 6; trial++) {
    const kept = new Set();
    const near = new Float64Array(n).fill(Infinity);
    const second = new Float64Array(n).fill(Infinity);
    const group = new Uint16Array(n);
    // Start on a changing ridge when one exists. Preserve its opposite
    // end as well as the sites nearest the interior of each group.
    const pair = ridges[Math.floor(rng() * ridges.length)];
    let next = pair ? pair.a.id : Math.floor(n * rng());
    for (let k = 0; k < centres; k++) {
      const a = sites[next];
      kept.add(next);
      for (const b of sites) {
        const d = distance(a, b),
          id = b.id;
        if (d < near[id]) {
          second[id] = near[id];
          near[id] = d;
          group[id] = k;
        } else if (d < second[id]) second[id] = d;
      }
      for (let j = 0; j < n; j++) if (near[j] > near[next]) next = j;
    }
    if (pair) kept.add(pair.b.id);
    const candidates = sites.map((s) => s.id);
    const score = (i) => second[i] - near[i];
    candidates.sort((a, b) => score(b) - score(a));
    for (const i of candidates) {
      if (kept.size >= count) break;
      kept.add(i);
    }
    let gap = Infinity;
    for (const i of kept)
      for (const j of kept)
        if (i > j && group[i] !== group[j]) gap = Math.min(gap, distance(sites[i], sites[j]));
    if (gap > best) {
      chosen = kept;
      best = gap;
    }
  }
  return { exposed: chosen };
}

// Compact maps have too few sites to leave entire rows of the seabed
// submerged. Try every split of four banks into two pairs or a trio and
// singleton. Keep a local ridge if one exists and leave the strait open.
function compactGroup(banks, ridges, { width, height }) {
  // Project both oval shelves onto the nearest-image centre line. Their
  // half-height shore is near 0.8 of the radius before the coastline warps.
  const coast = (b, x, y) => Math.hypot(b.reach * (b.vx * x + b.vy * y), b.minor * (b.vy * x - b.vx * y));
  const pairs = [],
    gaps = banks.map(() => []);
  for (const a of banks) {
    for (const b of banks) {
      if (a.id >= b.id) continue;
      const x = wrapDelta(b.x - a.x, width),
        y = wrapDelta(b.y - a.y, height);
      const d = Math.hypot(x, y);
      gaps[a.id][b.id] = gaps[b.id][a.id] = d ? d - (0.8 * (coast(a, x, y) + coast(b, x, y))) / d : 0;
      pairs.push({ a, b });
    }
  }
  let best = -Infinity,
    selection;
  function consider(left, right) {
    let gap = Infinity;
    for (const a of left) for (const b of right) gap = Math.min(gap, gaps[a][b]);
    if (gap > best) {
      best = gap;
      selection = { exposed: new Set([...left, ...right]), side: new Set(right) };
    }
  }
  for (const { a, b } of ridges.length ? ridges : pairs) {
    const rest = banks.filter((p) => p !== a && p !== b);
    for (const c of rest) {
      for (const d of rest) {
        if (c === d) continue;
        consider([a.id, b.id, c.id], [d.id]);
        consider([a.id, b.id], [c.id, d.id]);
      }
    }
  }
  return selection;
}
