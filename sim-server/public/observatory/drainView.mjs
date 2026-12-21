import { CIRCULATION_RULES } from '../full-sim/js/engine/circulation.mjs';
import { inspectCirculation } from './circulationView.mjs';

// The flow already covers the last 60 ticks. A later block, a lost fang
// or an answering bite cannot erase a withdrawal from the same animal.
function payers(rows) {
  const ids = new Set();
  for (const row of rows) {
    if (row?.gain > 0 && Number.isFinite(row.gain) && Number.isSafeInteger(row.b) &&
        row.b >= 0 && row.a !== row.b) ids.add(row.b);
  }
  return ids;
}

// Normalize a copy in current cell order. The whole body can be feeding,
// growing or sharing reserves while one of its cells is being drained.
export function measureDrains(rows, living, rules) {
  if (!(rules >= CIRCULATION_RULES)) return;
  const drains = [];
  for (const id of payers(rows)) {
    const body = living.get(id);
    if (!body || body.cellCount !== undefined || !Array.isArray(body.massPoints) || body.massPoints.length < 2) continue;
    const levels = inspectCirculation(body, rules);
    if (!levels) continue;
    const max = Math.max(...levels);
    if (!(max > 0 && Math.min(...levels) / max < .99)) continue;
    for (let i = 0; i < levels.length; i++) levels[i] /= max;
    drains.push({ id, levels });
  }
  if (drains.length) return drains.sort((a,b) => a.id - b.id);
}

// First check the optional recording data, then match the decoded mesh
// length without forcing a RecordedBody to construct its points or links.
export function validDrains(flow, rules, living) {
  if (!flow) return false;
  if (!Object.hasOwn(flow, 'drains')) return true;
  const { drains, rows } = flow;
  if (!(rules >= CIRCULATION_RULES && Array.isArray(rows) && Array.isArray(drains) &&
      drains.length && drains.length <= rows.length)) return false;
  const ids = payers(rows);
  let previous = -1;
  for (const drain of drains) {
    if (!drain || !ids.has(drain.id) || drain.id <= previous) return false;
    const { id, levels } = drain;
    if (!Array.isArray(levels) || levels.length < 2) return false;
    if (living) {
      const body = living.get(id);
      if (!body || levels.length !== (body.cellCount ?? body.massPoints?.length)) return false;
    }
    let full = false, uneven = false;
    for (const level of levels) {
      if (!Number.isFinite(level) || level < 0 || level > 1) return false;
      if (level === 1) full = true;
      if (level < .99) uneven = true;
    }
    if (!full || !uneven) return false;
    previous = id;
  }
  return true;
}
