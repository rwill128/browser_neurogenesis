// Fraction of the current support span transferred between the two arms.
// Zero is the original centered construction, including all new sites.
const MAX_SKEW = 0.3;
export function braceSkew(value) {
  return Number.isFinite(value) ? Math.max(-MAX_SKEW, Math.min(MAX_SKEW, value)) : 0;
}

export function validShape(op, rules) {
  const skew = op?.site?.braceSkew;
  return skew === undefined || (rules >= 52 && op.op === 'GROW' && skew === braceSkew(skew));
}

export function mutateShape(site, chance, amount, draw) {
  if (!(chance > 0 && amount > 0) || draw() >= chance) return false;
  const before = braceSkew(site.braceSkew);
  const after = braceSkew(before + (2 * draw() - 1) * amount * MAX_SKEW);
  if (before === after) return false;
  if (after) site.braceSkew = after;
  else delete site.braceSkew;
  return true;
}

// Intersect circles of radii L ± z*d on a base of length d. Keep the
// original total length 2L. Handedness is relative to the chosen face:
// reversing support order and the face sign preserves the same apex.
export function splitBrace(span, length, height, skew, face, config) {
  const z = skew * face;
  const first = length + z * span;
  const second = 2 * length - first;
  if (
    Math.min(first, second) < config.GROWTH_DISTANCE_MIN ||
    Math.max(first, second) > config.GROWTH_DISTANCE_MAX
  )
    return null;
  return { first, second, shift: 2 * length * z, rise: height * Math.sqrt(1 - 4 * z * z) };
}
