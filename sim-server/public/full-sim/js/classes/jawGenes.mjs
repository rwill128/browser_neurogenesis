import { reflected, rowOf } from '../engine/organPattern.mjs';
import { mulberry32 } from '../engine/random.mjs';

export const JAW_RULES = 200;
export const HELD_JAW_RULES = 212;
export const MAX_BEND = 1.2;
export const JAW_FIELDS = Object.freeze(['fangReach', 'fangSwing', 'touchTurn', 'touchGain']);
export const validReach = x => Number.isFinite(x) && x >= .7 && x <= 2;
export const validBend = x => Number.isFinite(x) && Math.abs(x) <= MAX_BEND;
export const validJawGenes = p => validReach(p.fangReach) && validBend(p.fangSwing) &&
  validBend(p.touchTurn) && Number.isFinite(p.touchGain) && Math.abs(p.touchGain) <= 1;
export const sameJawGenes = (a,b) => JAW_FIELDS.every(k => a[k] === b[k]);

// Chirality belongs to the socket. Muscle excitation and reach are scalars.
// A new cell inherits the linkage but never its parent's live displacement.
export function copyJawGenes(p, source, mirror = false) {
  p.fangReach = source?.fangReach ?? 1;
  p.fangSwing = source?.fangSwing ?? 0;
  p.touchTurn = source?.touchTurn ?? 0;
  p.touchGain = source?.touchGain ?? 0;
  if (mirror) {
    if (p.fangSwing) p.fangSwing *= -1;
    if (p.touchTurn) p.touchTurn *= -1;
  }
}

export function seedJaws(body, seed) {
  const draw = mulberry32(seed ^ 0x4a415731 ^ Math.imul(body.id, 0x9e3779b1));
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = p.organRepeat && rowOf(p);
    const prior = row && rows[row];
    if (prior) copyJawGenes(p, prior, reflected(p) !== reflected(prior));
    else {
      // Sample the same latent variation at every locus, independently of
      // diet, topology, grip capability, eye direction or neighboring tissue.
      p.fangReach ??= .7 + 1.3 * draw() ** 2;
      p.fangSwing ??= (2 * draw() - 1) * MAX_BEND;
      p.touchTurn ??= (2 * draw() - 1) * MAX_BEND;
      p.touchGain ??= 2 * draw() - 1;
      if (row) rows[row] = p;
    }
  }
}

export function mutateJaws(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  const rows = [];
  function drift(value, lo, hi) {
    if (draw() >= rate) return value;
    const step = (2 * draw() - 1) * (draw() < .1 ? .5 : .12);
    return Math.min(hi, Math.max(lo, value + step * (hi - lo)));
  }
  for (const [i,p] of body.blueprintPoints.entries()) {
    const row = p.organRepeat && rowOf(p);
    const prior = row && rows[row];
    if (prior) copyJawGenes(p, prior, reflected(p) !== reflected(prior));
    else {
      p.fangReach = drift(p.fangReach ?? 1, .7, 2);
      p.fangSwing = drift(p.fangSwing ?? 0, -MAX_BEND, MAX_BEND);
      p.touchTurn = drift(p.touchTurn ?? 0, -MAX_BEND, MAX_BEND);
      p.touchGain = drift(p.touchGain ?? 0, -1, 1);
      if (row) rows[row] = p;
    }
    if (body.massPoints?.[i]) copyJawGenes(body.massPoints[i], p);
  }
}
