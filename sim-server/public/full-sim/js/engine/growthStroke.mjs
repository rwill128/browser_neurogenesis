// A stroke is a short, heritable instruction for a set of related buds.
// The program stores a curve and a growth window, never a bitmap or a pose.
export const STROKE_RULES = 79;
const pi = Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const ranges = {
  onset: [1, 5000, true],
  duration: [1, 5000, true],
  order: [1, 8, true],
  segments: [1, 6, true],
  angle: [-pi, pi],
  spread: [0, pi / 2],
  turn: [-pi / 2, pi / 2],
  pitch: [4, 9],
  width: [0.1, 1.25],
  taper: [0.7, 1.17],
  variant: [0, 7, true],
  offset: [-pi / 2, pi / 2],
};
const fields = Object.keys(ranges);

export function validStroke(g) {
  if (
    !g ||
    typeof g.enabled !== 'boolean' ||
    typeof g.reflect !== 'boolean' ||
    Object.keys(g).length !== fields.length + 2
  )
    return false;
  for (const k of fields) {
    const [min, max, integer] = ranges[k];
    const value = g[k];
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)))
      return false;
  }
  return g.order * (g.reflect ? 2 : 1) <= 8;
}

export function activeStroke(site, age) {
  const g = site?.stroke;
  return g?.enabled && age >= g.onset && age < g.onset + g.duration ? g : null;
}

function newStroke(rng) {
  const reflect = rng() < 0.55;
  // Short programs begin at a range of ages. Their life and extension
  // can subsequently exceed the lifetime or capacity of the carrier.
  const order = reflect ? (rng() < 0.75 ? 1 : 2) : 1 + Math.floor(4 * rng());
  return {
    enabled: rng() < 0.36,
    reflect,
    onset: 1 + Math.floor(640 * rng()),
    duration: Math.floor(450 + 1250 * rng()),
    order,
    segments: 1 + Math.floor(3 * rng()),
    angle: (2 * rng() - 1) * pi,
    spread: (0.45 + 0.75 * rng()) / order,
    turn: (2 * rng() - 1) * 0.7,
    pitch: 5.5 + 3.5 * rng(),
    width: 0.27 + 0.76 * rng(),
    taper: 0.8 + 0.24 * rng(),
    variant: Math.floor(rng() * order * (reflect ? 2 : 1)),
    offset: 0,
  };
}

export function seedStrokes(population, rng) {
  for (const b of population)
    for (const op of b.growthGenome.growthProgram)
      if (op.op === 'GROW' && op.site) op.site.stroke = newStroke(rng);
}

// Draw from the dedicated birth stream. Mutations in a silent curve
// cannot advance the draws for the rest of the developing organism.
export function varyStroke(site, chance, amount, rng) {
  if (!(chance > 0 && amount > 0)) return false;
  if (!site.stroke) {
    if (rng() >= chance) return false;
    site.stroke = newStroke(rng);
    return true;
  }
  const g = site.stroke;
  let changed = false;
  if (rng() < chance / 4) {
    g.enabled = !g.enabled;
    changed = true;
  }
  if (rng() < chance / 4 && g.order <= 4) {
    g.reflect = !g.reflect;
    changed = true;
  }
  if (rng() < chance / 2) {
    const variant = Math.floor(rng() * g.order * (g.reflect ? 2 : 1));
    if (variant !== g.variant) {
      g.variant = variant;
      changed = true;
    }
  }
  for (const k of fields) {
    if (k === 'variant' || rng() >= chance / 2) continue;
    const [min, max, integer] = ranges[k];
    const delta = rng() * 2 - 1;
    const shift = integer && max <= 8 ? (delta < 0 ? -1 : 1) : (delta * amount * (max - min)) / 2;
    const next = clamp(g[k] + shift, min, k === 'order' && g.reflect ? 4 : max);
    const value = integer ? Math.round(next) : next;
    if (value !== g[k]) {
      g[k] = value;
      changed = true;
    }
  }
  return changed;
}
