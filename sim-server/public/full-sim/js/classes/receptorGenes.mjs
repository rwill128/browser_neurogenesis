import { NodeType } from './constants.js';
import { MIN_RESPONSE } from './photoreceptor.mjs';

export const RECEPTOR_RULES = 111;
export const DIRECTIONAL_RULES = 115;
export const EYE_UPKEEP_RULES = 118;

// Each body-wide allele segregates independently, even without eyes.
// Pigment, scan origin and facing belong to each living eye separately.
export function inheritSensitivity(a, b, rate, draw, key = 'sensitivity') {
  const value = (a !== b && draw() < .5 ? b : a)[key];
  return rate ? Math.max(0, Math.min(1, value + (draw() - draw()) * .09 * rate)) : value;
}

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
const noOrigin = p => p.eyeScanX === undefined && p.eyeScanY === undefined;
const noAxis = p => p.eyeAxisX === undefined && p.eyeAxisY === undefined;
const unsampled = p => p.pigmentReady === undefined && p.eyeIrradiance === undefined && noOrigin(p) && noAxis(p);

// Standalone and dormant specimens may have no rules header. In that
// case the allele itself identifies a body with photosensitive pigment.
export function validReceptorPlan(body, rules, dispersal = body.dispersalGenes) {
  const g = body.surfaceGenes;
  if (!unsampled(body) || (g && !unsampled(g)) || (dispersal && !unsampled(dispersal))) return false;
  if (g?.directionality === undefined) {
    if (rules >= DIRECTIONAL_RULES) return false;
  } else if (rules < DIRECTIONAL_RULES || !fraction(g.directionality) || g.sensitivity === undefined) return false;
  if (g?.sensitivity === undefined) return !(rules >= RECEPTOR_RULES);
  return !(rules < RECEPTOR_RULES) && fraction(g.sensitivity);
}

export function validEyeState(p, enabled, directionality) {
  if (!enabled || p.nodeType !== NodeType.EYE) return unsampled(p);
  // Growth happens after sensing, so a new eye may have no readings yet.
  if (unsampled(p)) return !p.seesTarget && p.eyeTransmission === undefined && p.eyeSeedCoat === undefined;
  // Early R111 frames omitted the scan origin. A periodic image can put
  // either coordinate outside the nominal map bounds.
  if (!noOrigin(p) && !(Number.isFinite(p.eyeScanX) && Number.isFinite(p.eyeScanY))) return false;
  // The plan has already been checked against the file version. This also
  // identifies R115 eyes in a standalone specimen with no version header.
  if (directionality === undefined) {
    if (!noAxis(p)) return false;
  } else if (noOrigin(p) || !Number.isFinite(p.eyeAxisX) || !Number.isFinite(p.eyeAxisY) ||
    Math.hypot(p.eyeAxisX, p.eyeAxisY) > directionality + 1e-12) return false;
  if (!fraction(p.pigmentReady) || !fraction(p.eyeIrradiance) || p.seesTarget !== (p.eyeIrradiance > 0)) return false;
  const { eyeTransmission: signal, nearestTargetMagnitude: range, nearestTargetDirection: direction } = p;
  if (!p.seesTarget) return signal === 0 && range === 0 && direction === 0;
  // Aging runs after sensing. Bound the saved response by the pigment
  // available during the scan, without using the later senescence scale.
  return Number.isFinite(signal) && signal >= MIN_RESPONSE && signal <= p.pigmentReady + 4 * Number.EPSILON &&
    fraction(range) && Number.isFinite(direction) && Math.abs(direction) <= Math.PI;
}
