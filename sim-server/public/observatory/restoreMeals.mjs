import { CLOSING_REACH_RULES } from '../full-sim/js/engine/closingReach.mjs';
import { linkPrice } from '../full-sim/js/engine/tipSupport.mjs';
import { SECOND, seconds, validMeals } from './firstMeals.mjs';

// Older saves sometimes recorded the pre-purchase reserve in first meals
// and the settled balance on the path. A retained closing spring has its
// original length but the body may have grown or shed tissue since then.
// Require the exact debit for a possible size, once per distinct spring.
function paidLink(links, before, after, age, config) {
  for (const edge of links) {
    if (edge.p2.ageTicks < age) continue;
    for (let count = 3; count <= config.GROWTH_SIZE_COST_REFERENCE; count++) {
      const price = linkPrice({massPoints:{length:count}}, edge.restLength, config);
      if (before - price === after) {
        links.delete(edge);
        return price;
      }
    }
  }
}

export function restoreMeals(body, rules, tick, config) {
  const {firstMeals:log, path} = body.observation;
  const valid = (record, trail) => validMeals(record, rules, tick, body.absoluteAgeTicks,
    body.parentBodyId, body.pollenParentId, false, trail, body.filterWeb?.meals > 0);
  if (valid(log, path)) return true;
  if (!(rules >= CLOSING_REACH_RULES && rules <= 165 && body.totalGrowthEnergySpent > 0) ||
      !path?.energy || !valid(log)) return false;

  const links = new Set(body.springs.filter(s => s.closingSite));
  if (!links.size) return false;
  const totals = log.own.totals.slice();
  let spent = 0;
  for (let n = 1; n <= seconds(log.own); n++) {
    const age = n * SECOND;
    if (age % path.stride) continue;
    const i = n * 6 - 2, after = path.energy[10 * (age / path.stride)];
    if (totals[i] === after) continue;
    const price = paidLink(links, totals[i], after, body.absoluteAgeTicks - age, config);
    if (!price || (spent += price) > body.totalGrowthEnergySpent) return false;
    totals[i] = after;
  }
  if (!spent || !valid({...log, own:{...log.own, totals}}, path)) return false;
  log.own.totals = totals;
  return true;
}
