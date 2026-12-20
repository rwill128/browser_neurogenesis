export const RETINAL_RULES = 124;

// World units per tick. Resolve small slips, then taper the response when
// the two images are too far apart to give much evidence of local motion.
const scale = 0.5, overlap = 4;

// Compare two consecutive readings of one eye in the body's own axes.
// A turn of the body also sweeps the image across the eye. Nearby objects
// can substitute for each other. No identity or unseen trajectory is known.
export function writeRetinalChange(out, at, previous, current, eye, reach) {
  const before = previous?.[eye], now = current[eye];
  if (!(before > 0 && now > 0)) {
    out[at] = out[at + 1] = 0;
    return at + 2;
  }

  // Undo attenuation before differencing so dimming alone is not motion.
  const a = previous[eye + 1] / before * reach;
  const b = current[eye + 1] / now * reach;
  let turn = current[eye + 2] / now - previous[eye + 2] / before;
  if (turn > 1) turn -= 2;
  else if (turn < -1) turn += 2;

  // For rays u and v of lengths a and b, project v - u onto the inward
  // and clockwise axes of (u + v)/(a + b). The sideways reading goes
  // smoothly to zero for opposite bearings, where its sign is ambiguous.
  const inward = a - b;
  const clockwise = a === 0 || b === 0 || Math.abs(turn) === 1 ? 0
    : 2 * a * b * Math.sin(Math.PI * turn) / (a + b);
  // Squared Euclidean separation, stable even for almost coincident rays.
  const half = Math.sin(Math.PI * turn / 2);
  const d2 = inward * inward + 4 * a * b * half * half;
  const ratio = d2 / (overlap * overlap);
  const gain = Math.min(before, now) * Math.exp(-ratio * ratio) / Math.sqrt(scale * scale + d2);
  out[at] = gain ? inward * gain : 0;
  out[at + 1] = gain ? clockwise * gain : 0;
  return at + 2;
}
