import { MEMBRANE_RULES } from '../full-sim/js/classes/membrane.mjs';
import { EYE_UPKEEP_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { nodeNames } from './tissues.mjs';

const nonnegative = value => Number.isFinite(value) && value >= 0;
const value = n => n > 0 && n < .05 ? '&lt;0.1' : n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const groups = [
  ['structure', 'Cells & coating', '#70e1c1'],
  ['neural', 'Neural tissue', '#c5a7ff'],
  ['optics', 'Eyes', '#79cdff'],
  ['action', 'Movement & grip', '#ffbd75'],
  ['other', 'Other organs', '#f091c6'],
];

// These counters follow the animal through growth and tissue loss. The
// two actuation counters are a second breakdown of the same organ charges.
export function inspectExpenses(b, rules) {
  if (!(rules >= MEMBRANE_RULES)) return;
  const charges = {
    structure: b.energyCostFromBaseNodes,
    neural: b.energyCostFromNeuronNodes,
    optics: b.energyCostFromEyeNodes,
    action: b.energyCostFromSwimmerNodes + b.energyCostFromJetNodes + b.energyCostFromGrabbingNodes +
      b.energyCostFromAttractorNodes + b.energyCostFromRepulsorNodes +
      (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0),
    other: b.energyCostFromEmitterNodes + b.energyCostFromPhotosyntheticNodes +
      b.energyCostFromEaterNodes + b.energyCostFromPredatorNodes,
  };
  if (Object.values(charges).every(nonnegative)) return charges;
}

function lifetime(costs, rules) {
  if (!costs || !groups.every(([k]) => nonnegative(costs[k]))) return '';
  const sum = groups.reduce((sum, [k]) => sum + costs[k], 0);
  if (!(sum > 0 && Number.isFinite(sum))) return '';
  const rows = groups.filter(([key]) => costs[key] > 0);
  return `<div class="cost-ledger">
    <div class="sectionhead"><h3>Lifetime tissue costs</h3><small>${value(sum)} energy</small></div>
    <div class="cost-total" aria-hidden="true">${rows.map(([k,,ink]) =>
      `<i style="width:${100 * costs[k] / sum}%;background:${ink}"></i>`).join('')}</div>
    ${rows.map(([k, label, ink]) => `<div class="reading"><span><i class="dot" style="--tone:${ink}"></i>${label}</span><b>${value(costs[k])}</b></div>`).join('')}
    <small>Includes muscle work and coating repair. Excludes growth, reproduction and losses to other animals.${rules < EYE_UPKEEP_RULES ? ' These rules charged only the primary eye.' : ''}</small>
  </div>`;
}

// A common absolute scale keeps two cells comparable across bodies and
// seeks. A change in one organ's surroundings cannot recolor its neighbors.
function tint(cost) {
  const t = Math.max(0, Math.min(2, Math.log2(Math.max(1, cost)) / 2));
  const cool = [88, 204, 224], middle = [255, 210, 121], hot = [255, 100, 90];
  const a = t < 1 ? cool : middle, b = t < 1 ? middle : hot;
  return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * (t < 1 ? t : t - 1))) + ')';
}

const coord = x => x.toFixed(2);
function anatomy(body, cells) {
  const points = body.massPoints;
  let min = 0, max = 0, left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], x = Math.fround(p.pos.x), y = Math.fround(p.pos.y), r = Math.fround(p.radius);
    if (!(Number.isFinite(x + y + r) && r > 0)) return '';
    if (cells[i] < cells[min]) min = i;
    if (cells[i] > cells[max]) max = i;
    left = Math.min(left, x-r); right = Math.max(right, x+r);
    top = Math.min(top, y-r); bottom = Math.max(bottom, y+r);
  }
  const scale = Math.min(126 / (right-left), 104 / (bottom-top));
  if (!Number.isFinite(scale)) return '';
  const x = p => coord(70 + (Math.fround(p.pos.x) - (left+right)/2) * scale);
  const y = p => coord(60 + (Math.fround(p.pos.y) - (top+bottom)/2) * scale);
  const links = body.springs.map(({ p1, p2 }) => `M${x(p1)} ${y(p1)}L${x(p2)} ${y(p2)}`).join('');
  const label = i => `Cell ${i+1} · ${nodeNames[points[i].nodeType] ?? 'Tissue'}`;
  const nodes = points.map((p, i) => {
    const r = Math.max(2, Math.fround(p.radius) * scale);
    return `<circle cx="${x(p)}" cy="${y(p)}" r="${coord(r)}" fill="${tint(cells[i])}" stroke="#0d1828" stroke-width=".7">
      <title>${label(i)} · ${value(cells[i])} energy/s</title></circle>`;
  }).join('');
  const range = min === max ? [min] : [max, min];
  const outline = range.map(i => {
    const p = points[i], r = Math.max(2, Math.fround(p.radius) * scale);
    return `<circle cx="${x(p)}" cy="${y(p)}" r="${coord(r+2)}" fill="none" stroke="${tint(cells[i])}" stroke-width="1.1"/>`;
  }).join('');
  const legend = range.map((i, index) => {
    const title = min === max ? 'Each cell' : label(i);
    const row = min === max ? 50 : 25 + index * 54;
    return `<text x="149" y="${row}" fill="#ccdaeb" font-size="11">${title}</text>
      <text x="149" y="${row+21}" fill="${tint(cells[i])}" font-size="16" font-family="var(--mono)">${value(cells[i])}<tspan font-size="10"> /s</tspan></text>`;
  }).join('');
  return `<svg class="cost-map" viewBox="0 0 280 120" role="img" aria-label="Cell upkeep ranges from ${value(cells[min])} to ${value(cells[max])} energy per second">
    <path d="${links}" fill="none" stroke="#607997" stroke-width="1.8"/>${nodes}${outline}${legend}</svg>`;
}

export function metabolismPanel(body, data, costs, rules) {
  if (!(rules >= MEMBRANE_RULES && data && Array.isArray(data.cells))) return '';
  const { current, reference, matched, cells } = data;
  if (!cells.length || cells.length !== body.massPoints.length || !cells.every(nonnegative) ||
      ![current, reference, matched].every(nonnegative) || matched > current + 1e-8 ||
      Math.abs(cells.reduce((a, b) => a + b, 0) - current) > 1e-8 * Math.max(1, current)) return '';
  const peak = Math.max(current, reference, matched, 1e-8);
  const row = (title, amount, ink) => `<div class="cost-rate"><span>${title}</span>
    <i><i style="width:${amount * 100 / peak}%;background:${ink}"></i></i><b>${value(amount)}</b></div>`;
  return `<section class="block metabolism" id="upkeep" tabindex="-1">
    <div class="sectionhead"><h2>Base upkeep</h2><small>Energy per second</small></div>
    ${anatomy(body, cells)}
    ${row('Here now', current, '#7ae5c3')}${row('Perfect depth fit', matched, '#bfa9ef')}${row('Nutrients at 1', reference, '#81c3f6')}
    <small>Warmer cells cost more. Each comparison changes one condition for this pose. Organ costs are extra.</small>
    ${lifetime(costs, rules)}
  </section>`;
}
