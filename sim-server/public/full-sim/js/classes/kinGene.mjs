import { rowOf } from '../engine/organPattern.mjs';
import { mulberry32 } from '../engine/random.mjs';

export const KIN_RULES = 192;

// A latent response on every organ instruction. Linked copies inherit
// one decision, including a false one. A released site can change alone.
export function seedKin(body, seed) {
  const draw = mulberry32(seed ^ 0x4b494e31 ^ Math.imul(body.id, 0x9e3779b1));
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = p.organRepeat && rowOf(p);
    p.spareKin = (row ? rows[row] : undefined) ?? p.spareKin ?? (draw() < .5);
    if (row) rows[row] = p.spareKin;
  }
}

// Direct and pollen births both pass through here after tract exchange
// and structural edits. The embryo still has one cell per blueprint site.
export function mutateKin(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  const rows = [];
  for (const [i,p] of body.blueprintPoints.entries()) {
    const row = p.organRepeat && rowOf(p);
    let value = row ? rows[row] : undefined;
    if (value === undefined) {
      value = p.spareKin ?? false;
      if (draw() < rate) value = !value;
      if (row) rows[row] = value;
    }
    p.spareKin = value;
    if (body.massPoints?.[i]) body.massPoints[i].spareKin = value;
  }
}
