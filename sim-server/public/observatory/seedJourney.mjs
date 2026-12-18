// A receipt for one grain, then its seed, then the admitted child. Keep
// the five sampled locations distinct, even when two events coincide.
// [releaseTick, rx, ry, contactTick, cx, cy, sx, sy,
//  landingTick, lx, ly, attempts, sproutTick, gx, gy]
export const JOURNEY_RULES = 57;

export function seedJourney(pollen, seed, released, tick) {
  if (pollen.releaseX === undefined || pollen.releaseY === undefined) return;
  seed.journey = [released, pollen.releaseX, pollen.releaseY, tick, pollen.x, pollen.y, seed.x, seed.y];
}

export function validJourney(row, tick, length = 15) {
  if (!Array.isArray(row) || row.length !== length || !row.every(Number.isFinite)) return false;
  const time = (t) => Number.isSafeInteger(t) && t >= 0 && t <= tick;
  if (!time(row[0]) || !time(row[3]) || row[3] <= row[0]) return false;
  if (length === 8) return true;
  const attempts = row[11];
  if (!time(row[8]) || row[8] <= row[3] || !Number.isSafeInteger(attempts) || attempts < 0) return false;
  if (length === 12) return attempts <= tick - row[8] + 1;
  return time(row[12]) && row[12] >= row[8] && attempts > 0 && attempts <= row[12] - row[8] + 1;
}

// The grain can touch the outer edge of a receiving cell while the seed
// launches at its center. Never count that handoff gap as dispersal.
export function crossedRegion(row, regions) {
  if (!row || !regions) return false;
  const at = (i) => regions.regionAt(row[i], row[i + 1]).id;
  if (at(1) !== at(4)) return true;
  const landing = at(9);
  return at(6) !== landing || landing !== at(13);
}
