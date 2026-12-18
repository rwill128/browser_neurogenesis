import { shelfGroups } from './shelfGroups.mjs';
import { wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';

// Physical distances throughout. Enlarging a world adds more banks and basins
// without stretching a shoreline or widening every route across deep water.
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

// Only nearby banks can share a submerged ridge. Skip pairs separated by a
// third bank and leave some gaps even between close neighbours. This geometry
// sets the initial supply fields. No routes or habitat classes exist on a body.
export function createShelves(sites, field, rng, scattered = false, seabed, torus, shelfSeed) {
  const regionalField = field(2480, 11.7, 40.2);
  const warpX = field(228, 14.2, 11.5);
  const warpY = field(228, 91.7, 45.7);
  const outcrops = field(340, 58.4, 20.7);
  const supplyField = field(690, 35.3, 5.7);
  const deltaX = (d) => torus ? wrapDelta(d, torus.width) : d;
  const deltaY = (d) => torus ? wrapDelta(d, torus.height) : d;
  const banks = sites.map((s) => {
    const regional = regionalField(s.x, s.y);
    // Limit a bank's footprint by the distance to its closest neighbour.
    // The coastline still warps, and a submerged ridge may bridge the gap.
    // This only shapes the supply fields during world construction.
    let reach;
    if (scattered) {
      let nearest = Infinity;
      for (const other of sites) {
        if (s !== other) nearest = Math.min(nearest, Math.hypot(deltaX(s.x - other.x), deltaY(s.y - other.y)));
      }
      reach = Math.min(0.52 * nearest, 258 + 203 * rng() + 125 * regional);
    } else reach = 305 + 395 * rng() + 245 * regional;
    return {
      ...s,
      reach,
      minor: reach * (0.45 + 0.53 * rng()),
      relief: scattered
        ? clamp(1.15 - s.depth ** 3 * 0.54 + 0.85 * regional)
        : clamp(1.26 - s.depth ** 3 * 0.94 + 1.08 * regional),
    };
  });
  // Bin bounded footprints once so each sample only evaluates local features.
  const buckets = new Map();
  const bucket = (x) => Math.floor(x / 512);
  const key = (x, y) => y * 1024 + x;
  function insert(x, y, r, feature) {
    for (let j = bucket(y - r); j <= bucket(y + r); j++) {
      for (let i = bucket(x - r); i <= bucket(x + r); i++) {
        const k = key(i, j);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(feature);
      }
    }
  }
  function index(x, y, r, feature) {
    if (!torus) return insert(x, y, r, feature);
    // Index only images whose footprint can touch the fundamental domain.
    // Each ridge has a single motion record, shared by all its images.
    const { width, height } = torus;
    for (let j = Math.ceil((-y - r) / height); j <= (height - y + r) / height; j++) {
      for (let i = Math.ceil((-x - r) / width); i <= (width - x + r) / width; i++) {
        const dx = i * width, dy = j * height;
        const anchor = feature.a ?? feature;
        const image = { ...anchor, x: anchor.x + dx, y: anchor.y + dy };
        insert(x + dx, y + dy, r, feature.a ? { ...feature, a: image } : image);
      }
    }
  }
  // Plan the same features and consume exactly the same geography draws
  // before deciding which parts of the seabed rise to the surface.
  const ridges = [];
  for (const a of banks) {
    for (let j = a.id + 1; j < banks.length; j++) {
      const b = banks[j];
      const dx = deltaX(b.x - a.x),
        dy = deltaY(b.y - a.y),
        d2 = dx * dx + dy * dy;
      if (d2 > 1460 ** 2 || d2 === 0) continue;
      const x = a.x + dx / 2,
        y = a.y + dy / 2;
      if (banks.some((c) => c !== a && c !== b && deltaX(c.x - x) ** 2 + deltaY(c.y - y) ** 2 < d2 / 4)) continue;
      if (rng() < (scattered ? 0.41 : 0.46)) continue;
      const width = scattered ? 56 + 90 * rng() : 67 + 122 * rng();
      const ridge = scattered ? 0.23 + 0.31 * rng() : 0.33 + 0.37 * rng();
      const cap = Math.min(1, a.relief + 0.09, b.relief + 0.09);
      ridges.push({ a, b, dx, dy, d2, width, relief: ridge * cap, cap });
    }
  }

  const { exposed, side } = shelfSeed === undefined ? {} : shelfGroups(banks, ridges, shelfSeed, torus);
  for (const a of banks) {
    if (!exposed || exposed.has(a.id)) index(a.x, a.y, a.reach, a);
  }
  for (const { a, b, dx, dy, d2, width, relief, cap } of ridges) {
    if (exposed && !(exposed.has(a.id) && exposed.has(b.id))) continue;
    if (side && side.has(a.id) !== side.has(b.id)) continue;
    index(a.x + dx / 2, a.y + dy / 2, Math.sqrt(d2) / 2 + width, {
      a, dx, dy, d2, width, relief, motion: seabed?.ridge(relief, cap),
    });
  }

  return (p, corner) => {
    // Distort banks and connecting ridges together, including at their joins.
    const wx = p.wx + 87 * warpX(p.wx, p.wy);
    const wy = p.wy + 87 * warpY(p.wx, p.wy);
    const x = torus ? wrap(wx, torus.width) : wx;
    const y = torus ? wrap(wy, torus.height) : wy;
    const features = buckets.get(key(bucket(x), bucket(y)));
    let relief = 0,
      bank = 0,
      parts;
    if (features)
      for (const f of features) {
        if (f.a) {
          const u = x - f.a.x,
            v = y - f.a.y;
          const t = clamp((u * f.dx + v * f.dy) / f.d2);
          const r2 = ((u - t * f.dx) ** 2 + (v - t * f.dy) ** 2) / (f.width * f.width);
          if (r2 < 1) {
            const weight = smooth(1 - r2);
            relief = Math.max(relief, f.relief * weight);
            if (f.motion) (parts ??= []).push([f.motion, weight]);
          }
        } else {
          const u = x - f.x,
            v = y - f.y;
          const r2 = ((u * f.vx + v * f.vy) / f.reach) ** 2 + ((u * f.vy - v * f.vx) / f.minor) ** 2;
          if (r2 < 1) {
            bank = Math.max(bank, f.relief * smooth(1.3 * (1 - r2)));
            relief = Math.max(relief, bank);
          }
        }
      }
    const outcrop = outcrops(x, y);
    const supply = supplyField(x, y);
    const height = clamp(relief * (0.96 + 0.35 * outcrop) + 0.15 * outcrop);
    // Independent nutrient variation includes fertile, dim flanks and
    // sunlit but nutrient-poor shoals. Very deep water gets little of either input.
    p.depth = 1 - height;
    seabed?.record(corner, p.depth, bank, 0.96 + 0.35 * outcrop, 0.15 * outcrop, parts);
    p.nutrients = 0.13 + height * (0.89 + 0.58 * p.nutrients) + (0.21 + 1.42 * Math.sqrt(height)) * supply;
    return p;
  };
}

// Thin proposals for passive plankton production using undepleted supply.
// Once a particle exists the current can carry it anywhere. This never filters
// detritus, manually added food, pollen, seeds, births or movement.
export function planktonSource(fluid, light, nutrients) {
  return (x, y, rng) => {
    const i = fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
    return rng() < smooth((nutrients[i] - 0.22) / 1.05) * (0.34 + 0.66 * smooth(light[i] / 0.38));
  };
}
