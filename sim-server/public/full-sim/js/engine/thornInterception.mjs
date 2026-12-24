// A mobile fang can run into the exposed part of a fixed spine. Both
// projections use the same pose as cell and link contacts. A crossed
// weapon is a hard surface with a lever arm, never a source of food.
import { exposed } from '../classes/livingSurface.mjs';

export const INTERCEPTION_RULES = 202;

// Sweep the circular fang head along its axis against the round-ended
// thorn. The inner cap lies entirely inside the thorn's own cell, which
// already competed for first contact. s runs along the thorn, t along
// the fang. x,y are the projecting cell's center in fang coordinates.
export function intercept(tooth, guard, point, x, y) {
  const {ux,uy} = tooth, gx = guard.ux, gy = guard.uy;
  const tip = tooth.tip + guard.tip;
  const end = Math.min(guard.length,guard.first);
  if (!(end > point.radius - guard.tip)) return;
  const limit = Math.min(tooth.length,tooth.first);
  const reach = limit + end + tip;
  if (limit < 0 || x*x+y*y > reach*reach) return;

  // The near side of the strip is at signed distance +/- tip. A
  // parallel approach can still hit the rounded end below.
  const slope = uy*gx-ux*gy;
  if (slope) {
    const t = (y*gx-x*gy-Math.sign(slope)*tip)/slope;
    if (t >= 0 && t <= limit) {
      const s = (t*ux-x)*gx+(t*uy-y)*gy;
      if (s >= point.radius-guard.tip && s <= end)
        return { t, s, x:x+s*gx, y:y+s*gy };
    }
  }
  const dx=x+end*gx, dy=y+end*gy, side=dx*uy-dy*ux;
  if (Math.abs(side)>tip) return;
  const t=dx*ux+dy*uy-Math.sqrt(Math.max(0,tip*tip-side*side));
  if (t >= 0 && t <= limit && (t*ux-dx)*gx+(t*uy-dy)*gy >= 0)
    return {t, s:end, x:dx, y:dy};
}

export function considerThorns(tooth, body, fang, neighbors, guards, reefs, grid) {
  for (let n=0; n<neighbors.length; n+=3) {
    const row = guards[neighbors[n]];
    if (!row) continue;
    const x = fang.pos.x-neighbors[n+1], y = fang.pos.y-neighbors[n+2];
    for (const candidate of row) {
      if (!candidate) continue;
      const {guard,point,defender,index} = candidate;
      const hit = intercept(tooth,guard,point,point.pos.x-x,point.pos.y-y);
      if (!hit) continue;
      const old = tooth.item;
      // Exact ties stay on the original tissue. Two coincident guards
      // use stable IDs rather than population or sweep order.
      if (hit.t === tooth.first && (!old?.guard || old.bodyRef.id < defender.id ||
          (old.bodyRef.id === defender.id && old.originalIndex <= index))) continue;
      // Check the guarding side only as far as the meeting point. The
      // normal fang pass checks the other side against the same reef.
      if (reefs && !exposed({...guard,first:hit.s},defender,point,reefs,false)) continue;
      if (grid.omitInterception?.(body,fang,defender,point,tooth)) continue;
      tooth.first=hit.t;
      tooth.x=hit.x;
      tooth.y=hit.y;
      tooth.radius=guard.tip;
      tooth.d2=hit.x*hit.x+hit.y*hit.y;
      tooth.item={ bodyRef:defender, pointRef:point, originalIndex:index, guard, station:hit.s };
    }
  }
}
