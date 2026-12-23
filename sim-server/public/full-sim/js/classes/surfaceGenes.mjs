import { rowOf } from '../engine/organPattern.mjs';
import { validRing } from './shellRing.mjs';
import { mulberry32 } from '../engine/random.mjs';

// Living shell is material paid for by an individual. Only the recipe
// travels through the germline. Seed-coat chemistry is a separate trait.
export const SURFACE_RULES = 104;
export const LOCAL_COAT_RULES = 179;
export const SPARSE_COAT_RULES = 180;

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
export const validCoatTarget = fraction;

// One in eight starting sites builds a coating. Keep the same thin-biased
// thickness distribution among those sites and one draw per distinct row.
// Repeated arms start symmetrically. Inherited targets always take priority.
export function seedCoatTargets(body, seed, rules = SPARSE_COAT_RULES) {
  const bare = rules >= SPARSE_COAT_RULES ? .875 : .25;
  let draw;
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = rowOf(p);
    if (!validCoatTarget(p.coatTarget)) {
      if (row && rows[row] !== undefined) p.coatTarget = rows[row];
      else {
        draw ??= mulberry32(seed ^ 0x434f4154 ^ Math.imul(body.id, 0x9e3779b1));
        p.coatTarget = (Math.max(0, draw() - bare) / (1 - bare)) ** 2;
      }
    }
    if (row) rows[row] ??= p.coatTarget;
  }
}

// After recombination, before any growth buds leave the live array.
// Only the target travels with a site. New tissue has to build its shell.
export function mutateCoatTargets(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  for (const [i, site] of body.blueprintPoints.entries()) {
    if (draw() >= rate / 3) continue;
    const delta = (2 * draw() - 1) * (draw() < .1 ? 1 : .24);
    site.coatTarget = Math.max(0, Math.min(1, site.coatTarget + delta));
    body.massPoints[i].coatTarget = site.coatTarget;
  }
}

// From 179 only hardness affects living tissue. Keep the legacy fields
// and their draws so other inherited traits keep the same random streams.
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
  const local = rules === undefined ? body.blueprintPoints?.[0]?.coatTarget !== undefined : rules >= LOCAL_COAT_RULES;
  return body.ring === undefined && g?.ring === undefined &&
    !body.blueprintPoints?.some(p => p.shell !== undefined || p.shellHit !== undefined || p.ring !== undefined ||
      (local ? !validCoatTarget(p.coatTarget) : p.coatTarget !== undefined));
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
