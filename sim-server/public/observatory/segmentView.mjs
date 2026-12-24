import { SEGMENT_RULES, MAX_SECTIONS, validSegmentSite } from '../full-sim/js/engine/segmentPlan.mjs';
import { makeShapeReader } from './displayGeometry.mjs';
import { frameConnections, materialSite, shaftPivot } from './frameArms.mjs';
import { pointColor, tissueName } from './tissues.mjs';
import { flexionMeter } from './flexionView.mjs';

export const segmentChoices = [
  ['segmented', 'Segmented body'],
  ['pairedLimbs', 'Paired limbs along spine'],
  ['distinctEnds', 'Different tissues at the ends'],
];
export const segmentKeys = new Set(segmentChoices.map(([key]) => key));

// Search a recording one body at a time. Only indices and material
// addresses may escape this borrowed geometry.
const read = makeShapeReader();
function spine(body) {
  const shape = read(body), points = shape.massPoints;
  if (!points?.length || !shape.springs?.length) return;
  let cells, pivots;
  for (let i = 0; i < points.length; i++) {
    const material = materialSite(shape.blueprintPoints, points[i], i);
    if (shaftPivot(material)) (pivots ??= new Set()).add(points[i]);
    const site = material?.segmentSite;
    if (site === undefined) continue;
    if (!validSegmentSite(site) || cells?.has(site)) return;
    cells ??= new Map();
    const p = points[i], name = tissueName(p);
    cells.set(site, { site, i, name, color:pointColor(p), loaded:name === 'Thorn' && p.venomStock > 0 });
  }
  if (!cells) return;
  const connections = frameConnections(shape, pivots);
  function linked(a, b) {
    if (!a || !b) return false;
    const p = points[a.i], q = points[b.i];
    return connections.some(s => (s.p1 === p && s.p2 === q) || (s.p1 === q && s.p2 === p));
  }
  // A diagonal brace can hold two sections together after a spinal
  // joint breaks. Of equally long runs, prefer more paired limbs.
  let best, run;
  for (let n = 1; n <= MAX_SECTIONS; n++) {
    const axis = cells.get(n * 8);
    if (!axis) continue;
    if (!linked(cells.get(n * 8 - 8), axis)) run = { start:n, rows:[], pairs:0 };
    const row = [null, null, axis, null, null];
    for (const side of [-1, 1]) {
      const limb = cells.get(side * (n * 8 + 1)), tip = cells.get(side * (n * 8 + 2));
      if (!linked(axis, limb)) continue;
      row[2 + side] = limb;
      if (linked(limb, tip)) row[2 + side * 2] = tip;
    }
    if (row[1] && row[3]) run.pairs++;
    run.rows.push(row);
    if (!best || run.rows.length > best.rows.length ||
        (run.rows.length === best.rows.length && run.pairs > best.pairs)) best = run;
  }
  if (best?.rows.length >= 2) return best;
}

export function segmentRank(body, key) {
  const axis = spine(body);
  if (!axis || axis.rows.length < 3) return 0;
  const { rows, pairs } = axis;
  if (key === 'pairedLimbs' && pairs < 2) return 0;
  if (key === 'distinctEnds' && rows[0][2].name === rows.at(-1)[2].name) return 0;
  return rows.length * (MAX_SECTIONS + 1) + pairs;
}

export function segmentLabel(body) {
  const axis = spine(body);
  if (!axis) return '';
  const { rows, pairs } = axis;
  return rows.length + ' segments' + (pairs ? ' · ' + pairs + (pairs === 1 ? ' pair' : ' pairs') : '');
}

export function pinnedSegment(body, pin) {
  if (!body || typeof pin !== 'string' || !pin.startsWith('segment-')) return;
  const axis = spine(body);
  if (!axis) return;
  for (const row of axis.rows) for (const cell of row)
    if (cell && pin === 'segment-' + cell.site) return body.massPoints[cell.i];
}

export function segmentPanel(world, body, pin, flexion) {
  if (!(world.rules >= SEGMENT_RULES)) return '';
  const axis = spine(body);
  if (!axis) return '';
  const { rows, start } = axis, legend = new Map();
  const joints = flexion?.filter(f => f.section > start && f.section < start + rows.length - 1);
  const meters = joints?.length > 0;
  const diagram = rows.map((row, n) => {
    const label = !n ? 'Front' : n === rows.length - 1 ? 'Rear' : start + n;
    const cells = row.map((cell, j) => {
      if (!cell) return '<span></span>';
      const { color, site, i } = cell;
      const name = cell.loaded ? 'Venomous thorn' : cell.name;
      const position = j === 2 ? 'spine' : j === 0 || j === 4 ? 'tip' : 'limb';
      const title = `Cell ${i + 1} · ${name} · Section ${start + n} ${position}`;
      const key = 'segment-' + site;
      legend.set(color, name);
      return `<span class="${j < 2 ? 'left' : j > 2 ? 'right' : 'center'}">
        <button type="button" data-segment="${key}" style="--tissue:${color}"
          title="${title}" aria-label="${title}" aria-pressed="${key === pin}">${i + 1}</button></span>`;
    }).join('');
    const joint = joints?.find(f => f.section === start + n);
    return `<div class="spine-row">${joint ? flexionMeter(joint) : '<small>' + label + '</small>'}${cells}</div>`;
  }).join('');
  const key = Array.from(legend, ([color, name]) =>
    `<span style="--tissue:${color}">${name}</span>`).join('');
  return `<section class="block" id="segmentPlan" data-owner="${body.id}" data-tick="${world.tick}">
    <div class="sectionhead"><h2>Segmented body</h2><small>${rows.length} linked sections</small></div>
    <div class="spine-map${meters ? ' with-muscles' : ''}">${diagram}</div>
    ${meters ? `<div class="spine-pull-key"><span>Rhythm</span><span>Muscle pull</span><span>Bend</span></div>` : ''}
    <div class="spine-key">${key}</div>
    ${meters ? '<p>White marks the rhythm. Mint shows muscle effort. Gold tracks the bend from rest, up to 30° each way.</p>' : ''}
    ${joints && joints.length < flexion.length ? '<p>Other spinal muscles lie beyond this stretch.</p>' : ''}
    <p>The longest intact stretch of spine, shown straight. Select a cell to mark it on the animal.</p>
  </section>`;
}
