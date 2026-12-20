// The chronicle is an observation of the existing neural and physical passes.
// A bit means at least one organ on that tick. No token identifies a grain.
export const MEAL_HISTORY_RULES = 138;
export const SAMPLED = 1, SIGNAL = 2, OVERLAP = 4, WAKE = 8, TOUCH = 16, ATE = 32;
export const SECOND = 60, YOUTH = 10 * SECOND;

export function noteFringe(body, strength) {
  const log = body.observation?.firstMeals;
  if (log?.current != null && body.numEaterNodes)
    log.current |= SAMPLED | (strength > 0 ? SIGNAL : 0) | (strength === 1 ? OVERLAP : 0);
}

export function noteFeeding(body, bit) {
  const log = body.observation?.firstMeals;
  if (log?.current != null) log.current |= bit;
}
