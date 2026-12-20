import { thrustEffort } from '../full-sim/js/classes/commandFeedback.mjs';
import { idleChance } from '../full-sim/js/classes/motorScore.mjs';
import { projectedMean } from './responses.mjs';

const sigmaFor = (value) => Math.exp(Math.max(-3, Math.min(1, value))) + 1e-6;

function validSample(nd, action) {
  const i = action.outputIndex;
  return (
    Number.isFinite(action.sampledAction) &&
    Number.isFinite(action.mean) &&
    action.mean === nd.rawOutputs[i] &&
    Number.isFinite(nd.rawOutputs[i + 1]) &&
    Math.abs(sigmaFor(nd.rawOutputs[i + 1]) - action.stdDev) < 1e-12
  );
}

// Restore only the final hidden-to-motor connections and biases. The
// same hidden state and the same sensory history still drive the cell.
function reference(nd, action, chance) {
  const i = action.outputIndex;
  const { weightsHO, biasesO } = nd.innatePolicy;
  const input = nd.hiddenState;
  let mean = 0,
    scale = 0;
  const a = weightsHO[i],
    b = weightsHO[i + 1];
  if (a?.length !== input.length || b?.length !== input.length) return NaN;
  for (let h = 0; h < input.length; h++) {
    mean += a[h] * input[h];
    scale += b[h] * input[h];
  }
  mean = projectedMean(nd.temporal, action, mean + biasesO[i], nd.temporal?.weights);
  const sigma = sigmaFor(scale + biasesO[i + 1]);
  if (chance) chance.push(idleChance(mean, sigma), idleChance(action.mean, action.stdDev));
  // Scale can itself change. Keep the standard normal draw, not the
  // additive residual. This form gives exact identity for an unchanged row.
  const z = (action.sampledAction - action.mean) / action.stdDev;
  return action.sampledAction + (mean - action.mean) + z * (sigma - action.stdDev);
}

// Only this exact organ's two fresh samples can support the comparison.
// During a remodel the training window can still contain earlier actions
// even after rawOutputs has been invalidated. A held impulse is no sample.
export function motorChoice(body, p, sample) {
  if (p.nodeType !== 5 && p.nodeType !== 7) return;
  const brain = body.brain,
    nd = brain?.brainNode?.neuronData;
  if (!nd?.innatePolicy?.weightsHO || !nd.hiddenState || !Number.isFinite(brain.heading)) return;
  if (
    !nd.pendingState ||
    !nd.rawOutputs ||
    !nd.currentFrameActionDetails?.length ||
    !nd.policyLayout?.outputs ||
    !nd.innatePolicy.biasesO ||
    !body.massPoints.includes(brain.brainNode)
  )
    return null;
  const keys = nd.policyLayout.outputs;
  const prefix = p.policyOrigin + '/' + (p.nodeType === 7 ? '7/JET/' : '5/SWIMMER/');
  const i = keys.indexOf(prefix + '0');
  if (
    i < 0 ||
    i % 2 ||
    keys[i + 1] !== prefix + '1' ||
    keys[i + 2] !== prefix + '2' ||
    keys[i + 3] !== prefix + '3'
  )
    return null;
  for (let k = i; k < i + 4; k++)
    if (keys.indexOf(keys[k]) !== k || keys.indexOf(keys[k], k + 1) !== -1) return null;
  const actions = nd.currentFrameActionDetails;
  const j = actions.findIndex((a) => a?.outputIndex === i || a?.outputIndex === i + 2);
  if (j < 0 || actions[j].outputIndex !== i || actions[j + 1]?.outputIndex !== i + 2) return null;
  const effort = actions[j],
    direction = actions[j + 1];
  if (!validSample(nd, effort) || !validSample(nd, direction)) return null;
  for (let k = j + 2; k < actions.length; k++)
    if (actions[k]?.outputIndex === i || actions[k]?.outputIndex === i + 2) return null;
  const angle = direction.sampledAction + brain.heading;
  const stored = p.nodeType === 7 ? p.jetData?.currentAngle : p.swimmerActuation?.angle;
  if (
    angle !== stored ||
    !Number.isFinite(p.currentExertionLevel) ||
    Math.abs(thrustEffort(nd, effort.sampledAction) - p.currentExertionLevel) > 1e-12
  )
    return null;
  const chance = nd.restingThrust ? [] : undefined;
  const baseline = reference(nd, effort, chance);
  if (!Number.isFinite(baseline)) return null;
  const values = [thrustEffort(nd, baseline), reference(nd, direction) + brain.heading, angle];
  if (chance) values.push(...chance);
  if (sample && chance && p.currentExertionLevel > 0)
    sample.direction = { mean: direction.mean + brain.heading, sigma: direction.stdDev };
  return values.every(Number.isFinite) ? values : null;
}

// The offline converter can discard an entire brain's innate matrices
// immediately after decoding the specimen. Keep the two commands and,
// where zero effort is possible, their probabilities of resting.
const frozen = new WeakMap();
export function retainMotorChoices(body) {
  for (const p of body.massPoints)
    if (p.nodeType === 5 || p.nodeType === 7) {
      const sample = {};
      const choice = motorChoice(body, p, sample);
      if (choice !== undefined) frozen.set(p, { choice, ...sample });
    }
}
export function inspectChoice(body, p, sample) {
  const saved = frozen.get(p);
  if (!saved) return motorChoice(body, p, sample);
  if (sample && saved.direction) sample.direction = { ...saved.direction };
  return saved.choice?.slice() ?? saved.choice;
}

const degrees = (n) => (n * 180) / Math.PI;
const bearing = (n) => (Number((((degrees(n) % 360) + 360) % 360).toFixed(1)) % 360) + '°';
function signed(n) {
  const val = Number(n.toFixed(1));
  return (val > 0 ? '+' : '') + val;
}
function arrow(effort, angle, limit, color, dashed) {
  if (!effort) return '';
  const end = (51 * effort) / limit;
  const x = 60 + end * Math.cos(angle),
    y = 60 + end * Math.sin(angle);
  return (
    '<g stroke="' +
    color +
    '" stroke-width="' +
    (dashed ? 3.8 : 2.4) +
    '"><path d="M60 60L' +
    x.toFixed(2) +
    ' ' +
    y.toFixed(2) +
    '" ' +
    (dashed ? 'stroke-dasharray="4 3"' : '') +
    '/>' +
    '<circle cx="' +
    x.toFixed(2) +
    '" cy="' +
    y.toFixed(2) +
    '" r="' +
    (dashed ? 4.5 : 2.2) +
    '" fill="' +
    (dashed ? 'none' : color) +
    '"/></g>'
  );
}
function idleComparison(genetic, live) {
  if (!(genetic >= 0 && genetic <= 1 && live >= 0 && live <= 1)) return '';
  const percent = p => p < .001 ? '&lt;0.1%' : p > .999 ? '&gt;99.9%' : (p*100).toFixed(1)+'%';
  const line = (label, p, color) => `<div><span>${label}</span>
    <i><i style="width:${100*p}%;background:${color}"></i></i><b>${percent(p)}</b></div>`;
  return `<div class="idle-chance"><h3>Chance of zero effort</h3>
    ${line('Genetic',genetic,'#8ecaff')}${line('Live',live,'#ffde88')}
    <p>For this decision, before the random draw.</p></div>`;
}

// Probability mass in a 60-degree arc centered on the circular mean.
// Include full turns on both sides, even at the broadest allowed scale.
export function withinThirty(sigma) {
  const h = Math.PI / 6;
  let p = 1 - 2 * idleChance(h, sigma);
  for (let k = 1; k <= 4; k++) {
    const a = k * 2 * Math.PI;
    p += 2 * (idleChance(a-h,sigma) - idleChance(a+h,sigma));
  }
  return p;
}

function directionPanel(row) {
  if (!row.direction || !(row.command > 0 && row.command <= 1) || row.choice.length !== 5) return '';
  const actual = row.choice[2];
  const { mean, sigma } = row.direction;
  if (!Number.isFinite(sigma) || !(sigma >= sigmaFor(-3) && sigma <= sigmaFor(1)) || !Number.isFinite(mean)) return '';
  // Sample the wrapped probability density on a circle. The outline shows
  // the shape relative to its own peak. The printed probability integrates
  // the entire highlighted arc independently of the drawing resolution.
  const density = a => {
    let p = 0;
    for (let k = -4; k <= 4; k++) p += Math.exp(-.5 * ((a+k*2*Math.PI)/sigma)**2);
    return p;
  };
  const peak = density(0);
  let path = '';
  for (let i = -72; i < 72; i++) {
    const a = i*Math.PI/72, r = 12 + 38*density(a)/peak;
    path += (path ? 'L' : 'M') + (r*Math.cos(a)).toFixed(2) + ' ' + (r*Math.sin(a)).toFixed(2);
  }
  const deg = a => degrees(a % (2*Math.PI)).toFixed(3);
  const chance = withinThirty(sigma);
  const percent = chance > .9995 ? '&gt;99.9%' : (chance*100).toFixed(1)+'%';
  return `<div class="direction-spread"><h3>Direction before the draw</h3>
    <div class="choice-pair"><svg viewBox="-60 -60 120 120" aria-hidden="true">
      <circle r="51" fill="#0d1c2d" stroke="#345468"/><path d="M-51 0H51M0 -51V51" stroke="#294458"/>
      <g transform="rotate(${deg(mean)})">
        <path d="${path}Z" stroke="#65dbc0" stroke-width="1.5" fill="#60d6c3" fill-opacity=".16"/>
        <path d="M0 0L44.167 -25.5A51 51 0 0 1 44.167 25.5Z" fill="#6ee3c9" fill-opacity=".25"/>
        <path d="M0 0H51" stroke="#91f6db" stroke-width="2" stroke-dasharray="3 2"/>
      </g>
      <g transform="rotate(${deg(actual)})"><path d="M0 0H50" stroke="#ffde88" stroke-width="2"/><circle cx="50" r="4" fill="#ffde88"/></g>
      <circle r="2.7" fill="#edfaff"/>
    </svg><div><span>Mean ${bearing(mean)}</span><b>${percent} within ±30°</b>
      <span>Issued direction</span><b>${bearing(actual)}</b></div></div>
    <p>Mint extends farther in more likely directions. The shaded sector spans 30° either side of the mean. Odds assume a stroke.</p></div>`;
}

export function choicePanel(row) {
  if (row.choice === undefined) return '';
  if (
    !Array.isArray(row.choice) ||
    (row.choice.length !== 3 && row.choice.length !== 5) ||
    !row.choice.every(Number.isFinite) ||
    !Number.isFinite(row.command) ||
    row.choice[0] < 0 ||
    row.choice[0] > 1
  )
    return '<div class="motor-choice waiting">No fresh neural command for this cell in this sample.</div>';
  const [effort, angle, actual] = row.choice;
  const limit = Math.max(0.1, Math.ceil(Math.max(row.command, effort) * 10) / 10);
  const delta = Math.atan2(Math.sin(actual - angle), Math.cos(actual - angle));
  const turn = effort && row.command ? '　Turn ' + signed(degrees(delta)) + '°' : '';
  const value = (n, a) => n ? (n * 100).toFixed(1) + '% · ' + bearing(a) : 'Idle';
  return `<div class="motor-choice"><h3>Neural command</h3>
    <div class="choice-pair"><svg viewBox="0 0 120 120" aria-hidden="true">
    <g fill="none" stroke="#345468"><circle cx="60" cy="60" r="51"/><circle cx="60" cy="60" r="25.5"/>
    <path d="M6 60H114M60 6V114"/></g>
    ${arrow(effort, angle, limit, '#8ecaff', true)}${arrow(row.command, actual, limit, '#ffde88', false)}
    <circle cx="60" cy="60" r="2.4" fill="#f3fafc"/></svg>
    <div><span>Genetic weights</span><b>${value(effort, angle)}</b>
    <span>Live weights</span><b>${value(row.command, actual)}</b></div></div>
    <div class="choice-shift">Effort ${signed((row.command - effort) * 100)} pts${turn}</div>
    ${idleComparison(row.choice[3],row.choice[4])}
    <p>Outer ring at ${Math.round(limit * 100)}% effort. Angles run clockwise from right. ${row.jet ? 'The jet aims water along its command.' : 'The swimmer pushes water the opposite way.'}</p>
    <p>Only the final motor connections and biases change. Both readings use the same neural state, sensory history and random draw.</p>
    ${directionPanel(row)}</div>`;
}
