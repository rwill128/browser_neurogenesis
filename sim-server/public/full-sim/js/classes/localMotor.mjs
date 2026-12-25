import { foldSignal } from '../engine/fangFold.mjs';
import { fangTarget } from './fangControl.mjs';

// Observer only. A replacement cell at the same locus has no previous
// sample. A held command keeps the last decision that actually changed.
const samples = new WeakMap();
export const lastLocalResponse = point => samples.get(point);

function note(body, point, sight, fold, reference, command) {
  const tick = body.spatialGrid?.surfaceTick;
  if (!Number.isSafeInteger(tick) || reference === command) return;
  let sample = samples.get(point);
  if (!sample) samples.set(point, sample = {});
  sample.tick = tick;
  sample.sight = sight;
  sample.fold = fold;
  sample.reference = reference;
  sample.command = command;
  body.spatialGrid.observeLocalMotor?.(body, point, sight, fold, reference, command);
}

export function localEffort(body, point, drive, sight) {
  const effort = Math.max(0, Math.tanh(drive + sight));
  if (sight) note(body, point, sight, 0, Math.max(0, Math.tanh(drive)), effort);
  return effort;
}

// Sense shape at issuance, before the socket moves or knows what it hits.
// A positive gain can press harder into a fold. Zero ignores the input.
// Neural control blends the target toward the current position when weak.
export function localFangTarget(body, point, config, drive, sight = 0) {
  const r = body.surfaceGenes.retraction;
  // Adjust an attempted stroke. A limb folding past a resting tooth
  // cannot by itself switch the motor on. The additive version is retained
  // only for the offline comparison with otherwise identical worlds.
  const attempt = fangTarget(r,drive+sight);
  const scale = body.spatialGrid?.additiveFold ? 1 : attempt;
  const fold = scale && point.foldGain && !body.spatialGrid?.omitFoldSense
    ? scale * point.foldGain * foldSignal(body, point, config) : 0;
  const target = fold === 0 ? attempt : fangTarget(r, drive + sight + fold);
  if (sight || fold) note(body, point, sight, fold, sight === 0 ? attempt : fangTarget(r, drive), target);
  return target;
}

export { note as noteLocalResponse };
