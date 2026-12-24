import { wrap } from '../full-sim/js/engine/topology.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { epochAt, REGIONAL_RULES } from './epochs.mjs';

export { REGIONAL_RULES };
const MAX_LAG = 18000;
const MASK = 32767; // Power-of-two ring, longer than the largest local delay.
export const LIGHT_RING_SIZE = MASK + 1;
const tau = 2 * Math.PI;

// Broad, warped fronts on a torus. Integer wavelengths keep both edges
// continuous. No relationship to the layout of banks or resident organisms.
// The same delayed schedule gives each location the same eventual lows.
function delays(seed, width, height, n) {
  const draw = mulberry32(seed ^ 0x3ae5a971);
  const east = Math.max(1, Math.round(width / 1900));
  const north = Math.max(1, Math.round(height / 2100));
  const a = tau * draw(), b = tau * draw(), c = tau * draw(), d = tau * draw();
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = tau * ((i + .5) / n);
    x[i] = east * t + a + .47 * Math.sin(t * (east + 1) + b);
    y[i] = 1.54 * Math.sin(t * north + c) + .63 * Math.sin(t * (north + 1) + d);
  }
  const field = new Uint16Array(n * n);
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      field[k++] = Math.round(MAX_LAG * .5 * (1 + Math.sin(x[i] + y[j])));
  return field;
}

function createClock(seed, width, height, n, origin, start) {
  const field = delays(seed, width, height, n);
  const sun = new Float64Array(MASK + 1), food = new Float64Array(MASK + 1);
  const scaleX = n / width, scaleY = n / height;
  let now = -Infinity, synchronized;

  function delayAt(x, y) {
    const u = wrap(x * scaleX - .5, n), v = wrap(y * scaleY - .5, n);
    const left = Math.floor(u), top = Math.floor(v);
    const right = left + 1 === n ? 0 : left + 1;
    const row = top * n, next = top + 1 === n ? 0 : row + n;
    const dx = u - left, dy = v - top;
    const p = field[row + left] * (1 - dx) + field[row + right] * dx;
    const q = field[next + left] * (1 - dx) + field[next + right] * dx;
    return Math.round(p * (1 - dy) + q * dy);
  }

  // Advance one value per physics tick regardless of the size of the sea.
  // Restore and reverse playback rebuild only the bounded interval in use.
  function advance(tick) {
    if (now === tick) return;
    if (!Number.isSafeInteger(tick) || tick < 0) throw new Error('Invalid regional climate tick.');
    const first = tick - MAX_LAG;
    const from = tick < now ? first : Math.max(first, now + 1);
    for (let t = from; t <= tick; t++) {
      const e = t < start ? null : epochAt(seed, t, origin);
      sun[t & MASK] = e?.light ?? 1;
      food[t & MASK] = e?.food ?? 1;
    }
    now = tick;
    // The old sky stays outside the ring. When the fronts start, delayed
    // sites still have full supply during their initial wait.
    synchronized = tick < start ? epochAt(seed, tick, origin) : null;
  }

  return {
    seed, width, height, n, origin, start, advance, delayAt,
    get tick() { return now; },
    delayAtIndex: i => field[i],
    copyLightRing(target) {
      if (synchronized) target.fill(synchronized.light);
      else target.set(sun);
    },
    lightAt: (x, y) => synchronized ? synchronized.light : sun[(now - delayAt(x, y)) & MASK],
    foodAt: (x, y) => synchronized ? synchronized.food : food[(now - delayAt(x, y)) & MASK],
    lightAtIndex: i => synchronized ? synchronized.light : sun[(now - field[i]) & MASK],
    foodAtIndex: i => synchronized ? synchronized.food : food[(now - field[i]) & MASK],
  };
}

// The display worker may reuse a view object when switching worlds.
const clocks = new WeakMap();
export function climateFor(world) {
  if (!(world.rules >= REGIONAL_RULES)) return;
  const { seed, width, height, epochOrigin: origin = 0, regionalStart: start = origin } = world;
  const n = world.fluid?.size ?? world.fieldSize ?? Math.max(1, Math.round(width * .16));
  let clock = clocks.get(world);
  if (!clock || clock.seed !== seed || clock.width !== width || clock.height !== height ||
      clock.n !== n || clock.origin !== origin || clock.start !== start) {
    clock = createClock(seed, width, height, n, origin, start);
    clocks.set(world, clock);
  }
  clock.advance(world.tick);
  return clock;
}

export function localEpoch(world, x, y, tick = world.tick) {
  const clock = climateFor(world);
  if (!clock || tick < clock.start) return epochAt(world.seed, tick, world.epochOrigin);
  const lag = clock.delayAt(x, y);
  return epochAt(world.seed, Math.max(tick, clock.start + lag), clock.origin + lag);
}
