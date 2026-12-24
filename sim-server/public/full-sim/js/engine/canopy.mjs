import { addStripLight, LINK_RULES } from './linkTissue.mjs';
import { createSolarBudget, SOLAR_RULES } from './solarBudget.mjs';
import { NodeType } from '../classes/constants.js';
import { binRuns, wrap, wrapDelta } from './topology.mjs';

export const CANOPY_RULES = 155;

// The same 45° light used for reefs arrives from the upper left. Treat a
// collector as a translucent sphere raised two radii above the receiving
// plane. A larger collector thus projects both farther and over more area.
// It halves direct light in the centre of its shadow, never diffuse light.
export const DIFFUSE_LIGHT = .2;
const SIDE = 8;
const INNER = .65 ** 2, OUTER = 1.35 ** 2, REACH = 1.35 * Math.sqrt(1.5);
const UNIT = 65536;

export function applyShadow(incident, factor) {
  return factor === 1 || incident <= DIFFUSE_LIGHT ? incident : DIFFUSE_LIGHT + (incident - DIFFUSE_LIGHT) * factor;
}

// Furthest edge of a footprint on either world axis, in source radii.
export const CANOPY_EXTENT = Math.SQRT2 + REACH;

function coverage(x, y, invRadius2) {
  // Squared distance in the projected ellipse with axes sqrt(2) r and r.
  const axis = x + y;
  const d = (x * x + y * y - .25 * axis * axis) * invRadius2;
  if (d >= OUTER) return 0;
  if (d <= INNER) return UNIT;
  const t = (OUTER - d) / (OUTER - INNER);
  // Fixed-point optical depth keeps overlaps independent of insertion order.
  return Math.round(UNIT * t * t * (3 - 2 * t));
}

// A worker addresses receivers by slot. The live canopy uses object identity
// so newly grown tissue, observers and seeds cannot inherit an exclusion.
export function shadowFactor(width, height, stride, head, shapes, entries, sources, x, y, receiver) {
  x = wrap(x, width);
  y = wrap(y, height);
  const bin = Math.floor(y / SIDE) * stride + Math.floor(x / SIDE);
  let depth = 0;
  for (let link = head[bin]; link; link = entries[link+1]) {
    const i = entries[link];
    if ((sources ? sources[i] : i) === receiver) continue;
    const k = 3 * i;
    depth += coverage(wrapDelta(x - shapes[k], width), wrapDelta(y - shapes[k+1], height), shapes[k+2]);
  }
  return depth ? 2 ** (-depth / UNIT) : 1;
}

// A sparse bin index. Reuse backing stores and clear only bins that actually
// contained a shadow last tick. No rasterization, global sweep or GPU readback.
export function createCanopy(width, height, limited = false, pool) {
  const stride = Math.ceil(width / SIDE);
  const allocate = (Type, n) => pool ? new Type(new SharedArrayBuffer(Type.BYTES_PER_ELEMENT * n)) : new Type(n);
  const head = allocate(Int32Array, stride * Math.ceil(height / SIDE));
  const touched = [], runs = [], sources = [];
  const solar = pool ? pool.reserve(width, height, sources) : limited ? createSolarBudget(width, height, sources) : null;
  let tiles = 0, count = 0, links = 0;
  let shapes = allocate(Float64Array, 256), entries = allocate(Int32Array, 512);

  function reset(competition) {
    solar?.reset(count, competition);
    for (let i = 0; i < tiles; ++i) head[touched[i]] = 0;
    for (let i = 0; i < count; ++i) sources[i] = null;
    tiles = count = links = 0;
  }

  function add(source, x, y, radius) {
    if (!(radius > 0 && Number.isFinite(x + y + radius))) return;
    solar?.add(source, count, x, y, radius);
    const shift = Math.SQRT2 * radius;
    x = wrap(x + shift, width);
    y = wrap(y + shift, height);
    const k = 3 * count;
    if (k + 3 > shapes.length) {
      const bigger = allocate(Float64Array, shapes.length * 2);
      bigger.set(shapes);
      shapes = bigger;
    }
    shapes[k] = x;
    shapes[k+1] = y;
    shapes[k+2] = 1 / (radius * radius);
    sources[count] = source;
    const r = REACH * radius;
    const left = x - r, top = y - r, right = x + r, bottom = y + r;
    // Inside the domain both endpoints already name physical bins. Keep
    // the wrapped traversal at seams and for world-spanning footprints.
    const inside = left >= 0 && top >= 0 && right < width && bottom < height;
    const x0 = Math.floor(left / SIDE), x1 = Math.floor(right / SIDE);
    const end = inside ? Math.floor(bottom / SIDE) * stride
      : binRuns(runs, left, top, right, bottom, width, height, SIDE) - 2;
    for (let row = inside ? Math.floor(top / SIDE) * stride : 0; row <= end; row += inside ? stride : 2) {
      const last = inside ? row + x1 : runs[row+1];
      for (let bin = inside ? row + x0 : runs[row]; bin <= last; ++bin) {
        const j = 2 * ++links;
        if (j >= entries.length) {
          const bigger = allocate(Int32Array, entries.length * 2);
          bigger.set(entries);
          entries = bigger;
        }
        if (!head[bin]) touched[tiles++] = bin;
        entries[j] = count;
        entries[j+1] = head[bin];
        head[bin] = j;
      }
    }
    count++;
  }

  function transmission(x, y, receiver, incident = 1) {
    if (!count || incident <= DIFFUSE_LIGHT) return incident;
    const factor = (pool && receiver ? solar.factor(receiver,x,y) : undefined) ??
      shadowFactor(width, height, stride, head, shapes, entries, sources, x, y, receiver);
    return applyShadow(incident, factor);
  }
  const launch = pool && (() => solar.launch(count, stride, head, shapes, entries));
  return { width, height, add, reset, transmission, solar, pool, launch,
    get collectors() { return count; } };
}

// Point identity is used only for excluding the receiver. Geometries and
// radii stay frozen through germination, sensing, growth and energy updates.
// The next step rebuilds this derived index, including after a restore.
export function prepareCanopy(fluid, config, sun, population = 0) {
  if (!fluid) return;
  const { EVOLUTION_RULES: rules, WORLD_WIDTH: width, WORLD_HEIGHT: height } = config;
  if (!(rules >= CANOPY_RULES && width > 0 && height > 0)) {
    if (fluid.canopy) fluid.canopy = undefined;
    return;
  }
  let canopy = fluid.canopy;
  const limited = rules >= SOLAR_RULES;
  // A single body may have many leaves and illuminated strips. Use
  // the previous tick's claims only to schedule work. Positions and payouts
  // are always rebuilt for this tick, including on the serial path.
  const pool = limited && sun?.available(population, canopy?.collectors) ? sun : undefined;
  if (!canopy || canopy.width !== width || canopy.height !== height || !!canopy.solar !== limited || canopy.pool !== pool)
    canopy = fluid.canopy = createCanopy(width, height, limited, pool);
  canopy.reset(config.solarCompetition);
  return canopy;
}

// A standalone rebuild remains available for worlds without a spatial grid.
export function updateCanopy(fluid, population, config) {
  const canopy = prepareCanopy(fluid, config);
  if (!canopy) return;
  for (const b of population) {
    if (!b || b.isUnstable) continue;
    if (config.EVOLUTION_RULES >= LINK_RULES) addStripLight(canopy,b);
    for (const p of b.massPoints) {
      if (p.nodeType === NodeType.PHOTOSYNTHETIC && !p.detached)
        canopy.add(p, p.pos.x, p.pos.y, p.radius);
    }
  }
}
