import { NodeType, EyeTargetType } from './constants.js';

// Only a disposable copy can install the symbol. It cannot be decoded
// from a downloaded checkpoint or passed along to a descendant.
export const TRIAL = Symbol('paired continuation');

// Called only in a private continuation after a tissue image won the
// optical search. Do not reveal anything hidden behind that tissue.
export function maskTissueImage(eye) {
  eye.seesTarget = false;
  eye.nearestTargetMagnitude = eye.nearestTargetDirection = eye.eyeTransmission = 0;
}

export function parameters(nd) {
  return [nd.biasesH, nd.biasesO, ...nd.weightsIH, ...nd.weightsHH, ...nd.weightsHO,
    ...(nd.localMemory?.rows ?? []).map(r => r.theta), ...(nd.temporal ? [nd.temporal.weights] : [])];
}

// Execute the same training pass, including eligibility, normalization,
// forecasts and recurrent state. Revert only the parameter writes and
// their counters, before the very next action or inheritance can see them.
export function trainBatch(nd, train, freeze) {
  const rows = parameters(nd), copies = rows.map(r => r.slice());
  const updates = nd.learningUpdates, temporal = nd.temporalUpdates;
  train();
  const after = parameters(nd);
  if (after.length !== rows.length) throw new Error('Controller layout changed during a training pass.');
  let changed = false;
  for (let i = 0; i < after.length; i++) {
    const row = after[i], prior = copies[i];
    if (row !== rows[i] || row.length !== prior.length) throw new Error('Controller row changed during a training pass.');
    const target = freeze ? prior : row.slice();
    for (let j = 0; j < row.length; j++) {
      if (!Object.is(row[j], prior[j])) changed = true;
      row[j] = target[j];
    }
  }
  // Rounding or clipping can leave all coefficients unchanged even when
  // the trainer counted a pass. In that case preserve the exact control.
  if (freeze && changed) {
    nd.learningUpdates = updates;
    if (nd.temporal) nd.temporalUpdates = temporal;
  }
  return changed;
}

// Supply a blank reading for the selected particle eyes without changing
// the optical search, substituting another target or removing the food.
export function blankTarget(eyes, gather) {
  const previous = eyes.map(p => ({
    seesTarget: p.seesTarget, nearestTargetDirection: p.nearestTargetDirection,
    nearestTargetMagnitude: p.nearestTargetMagnitude, eyeTransmission: p.eyeTransmission,
    eyeDyeIndex: p.eyeDyeIndex,
  }));
  try {
    for (const eye of eyes) Object.assign(eye, { seesTarget: false, nearestTargetDirection: 0,
      nearestTargetMagnitude: 0, eyeTransmission: 0, eyeDyeIndex: -1 });
    return gather();
  } finally {
    eyes.forEach((p, i) => Object.assign(p, previous[i]));
  }
}

export const looseImage = p => p.nodeType === NodeType.EYE && p.eyeTargetType === EyeTargetType.PARTICLE &&
  p.seesTarget && p.eyeSeedCoat === -1;

// Rotate the signed eye angle and both continuous components together.
// All the selected eyes rotate together for exactly one controller sample.
// Range, detection, dye, local water, seeds and other animals are unchanged.
export function gatherWithRotation(points, rotation, gather) {
  const saved = [];
  try {
    for (const p of points) {
      if (!looseImage(p)) continue;
      const old = p.nearestTargetDirection;
      saved.push([p, old]);
      if (!rotation) continue;
      const a = old + rotation;
      p.nearestTargetDirection = a >= Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a;
    }
    return gather(saved.length);
  } finally {
    for (const [p, angle] of saved) p.nearestTargetDirection = angle;
  }
}
