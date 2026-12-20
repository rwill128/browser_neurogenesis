export const DIRECTION_SCORE_RULES = 123;

const turn = 2 * Math.PI;

// Mean resultant length for a Gaussian angle, independent of its mean.
export function directionConcentration(stdDev) {
  return Math.exp(-0.5 * stdDev * stdDev);
}

// Condition both Gaussian scores on the angle sent to the motor. A draw
// one complete turn away issues the same direction but has a different
// likelihood. The scale score needs the conditional SECOND moment.
export function directionScore(action, port) {
  if (typeof port !== 'string' || !(port.endsWith('/JET/2') || port.endsWith('/SWIMMER/2'))) return;
  const { sampledAction, mean, stdDev } = action;
  let angle = (sampledAction - mean) % turn;
  if (angle > Math.PI) angle -= turn;
  else if (angle < -Math.PI) angle += turn;

  // Divide all masses by the nearest one's mass. Even that mass can
  // underflow for a narrow distribution observed at the opposite angle.
  const d = Math.abs(angle), variance = stdDev * stdDev;
  if (turn * (Math.PI - d) > 48 * variance) {
    const z = angle === 0 ? 0 : angle / stdDev;
    return { z, q: z * z - 1 };
  }
  let mass = 1, first = d, second = d * d;
  // Visit images in increasing distance. At the largest policy scale
  // (e + 1e-6), the nearest fifth turn is down by more than 53 log units.
  // Concentrated choices generally return before the first exponential.
  for (let k = 1; k <= 4; k++) {
    const offset = k * turn, factor = offset / variance;
    const near = factor * (offset / 2 - d);
    if (near > 48) break;
    const x = d - offset;
    let left;
    if (k === 1 && near < 0.5) {
      // Close to the antipode, add two nearly opposite first moments
      // without losing the small difference between their weights.
      const delta = Math.expm1(-near);
      left = 1 + delta;
      first = 2 * (d - Math.PI) + x * delta;
    } else {
      left = Math.exp(-near);
      first += x * left;
    }
    mass += left;
    second += x * x * left;
    const far = factor * (offset / 2 + d);
    if (far > 48) break;
    const right = Math.exp(-far), y = d + offset;
    mass += right;
    first += y * right;
    second += y * y * right;
  }
  const z = d === Math.PI || d === 0 ? 0 : (angle < 0 ? -first : first) / (mass * stdDev);
  return { z, q: second / (mass * variance) - 1 };
}
