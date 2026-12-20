import { RETINAL_RULES } from '../full-sim/js/classes/retinalMotion.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { MAP_HISTORY_RULES } from '../full-sim/js/classes/temporal.mjs';
import { MAP_CHANGE_MIN } from './responses.mjs';

// A thrust command has a direction in the body frame at issuance. Do not
// assign a direction to an idle motor, or infer a comparison from recoil.
function dial(x, label, color, effort, angle) {
  const degrees = (angle % (2 * Math.PI)) * 180 / Math.PI;
  const arrow = effort === 0 ? '<circle r="2" fill="currentColor"/>' :
    '<path transform="rotate('+degrees.toFixed(2)+')" d="M0 10V-11M-5 -6L0 -11L5 -6" stroke="currentColor" fill="none" stroke-width="2.3"/>';
  const value = effort === 0 ? 'Idle' : effort < .005 ? '&lt;1%' : Math.round(100*effort)+'%';
  return `<g transform="translate(${x} 24)" color="${color}">
    <circle r="18" fill="#091422" stroke="#425567"/>
    <path d="M-3 -18L0 -21L3 -18" fill="none" stroke="#afc8df"/>
    ${arrow}
    <text x="26" y="-3" font-size="11" fill="#b4c9db">${label}</text>
    <text x="26" y="13" font-size="14" fill="currentColor">${value}</text>
  </g>`;
}

function comparison(cells, q) {
  if (!Number.isSafeInteger(q?.cell)) return;
  const type = cells[q.cell-1]?.type;
  if (type !== N.JET && type !== N.SWIMMER) return;
  const { actual, without, angle, withoutAngle, shift } = q;
  if (![actual, without, angle, withoutAngle, shift].every(Number.isFinite) ||
      actual < 0 || actual > 1 || without < 0 || without > 1 || shift < MAP_CHANGE_MIN) return;
  const d = angle - withoutAngle;
  const delta = Math.hypot(actual - without*Math.cos(d), without*Math.sin(d));
  if (!Number.isFinite(delta) || Math.abs(delta-shift) > 1e-7) return;
  const degrees = Math.round(Math.acos(Math.cos(d))*180/Math.PI);
  const motor = (type === N.JET ? 'Jet ' : 'Swimmer ') + q.cell;
  const change = !actual || !without ? 'On / off' : degrees ? degrees+'° apart' : 'Same bearing';
  const label = motor+', actual and muted thrust, '+change.toLowerCase()+'. Forward is up.';
  return { motor, svg:`<svg viewBox="0 0 288 48" role="img" aria-label="${label}" style="display:block;width:100%">
    <title>${label}</title>
    <g stroke-linejoin="round" stroke-linecap="round">
      ${dial(22,'Actual','#75ebce',actual,angle)}
      ${dial(134,'Muted','#cfb1ff',without,withoutAngle)}
    </g>
    <text x="286" y="28" text-anchor="end" font-size="11" fill="#e5eef6">${change}</text>
  </svg>` };
}

export function mapChoiceView(cells, development, rules) {
  const info = development?.responses;
  if (!(rules >= MAP_HISTORY_RULES && info?.links && Array.isArray(info.families))) return '';
  if (!cells.some(c => c.type === N.JET || c.type === N.SWIMMER)) return '';
  let rows = '';
  const eyes = cells.filter(c => c.type === N.EYE).length;
  for (const [key, name] of [['image','Target position'], ['pose','Posture']]) {
    if (!info.families.includes(name) || (key === 'image' && !eyes)) continue;
    const pair = comparison(cells, development.mapChoice?.[key]);
    const title = key === 'image' && eyes > 1 ? 'All target positions' : name;
    rows += `<div class="sectionhead"><h3>${title}</h3><small>${pair?.motor ?? 'Thrust command'}</small></div>
      ${pair?.svg ?? '<svg viewBox="0 0 288 48" style="display:block;width:100%" role="img" aria-label="No fresh change above threshold"><text x="0" y="28" font-size="11" fill="#9fb7ca">No new command changed by 5% of full thrust.</text></svg>'}`;
  }
  if (rules >= RETINAL_RULES && eyes && info.families.includes('Sight')) {
    const pair = comparison(cells, development.mapChoice?.slip);
    if (pair) rows += `<div class="sectionhead"><h3>Retinal motion</h3><small>${pair.motor}</small></div>
      ${pair.svg}<small>Only the motion signals in sight memory were muted. Position and bearing remain.</small>`;
  }
  return rows ? '<div class="map-choice">'+rows+
    '<p>Muted repeats each command without the indicated memory signal. Arrows show requested thrust, with forward up.</p></div>' : '';
}
