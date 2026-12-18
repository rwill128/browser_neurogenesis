import { crossed } from './meshClearance.mjs';

// Center at the beginning of the step, before water or a constraint
// edits the implicit velocity. Growth can append a cell during integration.
// The common case still has its original index. A death may have
// shifted every surviving limb. Never give a bud a shed cell's trajectory.
export function slot(b, p, i = -1) {
  const grid = b.grid,
    k = b.start + i;
  if (i >= 0 && k < b.end && grid[k].pointRef === p) return grid[k];
  for (let h = b.start; h < b.end; h++) if (grid[h].pointRef === p) return grid[h];
  return null;
}

// A link that already threaded this body must be allowed to slip out.
// Only run the historical test for a candidate that would otherwise
// receive a final side correction. Fresh tissue has no incoming path.
export function alreadyCrossed(a, b, q, r, shiftX = 0, shiftY = 0) {
  const u = slot(b, q),
    v = slot(b, r);
  if (!u || !v) return false;
  for (const { p1, p2 } of a.body.springs) {
    const x = slot(a, p1),
      y = slot(a, p2);
    if (x && y && crossed(u.x0 + shiftX, u.y0 + shiftY, v.x0 + shiftX, v.y0 + shiftY, x.x0, x.y0, y.x0, y.y0)) return true;
  }
  return false;
}
