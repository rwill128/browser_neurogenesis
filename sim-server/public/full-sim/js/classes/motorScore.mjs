import { directionScore } from './directionScore.mjs';
import { gripClosed } from './gripLatch.mjs';

export const MOTOR_SCORE_RULES = 112;

// Both backward paths use the same initial scores. The mean and scale
// condition on different moments of the winding number, so squaring the
// corrected mean score would discard part of the scale derivative.
export function actionScores(action, port, circular) {
  const direction = circular && directionScore(action, port);
  if (direction) return direction;
  const conditional = conditionalZ(action, port);
  const z = conditional ?? (action.sampledAction - action.mean) / action.stdDev;
  const q = conditional === undefined ? z*z - 1 : cutoff(action, port) * z;
  return { z, q };
}

// phi(x) / P(Z > x), Z standard normal. Around zero, integrate the
// density with the power series for exp(x²/2) * integral(exp(-t²/2)).
// In the smaller tail use the continued fraction x + 1/(x + 2/(...))
// directly. Computing 1 - CDF here would erase rare decisions.
export function normalHazard(x) {
  const t = Math.abs(x);
  if (x > 2) return upper(t);
  const density = Math.exp(-.5 * x * x) * 0.3989422804014327;
  if (x < -8) return density;
  if (x < -2) return density / (1 - density / upper(t));
  const square = x*x;
  let series = 1;
  for (let k = 51; k >= 3; k -= 2) series = 1 + square * series / k;
  return density / (.5 - x * density * series);
}

function upper(t) {
  let term = 0;
  for (let k = t >= 8 ? 14 : t >= 4 ? 32 : 96; k; k--) term = k / (t + term);
  return t + term;
}

// Probability of an issued zero-effort command. This precedes any loss
// of strength from age, water speed or the wake threshold.
export function idleChance(mean, stdDev) {
  const x = mean / stdDev;
  const t = Math.abs(x);
  const tail = Math.exp(-.5 * t*t) * 0.3989422804014327 / normalHazard(t);
  return x < 0 ? 1 - tail : tail;
}

// The latch's previous state selects one effective threshold. The neutral
// region and a command renewing the same state have identical consequences.
// Use the threshold saved at issuance, even if the grip has changed since.
function cutoff(action, port) {
  if (action.gripThreshold !== undefined && port?.endsWith('/GRABBER_TOGGLE/0'))
    return (action.gripThreshold - action.mean) / action.stdDev;
  return -action.mean / action.stdDev;
}

// For X = mean + stdDev * Z and c = (threshold - mean) / stdDev,
// E[Z | X > threshold] = phi(c)/P(Z > c). Reflect for the other side.
// On either side E[Z² - 1 | side] = c * E[Z | side].
export function conditionalZ(action, port) {
  if (port?.endsWith('/GRABBER_TOGGLE/0')) {
    const side = gripClosed(action.sampledAction, action.gripThreshold) ? 1 : -1;
    return side * normalHazard(side * cutoff(action, port));
  }
  if (action.sampledAction <= 0 &&
      (port?.endsWith('/JET/0') || port?.endsWith('/SWIMMER/0') ||
       (port?.startsWith('muscle/') && port.endsWith('/mean'))))
    return -normalHazard(action.mean / action.stdDev);
}
