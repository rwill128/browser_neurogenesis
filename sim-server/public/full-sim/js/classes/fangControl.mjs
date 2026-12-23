export const FANG_CONTROL_RULES = 153;
export const FANG_BIAS_RULES = 190;

// A fang without a motor sample still has its original passive reach.
export const fangProjection = p => p.fangExtension ?? 1;

// Earlier neural policies used this same pair for direct bite effort.
// Only rules 61 through 152 lack the pair entirely.
export const hasFangOutput = rules => !(rules >= 61) || rules >= FANG_CONTROL_RULES;

// The inherited resting bias and a signed motor signal share one travel
// range. Saturation lets a constant drive hold either mechanical stop.
export function fangTarget(retraction, signal) {
  return Math.max(0, Math.min(1, 1.5 - 2 * retraction + signal));
}

// Only displacement costs energy. The sensor and controller have already
// run. currentExertionLevel is their request, fangExtension the position
// that the tissue can actually reach with this tick's local supply.
export function moveFang(p, power, price, budget) {
  const from = fangProjection(p);
  const difference = p.currentExertionLevel - from;
  const distance = Math.min(Math.abs(difference), power, price > 0 ? budget / price : 1);
  p.fangExtension = distance === Math.abs(difference)
    ? p.currentExertionLevel : from + Math.sign(difference) * distance;
  return price * distance;
}
