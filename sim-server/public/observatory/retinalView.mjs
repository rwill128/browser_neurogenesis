import { NodeType, EyeTargetType } from '../full-sim/js/classes/constants.js';
import { RETINAL_RULES } from '../full-sim/js/classes/retinalMotion.mjs';

// Both components are projections of one bounded, attenuated change.
function strength(approach, clockwise) {
  if (!Number.isFinite(approach) || !Number.isFinite(clockwise)) return 0;
  const length = Math.hypot(approach,clockwise);
  return length <= 1 ? length : 0;
}

// Read the controller's actual observation, never two displayed frames.
// A topology remap clears rawOutputs until the next complete decision.
export function retinalDetail(body, rules) {
  if (!(rules >= RETINAL_RULES)) return;
  const nd = body.brain?.brainNode?.neuronData;
  const input = nd?.pendingState, names = nd?.policyLayout?.inputs;
  if (!input || nd.rawOutputs === null || !Array.isArray(names) || input.length !== names.length ||
      !Array.isArray(body.massPoints)) return;
  const readings = new Map();
  for (let i = 0; i < names.length; ++i) {
    const name = names[i];
    if (typeof name === 'string' && name.startsWith('slip/'))
      readings.set(name, readings.has(name) ? undefined : input[i]);
  }
  let best, peak = 0;
  for (let i = 0; i < body.massPoints.length; ++i) {
    const p = body.massPoints[i];
    if (p.nodeType !== NodeType.EYE || p.detached || !p.policyOrigin ||
        (p.eyeTargetType !== EyeTargetType.PARTICLE && p.eyeTargetType !== EyeTargetType.FOREIGN_BODY_POINT)) continue;
    const key = 'slip/' + p.policyOrigin + '/' + p.nodeType + '/' + p.eyeTargetType;
    const approach = readings.get(key + '/approach'), clockwise = readings.get(key + '/clockwise');
    const size = strength(approach,clockwise);
    if (size > peak) {
      best = { cell:i+1, approach, clockwise };
      peak = size;
    }
  }
  return best;
}

const signed = n => n === 0 ? '0' : (n < 0 ? '−' : '+') +
  (Math.abs(n) < .001 ? Math.abs(n).toExponential(0) : Math.abs(n).toFixed(3));

function bar(y, left, right, n, color) {
  const x = (144+129*n).toFixed(3);
  return `<g transform="translate(0 ${y})">
    <text x="12" fill="#bdcde0">${left}</text>
    <text x="144" text-anchor="middle" fill="${color}">${signed(n)}</text>
    <text x="276" text-anchor="end" fill="#bdcde0">${right}</text>
    <path d="M15 13H273" stroke="#273d51" stroke-width="6"/>
    ${n ? `<path d="M144 13H${x}" stroke="${color}" stroke-width="5" stroke-linecap="butt"/>` : ''}
    <path d="M144 7v12" stroke="#eef3fc"/>
  </g>`;
}

export function retinalPanel(detail,reading) {
  if (!detail || !Number.isSafeInteger(detail.cell) || detail.cell < 1 ||
      !strength(detail.approach,detail.clockwise)) return '';
  const {cell,approach,clockwise} = detail;
  const label = `Eye ${cell}. Toward the eye ${signed(approach)}. Clockwise ${signed(clockwise)}.`;
  return `${reading('Strongest retinal change','Cell '+cell)}
    <figure class="contact-diagram">
      <svg viewBox="0 0 288 84" role="img" aria-label="${label}">
        ${bar(18,'Away','Toward the eye',approach,'#79efd2')}
        ${bar(56,'Counterclockwise','Clockwise',clockwise,'#8fc8fc')}
      </svg>
      <figcaption>Two scans in the body’s frame, on a −1 to +1 scale. Dim images and large jumps weaken the signal. The eye can switch targets.</figcaption>
    </figure>`;
}
