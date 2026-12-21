import assert from 'node:assert/strict';
import test from 'node:test';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { fixture, issue } from './fixtures/eyeSwimmer.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { eyeRow, seedEyeResponses, releaseEyes, eyePlan, inheritEyes, validEyeResponses } from '../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { chemistryFlags, sampleChemistry, chemicalSignal, tissueActivity, chemistryMaintenance,
  seedChemistry, inheritChemistry } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function water(r = 0, g = 0, b = 0) {
  return {
    scaleX: 1, scaleY: 1, IX: (x, y) => (x & 3) + 4 * (y & 3),
    densityR: Array(16).fill(r), densityG: Array(16).fill(g), densityB: Array(16).fill(b),
  };
}

function receptorSwimmer(t, brain = true) {
  const b = fixture(t, brain, true, 149);
  b.chemistry = seedChemistry(() => 0);
  seedEyeResponses(b, mulberry32(1), true);
  b.dyeReceptors.forEach((r, i) => {
    Object.assign(r, { enabled: true, hue: i ? 2/3 : 1/3, drive: 0, steer: 0 });
    r.inputs.fill(0);
  });
  return b;
}

test('two non-inhibitory plumes can combine into cyan at just one fang, then be neutralized by mixing', () => {
  const f = water(0, 100, 0);
  const chemistry = seedChemistry(() => 0);
  const massPoints = [N.PREDATOR, N.PREDATOR, N.EATER, N.PHOTOSYNTHETIC, N.JET]
    .map((nodeType, i) => ({ nodeType, pos: { x: i === 1 ? 1 : 0, y: 0 } }));
  const b = { chemistry, massPoints }, fang = massPoints[0];
  function expose() { for (let i = 0; i < 120; i++) sampleChemistry(b, f, DT); }
  expose();
  assert.equal(chemistryFlags(b), 0);
  f.densityB[0] = 100;
  expose();
  assert.equal(chemistryFlags(b), 1);
  assert.equal(tissueActivity(fang), 0);
  assert.ok(massPoints.slice(1).every(p => tissueActivity(p) === 1));
  f.densityR[0] = 100;
  expose();
  assert.ok(tissueActivity(fang) > 0 && tissueActivity(fang) < 1);
  assert.ok(massPoints.slice(1).every(p => tissueActivity(p) === 1));
  assert.equal(chemicalSignal(f, 0, .5), 0);
  f.densityR[0] = f.densityG[0] = 0;
  expose();
  assert.ok(tissueActivity(fang) > .99);
});

test('resistance segregates by pathway, mutates and costs only when expressed on relevant tissue', () => {
  const low = seedChemistry(() => 0), high = seedChemistry(() => 1);
  const draws = [.1, .9, .9, .1];
  const g = inheritChemistry(low, high, 0, () => draws.shift());
  assert.deepEqual(g, { Cyan: 1, Amber: 0, Violet: 0, Red: 1 });
  const b = { massPoints: [{ nodeType: N.PREDATOR }, { nodeType: N.EATER }], chemistry: g };
  assert.equal(chemistryMaintenance(b), .25);
  b.massPoints[0].detached = true;
  assert.equal(chemistryMaintenance(b), 0);
  assert.notDeepEqual(inheritChemistry(g, null, 1, mulberry32(123)), g);
});

test('two eyes sense different hues without sight and the same receptor can steer either way across a seam', t => {
  const b = receptorSwimmer(t, false);
  const f = water(0, 8, 0);
  const [green, blue] = b.dyeReceptors;
  Object.assign(green, { drive: .25, steer: 1 });
  const step = () => { sampleChemistry(b, f, DT); return issue(b, 0, 0); };
  assert.equal(step(), 0);
  assert.equal(chemistryFlags(b), 2);
  assert.equal(b.massPoints[0].dyeSignal, .5);
  assert.ok(!b.massPoints[1].dyeSignal);
  assert.equal(b.massPoints[2].currentExertionLevel, Math.tanh(.625));
  f.densityG[f.IX(0, -1)] = 80;
  const down = step();
  assert.ok(down < 0);
  green.steer = -1;
  assert.equal(step(), -down);
  f.densityG.fill(0);
  f.densityB.fill(8);
  blue.drive = -.5;
  assert.equal(step(), 0);
  assert.equal(b.massPoints[0].dyeSignal, 0);
  assert.equal(b.massPoints[1].dyeSignal, .5);
  assert.equal(b.massPoints[2].currentExertionLevel, Math.tanh(.25));
  f.densityB.fill(0);
  step();
  assert.equal(chemistryFlags(b), 0);
});

test('chemical and visual cues on the same eye can learn opposite turns with delayed feedback', t => {
  function train(sign, freezeModulation) {
    const b = receptorSwimmer(t), draw = mulberry32(42);
    const green = water(0, 80, 0), clear = water();
    b[TRIAL] = { freezeModulation };
    function command(dye) {
      sampleChemistry(b, dye ? green : clear, DT);
      return issue(b, +!dye, 0);
    }
    // Only this test supplies artificial reinforcement. No exploration
    // during evaluation, no network weights other than learned readouts.
    for (let i = 0; i < 600; i++) {
      const dye = draw() < .5, turn = command(dye);
      b.creatureEnergy += sign * (dye ? 1 : -1) * Math.sign(turn);
    }
    b.modulation.gene.plasticity = 0;
    assert.equal(b.dyeReceptors[1].learned, null);
    return [command(true), command(false)];
  }
  const a = train(1, false), b = train(-1, false);
  assert.ok(a[0] > .1 && a[1] < -.1, a.join(','));
  assert.ok(b[0] < -.1 && b[1] > .1, b.join(','));
  assert.deepEqual(train(1, true), [0, 0]);
});

test('pollen captures the tuned receptor and its learned offset at release, without transferring exposure', t => {
  const a = receptorSwimmer(t), b = receptorSwimmer(t), c = receptorSwimmer(t);
  a.dyeReceptors[0].hue = .31;
  sampleChemistry(a, water(0, 80, 0), DT);
  issue(a, 0, 0);
  a.creatureEnergy++;
  issue(a, 0, 0);
  const donor = { dyeGenes: eyePlan(a, a.dyeReceptors), dyeChanges: releaseEyes(a, a.dyeReceptors),
    donorFrame: false, loci: ['locus/20/0'] };
  const atRelease = a.dyeReceptors[0].learned.map(v => v * .5);
  assert.ok(atRelease.some(Boolean));
  a.dyeReceptors[0].learned.fill(0);
  inheritEyes(c, b, donor, 0, mulberry32(3), true);
  assert.equal(c.dyeReceptors[0].hue, .31);
  assert.deepEqual(c.dyeReceptors[0].inherited, atRelease);
  assert.ok(validEyeResponses(c, true));
  assert.equal(c.dyeReceptors[0].trace, null);
  assert.equal(c.massPoints[0].dyeSignal, undefined);
});

test('a real world restores chemistry exactly and rejects invalid exposure, receptor and dormant genes', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, controller: 'adaptive', rules: 149 });
  t.after(() => w.dispose());
  for (let i = 0; i < 600; i++) w.step();
  const copy = await loadFrames(checkpointFrames(w));
  t.after(() => copy.dispose());
  for (let i = 0; i < 30; i++) { w.step(); copy.step(); }
  assert.equal(await digest(w), await digest(copy));
  async function reject(obj, key, value) {
    const old = obj[key];
    obj[key] = value;
    try { await assert.rejects(loadFrames(checkpointFrames(w)), /Invalid/); }
    finally { obj[key] = old; }
  }
  const points = w.population.flatMap(b => b.massPoints);
  await reject(points.find(p => p.dyeLoad > 0), 'dyeLoad', 1.1);
  await reject(points.find(p => p.dyeSignal > 0), 'dyeX', 1.1);
  await reject(w.population.find(b => b.dyeReceptors.length).dyeReceptors[0], 'hue', -1);
  const pollen = w.dispersal.motes.find(m => m.kind === 'pollen' && m.donor.genome.dyeGenes.length);
  await reject(pollen.donor.genome.dyeGenes[0], 'inputs', [1]);
  const seed = w.dispersal.motes.find(m => m.kind === 'seed');
  await reject(seed.embryo.chemistry, 'Amber', 2);
});

test('a wild non-emitter changes a real stroke when only its dye input or acquired dye weights are removed', async t => {
  const w = await createBasin({ seed: 1321, habitat: 'archipelago', scale: 4, rules: 149,
    gpu: false, controller: 'adaptive' });
  t.after(() => w.dispose());
  const b = w.living.get(81), motor = b.massPoints[2];
  assert.equal(motor.nodeType, N.SWIMMER);
  while (w.tick < 56) {
    assert.ok(!b.massPoints.some(p => p.nodeType === N.EMITTER));
    w.step();
  }
  const gather = b._updateSensoryInputsAndDefaultActivations;
  let snapshot;
  t.mock.method(b, '_updateSensoryInputsAndDefaultActivations', function (...args) {
    const result = gather.apply(this, args);
    snapshot = encodeBody(this);
    return result;
  });
  w.step();
  // Preserve posture, actuators, impairment, vision, memory, energy, noise
  // and all genetic reflexes. Replay only the subsequent motor decision.
  function replay(variant) {
    const c = decodeBody(snapshot, w.state, w.rules);
    const p = c.massPoints[7];
    assert.ok(p.dyeSignal > .2);
    if (variant === 'mute') p.dyeSignal = p.dyeX = p.dyeY = 0;
    if (variant === 'reset') {
      const r = eyeRow(c.dyeReceptors, p);
      r.learned = r.inherited?.slice() ?? Array(6).fill(0);
      r.trace.fill(0); // prevent re-learning on this same decision
    }
    applyGeneticMotion(c, DT, w.fluid);
    return c.massPoints[2].swimmerActuation;
  }
  const control = replay(), mute = replay('mute'), reset = replay('reset');
  assert.deepEqual(control, motor.swimmerActuation);
  assert.ok(control.magnitude > 0);
  assert.ok(Math.abs(mute.angle - control.angle) > .02 && Math.abs(mute.magnitude - control.magnitude) > .02);
  assert.ok(Math.abs(reset.angle - control.angle) > .0001 && Math.abs(reset.magnitude - control.magnitude) > .0001);
});

test('switching between a prior save and new chemistry preserves rules 148 eyes and exact replay', async t => {
  const options = { seed: 1321, gpu: false, controller: 'adaptive' };
  const prior = await createBasin({ ...options, rules: 148 });
  t.after(() => prior.dispose());
  for (let i = 0; i < 120; i++) prior.step();
  const copy = await loadFrames(checkpointFrames(prior));
  t.after(() => copy.dispose());
  assert.ok(copy.population.some(b => b.eyeResponses.length));
  assert.ok(copy.population.every(b => !b.chemistry && !b.dyeReceptors));
  for (let i = 0; i < 24; i++) prior.step();
  const latest = await createBasin({ ...options, rules: 149 });
  t.after(() => latest.dispose());
  for (let i = 0; i < 24; i++) { latest.step(); copy.step(); }
  assert.equal(await digest(prior), await digest(copy));
});
