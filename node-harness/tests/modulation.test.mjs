import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { activeModulation, inheritModulation, inspectModulation, modulate, seedModulation,
  transmitModulation, validModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';

function fixture() {
  const m = seedModulation(mulberry32(42));
  Object.assign(m.gene, { enabled: true, reliance: .7, plasticity: 1, retention: .5 });
  return { id: 4, modulation: m, massPoints: [{ nodeType: N.NEURON }],
    absoluteAgeTicks: 0, creatureEnergy: 20, currentMaxEnergy: 40 };
}
function sample(b, signal=0, bearing=0, turning=true) {
  const s = modulate(b, 0, signal, bearing, 0, 0, turning);
  b.absoluteAgeTicks++;
  return s;
}

test('only live expressed tissue modulates movement and the inherited limit bounds both corrections', () => {
  const b = fixture(), g = b.modulation.gene;
  for (const [enabled, neurons, reliance] of [[true,0,1],[false,1,1],[true,1,0]]) {
    b.massPoints = Array.from({length:neurons}, () => ({nodeType:N.NEURON}));
    Object.assign(g,{ enabled, reliance });
    assert.equal(activeModulation(b),false);
    assert.equal(sample(b),undefined);
    assert.equal(b.modulation.state,null);
  }
  g.reliance = .2;
  const c = structuredClone(b);
  c.modulation.gene.reliance = .8;
  const left = sample(b), right = sample(c);
  assert.equal(right.drive, left.drive * 4);
  assert.equal(right.turn, left.turn * 4);
  assert.ok(left.drive && left.turn);
  for (let i=0;i<50;i++) {
    const { drive, turn } = sample(b,1,i);
    assert.ok(Math.abs(drive) <= .2 && Math.abs(turn) <= Math.PI*.2);
  }
  const report = inspectModulation(b);
  assert.ok(report.influence>0 && report.influence<=report.reliance);
  assert.ok(validModulation(b));
});

test('a real sensory difference alters steering and memory, with no training or exploration', () => {
  const b = fixture();
  const g = b.modulation.gene;
  g.plasticity = 0;
  g.network.fill(0);
  g.network[3] = g.network[11] = 1;
  const c = structuredClone(b);
  assert.ok(sample(b,1,Math.PI/2).turn > 0);
  assert.ok(sample(c,1,-Math.PI/2).turn < 0);
  assert.ok(sample(b).turn > 0 && sample(c).turn < 0);
  assert.equal(b.modulation.updates,0);
  assert.equal(transmitModulation(b.modulation),null);
});

test('feedback credits past commands, accounts for investment and never trains an unused bearing', () => {
  const a = fixture(), b = fixture(), c = fixture();
  for (const body of [a,b,c]) {
    sample(body,0,0,false);
    assert.equal(body.modulation.updates,0);
  }
  a.creatureEnergy += 1;
  b.creatureEnergy -= 1;
  c.creatureEnergy -= 3;
  c.energyTransferredToOffspring = 2;
  c.autonomousInvestment = 1;
  const up = sample(a).weights, down = sample(b).weights;
  assert.ok(up.some(v=>v!==0));
  assert.ok(up.every((v,i)=>v===-down[i] && (!(i%2) || v===0)));
  assert.equal(sample(c).weights.some(v=>v!==0),false);
  assert.equal(c.modulation.updates,0);
});

test('direct transmission is partial, independent of genetic mutation and starts without short-term memory', () => {
  const b = fixture(), m = b.modulation;
  sample(b);
  b.creatureEnergy += 1;
  sample(b);
  const child = inheritModulation(m,null,null,0,mulberry32(3));
  assert.deepEqual(child.gene,m.gene);
  assert.notEqual(child.gene.network,m.gene.network);
  assert.deepEqual(child.received,m.state.weights.map(v=>.5*v));
  assert.ok(child.inherited);
  assert.equal(child.state,null);
  assert.equal(child.samples,0);
  assert.equal(child.updates,0);
  const control = { ...m, [TRIAL]: {noTransmission:true} };
  const blank = inheritModulation(control,null,null,0,mulberry32(3));
  assert.equal(blank.received,null);
  assert.deepEqual(blank.gene,child.gene);
  const off = inheritModulation(m,null,null,1,mulberry32(4));
  assert.equal(off.gene.enabled,false);
  assert.notEqual(off.gene.reliance,m.gene.reliance);
  assert.equal(inheritModulation(off,null,null,1,mulberry32(5)).gene.enabled,true);
});

test('a cooling body holds its commands without advancing neural state or learning', async t => {
  const w = await createBasin({ controller:'adaptive', gpu:false });
  t.after(()=>w.dispose());
  const b = w.population.find(activeModulation);
  w.step();
  const prior = structuredClone(b.modulation);
  for (const p of b.massPoints) p.actuationCooldownByChannel = { node:4, grabber:4 };
  for (const edge of b.muscles ?? []) edge.actuationCooldownByChannel.edge = 4;
  b._prepareActuationStateForTick();
  assert.equal(applyGeneticMotion(b),0);
  assert.deepEqual(b.modulation,prior);
});

test('live learning, stored pollen and dormant seeds resume exactly while malformed controller state is rejected', async t => {
  const w = await createBasin({controller:'adaptive',gpu:false,seed:1321});
  t.after(()=>w.dispose());
  // Keep the save/load control on current rules, even when the first
  // pollination now occurs after the original 600-tick observation.
  while(w.tick<1600 && (w.tick<600 || !w.dispersal.motes.some(m=>m.kind==='seed'))) w.step();
  assert.ok(w.dispersal.motes.some(m=>m.kind==='seed'), 'no seed by tick 1600');
  const stored = await new Response(saveStream(w)).blob();
  const copy = await loadStream(stored.stream());
  t.after(()=>copy.dispose());
  assert.equal(copy.controller,'adaptive');
  assert.equal(await digest(w),await digest(copy));
  for(let i=0;i<30;i++) { w.step(); copy.step(); }
  assert.equal(await digest(w),await digest(copy));
  const b = w.population.find(activeModulation);
  assert.equal(b.observation.experience.updates,b.modulation.updates);
  const pollen = w.dispersal.motes.find(m=>m.modulationChanges);
  const seed = w.dispersal.motes.find(m=>m.kind==='seed');
  assert.ok(pollen && seed);
  async function reject(obj,key,value) {
    const original = obj[key];
    obj[key] = value;
    try {
      await assert.rejects(loadFrames(checkpointFrames(w)), /Invalid/);
    } finally { obj[key] = original; }
  }
  await reject(b.modulation.gene,'reliance',1.1);
  await reject(b.modulation.state,'last',b.absoluteAgeTicks);
  await reject(b.modulation.state,'trace',b.modulation.state.weights);
  await reject(b.modulation,'updates',0);
  await reject(pollen.modulationChanges,0,3);
  await reject(pollen.donor.genome.modulationGene,'enabled',!pollen.donor.genome.modulationGene.enabled);
  await reject(seed.embryo,'modulation',undefined);
  await reject(w,'controller','genetic');
});
