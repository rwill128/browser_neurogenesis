import { RING_RULES, SECTORS } from '../full-sim/js/classes/shellRing.mjs';

// Most cells have no directional wear. Only those with a ring need an
// absolute point slot in the frame description. Hex keeps the 32 sector
// samples in one JSON string. As on the mean plane, zero alone means bare.
export function packRing(slot, { angle, start, count, thickness }) {
  let samples = '';
  for (const v of thickness) {
    const byte = v > 0 ? Math.max(1, Math.round(v * 255)) : 0;
    samples += byte.toString(16).padStart(2, '0');
  }
  return [slot, angle, start, count, samples];
}

export function validRingRows({ rings, meta, counts }) {
  if (rings === undefined) return true;
  if (!(meta.rules >= RING_RULES && counts.surface === counts.points && Array.isArray(rings) &&
      rings.length && rings.length <= counts.points)) return false;
  let last = -1;
  for (const row of rings) {
    if (!Array.isArray(row) || row.length !== 5) return false;
    const [slot, angle, start, count, samples] = row;
    if (!Number.isSafeInteger(slot) || slot <= last || slot >= counts.points ||
        !Number.isFinite(angle) || Math.abs(angle) > Math.PI ||
        !Number.isInteger(start) || start < 0 || start >= SECTORS ||
        !Number.isInteger(count) || count < 1 || count > SECTORS / 2 ||
        typeof samples !== 'string' || samples.length !== 2 * SECTORS || /[^a-f0-9]/.test(samples)) return false;
    last = slot;
  }
  return true;
}

export function readRings(packet, surface) {
  if (packet.rings === undefined) return;
  if (!surface || !validRingRows(packet)) throw new Error('Invalid shell sectors.');
  const rings = new Map();
  for (const [slot, angle, start, count, samples] of packet.rings) {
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
    if (!mean || !sum || Math.abs(mean - sum / SECTORS) > 1.5)
      throw new Error('Inconsistent shell sectors.');
    rings.set(slot, { angle, start, count, thickness });
  }
  return rings;
}
