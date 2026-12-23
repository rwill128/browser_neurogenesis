import { layerWork } from '../classes/livingSurface.mjs';
import { contactPatch, wearPatch } from '../classes/shellRing.mjs';
import { surfaceOpenness } from '../classes/claspGenes.mjs';
import { availableLocal, spendLocal } from './localEnergy.mjs';
import { woundJoint } from './fracture.mjs';
import { linkRadius, LINK_RULES } from './linkTissue.mjs';

// A serration spends part of the normal work already dissipated by the
// impact solver. A motionless contact, a position correction, or another
// projection pass cannot generate cutting work. End cells cover the caps.
export function strikeBarbs(queue, grid, config, onWound) {
  if (config.EVOLUTION_RULES >= LINK_RULES) for (const hit of queue) {
    const { body, edge, victim, target, t, nx, ny, work } = hit;
    const { p1, p2 } = edge;
    if (edge.detached || target.detached || p1.detached || p2.detached ||
        !(work > 0 && edge.barb > 0) || grid.omitBarb?.(body, edge, victim, target)) continue;
    const dx = p2.pos.x - p1.pos.x, dy = p2.pos.y - p1.pos.y;
    const length = Math.sqrt(dx*dx + dy*dy);
    if (t*length <= p1.radius || (1-t)*length <= p2.radius) continue;
    const radius = linkRadius(edge);
    const width = Math.max(.04, radius * (.60 - .40 * edge.barb));
    const cutting = work * edge.barb * (1 - (edge.fray ?? 0));
    if (!(cutting > 0)) continue;
    const load = { nx, ny, width, work: cutting };
    const patch = contactPatch(target, load, config.EVOLUTION_RULES);
    const price = layerWork(width, victim.surfaceGenes?.hardness ?? 0);
    const blocked = Math.min(cutting, price * patch.before);
    if (blocked > 0) wearPatch(target, patch, Math.max(0,patch.before - blocked/price), grid.surfaceTick);
    load.cutWork = cutting - blocked;
    let lost = 0, dose = 0;
    if (load.cutWork > 0) {
      const open = -Math.expm1(-load.cutWork / (.00025 * width)) * surfaceOpenness(target);
      // A short barb can open tissue, but has no gut or feeding receipt.
      const stock = Math.min(availableLocal(victim,target), victim.creatureEnergy);
      lost = spendLocal(victim, target, stock * .35 * open);
      victim.creatureEnergy -= lost;
      if (lost > 0) onWound?.(body, t < .5 ? p1 : p2, victim, target, load, lost);
      woundJoint(victim, target, load, grid);
      if (edge.venomStock > 0 && open > 0) {
        const area = radius * radius;
        const released = edge.venomStock * open;
        edge.venomStock = Math.max(0, edge.venomStock - released);
        const before = target.venomLoad ?? 0;
        if (!grid.omitVenom?.(body,victim,edge,target)) {
          target.venomLoad = Math.min(1,before + released * area / (target.radius * target.radius));
          dose = target.venomLoad - before;
        }
      }
    }
    edge.stingAt = t;
    edge.stingTick = grid.surfaceTick;
    grid.observeBarb?.(body,edge,victim,target,load,lost,dose,blocked);
  }
  queue.length = 0;
}
