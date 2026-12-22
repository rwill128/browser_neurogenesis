import { PERIODIC_RULES, wrap } from '../full-sim/js/engine/topology.mjs';
import { FOOD } from './displayGeometry.mjs';
import { leadingSource } from './abundance.mjs';
import { lightPercent } from './mapLight.mjs';
import { climateFor } from './regionalClimate.mjs';
import { PLANKTON_RULES, looseStock } from '../full-sim/js/classes/plankton.mjs';

export const LIGHT_FOOD_LAYER = 10;
const step = 20;
export const foodWindow = step * 5;
const cache = new WeakMap();

// Five bins per axis, centered on a texel. At a legacy wall slide the whole
// 100 × 100 sample inward, so the denominator stays fixed even in corners.
function windows(size, periodic, stride) {
  return Int32Array.from({ length: size * 5 }, (_, i) => {
    const a = Math.floor(i / 5) - 2;
    const start = periodic ? a : Math.max(0, Math.min(size - 5, a));
    return ((start + i % 5 + size) % size) * stride;
  });
}

function makeField(width, height, periodic, metered) {
  const n = width * height;
  return {
    width, height, periodic, version: 0,
    xs: windows(width, periodic, 1), ys: windows(height, periodic, width),
    counts: new Uint32Array(n), energy: metered ? new Float64Array(n) : null,
    rows: metered ? new Float64Array(n) : new Uint32Array(n), pixels: new Uint8Array(4 * n),
  };
}

// Fixed across frames and oceans. Reserve the first third of the color
// scale for sparse drift, and leave headroom for dense patches of detritus.
export const foodScales = [[2, 8, 36], [100, 500, 2000]];
function intensity(n, channel) {
  const [sparse, middle, full] = foodScales[channel];
  if (n <= sparse) return Math.round(85 * n / sparse);
  if (n <= middle) return 85 + Math.round(85 * (n - sparse) / (middle - sparse));
  return n >= full ? 255 : 170 + Math.round(85 * (n - middle) / (full - middle));
}

// Soften the visible steps of the square footprint, without moving particles
// or changing a count. Filter the color coordinate with [1,2,1] on each axis,
// wrapping at a join or extending the last texel at a wall. Reuse row scratch.
function soften({ pixels, rows, width, periodic }, channel) {
  const last = rows.length - width;
  for (let y = 0; y <= last; y += width) {
    const above = y ? y - width : periodic ? last : 0;
    const below = y < last ? y + width : periodic ? 0 : last;
    for (let x = 0; x < width; x++)
      rows[y + x] = pixels[4 * (above + x) + channel] + 2 * pixels[4 * (y + x) + channel] + pixels[4 * (below + x) + channel];
  }
  for (let y = 0; y <= last; y += width) {
    const end = y + width - 1;
    for (let i = y; i <= end; i++) {
      const left = i > y ? i - 1 : periodic ? end : y;
      const right = i < end ? i + 1 : periodic ? y : end;
      pixels[i * 4 + channel] = (rows[left] + 2 * rows[i] + rows[right] + 8) >> 4;
    }
  }
}

// Particle centers and organism centers use identical half-open bins. Only
// the outside edge of a legacy tank belongs to the final bin.
function bin(field, x, y) {
  const { width, height, periodic } = field;
  if (periodic) {
    x = wrap(x, width * step);
    y = wrap(y, height * step);
  }
  if (!(x >= 0 && x <= width * step && y >= 0 && y <= height * step)) return -1;
  return Math.min(height - 1, Math.floor(y / step)) * width + Math.min(width - 1, Math.floor(x / step));
}

// Count particles, including detritus, independent of particle size, energy,
// substrate nutrients and the separate seed/pollen arrays. Read packed frames
// directly to keep their large object-form particle lists lazy.
export function foodDensity(world) {
  const width = world.width / step, height = world.height / step;
  const periodic = world.rules >= PERIODIC_RULES, stamp = world.version ?? world.tick;
  const packed = world.drift?.particles, stock = world.drift?.foodStock;
  const metered = world.rules >= PLANKTON_RULES && (packed ? !!stock || !packed.length :
    !world.buffers || !world.state.particles.length || world.state.particles[0].foodStock !== undefined);
  let field = cache.get(world);
  if (!field || field.width !== width || field.height !== height || field.periodic !== periodic || !!field.energy !== metered) {
    field = makeField(width, height, periodic, metered);
    cache.set(world, field);
  } else if (field.stamp === stamp && field.paint === world.paintVersion) return field;

  const { counts, energy } = field;
  counts.fill(0);
  energy?.fill(0);
  function add(x, y, value) {
    const k = bin(field, x, y);
    if (k < 0) return;
    counts[k]++;
    if (energy && Number.isFinite(value) && value > 0) energy[k] += value;
  }
  if (packed) {
    for (let i = 0; i < packed.length; i += FOOD)
      if (packed[i + 3] > 0) add(packed[i], packed[i + 1], stock?.getFloat32(4 * (i / FOOD), true));
  } else {
    for (const p of world.state.particles) if (p.life > 0) add(p.pos.x, p.pos.y, energy && (p.foodStock ?? looseStock(p)));
  }
  boxSum(field, counts, 0);
  if (energy) boxSum(field, energy, 1);
  field.stamp = stamp;
  field.paint = world.paintVersion;
  field.version++;
  return field;
}

// Count and remaining stock share a single GPU texture. Keep their
// unsmoothed values available for inspection when switching channels.
function boxSum(field, counts, channel) {
  const { width, rows, xs, ys, pixels } = field;
  for (let row = 0; row < counts.length; row += width) {
    for (let x = 0, i = 0; x < width; x++, i += 5)
      rows[row + x] = counts[row + xs[i]] + counts[row + xs[i + 1]] + counts[row + xs[i + 2]]
        + counts[row + xs[i + 3]] + counts[row + xs[i + 4]];
  }
  for (let i = 0, k = 0; i < ys.length; i += 5) {
    const a = ys[i], b = ys[i + 1], c = ys[i + 2], d = ys[i + 3], e = ys[i + 4];
    for (let x = 0; x < width; x++, k++) {
      counts[k] = rows[a + x] + rows[b + x] + rows[c + x] + rows[d + x] + rows[e + x];
      pixels[k * 4 + channel] = intensity(counts[k], channel);
    }
  }
  soften(field, channel);
}

// After smoothing, row scratch is free to index occupied bins. Only those
// bins need four counters. A new pointer position sums 25 bins even when
// thousands of organisms are concentrated in the same patch.
function residentsIn(world, field, i, j) {
  const { rows, xs, ys, version } = field;
  if (field.indexed !== version) {
    const population = world.population ?? [];
    const capacity = Math.min(rows.length, population.length);
    if (!field.sources || field.sources.length < 4 * capacity)
      field.sources = new Uint32Array(4 * Math.min(rows.length, Math.ceil(capacity * 1.25)));
    rows.fill(0);
    field.sources.fill(0, 0, 4 * capacity);
    let slots = 0;
    for (const body of population) {
      const { x, y } = body.getAveragePosition();
      const k = bin(field, x, y);
      if (k < 0) continue;
      const slot = rows[k] ||= ++slots;
      field.sources[4 * (slot - 1) + leadingSource(body)]++;
    }
    field.indexed = version;
  }
  const totals = [0, 0, 0, 0]; // no intake, sunlight, eating, prey
  for (let y = j * 5; y < j * 5 + 5; y++)
    for (let x = i * 5; x < i * 5 + 5; x++) {
      const slot = rows[ys[y] + xs[x]];
      if (slot) for (let k = 0; k < 4; k++) totals[k] += field.sources[4 * (slot - 1) + k];
    }
  return totals;
}

// Packed water already includes the light control, sky and reef shadows.
// A live world supplies the unshaded field.
export function liveLight(world, i, light = lightPercent(world), climate = climateFor(world)) {
  const { fluid, state, reefs } = world;
  let v = state.lightField[i] * light / 100;
  if (climate) v *= climate.lightAtIndex(i);
  if (reefs?.light) v *= reefs.light.transmission(
    (i % fluid.size + .5) * fluid.scaleX, (Math.floor(i / fluid.size) + .5) * fluid.scaleY);
  return Math.max(0, Math.min(1, v));
}

// Sample a single window, independent of ocean area. Weight boundary cells
// by their overlap: neither axis spans an integer number of Light texels.
function meanLight(world, x, y) {
  const n = world.fluid.size, packed = world.textures?.field;
  const light = packed ? null : lightPercent(world), climate = packed ? null : climateFor(world);
  const left = x * n / world.width, top = y * n / world.height;
  const right = (x + foodWindow) * n / world.width, bottom = (y + foodWindow) * n / world.height;
  let sum = 0;
  for (let j = Math.floor(top); j < bottom; j++) {
    const dy = Math.min(j + 1, bottom) - Math.max(j, top);
    const row = ((j + n) % n) * n;
    for (let i = Math.floor(left); i < right; i++) {
      const dx = Math.min(i + 1, right) - Math.max(i, left);
      const k = row + (i + n) % n;
      sum += dx * dy * (packed ? packed[4 * k] / 255 : liveLight(world, k, light, climate));
    }
  }
  return sum / ((right - left) * (bottom - top));
}

export function sampleLightFood(world, x, y) {
  const field = foodDensity(world);
  const { periodic, width, height, counts } = field;
  if (periodic) {
    x = wrap(x, world.width);
    y = wrap(y, world.height);
  }
  if (!(x >= 0 && x <= world.width && y >= 0 && y <= world.height)) return;
  const i = periodic ? Math.floor(x / step) : Math.max(2, Math.min(width - 3, Math.floor(x / step)));
  const j = periodic ? Math.floor(y / step) : Math.max(2, Math.min(height - 3, Math.floor(y / step)));
  x = (i - 2) * step;
  y = (j - 2) * step;
  return { x, y, count: counts[j * width + i], ...(field.energy && { energy: field.energy[j * width + i] }),
    light: meanLight(world, x, y), residents: residentsIn(world, field, i, j) };
}

// The same four corners drive the legend, fragment shader and Canvas fallback.
const empty = [9, 17, 39], bright = [255, 188, 51], rich = [14, 193, 216], both = [245, 255, 220];
const glColor = rgb => `vec3(${rgb})`;
export const lightFoodShader = `
vec3 lightFoodColor(float light, float food) {
  return mix(mix(${glColor(empty)}, ${glColor(bright)}, light),
             mix(${glColor(rich)}, ${glColor(both)}, light), food) / 255.;
}`;
function swatch(a, b, t) {
  return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)) + ')';
}
export const lightFoodKey = `<div class="lightFoodKey">
  <div class="foodChannel" role="group" hidden aria-label="Map food by">
    <button type="button" aria-pressed="true">Particles</button><button type="button" aria-pressed="false">Energy</button>
  </div>
  <strong>Particles per 100 × 100</strong>
  ${[...foodScales[0]].reverse().concat(0).map(n => {
    const t = intensity(n, 0) / 255;
    return `<span>${n}${n === foodScales[0][2] ? '+' : ''}</span><div style="background:linear-gradient(to right,${swatch(empty, rich, t)},${swatch(bright, both, t)})"></div>`;
  }).join('')}
  <footer>Dim<span>Bright</span></footer>
  <small data-stock>Smoothed · incl. detritus</small>
  <section><span>Particles<b></b></span><span>Mean light<b></b></span></section>
  <small data-energy hidden>Food energy <output></output></small>
  <small class="residentTitle">Top lifetime source</small>
  <dl class="residentMix" aria-label="Organisms by top lifetime source">
    <div><dt>Sunlight</dt><dd><b></b></dd></div>
    <div><dt>Eating</dt><dd><b></b></dd></div>
    <div><dt>Prey</dt><dd><b></b></dd></div>
    <div><dt>No intake</dt><dd><b></b></dd></div>
  </dl>
  <small data-sample></small>
</div>`;

// At each Light texel center sample the chosen food channel like GL_LINEAR.
// Cache these two small axis tables across frames, including the seam pairs.
function axis(size, stride, n, periodic) {
  const a = new Int32Array(n), b = new Int32Array(n), t = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const f = (i + .5) * size / n - .5, j = Math.floor(f);
    a[i] = stride * (j < 0 ? (periodic ? size - 1 : 0) : j);
    b[i] = stride * (j + 1 >= size ? (periodic ? 0 : size - 1) : j + 1);
    t[i] = f - j;
  }
  return { a, b, t };
}

export function lightFoodRaster(world, group = 0) {
  const map = foodDensity(world), n = world.fluid.size;
  const channel = map.energy && group === 1 ? 1 : 0;
  if (map.x?.a.length !== n) {
    map.x = axis(map.width, 4, n, map.periodic);
    map.y = axis(map.height, 4 * map.width, n, map.periodic);
  }
  const { x, y, pixels } = map;
  return (i, light, out, j) => {
    const col = i % n, row = Math.floor(i / n);
    const l = x.a[col] + channel, r = x.b[col] + channel, u = y.a[row], v = y.b[row], tx = x.t[col], ty = y.t[row];
    const food = ((1 - ty) * ((1 - tx) * pixels[u + l] + tx * pixels[u + r])
      + ty * ((1 - tx) * pixels[v + l] + tx * pixels[v + r])) / 255;
    for (let k = 0; k < 3; k++)
      out[j + k] = (1 - food) * (empty[k] + light * (bright[k] - empty[k]))
        + food * (rich[k] + light * (both[k] - rich[k]));
    out[j + 3] = 255;
  };
}
