import { tipTurn } from '../full-sim/js/engine/growthShape.mjs';
import { nodeNames } from './tissues.mjs';
import { strokeCell, strokeLabel } from './strokeView.mjs';

// A reflected arm has its own attachment geometry. Only the outermost,
// primary tip can be compared to the incoming rod's growth instruction.
const primary = /^dev\/(site-\d+-\d+)\/(\d+)\/(\d+)\/0\/tip\//;
function paid(body, point) {
  const depth = point.branchDepth;
  if (!Number.isInteger(depth) || depth < 1 || depth > 8) return;
  const match = primary.exec(point.policyOrigin);
  if (match && Number(match[2]) < body.growthProgramState?.siteUses?.get(match[1])) return match;
}

// Compare stored unit directions instead of live positions. An entire
// flailing branch can share one rest turn. Avoid trigonometry in the scan.
export function hasVariedTurns(body) {
  if (!(body.bends?.length >= 2 && body.growthProgramState?.siteUses?.size)) return false;
  const bud = body.maturation?.active?.point;
  let first;
  for (const joint of body.bends) {
    if (joint.b === bud || !joint.b.branchDepth) continue;
    if (first && Math.abs(first.sin - joint.sin) + Math.abs(first.cos - joint.cos) < 1e-7) continue;
    if (!paid(body, joint.b)) continue;
    if (first) return true;
    first = joint;
  }
  return false;
}

// Show an explanation only when the proposal reproduces this particular
// joint's measured rest turn. Older builds can still have known site labels.
export function inspectTurn(body, point, rest) {
  const match = paid(body, point);
  // A stroke can coincide with an ordinary tip angle by chance.
  if (!match || strokeCell(Number(match[3]), 0)) return;
  const genome = body.growthGenome;
  const bend = genome?.growthPlan?.bend;
  if (!Number.isFinite(bend)) return;
  const site = genome.growthProgram?.find((op) => op.op === 'GROW' && op.site?.id === match[1])?.site;
  if (!(site?.turnOffset || site?.turnDrift || site?.turnGradient)) return;
  const terms = {};
  const angle = tipTurn(bend, site, Number(match[2]), point.branchDepth, terms);
  if (Math.abs(angle - (rest * Math.PI) / 180) < 1e-7) return terms;
}

export function turnSource(row, sites) {
  if (!row.grown) return;
  for (const site of sites ?? []) {
    const cell = site.pattern?.find((entry) => entry[3] === row.right &&
      (entry[2] === 0 || (site.stroke && strokeCell(entry[1], entry[2]))));
    if (!cell) continue;
    const stroke = site.stroke && strokeCell(cell[1], cell[2]);
    const depth = stroke ? ' · ' + strokeLabel(stroke) : row.turn ? ' · Depth ' + Number(row.turn.depth) : '';
    return {
      role: nodeNames[cell[4]] ?? 'Growth',
      label: 'Site ' + Number(site.number) + ' · Build ' + (Number(cell[0]) + 1) + depth,
    };
  }
}

export function preciseTurn(n) {
  const rounded = Number(n.toFixed(2));
  return (rounded > 0 ? '+' : '') + rounded + '°';
}

export function turnBreakdown(turn) {
  const terms = [
    ['Body', turn.bend],
    ['Site', turn.offset],
    ['Reuse', turn.reuse],
    ['Depth', turn.along],
  ];
  return (
    '<span class="turnBreakdown">' +
    terms
      .filter(([, value], i) => i === 0 || value)
      .map(([name, value]) => '<span>' + name + ' <b>' + preciseTurn((value * 180) / Math.PI) + '</b></span>')
      .join('') +
    (turn.limited ? '<span>Limited to 90°</span>' : '') +
    '</span>'
  );
}
