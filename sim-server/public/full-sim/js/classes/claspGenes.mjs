import { rowOf } from '../engine/organPattern.mjs';
import { mulberry32 } from '../engine/random.mjs';

export const CLASP_RULES = 155;
export const MAX_CONDUCTANCE = .08;
export const CLASP_FIELDS = Object.freeze([
  'adhesion', 'permeability', 'signature', 'preference', 'selectivity', 'cleaning', 'hardening',
]);

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
const clamp = x => Math.max(0, Math.min(1, x));
export const validClaspGenes = p => CLASP_FIELDS.every(key => fraction(p[key]));
export const sameClaspGenes = (a, b) => CLASP_FIELDS.every(key => a[key] === b[key]);
// Hardening restricts exchange in both directions, including losses
// through a puncture, but even a fully contracted cell stays permeable.
export const surfaceOpenness = p => 1 - .8 * (p.reactionArmor ?? 0);

// Carry the recipe even on a site with no adhesion. Current contact,
// exchanged reserves and hardened tissue belong to the animal that lived.
export function setClaspGenes(target, source) {
  for (const key of CLASP_FIELDS) {
    const value = source?.[key];
    target[key] = Number.isFinite(value) ? clamp(value) : 0;
  }
  return target;
}

// Give repeated rows the same starting surface. These traits have no
// handedness, so neither reflection nor rotation changes their values.
export function seedClaspGenes(body, seed) {
  const draw = mulberry32(seed ^ 0x434c4153 ^ Math.imul(body.id, 0x9e3779b1));
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = rowOf(p);
    if (!validClaspGenes(p)) {
      if (row && rows[row]) setClaspGenes(p, rows[row]);
      else {
        p.adhesion = draw() < .24 ? draw() : 0;
        p.permeability = draw() < .52 ? draw() : 0;
        p.signature = draw();
        p.preference = draw();
        p.selectivity = draw();
        p.cleaning = draw() < .15 ? draw() : 0;
        p.hardening = draw() < .25 ? draw() : 0;
      }
    }
    if (row) rows[row] ??= p;
  }
}

// The embryo and germline are still in the same order at this point.
// A site's adhesion and permeability can change independently, even
// after the site was copied from an arm or transferred through pollen.
export function mutateClaspGenes(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  for (let i = 0; i < body.blueprintPoints.length; i++) {
    const p = body.blueprintPoints[i];
    for (const key of CLASP_FIELDS) {
      if (draw() >= rate / 3) continue;
      const value = p[key] + (2 * draw() - 1) * (draw() < .1 ? 1 : .24);
      // Marker and receptor tuning live on a wheel. Other traits have
      // true endpoints, including a completely sealed or unarmed surface.
      p[key] = key === 'signature' || key === 'preference' ? value - Math.floor(value) : clamp(value);
      if (body.massPoints?.[i]) body.massPoints[i][key] = p[key];
    }
  }
}
