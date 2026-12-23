// Each locus is an independently inherited fraction. Phase, orientation
// and hue wrap through zero. The other traits have real limits.
const loci = ['pace', 'phase', 'drive', 'pulse', 'lag', 'bearing', 'sweep', 'touch', 'sight', 'steer', 'tint'];
export const THRUST_RULES = 195;
export const DEPTH_DRIVE_RULES = 196;
export const DEPTH_SENSE_RULES = 197;
const directional = [...loci, 'jetOffset', 'motionGain'];
const depthAware = [...directional, 'depthDrive'];
const responses = ['trendDrive', 'trendTurn', 'gradientDrive', 'gradientTurn'];
const depthSensitive = [...depthAware, ...responses, 'depthMemory'];
const circular = new Set(['phase', 'bearing', 'tint', 'jetOffset']);

// Many founders try a small departure from a common heading and a weak
// response to drift, with tails spanning both extremes. The bias is only
// at seeding. Offspring mutate the stored fractions on a linear scale.
const nearNeutral = draw => .5 + .5 * (2 * draw() - 1) ** 5;

export function seedMotion(draw, steering, depth, sense) {
  const gene = {};
  for (const key of loci) gene[key] = draw();
  if (steering) {
    gene.jetOffset = nearNeutral(steering);
    gene.motionGain = nearNeutral(steering);
    // Signed after decoding. Small effects are common but strong
    // suppression and excitation are both reachable at founding.
    if (depth) gene.depthDrive = .5 + .5 * (2 * depth() - 1) ** 3;
    if (depth && sense) {
      for (const key of responses) gene[key] = .5 + .5 * (2 * sense() - 1) ** 3;
      gene.depthMemory = sense();
    }
  }
  return gene;
}

export function inheritMotion(a, b, chance, draw) {
  const gene = {};
  const fields = a.depthMemory !== undefined ? depthSensitive :
    a.depthDrive !== undefined ? depthAware : a.jetOffset === undefined ? loci : directional;
  for (const key of fields) {
    let value = (b && draw() < 0.5 ? b : a)[key];
    if (chance > 0 && draw() < chance) {
      value += (draw() - draw()) * 0.18;
      value = circular.has(key) ? value - Math.floor(value) : Math.min(1, Math.max(0, value));
    }
    gene[key] = value;
  }
  return gene;
}

export function validMotion(gene, parent, rules) {
  const extended = rules === undefined ? gene?.jetOffset !== undefined : rules >= THRUST_RULES;
  const depth = rules === undefined ? gene?.depthDrive !== undefined : rules >= DEPTH_DRIVE_RULES;
  const sense = rules === undefined ? gene?.depthMemory !== undefined : rules >= DEPTH_SENSE_RULES;
  const fields = sense ? depthSensitive : depth ? depthAware : extended ? directional : loci;
  return !!gene && Object.keys(gene).length === fields.length && fields.every(key =>
    Number.isFinite(gene[key]) && gene[key] >= 0 && gene[key] <= 1 &&
    (!parent || gene[key] === parent[key]));
}
