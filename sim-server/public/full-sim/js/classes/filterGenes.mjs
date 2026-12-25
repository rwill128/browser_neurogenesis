import { isSurfaceThorn } from './weaponGenes.mjs';
import { NodeType } from './constants.js';

export const FILTER_RULES = 152;
// Later worlds still use mucus and tip fouling, but only these older
// worlds grow a separate net between mouths, independent of the springs.
export const usesFilterWeb = rules => rules >= FILTER_RULES && rules < 214;
export const MIN_MUCUS = .25;

const fraction = v => Number.isFinite(v) && v >= 0 && v <= 1;
const count = v => Number.isSafeInteger(v) && v >= 0;
const amount = v => Number.isFinite(v) && v >= 0;

// The secretion recipe can travel in pollen. The bridge, its cargo and
// fouling stay with the particular tissue that experienced them.
export function validFilterWeb(body, tick) {
  const web = body.filterWeb;
  if (body.id < 0 || !(body.surfaceGenes?.mucus >= MIN_MUCUS)) return false;
  return validWebState(web, tick, i => body.massPoints[i]?.nodeType === NodeType.EATER && !body.massPoints[i].detached);
}

export function validWebState(web, tick, mouth) {
  if (!web || Object.getPrototypeOf(web) !== Object.prototype) return false;
  const { a, b, integrity, bow, rest, load, caught, tears, tornAt, meals, cost, spilled } = web;
  if (Object.keys(web).length !== 12 || !fraction(integrity) ||
      !(Number.isFinite(bow) && Math.abs(bow) <= 128) || !amount(rest) || rest > 128 ||
      !amount(load) || load > 240 || !count(caught) || !count(tears) ||
      !(tornAt === -1 || (count(tornAt) && (tick === undefined || tornAt <= tick))) ||
      !amount(meals) || !amount(cost) || !amount(spilled)) return false;
  if (a === -1 && b === -1) return rest === 0 && bow === 0 && load === 0 && integrity === 0;
  return rest > 0 && a !== b && count(a) && count(b) && mouth(a) && mouth(b);
}

export function validFouling(p, retired = false, rules) {
  return (p.nodeType === NodeType.PREDATOR || isSurfaceThorn(p,rules)) &&
    fraction(p.fouling) && (retired ? p.detached === true : !p.detached);
}

export const validMucus = genes => fraction(genes.mucus);
