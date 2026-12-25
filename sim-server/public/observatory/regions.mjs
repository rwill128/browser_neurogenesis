import { PERIODIC_RULES, wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { OCEAN_RULES } from './seaExposure.mjs';
import { buildSeabed } from './geology.mjs';
import { TERRAIN_RULES } from './terrainEpoch.mjs';
import { createPerlinNoise } from '../full-sim/js/engine/environmentFields.js';
import { FOOD_LIGHT_RULES, transmissionField } from './foodLight.mjs';
import { islandDepth, islandSoil } from './tidelands.mjs';
import { createShelves } from './archipelago.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + t * (b - a);
const blend = (a, b, c, d, u, v) => mix(mix(a, b, u), mix(c, d, u), v);
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const traffic = () => ({ bodies: 0, pollen: 0, seeds: 0 });

// Best-candidate sampling avoids both a repeated rectangular layout and tiny
// clusters of nearly coincident sites. Centres measure geography, not barriers.
function distance2(x, y, site, torus) {
  const dx = x - site.x, dy = y - site.y;
  return torus ? wrapDelta(dx, torus.width) ** 2 + wrapDelta(dy, torus.height) ** 2 : dx ** 2 + dy ** 2;
}

function centres(width, height, rng, spacing, torus) {
  const count = Math.max(1, Math.round((width * height) / spacing ** 2));
  const sites = [];
  for (let id = 0; id < count; id++) {
    let best = -1,
      x,
      y;
    for (let j = 0; j < 24; j++) {
      const px = width * rng(),
        py = height * rng();
      let gap = torus ? Infinity : (2.1 * Math.min(px, width - px, py, height - py)) ** 2;
      for (const c of sites) gap = Math.min(gap, distance2(px, py, c, torus));
      if (gap > best) {
        best = gap;
        x = px;
        y = py;
      }
    }
    const depth = (id + rng()) / count,
      fertility = rng(),
      shelter = rng();
    const heading = rng() * 2 * Math.PI;
    sites.push({
      id,
      x,
      y,
      depth,
      fertility,
      shelter,
      vx: Math.cos(heading),
      vy: Math.sin(heading),
      turn: (rng() - 0.5) * 0.24,
    });
  }
  // The order of placement must not systematically make the centre shallow.
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [sites[i].depth, sites[j].depth] = [sites[j].depth, sites[i].depth];
  }
  return sites;
}

// Query in warped coordinates. For each site the farthest tile corner
// bounds its distance to every sample here. The two smallest such bounds
// guarantee two neighbours within the second bound. A site farther from
// the whole tile can still matter for mixing, up to the support radius.
export function regionIndex(sites, support2, torus) {
  if (sites.length < 32) return () => sites;
  const size = 512;
  const rows = [];

  // The distance to a tile's centre can change by at most half a tile
  // per axis, even when the nearest image changes inside the tile.
  const half = size / 2;
  function candidates(x, y) {
    let first = Infinity,
      second = Infinity;
    for (const s of sites) {
      const dx = torus ? Math.abs(wrapDelta(s.x - (x + half), torus.width)) + half : Math.max(x + size - s.x, s.x - x);
      const dy = torus ? Math.abs(wrapDelta(s.y - (y + half), torus.height)) + half : Math.max(y + size - s.y, s.y - y);
      const far = dx ** 2 + dy ** 2;
      if (far < first) {
        second = first;
        first = far;
      } else if (far < second) second = far;
    }
    const limit = Math.max(support2, second);
    // Include boundary ties. Filtering preserves the original summation order.
    return sites.filter((s) => {
      const dx = torus ? Math.max(0, Math.abs(wrapDelta(s.x - (x + half), torus.width)) - half) : Math.max(0, x - s.x, s.x - (x + size));
      const dy = torus ? Math.max(0, Math.abs(wrapDelta(s.y - (y + half), torus.height)) - half) : Math.max(0, y - s.y, s.y - (y + size));
      return dx ** 2 + dy ** 2 <= limit;
    });
  }

  return (wx, wy) => {
    const i = Math.floor(wx / size),
      j = Math.floor(wy / size);
    // Leave one tile for the noise displacement at the top and left.
    const row = (rows[j + 1] ??= []);
    return (row[i + 1] ??= candidates(i * size, j * size));
  };
}

// Smooth overlapping basins. Channels darken and become nutrient-poor only
// along some sections of the saddles, leaving passages even between extremes.
function geography(x, y, sites, fields, support2, nearby, torus) {
  const wx = x + 260 * fields.warpX(x, y);
  const wy = y + 260 * fields.warpY(x, y);
  let closest = Infinity,
    second = Infinity,
    id = 0;
  let total = 0,
    depth = 0,
    fertility = 0,
    shelter = 0;
  let vx = 0,
    vy = 0,
    turn = 0;
  for (const s of nearby(wx, wy)) {
    const d2 = distance2(wx, wy, s, torus);
    if (d2 < closest) {
      second = closest;
      closest = d2;
      id = s.id;
    } else if (d2 < second) second = d2;
    // Beyond the finite support a site can still be one of the two
    // nearest centres shaping the saddle. Its mixing weight is exactly 0.
    if (d2 >= support2) continue;
    const weight = Math.max(0, 1 - d2 / support2) ** 3;
    total += weight;
    depth += weight * s.depth;
    fertility += weight * s.fertility;
    shelter += weight * s.shelter;
    vx += weight * s.vx;
    vy += weight * s.vy;
    turn += weight * s.turn;
  }
  const saddle = 1 - smooth((Math.sqrt(second) - Math.sqrt(closest)) / 240);
  const cut = saddle * smooth(0.51 + fields.saddle(wx, wy) * 2.4);
  const local = fields.local(wx, wy);
  const near = sites[id];
  return {
    id,
    wx,
    wy,
    depth: clamp(0.05 + 0.8 * (total ? depth / total : near.depth) + local * 0.22 + cut * 0.36),
    nutrients: 0.73 + 0.69 * (total ? fertility / total : near.fertility) - cut * 0.77,
    shelter: clamp((total ? shelter / total : near.shelter) - 0.5 * cut),
    heading: total ? Math.atan2(vy, vx) : Math.atan2(near.vy, near.vx),
    turn: total ? turn / total : near.turn,
    cut,
  };
}

/**
 * Tune the initialized maps once, before making recovery copies. On restore,
 * pass {state, config, snapshot} with the saved maps, observations and motes.
 * The independent geography seed reconstructs depth, labels and currents
 * without drawing from the evolving world's RNG or retuning depleted maps.
 */
export function createRegions({ state, config, rng, snapshot, archipelago = false }) {
  const seed = snapshot?.seed ?? Math.floor(rng() * 4294967296);
  const random = mulberry32(seed);
  const { noise, periodic } = createPerlinNoise(random);
  const { WORLD_WIDTH: width, WORLD_HEIGHT: height } = config;
  const { size: n, scaleX, scaleY, elevation, land } = state.fluidField;
  const torus = config.EVOLUTION_RULES >= PERIODIC_RULES ? { width, height } : null;
  const field = (length, ox, oy) => torus
    ? periodic(width, height, 1 / length, ox, oy)
    : (x, y) => noise(x / length + ox, y / length + oy);
  const warp = (ox, oy) => torus
    ? periodic(width, height, 0.0014, ox, oy)
    : (x, y) => noise(0.0014 * x + ox, 0.0014 * y + oy);
  const fields = {
    warpX: warp(5.4, 9.3),
    warpY: warp(83.7, 61.3),
    saddle: field(640, 34.6, 8.7),
    local: field(440, 11.3, 31.2),
    phase: field(430, 8, 9),
    rate: field(530, 14.5, 5.7),
  };
  // Keep distances physical at every scale. Even a 4× Archipelago has
  // room for several distinct banks. Older saves rebuild the exact sites
  // used by their depth map, regional counters and current sources.
  const scattered = archipelago && config.EVOLUTION_RULES >= 78;
  const spacing = scattered ? 815 : 1060;
  const support2 = (1.26 * spacing) ** 2;
  const sites = centres(width, height, random, spacing, torus);
  const nearby = regionIndex(sites, support2, torus);
  const areas = snapshot
    ? structuredClone(snapshot.areas)
    : sites.map(({ id, x, y }) => ({
        id,
        x,
        y,
        sites: 0,
        depth: 0,
        light: 0,
        nutrients: 0,
        viscosity: 0,
        population: 0,
        births: 0,
        seedBirths: 0,
        deaths: 0,
        roots: 0,
        effectiveRoots: 0,
        mixes: 0,
        energy: 0,
        arrivals: traffic(),
        departures: traffic(),
      }));
  if (
    areas.length !== sites.length ||
    (snapshot && (snapshot.size !== n || snapshot.width !== width || snapshot.height !== height))
  )
    throw new RangeError('Region snapshot does not match this ocean');
  const labels = new Uint16Array(n * n);
  const depth = (state.depthField ??= new Float32Array(n * n));
  const transmission = archipelago && config.EVOLUTION_RULES >= FOOD_LIGHT_RULES
    ? transmissionField(seed, state.fluidField) : null;
  const { lightField, nutrientField, viscosityField } = state;

  // Only the broad environmental gradients are interpolated. Preserve the
  // original fine-scale detail and every cell of the actual simulation grid.
  const stride = archipelago ? 4 : 8;
  const seabed = archipelago && config.EVOLUTION_RULES >= TERRAIN_RULES ? buildSeabed(seed, n, stride) : null;
  // The shelf subset is reconstructed from the geography seed. Earlier
  // worlds retain every original bank, including after loading a save.
  const shelfSeed = config.EVOLUTION_RULES >= OCEAN_RULES && sites.length >= 4 ? seed : undefined;
  const shelves = archipelago ? createShelves(sites, field, random, scattered, seabed, torus, shelfSeed) : null;
  let corner = 0;
  const row = (y) =>
    Array.from({ length: Math.ceil(n / stride) + 1 }, (_, x) => {
      // Endpoints share the very same noise and ridge knots. Interpolate
      // in one unwrapped image so a patch never spans the whole map.
      const right = torus && x * stride === n;
      const bottom = torus && y === n;
      const px = right ? 0 : x * stride * scaleX;
      const py = bottom ? 0 : y * scaleY;
      const patch = geography(px, py, sites, fields, support2, nearby, torus);
      if (shelves) shelves(patch, corner++);
      if (right) patch.wx += width;
      if (bottom) patch.wy += height;
      return patch;
    });
  let top = row(0);
  for (let y = 0; y < n; y += stride) {
    const bottom = row(y + stride);
    for (let x = 0; x < n; x += stride) {
      const k = x / stride,
        a = top[k],
        b = top[k + 1],
        c = bottom[k],
        d = bottom[k + 1];
      const same = a.id === b.id && a.id === c.id && a.id === d.id;
      const candidates = same ? null : [sites[a.id], sites[b.id], sites[c.id], sites[d.id]];
      for (let j = y; j < Math.min(n, y + stride); j++) {
        const v = (j + 0.5 - y) / stride;
        for (let i = x; i < Math.min(n, x + stride); i++) {
          const u = (i + 0.5 - x) / stride,
            idx = j * n + i;
          let id = a.id;
          if (!same) {
            const wx = blend(a.wx, b.wx, c.wx, d.wx, u, v),
              wy = blend(a.wy, b.wy, c.wy, d.wy, u, v);
            let best = Infinity;
            for (const s of candidates) {
              const distance = distance2(wx, wy, s, torus);
              if (distance < best) {
                best = distance;
                id = s.id;
              }
            }
          }
          labels[idx] = id;
          const ocean = blend(a.depth, b.depth, c.depth, d.depth, u, v);
          const z = depth[idx] = elevation ? islandDepth(ocean, elevation[idx]) : ocean;
          // No column of turbid water above a leaf that has emerged.
          if (land) transmission[idx] += Math.round((255 - transmission[idx])*land[idx]);
          if (snapshot) continue;
          lightField[idx] = archipelago
            ? clamp(0.004 + (1 - z) ** 2 * (0.99 + 0.85 * (lightField[idx] - 0.5)))
            : clamp(0.98 - 0.9 * z + 0.55 * (lightField[idx] - 0.5), 0.025, 1);
          nutrientField[idx] = clamp(
            blend(a.nutrients, b.nutrients, c.nutrients, d.nutrients, u, v) +
              (archipelago ? 0.18 + 0.52 * (1 - z) : 0.64) * (nutrientField[idx] - 1.05),
            config.MIN_NUTRIENT_VALUE,
            config.MAX_NUTRIENT_VALUE,
          );
          if (elevation && elevation[idx] > -.24) {
            nutrientField[idx] = clamp(islandSoil(nutrientField[idx], elevation[idx], fields.local(
              (i+.5)*scaleX, (j+.5)*scaleY)), config.MIN_NUTRIENT_VALUE, config.MAX_NUTRIENT_VALUE);
          }
          viscosityField[idx] = clamp(
            0.35 + 6.8 * blend(a.shelter, b.shelter, c.shelter, d.shelter, u, v) + 0.26 * viscosityField[idx],
            config.MIN_VISCOSITY_MULTIPLIER,
            config.MAX_VISCOSITY_MULTIPLIER,
          );
          const area = areas[id];
          area.sites++;
          area.depth += z;
          area.light += transmission ? Math.fround(lightField[idx] * transmission[idx] / 255) : lightField[idx];
          area.nutrients += nutrientField[idx];
          area.viscosity += viscosityField[idx];
        }
      }
    }
    top = bottom;
  }
  if (!snapshot) {
    for (const a of areas) {
      for (const key of ['depth', 'light', 'nutrients', 'viscosity']) a[key] /= a.sites;
      const terrain =
        a.depth > 0.65
          ? 'Deep basin'
          : a.depth < 0.37
            ? 'Sunlit shelf'
            : a.viscosity > 5
              ? 'Sheltered bay'
              : 'Open channel';
      a.name = terrain + ' ' + (a.id + 1);
    }
  }

  function regionAt(x, y) {
    const gx = clamp(Math.floor((torus ? wrap(x, width) : x) / scaleX), 0, n - 1);
    const gy = clamp(Math.floor((torus ? wrap(y, height) : y) / scaleY), 0, n - 1);
    return areas[labels[gy * n + gx]];
  }

  const currents = [];
  const count = Math.round((6 * width * height) / (600 * 440));
  for (let i = 0; i < count; i++) {
    const gx = torus ? Math.floor(random() * n) : 1 + Math.floor(random() * (n - 2)),
      gy = torus ? Math.floor(random() * n) : 1 + Math.floor(random() * (n - 2));
    const x = (gx + 0.5) * scaleX,
      y = (gy + 0.5) * scaleY;
    const patch = geography(x, y, sites, fields, support2, nearby, torus);
    currents.push({
      gx,
      gy,
      strength: 0.21 + 1.45 * (1 - patch.shelter) + 0.68 * patch.cut,
      phase: patch.heading + 2.8 * fields.phase(x, y),
      rate: patch.turn + 0.042 * fields.rate(x, y),
    });
  }

  // Membership travels with the object and therefore survives serialization.
  // A crossing is one observed transition. Returning across the same boundary
  // counts again. A new birth or a newly emitted grain is never an immigrant.
  function move(record, area, kind) {
    const previous = areas[record.regionId];
    if (previous === area) return;
    if (previous) {
      previous.departures[kind]++;
      area.arrivals[kind]++;
      if (kind === 'bodies') previous.population--;
    }
    if (kind === 'bodies') area.population++;
    record.regionId = area.id;
  }

  function track(body) {
    const p = body.massPoints.length ? body.getAveragePosition() : body.observation.lastPosition;
    if (p) move(body.observation, regionAt(p.x, p.y), 'bodies');
    return p;
  }

  function register(body) {
    if (body.observation.regionId != null) return;
    track(body);
    const area = areas[body.observation.regionId];
    if (body.parentBodyId != null) {
      area.births++;
      if (body.pollenParentId != null) area.seedBirths++;
    } else if (body.birthOrigin === 'floor_spawn') {
      area.introduced = (area.introduced ?? 0) + 1;
    }
  }

  function remove(body) {
    track(body);
    const area = areas[body.observation.regionId];
    area.deaths++;
    area.population--;
  }

  function trackMote(mote) {
    move(mote, regionAt(mote.x, mote.y), mote.kind === 'seed' ? 'seeds' : 'pollen');
  }

  function trackMotes(motes) {
    for (const m of motes) trackMote(m);
  }

  function sample(population) {
    const roots = areas.map(() => new Map()),
      mixes = areas.map(() => new Set());
    for (const a of areas) a.population = a.energy = 0;
    for (const b of population) {
      const id = b.observation.regionId,
        area = areas[id];
      area.population++;
      area.energy += b.creatureEnergy;
      const line = b.lineageRootId;
      roots[id].set(line, (roots[id].get(line) ?? 0) + 1);
      mixes[id].add(b.observation.cellMix);
    }
    for (const a of areas) {
      a.roots = roots[a.id].size;
      a.mixes = mixes[a.id].size;
      let squares = 0;
      for (const count of roots[a.id].values()) squares += count * count;
      a.effectiveRoots = squares ? a.population ** 2 / squares : 0;
    }
    return areas;
  }

  return {
    labels,
    transmission,
    seabed: seabed?.finish(depth, elevation),
    areas,
    currents,
    regionAt,
    register,
    track,
    remove,
    trackMote,
    trackMotes,
    sample,
    snapshot: () => ({ seed, size: n, width, height, areas: structuredClone(areas) }),
  };
}
