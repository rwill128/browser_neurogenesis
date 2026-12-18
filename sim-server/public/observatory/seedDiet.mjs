// The coat is made by the parent that provisions the seed. An embryo can
// inherit a different recipe and later make its own seeds with that coat.
// Seed chemistry is independent of pollen compatibility and water coupling.
export const SEED_DIET_RULES = 84;
export const SEED_JAW_RULES = 93;
const fraction = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
export function validDiet(g) {
  return fraction(g?.coat) && fraction(g.digestion) && fraction(g.breadth);
}

// One first contact and two balances suffice even after many different
// consumers. Only a positive transfer starts this record.
export function validBite(bite, journey, now, remaining) {
  return (
    Number.isSafeInteger(bite?.eater) &&
    bite.eater >= 0 &&
    Number.isSafeInteger(bite.tick) &&
    bite.tick > (journey?.[3] ?? 0) &&
    bite.tick <= now &&
    Number.isFinite(bite.provision) &&
    Number.isFinite(remaining) &&
    remaining > 0 &&
    remaining < bite.provision
  );
}

export function seedDiet(genes, draw) {
  genes.coat ??= draw();
  genes.digestion ??= draw();
  genes.breadth ??= draw();
}

export function inheritDiet(genes, a, b, rate, draw) {
  function allele(key) {
    const source = a !== b && draw() < 0.5 ? b : a;
    const value = source[key] ?? 0.5;
    if (!rate) return value;
    const x = value + (draw() - draw()) * 0.09 * rate;
    if (key === 'breadth') return Math.max(0, Math.min(1, x));
    return x >= 0 && x < 1 ? x : x - Math.floor(x);
  }
  genes.coat = allele('coat');
  genes.digestion = allele('digestion');
  genes.breadth = allele('breadth');
}

const narrow = 0.04;
export const halfWidth = (breadth) => narrow + 0.2 * breadth;

// A fixed amount of digestive activity spread across a circular chemical
// spectrum. The integral of the parabolic profile is 4*narrow/3 at every
// breadth. Increasing range dilutes peak activity. Outside it transfer is
// exactly zero, no matter how long the mouth remains in contact.
export function digestibility(g, coat) {
  const delta = Math.abs(g.digestion - coat);
  const width = halfWidth(g.breadth);
  const z = Math.min(delta, 1 - delta) / width;
  return z < 1 ? ((1 - z * z) * narrow) / width : 0;
}
