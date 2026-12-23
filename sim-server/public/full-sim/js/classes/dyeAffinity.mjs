import { mulberry32 } from '../engine/random.mjs';
import { rowOf } from '../engine/organPattern.mjs';

export const AFFINITY_RULES = 184;
export const AFFINITY_COLORS = ['Red', 'Amber', 'Green', 'Cyan', 'Blue', 'Violet'];

// Six sign-magnitude bytes in one exact integer. Neutral is zero, and
// only the selected hue changes on mutation. Arithmetic shifts keep the
// upper two bands even on JS engines with 32-bit bitwise operations.
const place = [1, 256, 65536, 2 ** 24, 2 ** 32, 2 ** 40];
export function affinityAt(code, band) {
  const byte = (code / place[band]) & 255;
  return (byte > 127 ? 128 - byte : byte) / 127;
}

export function setAffinity(code, band, amount) {
  const step = place[band];
  const old = (code / step) & 255;
  const magnitude = Math.round(127 * Math.min(1, Math.abs(amount)));
  const next = amount < 0 && magnitude ? magnitude + 128 : magnitude;
  return code + (next - old) * step;
}

export function validAffinity(code) {
  if (!Number.isSafeInteger(code) || code < 0 || code >= 2 ** 48) return false;
  // No alternate representation of zero.
  for (let i = 0; i < 6; i++) if (((code / place[i]) & 255) === 128) return false;
  return true;
}

function initial(draw) {
  if (draw() >= .15) return 0;
  const band = Math.floor(draw() * 6);
  const value = (draw() < .5 ? -1 : 1) * (.25 + .75 * draw());
  return setAffinity(0,band,value);
}

// Corresponding organs across a symmetric frame start with the same
// response. Preserve every transferred allele, including explicit zero.
export function seedAffinities(body, seed) {
  let draw;
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = p.organRepeat && rowOf(p);
    if (p.dyeAffinity === undefined) {
      draw ??= mulberry32(seed ^ 0x44414646 ^ Math.imul(body.id, 0x6d2b79f5));
      p.dyeAffinity = row ? (rows[row] ??= initial(draw)) : initial(draw);
    } else if (row) rows[row] ??= p.dyeAffinity;
  }
}

// Mutate the response independently from organ identity. A local exception
// can keep the same kind of organ as its peers while expressing different
// chemistry. A pollen tract can likewise change just part of a row.
export function mutateAffinities(body, rate, draw) {
  const plan = body.blueprintPoints;
  if (!(rate > 0) || !plan?.length) return;
  const done = new Set();
  for (let i = 0; i < plan.length; i++) {
    if (done.has(i)) continue;
    const p = plan[i], code = p.dyeAffinity;
    const copies = [i];
    if (p.organRepeat) {
      for (let j = i+1; j < plan.length; j++) {
        const q = plan[j];
        if (q.organRepeat && rowOf(q) === rowOf(p) && q.dyeAffinity === code) {
          copies.push(j);
          done.add(j);
        }
      }
    }
    if (draw() >= rate * .45) continue;
    // Active bands are more likely to be tuned or lost than a uniformly
    // sampled band. A second band can always appear independently.
    let band = Math.floor(6 * draw());
    if (code && draw() < .6) {
      const active = [];
      for (let j = 0; j < 6; j++) if (affinityAt(code,j)) active.push(j);
      band = active[Math.floor(draw()*active.length)];
    }
    const old = affinityAt(code,band);
    const value = old ? (draw() < .28 ? 0 : old + .6*(draw()-.5))
      : (draw() < .5 ? -1 : 1) * (.08 + .7 * draw());
    const next = setAffinity(code,band,value);
    const sites = copies.length > 1 && draw() < .25 ? [copies[Math.floor(draw()*copies.length)]] : copies;
    for (const j of sites) plan[j].dyeAffinity = body.massPoints[j].dyeAffinity = next;
  }
}

// Maintenance per simulated second. More selective surfaces can be
// economical because a neutral band is free and investment is quadratic.
// The same sign-magnitude byte has the same cost in every band. Keep the
// six additions in band order so a restored body pays exactly the same bill.
const squared = Float64Array.from({length:256}, (_, byte) => affinityAt(byte, 0) ** 2);
export function affinityUpkeep(code) {
  if (!code) return 0;
  const lo = code >>> 0, hi = (code / 2 ** 32) >>> 0;
  return .12 * (squared[lo & 255] + squared[(lo >>> 8) & 255] +
    squared[(lo >>> 16) & 255] + squared[lo >>> 24] +
    squared[hi & 255] + squared[(hi >>> 8) & 255]);
}
