import { NodeType } from '../full-sim/js/classes/constants.js';
import { CANOPY_RULES, CANOPY_EXTENT, createCanopy } from '../full-sim/js/engine/canopy.mjs';
import { SOLAR_RULES, solarCompetitionAt } from '../full-sim/js/engine/solarBudget.mjs';
import { LINK_RULES, stripAperture } from '../full-sim/js/engine/linkTissue.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { POINT, makeShapeReader } from './displayGeometry.mjs';

// The inspector uses the current pose, including in a paused replay. The
// simulation's pre-step light index would be one movement behind. Reuse
// geometry storage across selections without retaining organisms or views.
let index;
// Solar claims are keyed by object identity. Only the selected body's
// leaves need individual receipts. No pointers back to a live world.
const keys = [], neighborKey = {};
const read = makeShapeReader(), readNeighbor = makeShapeReader();

// Poses have the displayed length. In the simulation the claim is also
// capped at the grown rest length. Use a separate reader for neighbors
// so a packed replay cannot overwrite the selected animal.
function strips(shape, visit) {
  for (const s of shape.springs ?? []) if (s.photo>0) {
    const r = stripAperture(s);
    if (!(r>0)) continue;
    const {p1:a,p2:b} = s;
    visit(.5*(a.pos.x+b.pos.x), .5*(a.pos.y+b.pos.y), r);
  }
}
const leaf = p => p.nodeType === NodeType.PHOTOSYNTHETIC && !p.detached;

export function canopyReport(world, body) {
  if (!(world.rules >= CANOPY_RULES && world.width > 0 && world.height > 0 && body)) return;
  const selected = read(body);
  const links = world.rules >= LINK_RULES;
  let cells = selected.massPoints, stripCount = 0;
  if (links) strips(selected, (x,y,radius) => {
    if (!stripCount++) cells = cells.slice();
    cells.push({pos:{x,y}, radius, nodeType:NodeType.PHOTOSYNTHETIC});
  });
  const origin = cells.find(leaf)?.pos;
  if (!origin) return;
  const limited = world.rules >= SOLAR_RULES;
  if (!index || index.width !== world.width || index.height !== world.height || !!index.solar !== limited)
    index = createCanopy(world.width, world.height, limited);
  index.reset(solarCompetitionAt(world.tick, world.epochOrigin));
  const solar = index.solar;
  let requested = 0, alone = 0, shared = 0;
  let leafCount = 0, shaded = 0, own = 0, obscured = 0, max = 0, site, span = 0;
  for (let i = 0; i < cells.length; ++i) {
    const p = cells[i];
    if (!leaf(p)) continue;
    ++leafCount;
    span = Math.max(span, Math.abs(p.pos.x-origin.x), Math.abs(p.pos.y-origin.y));
    index.add(keys[i] ??= {}, p.pos.x, p.pos.y, p.radius);
    requested += p.radius / 5;
  }
  for (let i = 0; i < cells.length; ++i) {
    const p = cells[i];
    if (!leaf(p)) continue;
    own += 1 - index.transmission(p.pos.x, p.pos.y, keys[i]);
    if (solar) alone += solar.collect(keys[i]);
  }
  // Only index footprints that could reach this organism, including over joins.
  function neighbor(x,y,radius) {
    const reach = span + Math.max(CANOPY_EXTENT * radius, solar?.reach ?? 0);
    if (Math.abs(wrapDelta(x-origin.x, world.width)) <= reach &&
        Math.abs(wrapDelta(y-origin.y, world.height)) <= reach) index.add(neighborKey,x,y,radius);
  }
  for (const b of world.population) {
    if (b.id === body.id || b.isUnstable) continue;
    if (links && (!b.source || b.source.linkTissue)) strips(readNeighbor(b), neighbor);
    if (b.source?.points) {
      // Don't materialize other meshes when inspecting a recording.
      const points = b.source.points;
      for (let j = 0, k = b.pointOffset; j < b.cellCount; ++j, k += POINT)
        if (points[k+3] >> 2 === NodeType.PHOTOSYNTHETIC)
          neighbor(points[k], points[k+1], points[k+2]);
    } else {
      for (const p of b.massPoints)
        if (leaf(p)) neighbor(p.pos.x, p.pos.y, p.radius);
    }
  }
  const loss = cells.map((p,i) => {
    if (!leaf(p)) return null;
    if (solar) shared += solar.collect(keys[i]);
    const v = 1 - index.transmission(p.pos.x, p.pos.y, keys[i]);
    if (v > 0) ++shaded;
    if (v > max) { max = v; site = i+1; }
    obscured += v;
    return v;
  });
  const neighbors = (obscured - own) / leafCount;
  const report = { leafCount, shaded, own: own / leafCount, neighbors, obscured: obscured / leafCount, max, site, loss };
  if (stripCount) {
    report.stripCount = stripCount;
    report.stripPeak = site > selected.massPoints.length;
    report.loss.length = selected.massPoints.length;
  }
  if (solar && requested > 0) {
    // Remove neighboring claims first, holding pose and sky fixed. The
    // denominator is leaf demand, not irradiance or metabolic energy.
    // Summing four bilinear weights can leave a roundoff-sized shortfall.
    const fraction = n => n >= requested * (1 - 1e-12) ? 1 : n / requested;
    const available = fraction(shared), solo = fraction(alone);
    report.budget = { available, own: 1 - solo, neighbors: solo - available };
  }
  return report;
}

const pct = x => x > 0 && x < .005 ? '&lt;1%' : Math.round(x*100) + '%';
const share = x => x > 0 && x < .0005 ? '&lt;0.1%' : Math.round(x*1000)/10 + '%';
const row = (name, value) => '<div class="reading"><span>' + name + '</span><b>' + value + '</b></div>';

export function canopyPanel(report) {
  if (!report) return;
  const budget = report.budget;
  const collectors = report.stripCount ? 'collectors' : 'leaves';
  const title = budget ? 'Sunlight sharing' : 'Living shade';
  const shade = report.shaded ? pct(report.obscured) + ' blocked' : 'Clear';
  const summary = budget ? share(budget.available) + ' of demand' : shade;
  const segment = (amount, color) => '<i style="width:' + (amount*100) + '%;background:' + color + '"></i>';
  const key = (name, amount, color) => row('<i class="dot" style="--tone:' + color + '"></i>' + name, share(amount));
  const sharing = budget ?
    '<div class="bar" style="display:flex" aria-hidden="true">' +
    segment(budget.available, '#78e3c8') + segment(budget.own, '#ffbe75') + segment(budget.neighbors, '#b59cff') + '</div>' +
    key('Share received', budget.available, '#78e3c8') +
    key('Lost to its own ' + collectors, budget.own, '#ffbe75') +
    key('Extra loss to neighbors', budget.neighbors, '#b59cff') +
    '<p>Nearby ' + collectors + ' draw on the same supply. Spreading them out can increase their share. A full share still yields little energy in dark water.</p>' +
    '<div class="sectionhead"><h3>' + (report.stripCount ? 'Shadows' : 'Leaf shadows') + '</h3><small>' + shade + '</small></div>' : '';
  const own = row('Own ' + collectors, pct(report.own));
  const other = row('Extra shade from neighbors', pct(report.neighbors));
  const peak = report.site ? row('Most shaded', (report.stripPeak ? 'Green link' : 'Cell ' + report.site) + ' · ' + pct(report.max)) : '';
  const count = row(report.stripCount ? 'Shaded collectors' : 'Shaded chloroplasts', report.shaded + ' of ' + report.leafCount);
  return { title, summary, html: '<section class="block" id="canopy" tabindex="-1"><div class="sectionhead"><h2>' +
    title + '</h2><small>' + summary + '</small></div>' + sharing + count + own + other + peak +
    (report.stripCount ? '<p>Includes ' + report.stripCount + ' green ' + (report.stripCount===1 ? 'link' : 'links') + '. This estimate uses visible length. Stretching a link beyond its resting length gives it no extra sunlight.</p>' : '') +
    '<p>Average light blocked at the ' + (report.stripCount ? 'collectors' : 'chloroplasts') + ' in this pose, before rock shadows. Light arrives from the upper left.</p></section>' };
}
