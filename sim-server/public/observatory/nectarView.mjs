import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { lastCellMeal, uptakeSignal } from '../full-sim/js/classes/uptake.mjs';
import { nectarCapacity, NECTAR_RULES } from '../full-sim/js/engine/nectar.mjs';
import { POINT } from './displayGeometry.mjs';

// Positive values are the occupied fraction of this leaf's sticky layer.
// A negative value belongs to an actual mouth taking up nectar on this
// tick, never an inferred meal from a neighbor or a prior receipt.
export function nectarMark(body, p, tick) {
  if (p.nectar > 0 && p.nodeType === N.PHOTOSYNTHETIC) {
    const capacity = nectarCapacity(body,p);
    if (capacity > 0) return Math.max(1, Math.round(255 * p.nectar / capacity));
  } else if (body.nectarEaten > 0 && p.nodeType === N.EATER && p.fedLastTick) {
    const meal = lastCellMeal(p);
    if (meal?.tick === tick && meal.nectar > 0) return -Math.max(1, Math.round(255 * uptakeSignal(meal.nectar)));
  }
  return 0;
}

export function nectarFor(world, b) {
  if (!(world.rules >= NECTAR_RULES)) return;
  if (world.buffers) return b.nectarMarks;
  let marks;
  for (let i = 0; i < b.massPoints.length; i++) {
    const mark = nectarMark(b, b.massPoints[i], world.tick);
    if (mark) (marks ??= [])[i] = mark;
  }
  return marks;
}

// One sparse row per body. Keep lifetime energy at full precision even
// after the last feeding organ has been shed. Read the flags in place to
// avoid expanding a recorded mesh or mutating its borrowed geometry.
export function readNectar(row, b, points, offset, count) {
  if (!Array.isArray(row) || row.length < 2 || row.length > 2 + 2*count || row.length % 2)
    throw Error('Invalid nectar row.');
  const eaten = row[1];
  if (!(Number.isFinite(eaten) && eaten >= 0 && eaten <= b.energyGainedFromEating) ||
      (!eaten && row.length === 2)) throw Error('Invalid nectar intake.');
  if (eaten) b.nectarEaten = eaten;
  let previous = -1;
  for (let i = 2; i < row.length; i += 2) {
    const j = row[i], mark = row[i+1];
    if (!Number.isSafeInteger(j) || j <= previous || j >= count ||
        !Number.isInteger(mark) || !mark || Math.abs(mark) > 255) throw Error('Invalid nectar mark.');
    const k = offset + j*POINT, type = points[k+3] >> 2;
    if (mark > 0 ? type !== N.PHOTOSYNTHETIC : !eaten || type !== N.EATER || points[k+4] !== 1)
      throw Error('Invalid nectar tissue.');
    (b.nectarMarks ??= [])[j] = mark;
    previous = j;
  }
}
