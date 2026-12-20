// One row per retained sample on the center path, independent of camera,
// selection and display rate. Cumulative counts make decimation lossless for
// interval totals. Reserves and capacity are observations, never inferred.
export const ENERGY_TRAIL_RULES = 130;
const width = 10;
const limit = 64;

// These are disjoint charges. The separate exertion/idle counters are a
// second breakdown of the same charges and must not be added again.
export function motionCharge(b) {
  return b.energyCostFromSwimmerNodes + b.energyCostFromJetNodes + b.energyCostFromGrabbingNodes +
    b.energyCostFromAttractorNodes + b.energyCostFromRepulsorNodes +
    (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0);
}

export function otherCharge(b) {
  return b.energyCostFromEmitterNodes + b.energyCostFromPhotosyntheticNodes +
    b.energyCostFromEaterNodes + b.energyCostFromPredatorNodes;
}

export function sampleEnergy(rows, body, length) {
  const action = motionCharge(body);
  const upkeep = body.energyCostFromBaseNodes + body.energyCostFromNeuronNodes +
    body.energyCostFromEyeNodes + action + otherCharge(body);
  rows.push(body.creatureEnergy, body.currentMaxEnergy, body.energyGainedFromEating,
    body.observation.seedIntake ?? 0, body.energyGainedFromPredation,
    body.energyGainedFromPhotosynthesis, upkeep, action, body.energyTransferredToOffspring ?? 0, length);
}

// Retain the same even rows as lifePath.xy, including birth and the
// most recent observation. The partial final interval is display-only.
export function thinEnergy(rows) {
  for (let i = width; i <= (limit / 2) * width; i += width)
    rows.copyWithin(i, i * 2, i * 2 + width);
  rows.length = (limit / 2 + 1) * width;
}

function validRows(p, displayed) {
  const a = p.energy;
  if (!Array.isArray(a) || !Array.isArray(p.xy) || p.xy.length % 2 || p.xy.length < 2 ||
      p.xy.length > 2 * limit || !Number.isSafeInteger(p.age) || p.age < 0 ||
      !Number.isSafeInteger(p.stride) || p.stride < 1) return false;
  const retained = p.xy.length / 2;
  const partial = !!(displayed && p.age % p.stride);
  if (retained !== 1 + Math.floor(p.age / p.stride) ||
      a.length !== width * (retained + Number(partial))) return false;
  for (let i = 0; i < a.length; i += width) {
    for (let k = 0; k < width; k++) {
      const v = a[i+k];
      if (!Number.isFinite(v) || v < 0 || (i && k >= 2 && v < a[i+k-width])) return false;
    }
    if (!(a[i+1] > 0) || a[i+3] > a[i+2] + 1e-8 || a[i+7] > a[i+6] + 1e-8) return false;
    if (i) {
      const delta = k => a[i+k] - a[i+k-width];
      if (delta(3) > delta(2) + 1e-8 || delta(7) > delta(6) + 1e-8) return false;
    }
  }
  if (a[9] !== 0 || !(a.at(-1) <= p.length)) return false;
  return (!displayed && p.age % p.stride !== 0) || a.at(-1) === p.length;
}

export function validEnergy(p, rules, displayed) {
  return rules >= ENERGY_TRAIL_RULES ? validRows(p, displayed) : !Object.hasOwn(p, 'energy');
}

export function trailSamples(path) {
  if (!path || !validRows(path, true)) return null;
  const samples = [], a = path.energy;
  for (let i = 0; i < a.length; i += width) {
    const j = i / width, xy = j * 2, end = xy === path.xy.length;
    samples.push({
      age: end ? path.age : j * path.stride,
      x: end ? path.x : path.xy[xy], y: end ? path.y : path.xy[xy+1],
      reserve: a[i], capacity: a[i+1], loose: Math.max(0, a[i+2] - a[i+3]),
      seeds: a[i+3], prey: a[i+4], light: a[i+5], upkeep: a[i+6], motion: a[i+7],
      transfer: a[i+8], length: a[i+9],
    });
  }
  return samples;
}
