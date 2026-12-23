import { AFFINITY_RULES, affinityAt, validAffinity } from '../full-sim/js/classes/dyeAffinity.mjs';
import { DYE_FLOW_TICKS } from '../full-sim/js/classes/dyeFlow.mjs';

// Most cells are neutral. Keep the full 48-bit gene out of the float32
// geometry. Each sparse triple has a point slot, the gene and six ages.
export function readAffinityRows(rows, count, rules, tick) {
  if (rows === undefined) return;
  const invalid = () => { throw new Error('Invalid dye affinity in display frame.'); };
  if (!(rules >= AFFINITY_RULES) || !Array.isArray(rows) || !rows.length ||
      rows.length % 3 || rows.length > count * 3) invalid();
  const offsets = new Uint32Array(count);
  let previous = -1;
  for (let i = 0; i < rows.length; i += 3) {
    const slot = rows[i], code = rows[i+1], ages = rows[i+2];
    if (!Number.isSafeInteger(slot) || slot <= previous || slot >= count || !code || !validAffinity(code) ||
        !Number.isInteger(ages) || ages < 0 || ages >= 2 ** 30) invalid();
    if (ages) for (let j = 0; j < 6; j++) {
      const age = (ages >> (5*j)) & 31;
      if (age && (age > DYE_FLOW_TICKS || age > tick + 1 || !affinityAt(code,j))) invalid();
    }
    offsets[slot] = i + 1;
    previous = slot;
  }
  return { rows, offsets };
}

export function readAffinity(p, affinities, slot) {
  const i = affinities?.offsets[slot];
  if (i || p.dyeAffinity) {
    p.dyeAffinity = i ? affinities.rows[i] : 0;
    p.dyeFlowAges = i ? affinities.rows[i+1] : 0;
  }
}
