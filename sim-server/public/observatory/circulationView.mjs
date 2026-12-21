import { CIRCULATION_RULES } from '../full-sim/js/engine/circulation.mjs';
import { LOCAL_ENERGY_RULES } from '../full-sim/js/engine/localEnergy.mjs';
import { nodeNames, tissueColor } from './tissues.mjs';

// The points are ordered like the displayed mesh. A film must keep its
// own numbers even as the next tick redistributes fluid on the live body.
export function inspectCirculation(body, rules) {
  if (!(rules >= CIRCULATION_RULES) || !body.massPoints.some(p => p.localReserve !== undefined)) return;
  if (!body.massPoints.every(p => Number.isFinite(p.localReserve) && p.localReserve >= 0)) return;
  return body.massPoints.map(p => p.localReserve);
}

const amount = n => n > 0 && n < .005 ? '&lt;0.01' : n.toFixed(2);
const safe = n => Number.isFinite(n) && n >= 0;
const coord = n => n.toFixed(2);

// Keep the current pose, including bends and the unwrapped periodic image.
// New worlds use the same capacity as the power calculation. Preserve
// the original relative scale for historical observations.
export function circulationPanel(body, levels, reading, rules) {
  if (!(rules >= CIRCULATION_RULES) || !Array.isArray(levels) || !levels.length ||
      levels.length !== body.massPoints.length || !levels.every(safe)) return '';
  const points = body.massPoints;
  let min = 0, max = 0, total = 0, left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const { pos: { x, y }, radius: r } = points[i];
    if (!(Number.isFinite(x) && Number.isFinite(y) && safe(r) && r > 0)) return '';
    if (levels[i] < levels[min]) min = i;
    if (levels[i] > levels[max]) max = i;
    total += levels[i];
    left = Math.min(left, x-r); top = Math.min(top, y-r);
    right = Math.max(right, x+r); bottom = Math.max(bottom, y+r);
  }
  const local = rules >= LOCAL_ENERGY_RULES;
  if (!Number.isFinite(total) || (!local && levels[max] - levels[min] < .01)) return '';
  const label = i => (local ? nodeNames[points[i].nodeType] ?? 'Cell' : 'Cell') + ' ' + (i+1);
  if (local && points.length === 1) {
    return `<section class="block circulation" id="cellReserves" tabindex="-1">
      <div class="sectionhead"><h2>Cell reserves</h2><small>One cell</small></div>
      ${reading(label(0), amount(total) + ' energy')}
      <p>This cell draws on its own reserve. It has no neighbors to share energy with.</p>
    </section>`;
  }
  // Even a uniformly supplied body gets a map. Avoid singling out a
  // "lowest" cell when only negligible differences separate the cells.
  const contrast = !local || levels[min] < .99 * levels[max];
  const capacity = local && Number.isFinite(body.currentMaxEnergy) && body.currentMaxEnergy>0
    ? body.currentMaxEnergy / levels.length : 0;
  const scale = Math.min(246 / (right-left), 108 / (bottom-top));
  if (!(scale > 0 && Number.isFinite(scale))) return '';
  const x = p => coord(140 + (p.pos.x - left - (right-left)/2) * scale);
  const y = p => coord(66 + (p.pos.y - top - (bottom-top)/2) * scale);
  const links = body.springs.map(({ p1, p2 }) =>
    `M${x(p1)} ${y(p1)}L${x(p2)} ${y(p2)}`).join('');
  const diagram = points.map((p,i) => {
    const r = Math.max(2, p.radius * scale);
    const level = capacity ? Math.min(1,levels[i]/capacity) : levels[max] ? levels[i]/levels[max] : 0;
    const rim = i === min ? '#ffad86' : '#76ebcd';
    const ink = local ? tissueColor(p.nodeType) : rim;
    const mark = contrast && (i === min || (local && i === max));
    const center = `cx="${x(p)}" cy="${y(p)}"`;
    return `<g><title>${label(i)} · ${amount(levels[i])} energy</title>
      <circle ${center} r="${coord(r)}" fill="#14263a" stroke="${ink}" stroke-width="1.3"/>
      <circle ${center} r="${coord((r-1.5)*Math.sqrt(level))}" fill="${ink}" fill-opacity=".85"/>
      ${mark ? `<circle ${center} r="${coord(r+3)}" fill="none" stroke="${rim}" stroke-width="1.6"/>` : ''}</g>`;
  }).join('');
  if (local) {
    const range = contrast ? label(min) + ' has the lowest reserve and ' + label(max) + ' the highest' :
      total ? 'Cells have similar reserves' : 'All reserves are empty';
    const low = '<i class="dot" style="--tone:#ffad86"></i>Lowest · ';
    const high = '<i class="dot" style="--tone:#76ebcd"></i>Fullest · ';
    return `<section class="block circulation" id="cellReserves" tabindex="-1">
      <div class="sectionhead"><h2>Cell reserves</h2><small>${amount(total)} energy</small></div>
      <figure class="contact-diagram">
        <svg viewBox="0 0 280 132" role="img" aria-label="${range}">
          <path d="${links}" stroke="#5381a2" stroke-width="2" fill="none"/>${diagram}
        </svg>
        <figcaption>Color shows tissue type. ${capacity ? 'Fill shows how much of each cell’s capacity is in use.' : 'Fill compares each cell with the fullest one.'}</figcaption>
      </figure>
      ${contrast ? reading(low + label(min), amount(levels[min])) + reading(high + label(max), amount(levels[max])) :
        reading('Average per cell', amount(total / levels.length))}
      <p>Cells spend energy where they work and collect it where they feed or absorb light. Fuller cells share energy through joints. Longer joints slow the exchange.</p>
    </section>`;
  }
  return `<section class="block circulation">
    <div class="sectionhead"><h2>Cell reserves</h2><small>After contact</small></div>
    <figure class="contact-diagram">
      <svg viewBox="0 0 280 132" role="img" aria-label="Cell ${min+1} has the least energy available to a biting fang">
        <path d="${links}" stroke="#5381a2" stroke-width="2" fill="none"/>${diagram}
      </svg>
      <figcaption>Orange marks the lowest reserve. Fill shows each cell’s share relative to the fullest cell.</figcaption>
    </figure>
    ${reading('Lowest · cell ' + (min+1), amount(levels[min]))}
    ${reading('Fullest · cell ' + (max+1), amount(levels[max]))}
    <p>A fang can take energy only from the cell it hits. Linked cells share reserves between bites. Longer links slow the exchange.</p>
  </section>`;
}
