// Each locus is an independently inherited fraction. Phase, orientation
// and hue wrap through zero. The other traits have real limits.
const loci = ['pace', 'phase', 'drive', 'pulse', 'lag', 'bearing', 'sweep', 'touch', 'sight', 'steer', 'tint'];
const circular = new Set(['phase', 'bearing', 'tint']);

export function seedMotion(draw) {
  const gene = {};
  for (const key of loci) gene[key] = draw();
  return gene;
}

export function inheritMotion(a, b, chance, draw) {
  const gene = {};
  for (const key of loci) {
    let value = (b && draw() < 0.5 ? b : a)[key];
    if (chance > 0 && draw() < chance) {
      value += (draw() - draw()) * 0.18;
      value = circular.has(key) ? value - Math.floor(value) : Math.min(1, Math.max(0, value));
    }
    gene[key] = value;
  }
  return gene;
}

export function validMotion(gene, parent) {
  return !!gene && Object.keys(gene).length === loci.length && loci.every(key =>
    Number.isFinite(gene[key]) && gene[key] >= 0 && gene[key] <= 1 &&
    (!parent || gene[key] === parent[key]));
}
