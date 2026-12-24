import { SHAFT_FORK_RULES, forkStats } from '../full-sim/js/engine/shaftForks.mjs';
import { MAX_BODY_CELLS } from '../full-sim/js/engine/bodyCapacity.mjs';

export const forkChoices = [
  ['shaftFork', 'Forked shaft'],
  ['repeatedFork', 'Repeated forks'],
  ['nestedFork', 'Nested forks'],
];
export const forkKeys = new Set(forkChoices.map(([key]) => key));

// Two adjacent forks may have arisen independently. Count only intact
// copies that still share a developmental instruction.
export function inspectForks(body) {
  if (!body.blueprintPoints?.some(p => p.fork?.role === 0)) return;
  const stats = forkStats(body, true);
  if (!stats.forks) return;
  const groups = new Map();
  let copies = 0;
  for (const { index, living } of stats.junctions) {
    if (living < 0) continue;
    const id = body.blueprintPoints[index].fork.group;
    const n = 1 + (groups.get(id) ?? 0);
    groups.set(id, n);
    copies = Math.max(copies, n);
  }
  return { ...stats, copies };
}

function counts(body) {
  return body.blueprintPoints ? inspectForks(body) : body.shaftForks;
}

export function forkRank(body, key) {
  const stats = counts(body);
  if (!stats?.live || (key === 'nestedFork' && stats.liveDepth < 2)) return 0;
  if (key === 'repeatedFork') return stats.copies >= 2 ? stats.copies : 0;
  return stats.liveDepth * (MAX_BODY_CELLS + 1) + stats.live;
}

export function forkLabel(body) {
  const stats = counts(body);
  if (!stats?.live) return '';
  const count = stats.live === 1 ? '1 intact fork' : stats.live + ' intact forks';
  return count + (stats.copies > 1 ? ' · ' + stats.copies + ' matching' : '') +
    (stats.liveDepth > 1 ? ' · ' + stats.liveDepth + ' levels' : '');
}

// A recording stores only surviving counts in the finder. Opening an
// inspector fetches the exact material indices for the two drawings.
export function recordForks(rows, slot, body) {
  const stats = inspectForks(body);
  if (stats?.live) rows.push(slot, stats.live, stats.liveDepth, stats.copies);
}

export function readForks(rows, i, cellCount) {
  const live = rows[i + 1], liveDepth = rows[i + 2], copies = rows[i + 3];
  if (!Number.isInteger(live) || live < 1 || live > cellCount ||
      !Number.isInteger(liveDepth) || liveDepth < 1 || liveDepth > live ||
      !Number.isInteger(copies) || copies < 1 || copies > live)
    throw Error('Invalid shaft fork counts.');
  return { live, liveDepth, copies };
}

// A cell can outlive a lost side branch, and the same live index can
// later point to an entirely different organ.
function markers(stats, planSize, liveSize) {
  const { junctions, forks, depth, live, liveDepth, copies } = stats;
  if (!Array.isArray(junctions) || !forks || junctions.length !== forks || forks > planSize ||
      !Number.isInteger(depth) || depth < 1 || depth > forks || liveDepth > depth ||
      !Number.isInteger(liveDepth) || liveDepth < 0 || liveDepth > live || (!liveDepth && live) ||
      !Number.isInteger(copies) || copies < 0 || copies > live || (!copies && live)) return;
  const planned = new Set(), present = new Set();
  for (const row of junctions) {
    if (!row || !Number.isInteger(row.index) || row.index < 0 || row.index >= planSize ||
        !Number.isInteger(row.depth) || row.depth < 1 || row.depth > depth ||
        !Number.isInteger(row.living) || row.living < -1 || row.living >= liveSize) return;
    planned.add(row.index);
    if (row.living !== -1) present.add(row.living);
  }
  if (planned.size === forks && present.size === live) return { planned, present };
}

export function checkForkDetail(view, body, data) {
  const stats = data?.shaftForks;
  const found = body?.shaftForks;
  if (stats === undefined && !found) return;
  if (!(view.rules >= SHAFT_FORK_RULES) || !stats ||
      !markers(stats, data.points?.length, body.cellCount ?? body.massPoints.length) ||
      (view.hasShaftForks && (stats.live !== (found?.live ?? 0) ||
        stats.liveDepth !== (found?.liveDepth ?? 0) || stats.copies !== (found?.copies ?? 0))))
    throw Error('Invalid shaft fork detail.');
}

export function forkDiagram(stats, planSize, liveSize, alive) {
  const sites = stats && markers(stats, planSize, liveSize);
  if (!sites) return;
  const { live, forks, copies, liveDepth } = stats;
  const subject = forks === 1 ? 'fork' : 'forks';
  const label = alive ? 'intact' : 'intact when last seen';
  const repeated = copies > 1 ? ' · ' + copies + ' from one mutation' : '';
  const levels = liveDepth > 1 ? ' · ' + liveDepth + ' levels' : '';
  const color = '#93f5da';
  return {
    note: `<small class="plan-change"><span style="color:${color}">Mint rings</span> · ${live} of ${forks} ${subject} ${label}${repeated}${levels}</small>`,
    mark(i, living, radius, span) {
      if (!(living ? sites.present : sites.planned).has(i)) return '';
      return `<circle r="${Math.max(1.6 * radius, .041 * span)}" fill="none" stroke="${color}" stroke-width="${.015 * span}"><title>Fork in a shaft</title></circle>`;
    }
  };
}
