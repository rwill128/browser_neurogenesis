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

export function eyeResponsePanel(body, rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > body.massPoints.length) return '';
  const seen = new Set();
  for (const eye of rows) {
    if (!eye || !Number.isSafeInteger(eye.index) || seen.has(eye.index) ||
        body.massPoints[eye.index]?.nodeType !== NodeType.EYE ||
        !['food', 'body'].includes(eye.target) || !bounded(eye.drive, 1) || !bounded(eye.steer, Math.PI) ||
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
      </tr>${eye.learned ? `<tr class="eye-learning"><th colspan="2" scope="row">Change since birth</th>${weightChange(eye, 0)}${weightChange(eye, 3)}</tr>` : ''}</tbody>`).join('')}
    </table>
    <small>Input reflects the last scan. Drive and steering show inherited responses at full input.${learning ? ' Violet shows the largest change in each set of neural weights.' : ''}</small>
  </section>`;
}
