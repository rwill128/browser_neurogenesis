import { NodeType } from '../full-sim/js/classes/constants.js';

const bounded = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit;
const weights = a => a === null || (Array.isArray(a) && a.length === 6 && a.every(v => bounded(v, 2)));
const signed = (v, digits) => {
  const n = v.toFixed(digits);
  return Number(n) === 0 ? '0' : (v > 0 ? '+' : '') + n;
};

// Each output has three connections from this eye. Compare against the
// actual birth offsets so a newborn never gets credit for parental learning.
export function weightChange(eye, start) {
  const delta = eye.learned.slice(start, start + 3).map((w, i) => w - (eye.inherited?.[start + i] ?? 0));
  const peak = Math.max(...delta.map(Math.abs));
  // Small weight changes are common in dim water. Keep their signs in
  // the tooltip even when the table can only display "<0.001".
  const values = delta.map(v => v && Math.abs(v) < .00001
    ? (v > 0 ? '+' : '') + v.toExponential(2) : signed(v, 5));
  return `<td title="Strength ${values[0]} · Forward ${values[1]} · Sideways ${values[2]}">${peak && peak < .001 ? '&lt;0.001' : peak.toFixed(3)}</td>`;
}

// Face the sighting at the top of the dial. A positive lateral response
// points clockwise. The arrow shows the inherited direction even between
// sightings, when this eye contributes no thrust.
function eyeThrust({radial, lateral}) {
  const angle = Math.atan2(lateral, radial) * 180 / Math.PI;
  const arrow = radial || lateral
    ? `<path transform="rotate(${angle} 12 12)" d="M12 18V5M7 10L12 5L17 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`
    : '<circle cx="12" cy="12" r="2" fill="currentColor"/>';
  const component = (v, positive, negative, axis) => {
    if (!v) return axis + ' 0';
    const size = Math.abs(v);
    return (v > 0 ? positive + ' +' : negative + ' −') +
      (size < .01 ? size.toPrecision(1) : size.toFixed(2));
  };
  return `<tr class="eye-thrust"><td colspan="4"><span>
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#0a1422" stroke="var(--edge)"/>${arrow}
    </svg>
    <span>${component(radial, 'Toward', 'Away', 'Along')}</span>
    <span>${component(lateral, 'Right', 'Left', 'Across')}</span>
  </span></td></tr>`;
}

export function eyeResponsePanel(body, rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > body.massPoints.length) return '';
  const thrust = rows.some(r => r && (Object.hasOwn(r,'radial') || Object.hasOwn(r,'lateral')));
  const seen = new Set();
  for (const eye of rows) {
    if (!eye || !Number.isSafeInteger(eye.index) || seen.has(eye.index) ||
        body.massPoints[eye.index]?.nodeType !== NodeType.EYE ||
        !['food', 'body'].includes(eye.target) || !bounded(eye.drive, 1) || !bounded(eye.steer, Math.PI) ||
        (thrust && (!bounded(eye.radial, 1) || !bounded(eye.lateral, 1))) ||
        !bounded(eye.signal, 1) || eye.signal < 0 || !weights(eye.learned) || !weights(eye.inherited)) return '';
    seen.add(eye.index);
  }
  const learning = rows.some(eye => eye.learned);
  return `<section class="block eye-responses">
    <h2>Eye responses</h2>
    <table aria-label="Last scan and inherited responses by eye">
      <thead><tr><th scope="col">Cell</th><th scope="col">Input</th><th scope="col">Drive</th><th scope="col">Steer</th></tr></thead>
      ${rows.map(eye => `<tbody><tr>
        <th scope="rowgroup">${eye.index + 1} · ${eye.target === 'food' ? 'Food' : 'Body'}</th>
        <td>${eye.signal && eye.signal < .01 ? '&lt;1' : Math.round(100 * eye.signal)}%<div style="--input:${100 * eye.signal}%"></div></td>
        <td>${signed(eye.drive, 2)}</td><td>${signed(eye.steer * 180 / Math.PI, 1)}°</td>
      </tr>${eye.learned ? `<tr class="eye-learning"><th colspan="2" scope="row">Change since birth</th>${weightChange(eye, 0)}${weightChange(eye, 3)}</tr>` : ''}${thrust ? eyeThrust(eye) : ''}</tbody>`).join('')}
    </table>
    <small>Input reflects the last scan. ${thrust ? 'Drive, steering and the mint arrows are inherited. Up points toward the sighting. The numbers show how strongly each eye pushes along that line and across it.' : 'Drive and steering show inherited responses at full input.'}${learning ? ' Violet shows the largest change in each set of neural weights.' : ''}</small>
  </section>`;
}
