import { PERIODIC_RULES, wrap } from '../full-sim/js/engine/topology.mjs';
// Display only. Adjacent 200×200 windows overlap by 160 units. Sliding the
// whole window inward at a wall keeps all samples on the same area scale.
export const ABUNDANCE_LAYER = 9;
export const sampleStep = 40;
export function abundanceOverview(world, view) {
  const fit = Math.min(view.w / world.width, view.h / world.height);
  return view.z < 0.85 || view.z <= fit;
}
export const groups = ['All', 'Light', 'Food', 'Prey'];
const cache = new WeakMap();

export function leadingSource(b) {
  const light = b.energyGainedFromPhotosynthesis ?? 0,
    food = b.energyGainedFromEating ?? 0,
    prey = b.energyGainedFromPredation ?? 0;
  if (!light && !food && !prey) return 0;
  return light >= food && light >= prey ? 1 : food >= prey ? 2 : 3;
}

function makeMap(world) {
  const width = world.width / sampleStep,
    height = world.height / sampleStep;
  const size = width * height * 4;
  const pad = world.rules >= PERIODIC_RULES ? 2 : 0;
  return {
    width,
    height,
    pad,
    sums: new Uint32Array((width + 1 + 2 * pad) * (height + 1 + 2 * pad) * 4),
    counts: new Uint32Array(size),
    pixels: new Uint8Array(size),
  };
}

// One visit per body, regardless of its cell count. Prefix sums keep the
// cost bounded even if all animals move into one corner of a giant basin.
export function abundance(world) {
  let field = cache.get(world);
  const version = world.version ?? world.tick;
  if (!field || field.width * sampleStep !== world.width || field.height * sampleStep !== world.height ||
      !!field.pad !== (world.rules >= PERIODIC_RULES)) {
    field = makeMap(world);
    cache.set(world, field);
  } else if (field.version === version) return field;
  field.marks = null;
  const { width, height, sums, counts, pixels } = field;
  const { pad } = field;
  const stride = (width + 1 + 2 * pad) * 4;
  sums.fill(0);
  for (const body of world.population) {
    let { x, y } = body.getAveragePosition();
    if (pad) {
      x = wrap(x, world.width);
      y = wrap(y, world.height);
    }
    if (!(x >= 0 && x <= world.width && y >= 0 && y <= world.height)) continue;
    const i = Math.min(width - 1, Math.floor(x / sampleStep)),
      j = Math.min(height - 1, Math.floor(y / sampleStep));
    const k = (j + pad + 1) * stride + 4 * (i + pad + 1),
      source = leadingSource(body);
    sums[k]++;
    if (source) sums[k + source]++;
  }
  // A two-bin halo supplies wrapped 5×5 windows. Copy only the
  // perimeter before integrating, never a second population or map.
  if (pad) {
    const edge = 4 * pad;
    for (let y = 0; y < height; y++) {
      const row = (y + pad + 1) * stride + 4;
      sums.copyWithin(row, row + width * 4, row + width * 4 + edge);
      sums.copyWithin(row + width * 4 + edge, row + edge, row + edge * 2);
    }
    sums.copyWithin(stride, (1 + height) * stride, (1 + height + pad) * stride);
    sums.copyWithin((1 + height + pad) * stride, (1 + pad) * stride, (1 + 2 * pad) * stride);
  }
  for (let y = 1; y <= height + 2 * pad; y++) {
    const stop = (y + 1) * stride;
    for (let k = y * stride + 4; k < stop; k++) {
      sums[k] += sums[k - 4] + sums[k - stride] - sums[k - stride - 4];
    }
  }
  let k = 0;
  for (let y = 0; y < height; y++) {
    const a = (pad ? y : Math.max(0, Math.min(height - 5, y - 2))) * stride;
    for (let x = 0; x < width; x++) {
      const start = a + (pad ? x : Math.max(0, Math.min(width - 5, x - 2))) * 4;
      for (let j = start; j < start + 4; j++, k++) {
        const total = sums[j + 5 * stride + 20] - sums[j + 20] - sums[j + 5 * stride] + sums[j];
        counts[k] = total;
        pixels[k] = Math.min(255, total);
      }
    }
  }
  field.version = version;
  return field;
}

// Sparse patches can be a single organism. Mark its actual position so
// the whole sampling footprint isn't mistaken for the size of an animal.
// Assemble only when a filter is first requested on a particular frame.
export function sparseMembers(world, group) {
  const field = abundance(world);
  if (!field.marks) {
    const marks = [[], [], [], []];
    for (const body of world.population) {
      const source = leadingSource(body);
      if (!source) continue;
      let { x, y } = body.getAveragePosition();
      if (field.pad) {
        x = wrap(x, world.width);
        y = wrap(y, world.height);
      }
      if (!(x >= 0 && x <= world.width && y >= 0 && y <= world.height)) continue;
      const i = Math.min(field.width - 1, Math.floor(x / sampleStep));
      const j = Math.min(field.height - 1, Math.floor(y / sampleStep));
      if (field.counts[4 * (j * field.width + i) + source] <= 4) marks[source].push(x, y);
    }
    field.marks = marks;
  }
  return field.marks[group];
}

export function sampleAbundance(world, x, y) {
  const periodic = world.rules >= PERIODIC_RULES;
  if (periodic) {
    x = wrap(x, world.width);
    y = wrap(y, world.height);
  }
  if (!(x >= 0 && x <= world.width && y >= 0 && y <= world.height)) return;
  const { width, height, counts } = abundance(world);
  const i = periodic ? Math.floor(x / sampleStep) : Math.max(2, Math.min(width - 3, Math.floor(x / sampleStep)));
  const j = periodic ? Math.floor(y / sampleStep) : Math.max(2, Math.min(height - 3, Math.floor(y / sampleStep)));
  const k = (j * width + i) * 4;
  return { x: (i - 2) * sampleStep, y: (j - 2) * sampleStep, totals: counts.slice(k, k + 4) };
}

// The GPU samples counts between the fixed windows. Canvas uses the
// same scale and stops at the window centers, then interpolates colors.
export const levels = [0, 1, 4, 12, 32, 80];
export const shades = ['#071125', '#224274', '#156e94', '#29ad9e', '#abe58e', '#fff0a9'];
const rgb = shades.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const colors = Array.from({ length: levels.at(-1) + 1 }, (_, n) => {
  const k = levels.findIndex((level, j) => j > 0 && n <= level);
  const t = (n - levels[k - 1]) / (levels[k] - levels[k - 1]);
  return [...rgb[k - 1].map((v, j) => Math.round(v + (rgb[k][j] - v) * t)), 255];
});
export function paintAbundance(field, group, target) {
  const maximum = colors.length - 1;
  for (let i = 0; i < target.length; i += 4)
    target.set(colors[Math.min(maximum, field.counts[i + group])], i);
}
export const abundanceShader = `
uniform sampler2D abundanceMap;
uniform int dietGroup;
vec3 abundanceColor(vec2 uv){
  float count=texture(abundanceMap, uv)[dietGroup]*255.;
  vec3 c=vec3(${rgb[0].join(',')})/255.;
  ${levels
    .slice(1)
    .map(
      (n, i) =>
        'c=mix(c,vec3(' +
        rgb[i + 1].join(',') +
        ')/255.,clamp((count-' +
        levels[i] +
        '.)/' +
        (n - levels[i]) +
        '.,0.,1.));',
    )
    .join('\n  ')}
  float height=count*.25;
  float delta=fwidth(height);
  float d=abs(fract(height+.5)-.5);
  float line=(1.-smoothstep(.01,.01+max(.0001,delta),d))*smoothstep(.002,.018,delta)*(1.-smoothstep(.18,.5,delta));
  return c+vec3(.085,.13,.15)*line*step(.5,height);
}
`;
