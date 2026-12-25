import { MOUNT_RULES, validMount } from './mountGene.mjs';
import { STROKE_RULES, validStroke } from './growthStroke.mjs';
import { CLOSING_REACH_RULES, closingReach } from './closingReach.mjs';
// Fraction of the current support span transferred between the two arms.
// Zero is the original centered construction, including all new sites.
const MAX_SKEW = 0.3;
export function braceSkew(value) {
  return Number.isFinite(value) ? Math.max(-MAX_SKEW, Math.min(MAX_SKEW, value)) : 0;
}

// Radians relative to the incoming rod. These independent site genes are
// optional so a new instruction can express the body's original turn.
const LIMIT = Math.PI / 2;
const components = ['turnOffset', 'turnDrift', 'turnGradient'];
const angle = (value) => (Number.isFinite(value) ? Math.max(-LIMIT, Math.min(LIMIT, value)) : 0);

export function copyTurns(site) {
  const result = {};
  for (const key of components) {
    const value = angle(site?.[key]);
    if (value) result[key] = value;
  }
  return result;
}

export function mutateTurns(site, chance, amount, draw) {
  if (!(chance > 0 && amount > 0)) return false;
  let changed = false;
  for (const key of components) {
    if (draw() >= chance) continue;
    const before = angle(site[key]);
    const next = angle(before + (2 * draw() - 1) * amount * LIMIT);
    if (next === before) continue;
    if (next) site[key] = next;
    else delete site[key];
    changed = true;
  }
  return changed;
}

// A visit starts at zero. A second segment on a chain has depth two,
// even if both segments were paid for together. Saturation keeps long
// sequences responsive to the other terms. Clamp only the combined turn.
export function tipTurn(bend, site, use, depth, terms) {
  const visit = use / (use + 1);
  const position = (depth - 1) / depth;
  const offset = angle(site.turnOffset);
  const reuse = visit * angle(site.turnDrift);
  const along = position * angle(site.turnGradient);
  const sum = bend + offset + reuse + along;
  const result = angle(sum);
  // Only the inspector requests a breakdown. Growth allocates no record.
  if (terms) Object.assign(terms, { bend, offset, reuse, along, depth, limited: result !== sum });
  return result;
}

// Zero preserves the ordinary support proposal. A new, uncopied GROW
// can acquire affinity through mutation while a duplicate keeps its value.
export function siteAffinity(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export function mutateAffinity(site, chance, amount, draw) {
  if (!(chance > 0 && amount > 0) || draw() >= chance) return false;
  const before = siteAffinity(site.anchorAffinity);
  const after = siteAffinity(before + (2 * draw() - 1) * amount);
  if (after === before) return false;
  if (after) site.anchorAffinity = after;
  else delete site.anchorAffinity;
  return true;
}

export function validShape(op, rules) {
  if (op?.site?.mount !== undefined &&
      (rules < MOUNT_RULES || op.op !== 'GROW' || !op.site.stroke || !validMount(op.site.mount))) return false;
  const reach = op?.site?.closingReach;
  if (reach !== undefined && !(rules >= CLOSING_REACH_RULES && op.op === 'GROW' && reach === closingReach(reach)))
    return false;
  if (op?.site?.stroke !== undefined &&
      (rules < STROKE_RULES || op.op !== 'GROW' || !validStroke(op.site.stroke))) return false;
  for (const key of components) {
    const value = op?.site?.[key];
    if (value !== undefined && (rules < 53 || op.op !== 'GROW' || value !== angle(value))) return false;
  }
  const affinity = op?.site?.anchorAffinity;
  if (affinity !== undefined && (rules < 67 || op.op !== 'GROW' || affinity !== siteAffinity(affinity)))
    return false;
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
  const scale = config.BODY_LENGTH_SCALE ?? 1;
  const z = skew * face;
  const first = length + z * span;
  const second = 2 * length - first;
  if (
    Math.min(first, second) < config.GROWTH_DISTANCE_MIN * scale ||
    Math.max(first, second) > config.GROWTH_DISTANCE_MAX * scale
  )
    return null;
  return { first, second, shift: 2 * length * z, rise: height * Math.sqrt(1 - 4 * z * z) };
}
