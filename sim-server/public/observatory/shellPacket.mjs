import { ARC_RULES, RING_RULES, SECTORS, breached, validFootprint } from '../full-sim/js/classes/shellRing.mjs';

// Most cells have no directional wear. Only those with a ring need an
// absolute point slot in the frame description. Hex keeps the 32 sector
// samples in one JSON string. As on the mean plane, zero alone means bare.
export function packRing(slot, ring) {
  const { angle, start, count, thickness } = ring;
  let samples = '';
  for (const v of thickness) {
    const byte = v > 0 ? Math.max(1, Math.round(v * 255)) : 0;
    samples += byte.toString(16).padStart(2, '0');
  }
  // An opening can be narrower than one map sample. Preserve that fact
  // for the finder without putting the full interval list on every cell.
  const row = [slot, angle, start, count, samples];
  if (ring.arcs) row.push(breached({ ring }));
  return row;
}

export function validRingRows({ rings, meta, counts }) {
  if (rings === undefined) return true;
  if (!(meta.rules >= RING_RULES && counts.surface === counts.points && Array.isArray(rings) &&
      rings.length && rings.length <= counts.points)) return false;
  const continuous = meta.rules >= ARC_RULES;
  let last = -1;
  for (const row of rings) {
    if (!Array.isArray(row) || row.length !== (continuous ? 6 : 5) ||
        (continuous && typeof row[5] !== 'boolean')) return false;
    const [slot, angle, start, count, samples] = row;
    if (!Number.isSafeInteger(slot) || slot <= last || slot >= counts.points ||
        !Number.isFinite(angle) || Math.abs(angle) > Math.PI ||
        !validFootprint(start, count, meta.rules) ||
        typeof samples !== 'string' || samples.length !== 2 * SECTORS || /[^a-f0-9]/.test(samples)) return false;
    last = slot;
  }
  return true;
}

export function readRings(packet, surface) {
  if (packet.rings === undefined) return;
  if (!surface || !validRingRows(packet)) throw new Error('Invalid shell sectors.');
  const rings = new Map();
  for (const [slot, angle, start, count, samples, gap] of packet.rings) {
    const thickness = [];
    let sum = 0;
    for (let i = 0; i < samples.length; i += 2) {
      const byte = parseInt(samples.slice(i, i + 2), 16);
      sum += byte;
      thickness.push(byte / 255);
    }
    // Each sample and the mean round independently. The thin-film floor
    // can add almost a byte to a sample; rounding the mean costs another half.
    const mean = surface[slot * 2];
    if (!mean || !sum || Math.abs(mean - sum / SECTORS) > 1.5 || (gap === false && thickness.includes(0)))
      throw new Error('Inconsistent shell sectors.');
    rings.set(slot, { angle, start, count, thickness, ...(gap !== undefined && { breached: gap }) });
  }
  return rings;
}
