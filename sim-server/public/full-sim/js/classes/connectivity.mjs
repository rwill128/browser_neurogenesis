import { takeTissue } from './tissue.mjs';

// Growth attaches to an existing point. Only a missing organ or a severed
// connection can split a viable mesh. Traverse only on an actual removal.
export function disconnectedParts(body, removed, cut) {
  const live = body.massPoints.length - removed.size;
  if (live < 2) return;

  // Union by size. The keys retain the original point order even after merging.
  const groups = new Map();
  for (const p of body.massPoints) if (!removed.has(p)) groups.set(p, [p]);
  for (const spring of body.springs) {
    if (spring === cut) continue;
    let a = groups.get(spring.p1), b = groups.get(spring.p2);
    if (!a || !b || a === b) continue;
    if (a.length < b.length) [a, b] = [b, a];
    for (const p of b) {
      a.push(p);
      groups.set(p, a);
    }
    if (a.length === live) return;
  }

  // Equal capacity per cell. Keep the largest store, breaking ties by first
  // surviving point, independently of organ role, spring order or controller.
  let keep = null;
  for (const group of groups.values()) if (!keep || group.length > keep.length) keep = group;
  return { groups, keep, live };
}

export function shedDisconnected(body, removed, capacityPerCell, scatter, paidTissue = false) {
  const parts = disconnectedParts(body, removed);
  if (!parts) return;
  const { groups, keep, live } = parts;

  // Distribute the post-senescence store evenly. Over-capacity energy dissipates.
  // No detached tissue can pay out more than its share, even in rich water.
  const before = body.creatureEnergy;
  const available = Math.min(before, live * capacityPerCell);
  const retained = available * (keep.length / live);
  const share = (available - retained) / (live - keep.length);
  body.creatureEnergy = retained;
  body.energyLostToShedding = (body.energyLostToShedding || 0) + (before - retained);
  for (const [point, group] of groups) {
    if (group === keep) continue;
    removed.add(point);
    const food = share + (paidTissue ? takeTissue(point) : 0);
    if (food > 0) scatter?.(point, food);
  }
  // The inspector can explain a tie from the very same grouping. No
  // second traversal or retained state in the live simulation.
  return groups;
}
