// Each non-visual cell adapts to its own recent receptor occupancy.
// Keep absolute response separately in slot 4. Slot 5 belongs to target
// blue on eyes and was silent elsewhere before this ruleset.
export const CHANGE_RULES = 134;
export const CHANGE_SLOT = 5;
export const CHANGE_LABEL = 'Trace change';

// Lifetime in observations made by this controller, independent of the
// time scale of its neural history or the interval between motor strokes.
export const traceHalfLife = gene => 2 ** (7 * gene);
export const traceRate = gene => -Math.expm1(-Math.LN2 / traceHalfLife(gene));

// Symmetric for a rise and the corresponding fall. The floor prevents
// fluctuations in nearly clear water from producing full-scale signals.
// Coating, joint motion and the water itself can all change a response.
export const changeSignal = (response, baseline) =>
  (response - baseline) / (.04 + response + baseline);

export function adaptTrace(point, site, response, rate, observe, power = 1) {
  // A silent sensor cannot sample a new baseline. Its first observation
  // after a gap starts neutral, as it did on the day it grew.
  if (!power) {
    site.baseline = 0;
    if (observe) point.traceBaseline = undefined;
    return 0;
  }
  // A bud has no exposure history. Never present its first sample as
  // a sudden arrival in food. The parent transmits kinetics only.
  const prior = point.traceBaseline ?? response;
  site.baseline = prior;
  if (observe) point.traceBaseline = prior + rate * (response - prior);
  return changeSignal(response, prior) * power;
}
