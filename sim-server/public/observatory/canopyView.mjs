import { NodeType } from '../full-sim/js/classes/constants.js';
import { CANOPY_RULES, CANOPY_EXTENT, createCanopy } from '../full-sim/js/engine/canopy.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { POINT, makeShapeReader } from './displayGeometry.mjs';

// The inspector uses the current pose, including in a paused replay. The
// simulation's pre-step light index would be one movement behind. Reuse
// geometry storage across selections without retaining organisms or views.
let index;
const read = makeShapeReader();
const leaf = p => p.nodeType === NodeType.PHOTOSYNTHETIC && !p.detached;

export function canopyReport(world, body) {
  if (!(world.rules >= CANOPY_RULES && world.width > 0 && world.height > 0 && body)) return;
  const cells = read(body).massPoints;
  const origin = cells.find(leaf)?.pos;
  if (!origin) return;
  if (!index || index.width !== world.width || index.height !== world.height)
    index = createCanopy(world.width, world.height);
  else index.reset();
  let leafCount = 0, shaded = 0, own = 0, obscured = 0, max = 0, site, span = 0;
  for (let i = 0; i < cells.length; ++i) {
    const p = cells[i];
    if (!leaf(p)) continue;
    ++leafCount;
    span = Math.max(span, Math.abs(p.pos.x-origin.x), Math.abs(p.pos.y-origin.y));
    index.add(i+1, p.pos.x, p.pos.y, p.radius);
  }
  for (let i = 0; i < cells.length; ++i) {
    const p = cells[i];
    if (leaf(p)) own += 1 - index.transmission(p.pos.x, p.pos.y, i+1);
  }
  // Only index footprints that could reach this organism, including over joins.
  function neighbor(x,y,radius) {
    const reach = span + CANOPY_EXTENT * radius;
    if (Math.abs(wrapDelta(x-origin.x, world.width)) <= reach &&
        Math.abs(wrapDelta(y-origin.y, world.height)) <= reach) index.add(0,x,y,radius);
  }
  for (const b of world.population) {
    if (b.id === body.id || b.isUnstable) continue;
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
    const v = 1 - index.transmission(p.pos.x, p.pos.y, i+1);
    if (v > 0) ++shaded;
    if (v > max) { max = v; site = i+1; }
    obscured += v;
    return v;
  });
  const neighbors = (obscured - own) / leafCount;
  return { leafCount, shaded, own: own / leafCount, neighbors, obscured: obscured / leafCount, max, site, loss };
}

const pct = x => x > 0 && x < .005 ? '&lt;1%' : Math.round(x*100) + '%';
const row = (name, value) => '<div class="reading"><span>' + name + '</span><b>' + value + '</b></div>';

export function canopyPanel(report) {
  if (!report) return;
  const title = 'Living shade', summary = report.shaded ? pct(report.obscured) + ' blocked' : 'Clear';
  const own = row('Own leaves', pct(report.own));
  const other = row('Extra shade from neighbors', pct(report.neighbors));
  const peak = report.site ? row('Most shaded', 'Cell ' + report.site + ' · ' + pct(report.max)) : '';
  const count = row('Shaded chloroplasts', report.shaded + ' of ' + report.leafCount);
  return { title, summary, html: '<section class="block" id="canopy" tabindex="-1"><div class="sectionhead"><h2>' +
    title + '</h2><small>' + summary + '</small></div>' + count + own + other + peak +
    '<p>Average light blocked at the chloroplasts in this pose, before rock shadows. Light arrives from the upper left.</p></section>' };
}
