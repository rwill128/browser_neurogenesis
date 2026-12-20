import { CIRCULATION_RULES } from '../full-sim/js/engine/circulation.mjs';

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
// Fill area compares the local amount with the fullest cell at this instant.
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
  if (!Number.isFinite(total) || !(levels[max] - levels[min] >= .01)) return '';
  const scale = Math.min(246 / (right-left), 108 / (bottom-top));
  if (!(scale > 0 && Number.isFinite(scale))) return '';
  const x = p => coord(140 + (p.pos.x - left - (right-left)/2) * scale);
  const y = p => coord(66 + (p.pos.y - top - (bottom-top)/2) * scale);
  const links = body.springs.map(({ p1, p2 }) =>
    `M${x(p1)} ${y(p1)}L${x(p2)} ${y(p2)}`).join('');
  const diagram = points.map((p,i) => {
    const r = Math.max(2, p.radius * scale);
    const level = levels[i] / levels[max];
    const ink = i === min ? '#ffad86' : '#76ebcd';
    const center = `cx="${x(p)}" cy="${y(p)}"`;
    return `<g><title>Cell ${i+1} · ${amount(levels[i])} energy</title>
      <circle ${center} r="${coord(r)}" fill="#14263a" stroke="${ink}" stroke-width="1.3"/>
      <circle ${center} r="${coord((r-1.5)*Math.sqrt(level))}" fill="${ink}" fill-opacity=".85"/>
      ${i === min ? `<circle ${center} r="${coord(r+3)}" fill="none" stroke="${ink}" stroke-width="1.6"/>` : ''}</g>`;
  }).join('');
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
