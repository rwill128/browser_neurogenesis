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
export function createShelves(sites, noise, rng, scattered = false, seabed) {
  const banks = sites.map((s) => {
    const regional = noise(s.x / 2480 + 11.7, s.y / 2480 + 40.2);
    // Limit a bank's footprint by the distance to its closest neighbour.
    // The coastline still warps, and a submerged ridge may bridge the gap.
    // This only shapes the supply fields during world construction.
    let reach;
    if (scattered) {
      let nearest = Infinity;
      for (const other of sites) {
        if (s !== other) nearest = Math.min(nearest, Math.hypot(s.x - other.x, s.y - other.y));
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
  function index(x, y, r, feature) {
    for (let j = bucket(y - r); j <= bucket(y + r); j++) {
      for (let i = bucket(x - r); i <= bucket(x + r); i++) {
        const k = key(i, j);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(feature);
      }
    }
  }
  for (const a of banks) {
    index(a.x, a.y, a.reach, a);
    for (let j = a.id + 1; j < banks.length; j++) {
      const b = banks[j];
      const dx = b.x - a.x,
        dy = b.y - a.y,
        d2 = dx * dx + dy * dy;
      if (d2 > 1460 ** 2) continue;
      const x = a.x + dx / 2,
        y = a.y + dy / 2;
      if (banks.some((c) => c !== a && c !== b && (c.x - x) ** 2 + (c.y - y) ** 2 < d2 / 4)) continue;
      if (rng() < (scattered ? 0.41 : 0.46)) continue;
      const width = scattered ? 56 + 90 * rng() : 67 + 122 * rng();
      const ridge = scattered ? 0.23 + 0.31 * rng() : 0.33 + 0.37 * rng();
      const cap = Math.min(1, a.relief + 0.09, b.relief + 0.09);
      index(x, y, Math.sqrt(d2) / 2 + width, {
        a,
        dx,
        dy,
        d2,
        width,
        relief: ridge * cap,
        motion: seabed?.ridge(ridge * cap, cap),
      });
    }
  }

  return (p, corner) => {
    // Distort banks and connecting ridges together, including at their joins.
    const x = p.wx + 87 * noise(p.wx / 228 + 14.2, p.wy / 228 + 11.5);
    const y = p.wy + 87 * noise(p.wx / 228 + 91.7, p.wy / 228 + 45.7);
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
    const outcrop = noise(x / 340 + 58.4, y / 340 + 20.7);
    const supply = noise(x / 690 + 35.3, y / 690 + 5.7);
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
