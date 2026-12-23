// An optional recurrent controller adjusts a body's inherited oscillator.
// Both the recurrent readouts and individual eye connections can learn.
// No target labels, desired bearings or feeding bonuses.
import { circuitSupply, interruptCommands } from './neuralPower.mjs';
import { POWER_RULES } from './tissuePower.mjs';
import { rebindEyes } from './eyeResponses.mjs';
import { neuralSight, settleEyes } from './eyeMotion.mjs';
import config from '../config.js';
import { NodeType as N } from './constants.js';
import { motorNoise } from '../engine/motorNoise.mjs';
import { TRIAL } from './trialControl.mjs';
import { DEPTH_DRIVE_RULES } from './motionGene.mjs';

const UNITS = 4, STRIDE = 12, OUTPUTS = 2 * UNITS;
// Keep the original recurrent rows and the learned motor pairs at their
// existing addresses. Each unit owns one additional depth input at the end.
const DEPTH = UNITS * STRIDE, EXTENDED = DEPTH + UNITS;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const zeros = n => Array(n).fill(0);

function newborn(gene, received) {
  const inherited = !!received?.some(v => v !== 0);
  return { gene, received: inherited ? received : null, inherited, samples: 0, updates: 0, total: 0, state: null };
}

export function seedModulation(draw, depthDraw) {
  return newborn({
    enabled: draw() < .75, reliance: draw(), plasticity: draw(), retention: draw(),
    network: Array.from({ length: depthDraw ? EXTENDED : DEPTH },
      (_, i) => 2 * (i < DEPTH ? draw() : depthDraw()) - 1),
  });
}

export function neuronCount(body) {
  let count = 0;
  for (const p of body.massPoints) if (p.nodeType === N.NEURON && !p.detached) count++;
  return count;
}

export function activeModulation(body) {
  const g = body.modulation?.gene;
  return !!g?.enabled && g.reliance > 0 && neuronCount(body) > 0;
}

// The donor genome is cached, but its acquired changes must be captured
// separately at each release. Neither memory nor credit follows the grain.
export function transmitModulation(m) {
  if (!m.gene.retention || m[TRIAL]?.noTransmission) return null;
  const offsets = m.state?.weights ?? m.received;
  if (!offsets) return null;
  const copy = offsets.map(v => v * m.gene.retention);
  return copy.some(v => v !== 0) ? copy : null;
}

export function inheritModulation(parent, donorGene, donorChanges, chance, draw) {
  const a = parent.gene;
  const chooseDonor = () => donorGene && draw() < .5;
  function vary(x, range, low) {
    if (chance > 0 && draw() < chance) x += (draw() - draw()) * range;
    return clamp(x, low, 1);
  }
  const fraction = key => vary((chooseDonor() ? donorGene : a)[key], .24, 0);
  const switched = (chooseDonor() ? donorGene : a).enabled;
  const gene = {
    enabled: chance > 0 && draw() < chance ? !switched : switched,
    reliance: fraction('reliance'), plasticity: fraction('plasticity'), retention: fraction('retention'),
    network: zeros(a.network.length),
  };
  const local = transmitModulation(parent), received = zeros(OUTPUTS);
  // Keep an acquired readout with the sensory circuit that produced it.
  for (let u = 0; u < UNITS; u++) {
    const donor = chooseDonor();
    const row = (donor ? donorGene : a).network;
    const changes = donor ? donorChanges : local;
    for (let i = u * STRIDE; i < (u + 1) * STRIDE; i++) gene.network[i] = vary(row[i], .36, -1);
    if (row.length === EXTENDED) gene.network[DEPTH+u] = vary(row[DEPTH+u], .36, -1);
    if (changes) {
      received[2*u] = changes[2*u];
      received[2*u+1] = changes[2*u+1];
    }
  }
  return newborn(gene, received);
}

function firstSample(m) {
  return {
    hidden: zeros(UNITS), trace: zeros(OUTPUTS), weights: m.received?.slice() ?? zeros(OUTPUTS),
    last: -1, balance: 0, mean: 0, drive: 0, turn: 0,
  };
}

// Growth or amputation can remove the entire circuit. If neural tissue
// grows back it starts with the birth weights, never with a stale reward.
export function rebindModulation(body) {
  const m = body.modulation;
  if (body.eyeResponses) rebindEyes(body, !activeModulation(body));
  if (!m?.state) return;
  const width = Math.min(UNITS, 2 * neuronCount(body));
  if (!width) m.state = null;
  else for (let i = width; i < UNITS; i++) {
    m.state.hidden[i] = 0;
    for (let j = 2*i; j <= 2*i+1; j++) {
      m.state.trace[j] = 0;
      m.state.weights[j] = m.received?.[j] ?? 0;
    }
  }
}

// Settle only commands already issued. Construction costs and energy moved
// into descendants are booked separately from the parent's motor outcome.
function settle(body, m, s, width, supply) {
  const balance = body.creatureEnergy + (body.energyTransferredToOffspring ?? 0) + (body.autonomousInvestment ?? 0);
  const age = body.absoluteAgeTicks;
  if (s.last >= 0) {
    const dt = age - s.last;
    const reward = Math.tanh((balance - s.balance) / dt);
    const advantage = reward - s.mean;
    s.mean += .04 * advantage;
    const trial = body[TRIAL];
    const step = .018 * m.gene.plasticity * advantage;
    const eyeStep = step * (supply?.common ?? 1);
    const decay = .94 ** dt;
    let changed = body.eyeResponses && settleEyes(body.eyeResponses, eyeStep, decay, trial?.freezeModulation);
    if (body.dyeReceptors && settleEyes(body.dyeReceptors, eyeStep, decay, trial?.freezeModulation)) changed = true;
    for (let i = 0; i < 2 * width; i++) {
      const gain = supply ? (i < 4 ? supply.first : supply.second) : 1;
      if (!gain) s.trace[i] = 0;
      const next = clamp(s.weights[i] + gain * step * s.trace[i], -2, 2);
      if (next !== s.weights[i]) changed = true;
      if (!trial?.freezeModulation) s.weights[i] = next;
      s.trace[i] *= decay;
    }
    if (changed && trial?.freezeModulation) trial.onFrozen?.();
    else if (changed) {
      m.updates++;
      if (body.observation?.experience) body.observation.experience.updates++;
    }
  }
  s.balance = balance;
  s.last = age;
}

// Keep learned connections and recurrent memory during a supply outage.
// Neither held commands nor eligibility should span a period in which
// the inherited rhythm alone controlled the animal.
export function interruptModulation(body) {
  const s = body.modulation?.state;
  if (!s || s.last < 0) return;
  interruptCommands(body);
  s.last = -1;
  s.drive = s.turn = 0;
  s.trace.fill(0);
  for (const rows of [body.eyeResponses, body.dyeReceptors])
    if (rows) for (const r of rows) r.trace?.fill(0);
}

// Called once per fresh command tick. A cooling motor keeps the previous
// physical command. Delay and contact do not generate extra learning draws.
export function modulate(body, phase, signal, relativeBearing, contact, light, turning, scan, supply = circuitSupply(body), depth = 0) {
  const m = body.modulation, g = m.gene;
  const width = Math.min(UNITS, 2 * neuronCount(body));
  if (!width || !g.enabled || !g.reliance) return;
  if (supply?.common === 0) return interruptModulation(body);
  const s = m.state ??= firstSample(m);
  settle(body, m, s, width, supply);
  const reserve = 2 * body.creatureEnergy / Math.max(1, body.currentMaxEnergy) - 1;
  const x = signal * Math.cos(relativeBearing), y = signal * Math.sin(relativeBearing);
  const sin = Math.sin(phase), cos = Math.cos(phase), w = g.network;
  const noise = key => g.plasticity ? motorNoise(config.EXPLORATION_SEED, body.id, body.absoluteAgeTicks, key) : 0;
  const push = noise(0x41444150), steer = turning ? noise(0x5455524e) : 0;
  const common = supply?.common ?? 1;
  const eyes = scan && neuralSight(body, scan, width, push * common, steer * common);
  let drive = 0, turn = 0;
  for (let u = 0; u < width; u++) {
    const i = STRIDE * u, k = 2 * u, h = s.hidden[u];
    const gain = supply ? (u < 2 ? supply.first : supply.second) : 1;
    if (!gain) continue;
    const input = w[i] + w[i+1]*reserve + (eyes ? eyes.hidden[u] : w[i+2]*x + w[i+3]*y) +
      w[i+4]*contact + w[i+5]*light + w[i+6]*s.mean + w[i+7]*sin + w[i+8]*cos + w[i+9]*h;
    const activation = Math.tanh(w.length === EXTENDED ? input + w[DEPTH+u]*depth : input);
    const state = s.hidden[u] = gain === 1 ? .6*h + .4*activation : h + .4*gain*(activation-h);
    const value = gain * state;
    drive += value * (w[i+10] + s.weights[k]);
    turn += value * (w[i+11] + s.weights[k+1]);
    // Gaussian exploration gives a signed eligibility for each readout.
    // A bearing that no motor sampled cannot receive steering credit.
    s.trace[k] = clamp(s.trace[k] + push*value, -6, 6);
    s.trace[k+1] = clamp(s.trace[k+1] + steer*value, -6, 6);
  }
  const scale = 1 / Math.sqrt(width);
  const strength = g.reliance;
  const jitter = .18 * Math.sqrt(g.plasticity);
  s.drive = strength * Math.tanh(drive * scale + common * (eyes?.drive ?? 0) + common * jitter * push);
  s.turn = turning ? Math.PI * strength * Math.tanh(turn * scale + common * (eyes?.turn ?? 0) + common * jitter * steer) : 0;
  const trial = body[TRIAL];
  if (trial?.silenceModulation && (s.drive || s.turn)) {
    trial.onSilent?.();
    s.drive = s.turn = 0;
  }
  m.samples++;
  m.total += turning ? (Math.abs(s.drive) + Math.abs(s.turn) / Math.PI) * .5 : Math.abs(s.drive);
  return s;
}

export function inspectModulation(body) {
  const m = body.modulation;
  if (!m) return;
  const { enabled, reliance, plasticity, retention } = m.gene;
  const neurons = neuronCount(body), active = enabled && reliance > 0 && neurons > 0;
  return {
    enabled, neurons, active, reliance, plasticity, retention, samples: m.samples, updates: m.updates,
    last: m.state?.last ?? -1, inherited: m.inherited || !!body.eyeResponses?.some(r => r.inherited) ||
      !!body.dyeReceptors?.some(r => r.inherited), influence: m.samples ? m.total / m.samples : 0,
    drive: active && m.state ? m.state.drive : 0, turn: active && m.state ? m.state.turn : 0,
  };
}

function boundedRow(row, n, limit) {
  if (!Array.isArray(row) || row.length !== n) return false;
  for (let i = 0; i < n; i++) if (!Number.isFinite(row[i]) || Math.abs(row[i]) > limit) return false;
  return true;
}
const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;

export function validModulationGene(g, live, rules) {
  const depth = rules === undefined ? g?.network?.length === EXTENDED : rules >= DEPTH_DRIVE_RULES;
  const length = depth ? EXTENDED : DEPTH;
  return !!g && Object.keys(g).length === 5 && typeof g.enabled === 'boolean' &&
    fraction(g.reliance) && fraction(g.plasticity) && fraction(g.retention) &&
    boundedRow(g.network, length, 1) && (!live ||
      (live.network?.length === length && g.enabled === live.enabled && g.reliance === live.reliance && g.plasticity === live.plasticity &&
       g.retention === live.retention && g.network.every((v, i) => v === live.network[i])));
}

export function validTransmission(deltas) {
  return deltas === null || (boundedRow(deltas, OUTPUTS, 2) && deltas.some(v => v !== 0));
}

export function validModulation(body, rules) {
  const m = body.modulation, age = body.absoluteAgeTicks, life = body.observation?.experience;
  if (!m || !validModulationGene(m.gene, undefined, rules) || !validTransmission(m.received) ||
      m.inherited !== (m.received !== null) || !Number.isSafeInteger(m.samples) || m.samples < 0 ||
      m.samples > age || !Number.isSafeInteger(m.updates) || m.updates < 0 ||
      m.updates > Math.max(0, m.samples - 1) || !Number.isFinite(m.total) || m.total < 0 ||
      m.total > m.samples * m.gene.reliance + 1e-7 ||
      (life && (life.updates !== m.updates || m.samples > life.choices))) return false;
  const s = m.state;
  if (s === null) return true;
  return !!s && activeModulation(body) && m.samples > 0 &&
    Number.isSafeInteger(s.last) && s.last < age && Number.isFinite(s.balance) &&
    (s.last >= 0 || ((rules ?? POWER_RULES) >= POWER_RULES && s.last === -1 && s.drive === 0 && s.turn === 0 &&
      Array.isArray(s.trace) && !s.trace.some(Boolean))) &&
    Number.isFinite(s.mean) && Math.abs(s.mean) <= 1 &&
    Number.isFinite(s.drive) && Math.abs(s.drive) <= m.gene.reliance &&
    Number.isFinite(s.turn) && Math.abs(s.turn) <= Math.PI * m.gene.reliance &&
    boundedRow(s.hidden, UNITS, 1) && boundedRow(s.weights, OUTPUTS, 2) && boundedRow(s.trace, OUTPUTS, 6) &&
    s.weights !== m.received && s.trace !== m.received && s.weights !== s.trace;
}
