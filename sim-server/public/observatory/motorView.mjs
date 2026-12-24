import { TOUCH_RULES, expressedTouch, lastTouch } from '../full-sim/js/classes/touchResponse.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { motorDepth, motorOffset } from '../full-sim/js/classes/geneticMotion.mjs';
import { pathPanel } from './lifePathView.mjs';
import { WIDTH, HEIGHT } from './dimensions.mjs';
import { strokeShare } from '../full-sim/js/classes/propulsion.mjs';
import { inspectChoice, choicePanel } from './motorChoice.mjs';
import { AGING_JET_RULES, senescenceScale } from '../full-sim/js/classes/senescence.mjs';
import { motorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { motorReachPanel } from './motorReach.mjs';
import { MOTOR_GAIN_RULES } from '../full-sim/js/classes/motorGains.mjs';
import { BEARING_RULES } from '../full-sim/js/classes/eyeResponses.mjs';
import { changedSample, inheritedInputs, inspectLocalMotor, localComparison } from './localMotorView.mjs';

// The startup grid is square in cells and rectangular in world units.
// Rules 62 convert a physical impulse to grid components at injection.
// Undo that conversion for directions. Keep the measured grid magnitude.
export function dischargeBearing(flow, rules) {
  return rules >= 62 ? Math.atan2(flow.y * HEIGHT, flow.x * WIDTH) : Math.atan2(flow.y, flow.x);
}

// Use each point’s implicit velocity and mass, not consecutive geometric
// centers. The latter can jump just because an animal grew or lost a cell.
export function inspectMotion(body) {
  if (body.waterCoupling === undefined) return;
  let m = 0, dx = 0, dy = 0;
  for (const p of body.massPoints) {
    m += p.mass;
    dx += p.mass * (p.pos.x - p.prevPos.x);
    dy += p.mass * (p.pos.y - p.prevPos.y);
  }
  if (!(m > 0)) return;
  // The stored observation predates this tick's motor impulse. Looking
  // at the current positions would show the brain one tick into its future.
  const nd = body.brain?.brainNode?.neuronData;
  const k = nd?.motionStart;
  const sensed = k !== undefined && nd.pendingState && nd.rawOutputs
    ? Array.from(nd.pendingState.slice(k, k + 3))
    : null;
  return {
    vx: 60 * dx / m, vy: 60 * dy / m, coupling: body.waterCoupling,
    share: strokeShare(body.motorImpulseMagnitudeCap),
    ...(sensed ? { sensed } : {}),
    ...(sensed && body.restAxis !== undefined && Number.isFinite(body.brain.heading)
      ? { forward: body.brain.heading } : {}),
  };
}

function motionInputs(sensed) {
  if (sensed?.length !== 3 || !sensed.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)) return '';
  const row = (v, low, high) => {
    const length = 50 * Math.abs(v);
    const label = Math.abs(v) < .005 ? '0.00' : (v < 0 ? '−' : '+') + Math.abs(v).toFixed(2);
    return `<div><span>${low}</span><i aria-hidden="true"><b style="left:${v < 0 ? 50 - length : 50}%;width:${length}%"></b></i>
      <span>${high}</span><output>${label}</output></div>`;
  };
  return `<div class="motion-senses">
    <h3>Motion sensed by the brain</h3>
    ${row(sensed[0], 'Back', 'Forward')}
    ${row(sensed[1], 'Left', 'Right')}
    ${row(sensed[2], 'Turn left', 'Turn right')}
    <p>Signals from −1 to +1 just before the last decision. They include drift and impacts.</p>
  </div>`;
}

export function motionPanel(motion, path, pin) {
  if (!motion) return '';
  const { vx, vy, coupling, share } = motion;
  if (![vx, vy, coupling, share].every(Number.isFinite)) return '';
  const speed = Math.hypot(vx, vy);
  const bearing = (360 + Math.atan2(vy, vx) * 180 / Math.PI) % 360;
  const direction = speed < .005 ? 'At rest' : Math.round(bearing) % 360 + ' degrees clockwise from right';
  const arrow = speed < .005 ? '' :
    '<path transform="rotate(' + bearing + ' 32 32)" d="M32 32H53M45 25L53 32L45 39"/>';
  const forward = Number.isFinite(motion.forward) && Math.abs(motion.forward) <= Math.PI
    ? (360 + motion.forward * 180 / Math.PI) % 360 : null;
  const axis = forward === null ? '' :
    '<path transform="rotate(' + forward + ' 32 32)" d="M63 32L54 27L54 37Z" fill="#ffd08a" stroke="#102634"/>';
  const label = forward === null ? direction :
    'Travel now, ' + direction + '. Forward at last decision, ' + Math.round(forward) % 360 + ' degrees clockwise from right';
  return `<section class="block movement">
    <div><h2>Body motion</h2><strong>${speed.toFixed(2)} <small>units/s</small></strong>
    <small>Center of mass</small></div>
    <svg role="img" aria-label="${label}" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="29" fill="#102634" stroke="#35526b"/>
      <path d="M3 32H61M32 3V61" stroke="#365367" stroke-dasharray="2 3"/>
      <g fill="none" stroke="#80efcf" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5">${arrow}</g>
      ${axis}<circle cx="32" cy="32" r="2.6" fill="#d7fff4"/>
    </svg>
    ${forward === null ? '' : `<div class="bearing-key">
      <span><i aria-hidden="true">→</i>Travel now</span>
      <span><i aria-hidden="true">▸</i>Forward at last decision</span>
    </div>`}
    <div class="reading"><span>Water coupling</span><b>${(coupling * 100).toFixed(1)}%</b></div>
    <div class="reading"><span>Thrust shared across body</span><b>${(share * 100).toFixed(1)}%</b></div>
    <p>Lower coupling means less drift with the current and a longer glide after a push.</p>
    ${pathPanel(path, pin)}
    ${motionInputs(motion.sensed)}</section>`;
}

// Only the selected body carries its command alongside physical output.
// Copies keep a later tick from rewriting the inspection being displayed.
export function inspectMotors(body, fluid) {
  const rows = [];
  for (let index = 0; index < body.massPoints.length; index++) {
    const p = body.massPoints[index];
    if (p.nodeType !== 5 && p.nodeType !== 7) continue;
    const flow = motorFlow(p);
    const sample = {};
    const choice = inspectChoice(body, p, sample);
    const contact = lastTouch(p);
    const local = body.motionGene && inspectLocalMotor(p);
    // A motor fires before cell ages advance. Recover the scale for that
    // exact impulse, including on a restored sample. Avoid a new save field.
    const priorRenewal = (p.renewedTicks ?? 0) - (p.renewalStep ?? 0);
    const scale = flow && p.ageTicks > 0 && p.maxAgeTicks > 0
      ? senescenceScale(p.ageTicks - 1 - priorRenewal, p.maxAgeTicks) : 1;
    rows.push({
      ...(choice === undefined ? {} : { choice, ...sample }),
      ...(scale < 1 ? { ageScale: scale } : {}),
      index,
      key: 'motor-' + encodeURIComponent(p.policyOrigin ?? index),
      jet: p.nodeType === 7,
      ...(body.motionGene && { offset: motorOffset(p, body.motionGene) }),
      // Sample at the displayed pose. A held command may have been
      // issued on another tile, even when its effort hasn't changed.
      ...(body.motionGene?.depthDrive !== undefined && !p.detached && fluid?.depthField && {
        depth: motorDepth(fluid, p),
      }),
      ...(local && { local }),
      ...(body.motionGene && !p.detached && Number.isFinite(p.touchBias) && {
        touch: expressedTouch(2 * body.motionGene.touch - 1, p.touchBias),
        ...(contact && {contact:{...contact}}),
      }),
      command: p.currentExertionLevel || 0,
      flow: flow ? { ...flow } : null,
    });
  }
  return rows;
}

// A foot can request effort while submerged. That command has no traction or stroke bill.
// Preserve both values independently of the water discharge diagnostics.
export function inspectFeet(body, fluid) {
  const rows = [];
  for (let index = 0; index < body.massPoints.length; index++) {
    const p = body.massPoints[index];
    if (p.nodeType !== NodeType.FOOT || !p.footActuation) continue;
    const { angle, magnitude } = p.footActuation;
    rows.push({
      index, key: 'motor-' + encodeURIComponent(p.policyOrigin ?? index), foot: true,
      angle, magnitude, effort: p.currentExertionLevel ?? 0,
      ...(body.motionGene && {
        offset: motorOffset(p, body.motionGene),
        touch: expressedTouch(2 * body.motionGene.touch - 1, p.touchBias),
        ...(fluid?.depthField && !p.detached && { depth: motorDepth(fluid, p) }),
      }),
    });
  }
  return rows;
}

export function pinnedMotor(world, body, pin) {
  if (!body || !pin?.startsWith('motor-') || (world.buffers && world.selectedId !== body.id)) return null;
  const match = m => m.key === pin;
  const row = world.buffers
    ? world.development?.motors?.find(match) ?? world.development?.feet?.find(match)
    : inspectMotors(body).find(match) ?? inspectFeet(body).find(match);
  return row ? body.massPoints[row.index] : null;
}

function motorAge(row, rules) {
  const k = row.ageScale;
  if (!row.flow || !(rules >= AGING_JET_RULES) || !Number.isFinite(k) || k < 0.2 || k >= 1) return '';
  const pct = value => (100 * value).toFixed(1) + '%';
  const bar = (title, value) => `<div class="age-row"><span>${title}</span>
    <div class="age-track"><i style="width:${pct(value)}"></i></div><b>${pct(value)}</b></div>`;
  return `<div class="motor-age">
    <h3>Effect of cell age</h3>
    ${bar('Strength', k)}
    ${bar('Effort cost', k * k)}
    <p>Relative to a young cell given the same command, before dye and current effects.</p></div>`;
}

function touchLabel(value) {
  if (!Number.isFinite(value) || Math.abs(value)>1) return '';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const strength = Math.abs(value);
  const text = !strength ? '0' : strength < .001 ? strength.toPrecision(2) : strength.toFixed(3);
  return `<small class="motor-touch" data-sign="${Math.sign(value)}">Touch ${sign}${text}</small>`;
}

export function touchSample(row, tick, rules) {
  const c = row.contact;
  if (!c) return '<p>No contact sampled by this motor since the world was started or loaded.</p>';
  const matches = (effort, drive) => Number.isFinite(effort) && effort>=0 && effort<=1 &&
    Math.abs(effort - Math.max(0, Math.tanh(drive))) < 1e-12;
  if (!Number.isSafeInteger(c.tick) || c.tick < 1 || !(c.tick <= tick) ||
      ![c.touch, c.base].every(v=>Number.isFinite(v) && Math.abs(v)<=1) ||
      c.touch !== row.touch || !Number.isFinite(c.other) ||
      !matches(c.command,c.other+c.touch) || !matches(c.reference,c.other+c.base) ||
      !matches(c.without,c.other)) return '';
  const bar = (label, value) =>
    `<div class="touch-reading"><span>${label}</span><span><i style="width:${100*value}%"></i></span><b>${(100*value).toFixed(1)}%</b></div>`;
  return `<div class="touch-sample"><h3>Contact at tick ${c.tick.toLocaleString('en-US')}</h3>
    ${bar(rules>=BEARING_RULES?'Rhythm effort':'Actual command',c.command)}
    ${c.touch === c.base ? '' : bar('Shared response',c.reference)}
    ${bar('No local touch',c.without)}
    <p>${rules>=BEARING_RULES?'The first bar shows effort before adding the push from each eye.':'Only the first command reached the motor.'} ${c.touch === c.base
      ? 'This cell uses the shared response.'
      : 'The shared response skips this cell’s adjustment.'}
    The last calculation omits its touch input. All keep the same rhythm, vision and brain signals.</p></div>`;
}

export function motorPanel(rows, pin, rules, reach, tick) {
  if (!rows?.length) return '';
  const selected = rows.find((row) => row.key === pin);
  const local = rules >= TOUCH_RULES && rows.some(r=>Number.isFinite(r.touch) && Math.abs(r.touch)<=1);
  const vision = rules >= MOTOR_GAIN_RULES && rows.some(r=>r.local);
  const inherited = vision && selected?.local;
  const sample = inherited && changedSample(inherited,tick,true,false);
  const samples = rows
    .map(({ key, index, jet, command, flow, touch }) => {
      const magnitude = flow && Math.hypot(flow.x, flow.y);
      const label = jet ? 'Jet' : 'Swimmer';
      const response = local ? touchLabel(touch) : '';
      const angle = magnitude ? (dischargeBearing(flow, rules) * 180) / Math.PI : 0;
      const icon = magnitude
        ? '<path transform="rotate(' + angle + ' 12 12)" d="M5 12H19M13 6L19 12L13 18"/>'
        : '<circle cx="12" cy="12" r="2"/>';
      const value = !flow ? '—' : !magnitude ? 'Idle' : magnitude < 0.001 ? '&lt;.001' : magnitude.toFixed(3);
      return `<button class="motor-sample" data-motor="${key}" aria-pressed="${pin === key}" title="Locate cell ${index + 1} in the water">
      <span>${label} ${index + 1}${response}</span><span>${Math.round(command * 100)}%</span>
      <svg viewBox="0 0 24 24" role="img" aria-label="${magnitude ? (Math.round((angle + 360) % 360) % 360) + ' degrees clockwise from right' : 'No measured direction'}">${icon}</svg>
      <strong>${value}</strong></button>`;
    })
    .join('');
  return `<section class="block" id="motorResponses"><h2>Water impulses</h2>
    ${vision ? '<p>Select a motor to see how it responds to particles and other bodies in sight. ↑ and + raise drive. ↓ and − lower it.</p>' :
      local ? '<p>When this cell feels contact, its inherited response adds to (+) or reduces (−) the drive for its next stroke. The rhythm and other inputs still matter.</p>' : ''}
    <div class="motor-label"><span>Cell</span><span>Effort</span><span>To water</span></div>
    ${samples}
    ${inherited ? inheritedInputs(inherited,true,false) : ''}
    ${sample ? localComparison(sample,(selected.jet?'Jet ':'Swimmer ')+(selected.index+1),false,rules>=BEARING_RULES) : ''}
    ${selected && local ? touchSample(selected, tick, rules) : ''}
    ${selected ? motorAge(selected, rules) + choicePanel(selected) : ''}
    ${motorReachPanel(reach)}
    <p>Choose a cell to locate it. ${vision?'The arrow beside effort shows':'Arrows show'} the push on the water this tick, before mixing. A dash means the next step is needed.</p></section>`;
}

// Endpoints stay legible in CSS pixels and begin outside the highlighted
// membrane. Draw the selected vector last, even for an inward-facing jet.
export function dischargeArrow(point, zoom, rules) {
  const flow = motorFlow(point);
  if (!flow || (!flow.x && !flow.y)) return null;
  const magnitude = Math.hypot(flow.x, flow.y);
  const angle = dischargeBearing(flow, rules);
  const ux = rules >= 62 ? Math.cos(angle) : flow.x / magnitude,
    uy = rules >= 62 ? Math.sin(angle) : flow.y / magnitude;
  const start = point.radius * 1.48 + 0.25 + 3 / zoom;
  return {
    x: point.pos.x + ux * start,
    y: point.pos.y + uy * start,
    ux,
    uy,
    length: (19 + 30 * Math.min(1, magnitude / 0.18)) / zoom,
  };
}
