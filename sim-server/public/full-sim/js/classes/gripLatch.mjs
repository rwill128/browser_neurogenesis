import { sigmoid } from '../utils.js';

export const LATCH_RULES = 142;
// In the motor's raw Gaussian coordinates. A quiet, unit-scale motor has
// about a 2.3% chance per evaluation of crossing the opposite threshold.
// The policy can learn both the mean and its exploration scale.
export const GRIP_THRESHOLD = 2;
// An outlet and a latch can share a cell but have independent clocks.
export const NODE_EVALUATED = 1;
export const GRIP_EVALUATED = 2;
export const GRIP_SWITCHED = 4;

// The signed threshold records the state before sampling. Use the same
// boundary to read a saved action, score it or compare another stimulus.
export function gripClosed(sample, threshold) {
  if (threshold === undefined) return sigmoid(sample) > 0.5;
  return threshold < 0 ? sample >= threshold : sample > threshold;
}

// Pending actions and training windows can outlive a change of posture.
// A labelled grip must use the motor's original signed boundary. Headerless
// specimens also support pre-latch actions, which have no boundary.
export function validGripHistory(nd, rules) {
  if (!nd) return true;
  const outputs = nd.policyLayout?.outputs;
  function valid(action) {
    if (!action) return true;
    const t = action.gripThreshold;
    if (t === undefined && !(rules >= LATCH_RULES)) return true;
    const grip = outputs?.[action.outputIndex]?.endsWith('/GRABBER_TOGGLE/0');
    if (t === undefined) return !grip;
    return !(rules < LATCH_RULES) && grip && (t === GRIP_THRESHOLD || t === -GRIP_THRESHOLD);
  }
  if (nd.currentFrameActionDetails && !nd.currentFrameActionDetails.every(valid)) return false;
  for (const step of nd.experienceBuffer ?? []) {
    if (step?.actionDetails && !step.actionDetails.every(valid)) return false;
  }
  return true;
}
