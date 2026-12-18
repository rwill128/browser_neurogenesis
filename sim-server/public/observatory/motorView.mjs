import { inspectChoice, choicePanel } from './motorChoice.mjs';
import { motorFlow } from '../full-sim/js/classes/motorFlow.mjs';

// Only the selected body carries its command alongside physical output.
// Copies keep a later tick from rewriting the inspection being displayed.
export function inspectMotors(body) {
  const rows = [];
  for (let index = 0; index < body.massPoints.length; index++) {
    const p = body.massPoints[index];
    if (p.nodeType !== 5 && p.nodeType !== 7) continue;
    const flow = motorFlow(p);
    const choice = inspectChoice(body, p);
    rows.push({
      ...(choice === undefined ? {} : { choice }),
      index,
      key: 'motor-' + encodeURIComponent(p.policyOrigin ?? index),
      jet: p.nodeType === 7,
      command: p.currentExertionLevel || 0,
      flow: flow ? { ...flow } : null,
    });
  }
  return rows;
}

export function pinnedMotor(world, body, pin) {
  if (!body || !pin?.startsWith('motor-')) return null;
  const rows = world.buffers
    ? world.selectedId === body.id && world.development?.motors
    : inspectMotors(body);
  const row = rows && rows.find((m) => m.key === pin);
  return row ? body.massPoints[row.index] : null;
}

export function motorPanel(rows, pin) {
  if (!rows?.length) return '';
  const selected = rows.find((row) => row.key === pin);
  const samples = rows
    .map(({ key, index, jet, command, flow }) => {
      const magnitude = flow && Math.hypot(flow.x, flow.y);
      const label = jet ? 'Jet' : 'Swimmer';
      const angle = magnitude ? (Math.atan2(flow.y, flow.x) * 180) / Math.PI : 0;
      const icon = magnitude
        ? '<path transform="rotate(' + angle + ' 12 12)" d="M5 12H19M13 6L19 12L13 18"/>'
        : '<circle cx="12" cy="12" r="2"/>';
      const value = !flow ? '—' : !magnitude ? 'Idle' : magnitude < 0.001 ? '&lt;.001' : magnitude.toFixed(3);
      return `<button class="motor-sample" data-motor="${key}" aria-pressed="${pin === key}" title="Locate cell ${index + 1} in the water">
      <span>${label} ${index + 1}</span><span>${Math.round(command * 100)}%</span>
      <svg viewBox="0 0 24 24" role="img" aria-label="${magnitude ? (Math.round((angle + 360) % 360) % 360) + ' degrees clockwise from right' : 'No measured direction'}">${icon}</svg>
      <strong>${value}</strong></button>`;
    })
    .join('');
  return `<section class="block"><h2>Water impulses</h2>
    <div class="motor-label"><span>Cell</span><span>Effort</span><span>To water</span></div>
    ${samples}
    ${selected ? choicePanel(selected) : ''}
    <p>Choose a cell to locate it. Arrows show the push on the water this tick, before mixing. A dash means the next step is needed.</p></section>`;
}

// Endpoints stay legible in CSS pixels and begin outside the highlighted
// membrane. Draw the selected vector last, even for an inward-facing jet.
export function dischargeArrow(point, zoom) {
  const flow = motorFlow(point);
  if (!flow || (!flow.x && !flow.y)) return null;
  const magnitude = Math.hypot(flow.x, flow.y);
  const ux = flow.x / magnitude,
    uy = flow.y / magnitude;
  const start = point.radius * 1.48 + 0.25 + 3 / zoom;
  return {
    x: point.pos.x + ux * start,
    y: point.pos.y + uy * start,
    ux,
    uy,
    length: (19 + 30 * Math.min(1, magnitude / 0.18)) / zoom,
  };
}
