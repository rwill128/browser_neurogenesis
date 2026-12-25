import { validPointProof } from './materialIdentity.mjs';

// One inherited center-to-center reach for each GROW instruction, in
// plan units. Values below the growth minimum stay heritable and silent.
export const CLOSING_REACH_RULES = 161;
const MAX = 9;
export const closingReach = x => Number.isFinite(x) ? Math.max(0, Math.min(MAX, x)) : 0;
export const newClosingReach = draw => MAX * draw();

// The reach allele stays in the plan. A finished spring and its receipt
// store the actual length built in the world.
export const validClosingLength = (length, reach, scale = 1) =>
  Number.isFinite(length) && length >= 4 * scale && length <= reach * scale;

export function seedClosingReach(population, draw) {
  for (const body of population)
    for (const op of body.growthGenome.growthProgram)
      if (op.op === 'GROW' && op.site) op.site.closingReach = newClosingReach(draw);
}

export function varyClosingReach(site, chance, amount, draw) {
  if (!(chance > 0 && amount > 0) || draw() >= chance) return false;
  const prior = site.closingReach;
  const next = prior === undefined ? newClosingReach(draw)
    : closingReach(prior + (2 * draw() - 1) * amount * MAX);
  if (next === prior) return false;
  site.closingReach = next;
  return true;
}

// Only the outermost site produced this cell. An ancestor, the program's
// current cursor, or the source of a duplicated site may have other alleles.
// Compaction preserves this prefix, including the slot and mirror flag.
const tip = /^dev\/(site-\d+-\d+)\/(\d+)\/(\d+)\/[01]\/tip\/(?:-?1|0)\//;

// The two source addresses contain slashes of their own. Follow their
// recorded lengths instead of searching either path for another site.
function completeRecord(point, offset) {
  const record = point.materialProof?.split('|', 1)[0] ?? point.policyOrigin;
  for (let i = 0; i < 2; i++) {
    if (i && record[offset++] !== '/') return false;
    const end = record.indexOf('_', offset);
    if (end < 0 || !/^\d+$/.test(record.slice(offset, end))) return false;
    offset = end + 1 + Number(record.slice(offset, end));
    if (!/^(?:locus|dev)\/.+\.\d+$/.test(record.slice(end + 1, offset))) return false;
  }
  return offset === record.length;
}

export function closingSiteForTip(body, point) {
  if (point?.detached || typeof point?.policyOrigin !== 'string' || !body?.massPoints?.includes(point)) return;
  const match = tip.exec(point.policyOrigin);
  if (!match || !validPointProof(point) || !completeRecord(point, match[0].length)) return;
  const [, id, visit, slot] = match;
  const uses = body.growthProgramState?.siteUses?.get?.(id);
  if (!Number.isSafeInteger(uses) || !(+visit < uses) || !Number.isSafeInteger(+slot)) return;
  let site;
  for (const op of body.growthGenome?.growthProgram ?? []) {
    if (op.op !== 'GROW' || op.site?.id !== id) continue;
    if (site) return;
    site = op.site;
  }
  return site;
}

export function closingReachForTip(body, point) {
  const value = closingSiteForTip(body, point)?.closingReach;
  return value === closingReach(value) ? value : 0;
}
