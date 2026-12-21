import { DYE_CHEMISTRY_RULES, inspectChemistry } from '../full-sim/js/classes/dyeChemistry.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { nodeNames } from './tissues.mjs';
import { weightChange } from './eyeResponseView.mjs';
import { DYE_LAYER } from './dyeField.mjs';

const colors = { Cyan: '#66ecfa', Amber: '#ffd06c', Violet: '#d599ff', Red: '#ff8c85', Blue: '#78a6ff', Green: '#6deab6' };
export const dyeTints = Object.values(colors);
const wheel = ['Red', 'Amber', 'Green', 'Cyan', 'Blue', 'Violet'];
const nearest = hue => wheel[Math.round(hue / 60) % wheel.length];
const toxins = ['Cyan', 'Amber', 'Violet', 'Red'];
const sensitive = { [N.PREDATOR]: 'Cyan', [N.EATER]: 'Amber', [N.PHOTOSYNTHETIC]: 'Red',
  [N.SWIMMER]: 'Violet', [N.JET]: 'Violet' };
const fraction = v => Number.isFinite(v) && v >= 0 && v <= 1;
const bounded = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit;
const weights = a => a === null || (Array.isArray(a) && a.length === 6 && a.every(v => bounded(v, 2)));
const cell = (points, i) => Number.isSafeInteger(i) && i >= 0 && i < points.length;
const validLoss = row => fraction(row?.load) && fraction(row.activity);
const validCell = (points, r) => validLoss(r) && cell(points, r.index) &&
  toxins.includes(r.color) && sensitive[points[r.index].nodeType] === r.color;
const validMuscle = (points, r) => validLoss(r) && cell(points, r.a) && cell(points, r.b) && r.a !== r.b;
const validSensor = (points, r) => cell(points, r?.index) && points[r.index].nodeType === N.EYE &&
  bounded(r.hue, 360) && r.hue >= 0 && fraction(r.signal) && bounded(r.drive, 1) &&
  bounded(r.steer, Math.PI) && weights(r.learned) && weights(r.inherited);

// Worker details can arrive a frame after the user changes selection.
// Never map positions, cell indices or sensor labels from a previous animal.
export function showDyeEffects(world, focus, zoom, layer, pin, arc, line, dot) {
  if (!(world.rules >= DYE_CHEMISTRY_RULES) || !focus || pin || zoom < 1.5 ||
      (layer !== 0 && layer !== DYE_LAYER)) return;
  const state = world.buffers
    ? world.selectedId === focus.id && world.development?.chemistry
    : inspectChemistry(focus);
  if (!state) return;
  const points = focus.massPoints;
  if (Array.isArray(state.cells)) for (const r of state.cells) {
    if (!validCell(points, r) || r.activity > .9) continue;
    const p = points[r.index];
    arc(p.pos, p.radius * 1.12 + 3 / zoom, colors[r.color], 1 - r.activity);
  }
  if (Array.isArray(state.muscles)) for (const r of state.muscles) {
    if (!validMuscle(points, r) || r.activity > .9) continue;
    const a = points[r.a], b = points[r.b];
    const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, span = Math.hypot(dx, dy);
    if (span > a.radius + b.radius) line(a.pos.x + dx * a.radius / span, a.pos.y + dy * a.radius / span,
      b.pos.x - dx * b.radius / span, b.pos.y - dy * b.radius / span, colors.Violet);
  }
  if (Array.isArray(state.sensors)) for (const r of state.sensors) {
    if (!validSensor(points, r) || r.signal < .05) continue;
    const p = points[r.index];
    dot(p.pos.x + p.radius * .8, p.pos.y - p.radius * .8, colors[nearest(r.hue)]);
  }
}

const percent = n => n > 0 && n < .01 ? '&lt;1%' : n > .99 && n < 1 ? '&gt;99%' : Math.round(n * 100) + '%';
const signed = (v, digits) => (Number(v.toFixed(digits)) > 0 ? '+' : '') + v.toFixed(digits);
const swatch = name => '<i style="--dye:' + colors[name] + '"></i>' + name;
const bar = (color, value) => '<span class="dye-bar" style="--dye:' + colors[color] + ';--level:' + 100 * value + '%"></span>';

export function chemistryPanel(body, state) {
  if (!state || !toxins.every(color => fraction(state.resistance?.[color]))) return '';
  const { cells, sensors, muscles } = state;
  const points = body.massPoints;
  if (!Array.isArray(cells) || !Array.isArray(sensors) || !Array.isArray(muscles) ||
      cells.length + sensors.length > points.length || muscles.length > (body.springs?.length ?? 0) ||
      !cells.every(r => validCell(points, r)) || !sensors.every(r => validSensor(points, r)) ||
      !muscles.every(r => validMuscle(points, r))) return '';
  const affected = [];
  function tissue(label, dye, r) {
    if (r.activity >= 1) return;
    const loss = 1 - r.activity;
    affected.push(`<tr><th scope="row">${label}</th><td>${swatch(dye)}</td>
      <td>${percent(loss)}${bar(dye,loss)}</td></tr>`);
  }
  for (const r of cells) tissue(nodeNames[points[r.index].nodeType] + ' ' + (r.index + 1), r.color, r);
  for (const r of muscles) tissue('Muscle ' + (r.a + 1) + '–' + (r.b + 1), 'Violet', r);
  return `<section class="block dye-response" id="dyeResponse">
    <div class="sectionhead"><h2>Dye response</h2><small>${affected.length ? 'Up to ' +
      percent(Math.max(...cells.concat(muscles).map(r => 1 - r.activity))) + ' loss' : 'No impairment'}</small></div>
    ${affected.length ? `<table aria-label="Activity lost to dye"><thead><tr><th>Tissue</th><th>Dye</th><th>Loss</th></tr></thead>
      <tbody>${affected.join('')}</tbody></table>` : ''}
    <small>Inherited resistance</small>
    <div class="dye-resistance">${toxins.map(c => `<span>${swatch(c)}<b>${percent(state.resistance[c])}</b></span>`).join('')}</div>
    ${sensors.length ? `<table aria-label="Dye receptors"><thead><tr><th>Receptor</th><th>Input</th><th>Drive</th><th>Steer</th></tr></thead>
      ${sensors.map(s => {
        const c = nearest(s.hue);
        return `<tbody><tr><th scope="row" title="Eye ${s.index + 1} · tuned to ${s.hue.toFixed(1)}°">${s.index + 1} · ${swatch(c)}</th>
          <td>${percent(s.signal)}${bar(c, s.signal)}</td><td>${signed(s.drive, 2)}</td><td>${signed(s.steer * 180 / Math.PI, 1)}°</td></tr>
          ${s.learned ? `<tr class="eye-learning"><th colspan="2" scope="row">Change since birth</th>
            ${weightChange(s, 0)}${weightChange(s, 3)}</tr>` : ''}</tbody>`;
      }).join('')}</table>
      <small>Drive and Steer are inherited. A positive angle turns a stroke toward stronger dye. A negative angle turns it away. Angles show the maximum turn at a unit gradient. Hover over a receptor for its tuning.</small>` : ''}
  </section>`;
}
