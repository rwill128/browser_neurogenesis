import { wrap } from './topology.mjs';

export const SOLAR_RULES = 175;
const SPACING = 40;
const UNIT = 65536;

// Imported colonies start under the previous unlimited sky and transition
// to the local budget. The pose inspector reads the same phase as the solver.
export function solarCompetitionAt(tick, origin) {
  if (origin === undefined) return 1;
  const t = Math.min(1, (tick - origin) / 3000);
  return t * t * (3 - 2 * t);
}

// One radius-five collector equivalent per 40×40 of sea, before local
// irradiance, occlusion and tissue losses. Each leaf draws on four nearby
// sites. Bilinear weights fade continuously through borders and world seams.
// Unused sunlight cannot be pooled or carried over to subsequent ticks.
export function createSolarBudget(width, height, sources) {
  const nx = Math.max(1, Math.round(width / SPACING)), ny = Math.max(1, Math.round(height / SPACING));
  const capacity = UNIT * width * height / (nx * ny * SPACING ** 2);
  let limit = capacity;
  const load = new Float64Array(nx * ny);
  // A worker owns a frozen numeric array in source order. It has no
  // references to living tissue and can address its own claims by slot.
  const index = sources && new WeakMap();
  let sites = new Int32Array(512), wants = new Float64Array(512);

  function reset(count, competition = 1) {
    limit = capacity / competition;
    for (let i = 0; i < count * 4; i++) load[sites[i]] = 0;
  }

  function deposit(i, site, demand) {
    sites[i] = site;
    wants[i] = demand;
    // Sum integer claims so a permutation of the population cannot affect
    // a site's price. Round up for the bound, pay only the true claim.
    load[site] += Math.ceil(demand * UNIT);
  }

  function add(source, n, x, y, radius) {
    const i = 4 * n;
    if (i >= sites.length) {
      const s = new Int32Array(2 * i), w = new Float64Array(2 * i);
      s.set(sites);
      w.set(wants);
      sites = s;
      wants = w;
    }
    index?.set(source, n);
    const u = wrap(x * nx / width, nx), v = wrap(y * ny / height, ny);
    const a = Math.floor(u), b = Math.floor(v), dx = u - a, dy = v - b;
    const right = a + 1 === nx ? 0 : a + 1, bottom = b + 1 === ny ? 0 : (b + 1) * nx;
    const top = b * nx, r = radius / 5;
    deposit(i, top + a, r * (1 - dx) * (1 - dy));
    deposit(i + 1, top + right, r * dx * (1 - dy));
    deposit(i + 2, bottom + a, r * (1 - dx) * dy);
    deposit(i + 3, bottom + right, r * dx * dy);
  }

  function collect(source) {
    const n = index ? index.get(source) : source;
    // New or detached cells cannot collect against another leaf's claim.
    if (sources && sources[n] !== source) return 0;
    let total = 0;
    for (let i = 4 * n; i < 4 * n + 4; i++) {
      const demand = load[sites[i]];
      total += demand <= limit ? wants[i] : wants[i] * (limit / demand);
    }
    return total;
  }

  // Two leaves can touch the same site from opposite sides.
  return { add, reset, collect, reach: 2 * Math.max(width / nx, height / ny) };
}
