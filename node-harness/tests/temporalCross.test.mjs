import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import {
  ALL_RECEPTORS, CONTACT, FLOW, POSE, SIGHT, createTemporal, temporalColumns, validSeedLearning,
} from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';

const recipientMask = POSE | SIGHT | FLOW | CONTACT;
const donorMask = ALL_RECEPTORS ^ recipientMask;
const data = b => b.brain.brainNode.neuronData;

async function restore(t, w) {
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.equal(await digest(copy),await digest(w));
  return copy;
}

// These two releases give the selected neural parent the physical frame
// too. Thus every displaced link is due to the mask, not a missing organ.
async function pollinate(t, rules, {seed,donor,passesPolicy,selector}) {
  const w = await createBasin({seed,rules,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  w.controls.mutation = 0;
  const mother = w.living.get(0), father = w.living.get(donor);
  for (const b of [mother,father]) {
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65*b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(b===father);
    // Give each motor and receptor a distinct, bounded learned value.
    // Disable mixed products so every column has one material address.
    delete b.temporalGene.mix;
    Object.assign(b.temporalGene,b===father
      ? {mask:donorMask,halfLife:2,rate:.07,keepDirect:.25}
      : {mask:recipientMask,halfLife:5,rate:.12,keepDirect:.5});
    const nd = data(b);
    const s = nd.temporal = createTemporal(nd.policyLayout,b.temporalGene,{recordReceipt:true});
    for (let i=0;i<s.weights.length;i++) s.weights[i]=(b===father ? 1 : -1)*(i+1)/2048;
  }
  const parent = passesPolicy ? father : mother;
  const {policyLayout,temporal} = data(parent);
  const gene = {...parent.temporalGene}, weights = temporal.weights.slice();
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind,'pollen');
  assert.equal(grain.passesPolicy,passesPolicy);
  assert.equal(grain.donor.record.id,donor);
  // Only the released snapshot can contribute paternal learning.
  data(father).temporal.weights.fill(.875);
  if (passesPolicy) assert.deepEqual(unpackPolicy(grain.policy).temporal.weights,weights);
  else assert.equal(grain.policy,undefined);
  const draw = organismDraws(seed).fertilize(donor,w.tick);
  assert.equal(Math.floor(draw.sensory()*512),selector);
  Object.assign(grain,{...mother.massPoints[1].pos,vx:0,vy:0});
  const drifting = await restore(t,w);
  w.step();
  drifting.step();
  assert.equal(await digest(drifting),await digest(w));
  const cold = await restore(t,w);
  const [mote] = w.dispersal.motes;
  assert.equal(mote.kind,'seed');
  assert.ok(dormantSeeds.has(mote) && dormantSeeds.has(cold.dispersal.motes[0]));
  const child = mote.embryo, nd = data(child), s = nd.temporal;
  assert.deepEqual([child.parentBodyId,child.pollenParentId,child.policyParentId],[0,donor,parent.id]);
  assert.equal(child.alleleSource.frame,parent.id);
  assert.ok(validSeedLearning(child));
  assert.deepEqual(nd.policyLayout,policyLayout);
  const mask = rules===138 ? gene.mask : (donorMask & selector) | (recipientMask & ~selector);
  assert.deepEqual(child.temporalGene,{...gene,mask});
  assert.deepEqual(s.gene,child.temporalGene);
  assert.deepEqual(s.slots,temporalColumns(policyLayout,{mask}));
  const expected = new Float64Array(s.weights.length);
  let retained = 0;
  for (let j=0;j<s.slots.length;j++) {
    const old = temporal.slots.indexOf(s.slots[j]);
    if (old<0) continue;
    for (let m=0;m<policyLayout.outputs.length/2;m++) {
      expected[m*s.slots.length+j] = gene.keepDirect * weights[m*temporal.slots.length+old];
      retained++;
    }
  }
  assert.ok(retained>0);
  assert.equal(retained===expected.length,rules===138);
  assert.equal(nd.inheritedTemporalChanges,retained);
  assert.deepEqual(s.weights,expected);
  assert.deepEqual(s.received,expected);

  // Admit the inspected embryo and its still-cold twin at a clear site.
  for (const world of [w,cold]) {
    Object.assign(world.dispersal.motes[0],{x:165,y:315,vx:0,vy:0,readyAt:0,settleAt:0,leaving:null});
    world.state.lightField.fill(1);
    world.state.nutrientField.fill(1);
    world.step();
    const born = world.population.at(-1);
    assert.deepEqual([born.parentBodyId,born.pollenParentId],[0,donor]);
    assert.deepEqual(data(born).temporal.gene,{...gene,mask});
    assert.deepEqual(data(born).temporal.weights,expected);
    world.step();
    assert.ok(data(born).pendingState);
  }
  assert.equal(await digest(cold),await digest(w));
}

for (const options of [
  {seed:134,donor:6,passesPolicy:true,selector:108},
  {seed:18,donor:4,passesPolicy:false,selector:433},
]) {
  const source = options.passesPolicy ? 'pollen' : 'recipient';
  test(`R139 combines sensory families while keeping only the ${source} policy’s matching links`,
    t=>pollinate(t,139,options));
  test(`R138 retains the intact ${source} recipe and its learned links`,
    t=>pollinate(t,138,options));
}
