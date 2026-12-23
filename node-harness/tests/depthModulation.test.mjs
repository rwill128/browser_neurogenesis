import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { DEPTH_DRIVE_RULES } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { inheritModulation, modulate, seedModulation, transmitModulation,
  validModulation, validModulationGene } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

function fixture(modulation) {
  if (!modulation) {
    modulation = seedModulation(mulberry32(42), mulberry32(43));
    Object.assign(modulation.gene, { enabled:true, reliance:1, plasticity:0, retention:.5 });
    modulation.gene.network.fill(0);
  }
  return { id:4, modulation, massPoints:[{nodeType:N.NEURON},{nodeType:N.NEURON}],
    absoluteAgeTicks:0, creatureEnergy:20, currentMaxEnergy:40 };
}
function sample(b, depth) {
  const s = modulate(b, 0, 0, 0, 0, 0, true, undefined, undefined, depth);
  b.absoluteAgeTicks++;
  return s;
}

test('depth weights leave the original sensory rows and their random stream intact', () => {
  const a = mulberry32(42), b = mulberry32(42), depth = [.125,.375,.625,.875];
  const old = seedModulation(a), fresh = seedModulation(b, () => depth.shift());
  assert.deepEqual(fresh.gene.network.slice(0,48), old.gene.network);
  assert.deepEqual(fresh.gene.network.slice(48), [-.75,-.25,.25,.75]);
  assert.equal(a(), b());
  for (const m of [old,fresh]) Object.assign(m.gene, { enabled:true, reliance:1, plasticity:0 });
  assert.deepEqual(sample(fixture(old), 1), sample(fixture(fresh)));
  const child = inheritModulation(old,null,null,.5,mulberry32(4));
  assert.equal(child.gene.network.length,48);
});

test('each powered recurrent unit senses depth independently of light and stores it across commands', () => {
  const b = fixture(), w = b.modulation.gene.network;
  w.splice(48, 4, 1, -1, .5, -.5);
  w[10] = w[35] = 1;
  const shallow = structuredClone(b), impaired = structuredClone(b);
  impaired.massPoints[0].localPower = 0;
  const deep = sample(b,1), dry = sample(shallow,0), weak = sample(impaired,1);
  assert.deepEqual(deep.hidden, [1,-1,.5,-.5].map(x=>.4*Math.tanh(x)));
  assert.equal(dry.drive,0);
  assert.equal(dry.turn,0);
  assert.ok(deep.drive > 0 && deep.turn > 0);
  assert.equal(weak.drive,0);
  assert.equal(weak.turn,deep.turn);
  const drive = deep.drive;
  assert.ok(sample(b,0).drive > 0 && deep.drive < drive);
});

test('a depth-dependent action receives credit and its offspring can express the learned readout', () => {
  const b = fixture(), m = b.modulation;
  m.gene.plasticity = 1;
  m.gene.network[48] = 1;
  const shallow = structuredClone(b);
  sample(b,1);
  sample(shallow,0);
  b.creatureEnergy++;
  shallow.creatureEnergy++;
  sample(b,1);
  sample(shallow,0);
  assert.equal(m.updates,1);
  assert.equal(shallow.modulation.updates,0);
  assert.ok(m.state.weights[0] && m.state.weights[1]);
  assert.equal(m.state.weights.slice(2).some(Boolean),false);
  const child = inheritModulation(m,null,null,0,mulberry32(8));
  assert.deepEqual(child.received,m.state.weights.map(v=>.5*v));
  assert.deepEqual(child.gene,m.gene);
  assert.equal(child.state,null);
  // Silence exploration and use only the inherited readout, with no further training.
  child.gene.plasticity = 0;
  const dry = fixture(structuredClone(child)), wet = fixture(child);
  assert.equal(sample(dry,0).drive,0);
  const s = sample(wet,1);
  assert.ok(s.drive && s.turn);
  assert.equal(s.drive,Math.tanh(.4*Math.tanh(1)*child.received[0]/2));
  assert.ok(validModulation(wet,DEPTH_DRIVE_RULES));
});

test('pollen keeps each depth weight with its recurrent unit and acquired motor pair', () => {
  const a = fixture().modulation, b = fixture().modulation;
  a.gene.network.fill(-.5);
  b.gene.network.fill(.5);
  a.received = Array(8).fill(-.25);
  b.received = Array(8).fill(.25);
  const draws = [.8,.8,.8,.8,.8,.2,.8,.2];
  const child = inheritModulation(a,b.gene,transmitModulation(b),0,()=>draws.shift());
  assert.deepEqual(child.gene.network.slice(48),[-.5,.5,-.5,.5]);
  for (let u=0;u<4;u++) {
    const w = child.gene.network[48+u];
    assert.ok(child.gene.network.slice(12*u,12*u+12).every(x=>x===w));
    assert.deepEqual(child.received.slice(2*u,2*u+2),[w/4,w/4]);
  }
  const mutant = inheritModulation(child,null,null,1,mulberry32(7));
  assert.ok(mutant.gene.network.slice(48).every((x,u)=>x!==child.gene.network[48+u]));
  assert.ok(validModulationGene(mutant.gene,null,DEPTH_DRIVE_RULES));
});

test('live and pollen checks enforce the saved version, all four bounds and matching row lengths', () => {
  const before = DEPTH_DRIVE_RULES-1, now = DEPTH_DRIVE_RULES;
  const old = fixture(seedModulation(mulberry32(42))), fresh = fixture();
  for (const [b,yes,no] of [[old,before,now],[fresh,now,before]]) {
    const g = b.modulation.gene;
    assert.ok(validModulation(b) && validModulation(b,yes) && validModulationGene(g));
    assert.equal(validModulation(b,no),false);
    assert.equal(validModulationGene(g,null,no),false);
  }
  const g = fresh.modulation.gene, head = structuredClone(g);
  head.network.length = 48;
  assert.equal(validModulationGene(head,g),false);
  assert.equal(validModulationGene(g,head),false);
  for (const invalid of [Infinity,NaN,1.001,-1.001,undefined]) {
    const bad = structuredClone(g);
    bad.network[51] = invalid;
    assert.equal(validModulationGene(bad,null,now),false);
  }
  const bad = structuredClone(g);
  bad.network[51] = .75;
  assert.equal(validModulationGene(bad,g,now),false);
  delete bad.network[51];
  assert.equal(validModulationGene(bad,null,now),false);
  bad.network.pop();
  assert.equal(validModulationGene(bad),false);
});
