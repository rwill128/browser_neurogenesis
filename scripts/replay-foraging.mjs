// Fork the original ocean around a single animal. All interventions are
// confined to this offline process. Never write back to a source world.
import assert from 'node:assert/strict';
import { advance, digest } from './replay-world.mjs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
import { parameters, trainBatch } from './replay-learning.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { NodeType, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { Propulsion } from '../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { philox4x32 } from '../sim-server/public/full-sim/js/engine/counterRandom.mjs';

// Supply a blank reading for the selected particle eyes without changing
// the optical search, substituting another target or removing the food.
export function blankTarget(eyes, gather) {
  const previous = eyes.map(p => ({
    seesTarget: p.seesTarget, nearestTargetDirection: p.nearestTargetDirection,
    nearestTargetMagnitude: p.nearestTargetMagnitude, eyeTransmission: p.eyeTransmission,
    eyeDyeIndex: p.eyeDyeIndex,
  }));
  try {
    for (const eye of eyes) Object.assign(eye, { seesTarget: false, nearestTargetDirection: 0,
      nearestTargetMagnitude: 0, eyeTransmission: 0, eyeDyeIndex: -1 });
    return gather();
  } finally {
    eyes.forEach((p, i) => Object.assign(p, previous[i]));
  }
}

const looseImage = p => p.nodeType === NodeType.EYE && p.eyeTargetType === EyeTargetType.PARTICLE &&
  p.seesTarget && p.eyeSeedCoat === -1;

// Rotate the signed eye angle and both continuous components together.
// Both eyes retain the same angular relationship within a 12-tick block.
// Range, detection, dye, local water, seeds and other animals are unchanged.
export function gatherWithRotation(points, rotation, gather) {
  const saved = [];
  try {
    for (const p of points) {
      if (!looseImage(p)) continue;
      const old = p.nearestTargetDirection;
      saved.push([p, old]);
      if (!rotation) continue;
      const a = old + rotation;
      p.nearestTargetDirection = a >= Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a;
    }
    return gather(saved.length);
  } finally {
    for (const [p, angle] of saved) p.nearestTargetDirection = angle;
  }
}

export function rotationFor(vision, offset, key, id) {
  if (vision === 'reverse') return Math.PI;
  if (vision === 'accurate') return 0;
  assert.equal(vision, 'scramble');
  const words = new Uint32Array(4), block = Math.floor(offset / 12);
  philox4x32(block | 0, Math.floor(block / 2 ** 32), id | 0, Math.floor(id / 2 ** 32), key, 0x53494748, words);
  return ((words[0] + .5) / 2 ** 32 * 2 - 1) * Math.PI;
}

// A newborn's initial policy includes all transmissions from its parents.
// Compare only unchanged wiring. Refuse a transplant by shape alone.
export function wiring(nd) {
  return {
    origin: nd.controllerOrigin, layout: nd.policyLayout, hidden: nd.hiddenLayerSize,
    local: nd.localMemory?.rows.map(r => r.offset),
    slots: nd.temporal?.slots, products: nd.temporal?.products, gene: nd.temporal?.gene,
  };
}
function subject(w, id) {
  const b = w.living.get(id), nd = b?.brain?.brainNode?.neuronData;
  assert.ok(w.rules >= 99 && nd?.weightsHH && nd.outputVectorSize, 'Expected a living recurrent animal, rules 99+');
  assert.ok(b.massPoints.some(p => p.nodeType === NodeType.EYE && p.eyeTargetType === EyeTargetType.PARTICLE),
    'No particle eye on #' + id);
  return { b, nd };
}
export function identity(w, b) {
  return [w.seed, w.scale, w.habitat, w.rules, b.id, b.parentBodyId, b.pollenParentId, b.observation.tick];
}
async function receipt(open, file, id, reference, gpu) {
  const w = await open(file);
  try {
    const { b, nd } = subject(w, id);
    assert.equal(b.absoluteAgeTicks, 0, 'Use an admission save from before the first choice');
    assert.equal(b.observation.experience.choices, 0);
    assert.equal(nd.learningUpdates, 0);
    assert.equal(w.tick + reference.age, reference.start, 'Admission tick does not match age');
    const saved = { who: identity(w, b), wiring: structuredClone(wiring(nd)),
      rows: parameters(nd).map(r => r.slice()), digest: await digest(w) };
    // Two branches can share IDs, parents and layouts. Require this exact
    // admission world to reproduce the entire later world, including memory.
    const layout = nd.policyLayout;
    while (w.tick < reference.start) {
      await advance(w, gpu);
      assert.ok(w.living.get(id) === b && b.brain?.brainNode?.neuronData === nd && nd.policyLayout === layout,
        'Controller or layout replaced since admission');
    }
    assert.equal(await digest(w), reference.initial, 'Admission does not reproduce this world');
    return saved;
  } finally { w.dispose(); }
}
function checkMatch(w, b, nd, birth) {
  assert.deepEqual(identity(w, b), birth.who);
  assert.deepEqual(wiring(nd), birth.wiring);
  const rows = parameters(nd);
  assert.equal(rows.length, birth.rows.length);
  for (let i = 0; i < rows.length; i++) assert.equal(rows[i].length, birth.rows[i].length);
  return rows;
}

function instrument(w, b, trial, stats, witness) {
  const gather = Brain.prototype._gatherBrainInputs, act = Brain.prototype._applyBrainActionsToPoints;
  const train = Brain.prototype._trainRecurrentPolicy, kick = Propulsion.prototype.recoil;
  const eaten = new Set();
  assert.ok(!('onParticleBite' in b));
  Object.defineProperty(b, 'onParticleBite', { configurable: true, value(point, particle, amount) {
    witness?.bite(w, point, particle, amount);
    const type = particle.detritusEnergy === undefined ? 'plankton' : 'detritus';
    const r = stats[type];
    if (!eaten.has(particle)) {
      r.distinct++;
      eaten.add(particle);
    }
    r.bites++;
    r.energy += amount;
    r.first ??= w.tick;
  } });
  Brain.prototype._gatherBrainInputs = function (...args) {
    if (this.softBody !== b) return gather.apply(this, args);
    witness?.input(w, b);
    if (trial.vision === 'blank') {
      const eyes = b.massPoints.filter(p => looseImage(p) && (!witness?.selectEye || witness.selectEye(p)));
      if (eyes.length) stats.sightTicks++;
      return blankTarget(eyes, () => gather.apply(this, args));
    }
    const angle = rotationFor(trial.vision, w.tick - stats.start - 1, trial.key, b.id);
    return gatherWithRotation(b.massPoints, angle, n => {
      if (n) stats.sightTicks++;
      return gather.apply(this, args);
    });
  };
  Brain.prototype._applyBrainActionsToPoints = function (dt) {
    if (this.softBody !== b) return act.call(this, dt);
    const original = config.EXPLORATION_SEED;
    try {
      config.EXPLORATION_SEED = trial.key;
      const result = act.call(this, dt);
      const nd = this.brainNode.neuronData, keys = motorKeys(nd.policyLayout.outputs);
      for (const d of nd.currentFrameActionDetails) {
        const e = motorNoise(trial.key, b.id, b.absoluteAgeTicks, keys[d.outputIndex >>> 1]);
        assert.equal(d.sampledAction, e * d.stdDev + d.mean);
        witness?.command?.(nd.policyLayout.outputs[d.outputIndex], d.sampledAction);
        stats.draws++;
      }
      return result;
    } finally { config.EXPLORATION_SEED = original; }
  };
  Brain.prototype._trainRecurrentPolicy = function (nd) {
    if (this.softBody !== b || trial.policy === 'online') return train.call(this, nd);
    if (trainBatch(nd, () => train.call(this, nd), true)) stats.withheld++;
  };
  Propulsion.prototype.recoil = function (p, out, dt) {
    if (this.points === b.massPoints && !p.isFixed && p.invMass > 0) {
      if (trial.noRecoil || witness?.omitPush?.(w,b,p)) {
        stats.suppressed++;
        return;
      }
      stats.impulses++;
    }
    return kick.call(this, p, out, dt);
  };
  return () => {
    delete b.onParticleBite;
    Brain.prototype._gatherBrainInputs = gather;
    Brain.prototype._applyBrainActionsToPoints = act;
    Brain.prototype._trainRecurrentPolicy = train;
    Propulsion.prototype.recoil = kick;
  };
}

const meal = () => ({ energy: 0, distinct: 0, bites: 0, first: null });
export async function trialRun(open, options, trial, birth, reference) {
  const { source, id, ticks, gpu } = options;
  const w = await open(source);
  let restore;
  try {
    const { b, nd } = subject(w, id);
    const initial = await digest(w);
    if (reference) assert.equal(initial, reference.initial, 'World changed between trials');
    if (birth) {
      const rows = checkMatch(w, b, nd, birth);
      if (trial?.policy === 'birth' || trial?.policy === 'earlier') {
        for (let i = 0; i < rows.length; i++)
          for (let j = 0; j < rows[i].length; j++) rows[i][j] = birth.rows[i][j];
      }
    }
    const { path, experience } = b.observation;
    const cost = () => b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes;
    const propulsion = cost(), transfers = b.energyTransferredToOffspring ?? 0;
    const eating = b.energyGainedFromEating, seeds = b.observation.seedIntake ?? 0;
    const updates = experience.updates, length = path.length, start = w.tick;
    const stats = { id, start, age: b.absoluteAgeTicks, ticks, initial, ...trial,
      initialReserve: b.creatureEnergy, initialCapacity: b.currentMaxEnergy,
      plankton: meal(), detritus: meal(), sightTicks: 0, impulses: 0, suppressed: 0, withheld: 0, draws: 0, death: null };
    if (birth?.digest) stats.admission = birth.digest;
    if (trial) restore = instrument(w, b, trial, stats, options.witness);
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      if (!w.living.has(id)) stats.death ??= w.tick;
      options.witness?.frame(w, b);
    }
    stats.seeds = (b.observation.seedIntake ?? 0) - seeds;
    stats.motorCost = cost() - propulsion;
    stats.transferred = (b.energyTransferredToOffspring ?? 0) - transfers;
    stats.finalReserve = stats.death === null ? b.creatureEnergy : null;
    stats.finalCapacity = stats.death === null ? b.currentMaxEnergy : null;
    stats.updates = experience.updates - updates;
    stats.travel = path.length - length;
    if (trial) {
      const gain = b.energyGainedFromEating - eating;
      assert.ok(Math.abs(gain - stats.seeds - stats.plankton.energy - stats.detritus.energy)
        <= 1e-8 * Math.max(1, gain), 'Unreconciled eating');
    }
    restore?.();
    restore = null;
    stats.endHash = await digest(w);
    return stats;
  } finally {
    restore?.();
    w.dispose();
  }
}

export async function replayForaging(options, report) {
  const { id, ticks, repeats = 1, gpu = false } = options;
  assert.ok(Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(ticks) && ticks > 0);
  assert.ok(Number.isSafeInteger(repeats) && repeats > 0 && repeats <= 2 ** 32);
  let seed;
  const open = async file => {
    const w = await readWorld(file, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    if (!!w.fluid.solver !== !!gpu) {
      w.dispose();
      throw new Error('Use the same solver as the save');
    }
    seed = w.seed;
    return w;
  };
  const reference = await trialRun(open, options, null);
  const birth = options.birth && await receipt(open, options.birth, id, reference, gpu);
  const sham = await trialRun(open, options, { policy: 'online', vision: 'accurate', key: seed }, birth, reference);
  assert.equal(reference.endHash, sham.endHash, 'Observer changed the outcome');
  report({ ...sham, control: true });
  for (let i = 0; i < repeats; i++) {
    // Only this animal's exploration changes across repeats. Trial zero
    // retains the original key, including the unaltered online control.
    const key = (seed + Math.imul(i, 0x9e3779b9)) >>> 0;
    const arms = birth ? ['acquired', 'birth'].flatMap(policy =>
      ['accurate', 'scramble', 'blank'].map(vision => ({ policy, vision }))) : [
      ...(i ? [{ vision: 'accurate' }] : []), { vision: 'reverse' },
      { vision: 'scramble' }, { vision: 'accurate', noRecoil: true }, { vision: 'blank' },
    ];
    for (const arm of arms) {
      const t = { policy: 'online', ...arm, key };
      const row = await trialRun(open, options, t, birth, reference);
      if (i === 0 && (t.noRecoil ? row.suppressed === 0 : !row.sightTicks) && !birth)
        assert.equal(row.endHash, reference.endHash);
      report(row);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, birth: { type: 'string' }, id: { type: 'string' }, ticks: { type: 'string' },
    repeats: { type: 'string' }, 'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id) {
    console.error('node scripts/replay-foraging.mjs --resume ADULT.ngz --id N [--birth BIRTH.ngz] [--ticks 240] [--repeats 1] [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    await replayForaging({ source: v.resume, birth: v.birth, id: Number(v.id),
      ticks: Number(v.ticks ?? 240), repeats: Number(v.repeats ?? 1),
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false }, row => console.log(JSON.stringify(row)));
  }
}
