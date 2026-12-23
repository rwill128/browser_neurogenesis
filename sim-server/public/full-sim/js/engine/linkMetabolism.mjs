import { feedingActivity } from '../classes/dyeChemistry.mjs';
import { incidentLight } from '../classes/organSenses.mjs';
import { harvestLight } from './deepPassage.mjs';
import { creditLocal, spendLocal } from './localEnergy.mjs';
import { linkRadius, linkUpkeep } from './linkTissue.mjs';

// Costs and gains returned here are both in energy per step. As with
// ordinary cells the caller settles creatureEnergy exactly once.
export function maintainLinks(body, fluid, config, dt, dye, dyeScale, trial) {
  let cost = 0, gain = 0;
  const sky = fluid?.canopy?.solar;
  for (const edge of body.springs) {
    const { p1, p2, girth, barb, photo } = edge;
    if (girth === undefined || edge.detached || p1.detached || p2.detached) continue;
    // Amber resistance is paid per length of active mouth tissue.
    const upkeep = linkUpkeep(edge,dt,body.chemistry?.Amber);
    cost += upkeep;
    spendLocal(body,p1,.5*upkeep);
    spendLocal(body,p2,.5*upkeep);
    if (barb > 0 && edge.venom > 0) {
      const stock = (edge.venomStock ?? 0) * Math.max(0,1-.025*dt);
      const supply = .5 * (feedingActivity(p1)+feedingActivity(p2));
      const refill = Math.min(Math.max(0,edge.venom-stock), .25*dt*edge.venom*supply);
      const price = 2 * linkRadius(edge)**2;
      const share = .5 * Math.min(refill*price, Math.max(0,body.creatureEnergy-cost));
      const paid = spendLocal(body,p1,share) + spendLocal(body,p2,share);
      edge.venomStock = Math.min(edge.venom,stock+(price>0 ? paid/price : 0));
      cost += paid;
    }
    if (!(photo > 0 && sky && body.lightField && fluid.IX)) continue;
    // New links have no claim until the next canopy snapshot.
    const capture = sky.collect(edge);
    if (!(capture > 0)) continue;
    const x = .5*(p1.pos.x+p2.pos.x), y = .5*(p1.pos.y+p2.pos.y);
    const slot = fluid.IX(Math.floor(x/fluid.scaleX), Math.floor(y/fluid.scaleY));
    const usable = harvestLight(config.EVOLUTION_RULES, fluid.depthField?.[slot], body.lightField[slot] ?? 0);
    const light = incidentLight(fluid, usable, x, y, edge) * config.globalLightMultiplier;
    dyeScale ??= body._resolveDyeEffectScale(dye, {
      affinityKey: 'PHOTOSYNTHETIC', weight: Math.max(0, Number(config.DYE_PHOTOSYNTHESIS_EFFECT_WEIGHT) || .55)
    });
    const unit = .5 * light * config.PHOTOSYNTHESIS_EFFICIENCY * capture * dt * dyeScale;
    const a = unit*feedingActivity(p1), b = unit*feedingActivity(p2);
    creditLocal(body,p1,a);
    creditLocal(body,p2,b);
    gain += a+b;
    trial?.light?.(body,p1,a);
    trial?.light?.(body,p2,b);
    body.spatialGrid?.observeStripLight?.(body, edge, a+b);
  }
  return { gain, cost };
}
