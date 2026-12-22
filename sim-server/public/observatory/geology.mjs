// A slowly rising or subsiding ridge changes the recovery targets. The
// organisms, local depletion, brush strokes and fluid keep their history.
import { islandDepth } from './tidelands.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { TERRAIN_INTERVAL, terrainEpoch } from './terrainEpoch.mjs';

const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const smooth = (t) => t * t * (3 - 2 * t);
const blend = (a, b, c, d, u, v) => a + (b - a) * u + (c + (d - c) * u - (a + (b - a) * u)) * v;

// Independent time knots avoid a global tide and a repeating world cycle.
// Random access to time makes reloading independent of how long a run lasted.
function reliefAt(ridge, tick) {
  const span = tick / ridge.duration;
  const k = Math.floor(span);
  function value(i) {
    if (!i) return ridge.relief;
    const rng = mulberry32(
      ridge.key ^ Math.imul(i, 0x9e3779b1) ^ Math.imul(Math.floor(i / 4294967296), 0x16a6b7a5),
    );
    return (0.068 + 0.705 * rng() ** 1.45) * ridge.cap;
  }
  const a = value(k),
    b = value(k + 1);
  return a + (b - a) * smooth(span - k);
}

export function buildSeabed(seed, n, stride) {
  const side = Math.ceil(n / stride) + 1;
  const corners = side * side;
  const ridges = [];
  const initial = new Float64Array(corners);
  const floor = new Float32Array(corners);
  const changed = new Float32Array(corners);
  const marked = new Uint8Array(corners);
  const random = mulberry32(seed ^ 0x60f597b3);
  function ridge(relief, cap) {
    const item = {
      relief,
      cap,
      key: Math.floor(random() * 4294967296),
      duration: Math.round(40000 + 56000 * random()),
      at: [],
      weight: [],
      bias: [],
    };
    ridges.push(item);
    return item;
  }
  // Heights, including small outcrops, are combined by the same maximum
  // as the static shelf generator. Stronger bank material stays in place.
  function record(i, depth, bank, scale, offset, parts) {
    initial[i] = depth;
    if (!parts) return;
    for (const [item, weight] of parts) {
      if (weight * Math.max(item.relief, 0.773 * item.cap) <= bank) continue;
      item.at.push(i);
      item.weight.push(weight * scale);
      item.bias.push(offset);
      marked[i] = 1;
      floor[i] = clamp(bank * scale + offset);
    }
  }
  function finish(depth, elevation) {
    const tiles = [];
    for (let y = 0; y < side - 1; y++)
      for (let x = 0; x < side - 1; x++) {
        const k = y * side + x;
        if (marked[k] || marked[k + 1] || marked[k + side] || marked[k + side + 1]) tiles.push(k);
      }
    if (!tiles.length) return null;
    for (const item of ridges) {
      item.at = Uint32Array.from(item.at);
      item.weight = Float32Array.from(item.weight);
      item.bias = Float32Array.from(item.bias);
    }
    const active = Uint32Array.from(tiles);
    const vertices = [];
    for (let i = 0; i < corners; i++) if (marked[i]) vertices.push(i);
    const mask = Uint32Array.from(vertices);
    function attach(baseLight, baseNutrients, min, max) {
      const light = baseLight.slice(),
        nutrients = baseNutrients.slice();
      const state = {
        light,
        nutrients,
        refresh,
        tiles: active.length,
        ridges: ridges.length,
        relief: [null, null],
      };
      function refresh(world, restoring = false) {
        const tick = terrainEpoch(world) * TERRAIN_INTERVAL;
        // At resume the templates were read after allocating the working maps.
        if (restoring || !tick) {
          light.set(baseLight);
          nutrients.set(baseNutrients);
        }
        for (const i of mask) changed[i] = floor[i];
        for (const item of ridges) {
          const h = reliefAt(item, tick);
          for (let j = 0; j < item.at.length; j++) {
            const k = item.at[j];
            changed[k] = Math.max(changed[k], clamp(item.weight[j] * h + item.bias[j]));
          }
        }
        for (const i of mask) changed[i] = tick ? changed[i] - (1 - initial[i]) : 0;
        let rise = 0,
          fall = 0,
          up = null,
          down = null;
        for (const k of active) {
          const start = (k % side) * stride,
            top = Math.floor(k / side) * stride;
          for (let y = top; y < top + stride; y++) {
            const v = (y + 0.5 - top) / stride;
            for (let x = start; x < start + stride; x++) {
              const u = (x + 0.5 - start) / stride,
                i = y * n + x;
              const z = blend(initial[k], initial[k + 1], initial[k + side], initial[k + side + 1], u, v);
              const dh = blend(changed[k], changed[k + 1], changed[k + side], changed[k + side + 1], u, v);
              depth[i] = elevation ? islandDepth(clamp(z - dh), elevation[i]) : clamp(z - dh);
              const h0 = 1 - Math.fround(elevation ? islandDepth(z, elevation[i]) : z),
                h = 1 - depth[i];
              const shift = h - h0;
              if (shift > rise) {
                rise = shift;
                up = [i, 1 - h0, depth[i]];
              }
              if (-shift > fall) {
                fall = -shift;
                down = [i, 1 - h0, depth[i]];
              }
              // Preserve small scale variations in the original maps, including
              // the local light coefficient where the slope was illuminated.
              const gain = h0 > 0.08 ? clamp((baseLight[i] - 0.004) / (h0 * h0), 0.55, 1.45) : 1;
              light[i] = tick ? clamp(baseLight[i] + gain * (h * h - h0 * h0)) : baseLight[i];
              nutrients[i] = tick ? clamp(baseNutrients[i] + 1.45 * (h - h0), min, max) : baseNutrients[i];
            }
          }
        }
        state.relief = [up, down];
      }
      return state;
    }
    return { attach };
  }
  return { ridge, record, finish };
}
