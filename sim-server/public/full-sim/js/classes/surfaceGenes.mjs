import { validRing } from './shellRing.mjs';

// Living shell is material paid for by an individual. Only the recipe
// travels through the germline. Seed-coat chemistry is a separate trait.
export const SURFACE_RULES = 104;

export function seedSurface(draw) {
  return { coat: draw() ** 2, bias: draw(), hardness: draw() };
}

// Each body-wide trait segregates independently. Additional traits use
// their own draw channels to leave the established lineages reproducible.
export function inheritAllele(a, b, rate, draw, key) {
  const value = (a !== b && draw() < .5 ? b : a)[key];
  return rate ? Math.max(0, Math.min(1, value + (draw() - draw()) * .09 * rate)) : value;
}

export function inheritSurface(a, b, rate, draw) {
  const allele = key => inheritAllele(a, b, rate, draw, key);
  return { coat: allele('coat'), bias: allele('bias'), hardness: allele('hardness') };
}

const fraction = (x) => Number.isFinite(x) && x >= 0 && x <= 1;

export function validSurface(g) {
  return fraction(g?.coat) && fraction(g.bias) && fraction(g.hardness);
}

export function sameSurface(a, b) {
  return a.coat === b.coat && a.bias === b.bias && a.hardness === b.hardness;
}

// Standalone frames, including cold storage, may lack a rules header.
// World loads always supply one, including for pollen and embryos.
export function validSurfacePlan(body, rules) {
  const g = body.surfaceGenes;
  if (g === undefined) {
    if (rules >= SURFACE_RULES) return false;
  } else if (rules < SURFACE_RULES || !validSurface(g)) return false;
  return body.ring === undefined && g?.ring === undefined &&
    !body.blueprintPoints?.some(p => p.shell !== undefined || p.shellHit !== undefined || p.ring !== undefined);
}

export function validShell(point, rules, tick, dormant = false) {
  if (!validRing(point, rules, dormant)) return false;
  const { shell, shellHit } = point;
  if (shell === undefined && shellHit === undefined) return true;
  if (rules < SURFACE_RULES) return false;
  if (dormant) return shell === 0 && shellHit === undefined;
  return (shell === undefined || fraction(shell)) && (shellHit === undefined ||
    (Number.isSafeInteger(shellHit) && shellHit >= 0 && (tick === undefined || shellHit <= tick)));
}
