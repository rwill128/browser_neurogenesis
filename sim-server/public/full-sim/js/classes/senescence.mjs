// A motor can keep a command across ticks. Apply cell age at the time
// it does work, without changing the command the brain remembers.
export const AGING_JET_RULES = 90;
export const AGING_FIELD_RULES = 159;

export function senescenceScale(age, lifetime) {
  const lifeRatio = Math.max(0, Math.min(1, age / lifetime));
  if (lifeRatio < 0.8) return 1;
  const t = Math.max(0, Math.min(1, (lifeRatio - 0.8) / 0.2));
  return Math.max(0.2, 1 - 0.8 * t);
}
