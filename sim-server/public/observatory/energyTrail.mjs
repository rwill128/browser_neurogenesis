import { SECOND, YOUTH } from '../full-sim/js/classes/firstMeals.mjs';

// One row per retained sample on the center path, independent of camera,
// selection and display rate. Cumulative counts make decimation lossless for
// interval totals. Reserves and capacity are observations, never inferred.
export const ENERGY_TRAIL_RULES = 130;
export const BALANCE_RULES = 160;
const width = 10;
const limit = 64;

// A spring purchase settles after reef corrections sample both histories.
// Only update rows that ended now. The path can thin independently. The
// first meals row ends with reserves then depth, even at the youth cutoff.
export function finishReserveSample(body) {
  const p = body.observation.path;
  if (p.energy && p.age % p.stride === 0)
    p.energy[p.energy.length - width] = body.creatureEnergy;
  if (p.age > 0 && p.age <= YOUTH && p.age % SECOND === 0) {
    const totals = body.observation.firstMeals?.own.totals;
    if (totals) totals[totals.length - 2] = body.creatureEnergy;
  }
}

// These are disjoint charges. The separate exertion/idle counters are a
// second breakdown of the same charges and must not be added again.
export function motionCharge(b) {
  return (b.energyCostFromFootNodes ?? 0) + b.energyCostFromSwimmerNodes + b.energyCostFromJetNodes + b.energyCostFromGrabbingNodes +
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
export function thinEnergy(rows, columns = width) {
  for (let i = columns; i <= (limit / 2) * columns; i += columns)
    rows.copyWithin(i, i * 2, i * 2 + columns);
  rows.length = (limit / 2 + 1) * columns;
}

// Grip receipts close before observeBody. Keep zero histories empty until
// there is a first payment or spill. The original ten columns stay intact
// in old worlds and the binary trailsV1 portion of recorded inspections.
export function sampleBalance(p, body) {
  const h = body.observation.gripHistory, rows = p.balance;
  if (!rows.length) {
    if (!(p.lostLight || h?.sent || h?.received || h?.cost)) return;
    rows.length = 4 * (p.energy.length / width - 1);
    rows.fill(0);
  }
  rows.push(p.lostLight, h?.sent ?? 0, h?.received ?? 0, h?.cost ?? 0);
}

function validBalance(p, displayed) {
  const a = p.balance, e = p.energy;
  if (!Number.isFinite(p.lostLight) || p.lostLight < 0 || !Array.isArray(a) ||
      (a.length && a.length !== 4 * (e.length / width))) return false;
  for (let i = 0; i < a.length; i += 4) {
    for (let j = i; j < i + 4; j++) {
      if (!Number.isFinite(a[j]) || (i ? a[j] < a[j-4] : a[j] !== 0)) return false;
    }
    if (!i) continue;
    const k = i / 4 * width;
    if (a[i] - a[i-4] > e[k+5] - e[k+5-width] + 1e-8 ||
        a[i+3] - a[i-1] > e[k+6] - e[k+6-width] + 1e-8) return false;
  }
  const lost = a.at(-4) ?? 0;
  return !displayed && p.age % p.stride ? lost <= p.lostLight : lost === p.lostLight;
}

export function validBalanceTail(p, body) {
  const h = body.observation.gripHistory;
  const agrees = (v, n) => p.age % p.stride ? v <= n : v === n;
  return p.lostLight <= body.energyGainedFromPhotosynthesis + 1e-8 &&
    agrees(p.balance.at(-3) ?? 0, h?.sent ?? 0) &&
    agrees(p.balance.at(-2) ?? 0, h?.received ?? 0) &&
    agrees(p.balance.at(-1) ?? 0, h?.cost ?? 0);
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
  if (rules < BALANCE_RULES && (Object.hasOwn(p,'balance') || Object.hasOwn(p,'lostLight'))) return false;
  if (rules >= BALANCE_RULES) return validRows(p, displayed) && validBalance(p, displayed);
  return rules >= ENERGY_TRAIL_RULES ? validRows(p, displayed) : !Object.hasOwn(p, 'energy');
}

export function trailSamples(path) {
  if (!path || !validRows(path, true)) return null;
  if (('balance' in path || 'lostLight' in path) && !validBalance(path, true)) return null;
  const samples = [], a = path.energy;
  for (let i = 0; i < a.length; i += width) {
    const j = i / width, xy = j * 2, end = xy === path.xy.length;
    samples.push({
      age: end ? path.age : j * path.stride,
      x: end ? path.x : path.xy[xy], y: end ? path.y : path.xy[xy+1],
      reserve: a[i], capacity: a[i+1], loose: Math.max(0, a[i+2] - a[i+3]),
      seeds: a[i+3], prey: a[i+4], light: a[i+5], upkeep: a[i+6], motion: a[i+7],
      transfer: a[i+8], length: a[i+9],
      ...(path.balance && {
        lost: path.balance[j*4] ?? 0, sent: path.balance[j*4+1] ?? 0,
        received: path.balance[j*4+2] ?? 0, washing: path.balance[j*4+3] ?? 0,
      }),
    });
  }
  return samples;
}
