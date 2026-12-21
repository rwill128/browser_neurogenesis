import { ARC_RULES, RING_RULES, SECTORS, arcMean, breached, validFootprint } from '../full-sim/js/classes/shellRing.mjs';

// Measure the material present now, including repair since the last hit.
// The 32 map averages cannot resolve a narrow cut across a bin boundary.
export function displayedPatchMean(ring) {
  return ring?.arcs ? arcMean(ring.arcs, ring.start, ring.count) : ring?.patchMean;
}

// RGBA32F film.g. Legacy rows retain the normalized flash. Each flash
// byte otherwise owns two units, with the first unit holding the mean.
// One float32 step at 512 keeps even a trace of new coating above zero.
export function packShellFlash(flash, ring) {
  const byte = Math.round(255 * flash);
  const mean = displayedPatchMean(ring);
  if (mean === undefined) return byte / 255;
  return 2 * (1 + byte) + (mean > 0 ? Math.max(1 / 16384, mean) : 0);
}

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
  // The finder asks about any gap. The renderer needs the current mean
  // on the last worn patch, which may be elsewhere on this same cell.
  const row = [slot, angle, start, count, samples];
  if (ring.arcs) row.push(breached({ ring }), displayedPatchMean(ring));
  return row;
}

export function validRingRows({ rings, meta, counts }) {
  if (rings === undefined) return true;
  if (!(meta.rules >= RING_RULES && counts.surface === counts.points && Array.isArray(rings) &&
      rings.length && rings.length <= counts.points)) return false;
  const continuous = meta.rules >= ARC_RULES;
  let last = -1;
  for (const row of rings) {
    if (!Array.isArray(row)) return false;
    if (continuous) {
      // Older recordings carry only the boolean for a cell-wide breach.
      if ((row.length !== 6 && row.length !== 7) || typeof row[5] !== 'boolean') return false;
      if (row.length === 7 && (!Number.isFinite(row[6]) || row[6] < 0 || row[6] > 1 ||
          (row[6] === 0 && !row[5]))) return false;
    } else if (row.length !== 5) return false;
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
  for (const [slot, angle, start, count, samples, gap, patchMean] of packet.rings) {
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
    rings.set(slot, { angle, start, count, thickness, ...(gap !== undefined && { breached: gap }),
      ...(patchMean !== undefined && { patchMean }) });
  }
  return rings;
}
