import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { validCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { ORGAN_INPUTS, sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { CHANGE_RULES, CHANGE_SLOT, adaptTrace, changeSignal, traceHalfLife, traceRate } from '../../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { MEMBRANE, RAY_DYE, coreColumns, temporalColumns } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { grow } from '../fixtures/developmentFamily.mjs';

const data = b => b.brain.brainNode.neuronData;
async function basin(t,seed=5417,rules=CHANGE_RULES) {
  const w=await createBasin({rules,seed,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  return w;
}
const restore=w=>loadFrames(checkpointFrames(w),undefined,{gpu:false});

test('exposure starts neutral, adapts over its own half-life, and distinguishes equal readings on entry and exit',()=>{
  assert.equal(traceHalfLife(0),1);
  assert.equal(traceHalfLife(1),128);
  for (let n=0;n<=7;n++) {
    const rate=traceRate(n/7), p={}, q={}, site={};
    assert.equal(adaptTrace(p,site,.125,rate,true),0);
    assert.equal(adaptTrace(q,site,.875,rate,true),0);
    assert.ok(adaptTrace(p,site,.5,rate,false)>0);
    assert.ok(adaptTrace(q,site,.5,rate,false)<0);
    assert.equal(p.traceBaseline,.125);
    for(let i=0;i<2**n;i++) adaptTrace(p,site,.875,rate,true);
    assert.ok(Math.abs(p.traceBaseline-.5)<1e-14);
    assert.equal(changeSignal(0,0),0);
    assert.ok(Math.abs(changeSignal(.91,.03)+changeSignal(.03,.91))<1e-15);
    assert.ok(changeSignal(1e-10,0)<1e-8);
  }
});

test('change reaches the recurrent and chemical history paths without replacing blue vision or shifting other founder draws',async t=>{
  const old=await basin(t,5417,133), w=await basin(t);
  const draw=mulberry32(w.seed ^ 0x4d454d52);
  assert.equal(w.checkpoint.rng.getState(),old.checkpoint.rng.getState());
  for (const b of w.population) {
    const prior=old.living.get(b.id), {traceMemory,...g}=b.surfaceGenes;
    assert.equal(traceMemory,draw());
    assert.deepEqual(g,prior.surfaceGenes);
    assert.deepEqual(b.temporalGene,prior.temporalGene);
    const nd=data(b),layout=nd.policyLayout, names=data(prior).policyLayout.inputs.slice();
    const core=new Set(coreColumns(layout));
    const history=mask=>new Set(temporalColumns(layout,{...b.temporalGene,mask}));
    const chemical=history(MEMBRANE), blue=history(RAY_DYE);
    for (const [i,p] of b.massPoints.entries()) {
      const j=names.length-(b.massPoints.length-i)*ORGAN_INPUTS+CHANGE_SLOT;
      assert.ok(names[j].endsWith('/Target B'));
      if(p.nodeType!==N.EYE) names[j]=names[j].replace(/Target B$/,'Trace change');
      assert.ok(core.has(j));
      assert.equal(chemical.has(j),p.nodeType!==N.EYE);
      assert.equal(blue.has(j),p.nodeType===N.EYE);
    }
    assert.deepEqual(layout.inputs,names);
    // Existing recurrent weights, including the silent former blue input,
    // keep their exact initialization. There is no seeded steering rule.
    assert.deepEqual(nd.weightsIH,data(prior).weightsIH);
    assert.deepEqual(nd.innatePolicy.weightsIH,data(prior).innatePolicy.weightsIH);
    assert.ok(validCommands(b,134) && validCommands(prior,133));
    assert.ok(!validCommands(b,133) && !validCommands(prior,134));
    assert.ok(b.massPoints.every(p=>p.traceBaseline===undefined));
  }
});

test('the old map, an inspection and a new bud cannot advance or transfer exposure state',async t=>{
  const old=await basin(t,11,133);
  old.step();
  assert.ok(old.population.every(b=>b.massPoints.every(p=>p.traceBaseline===undefined)));
  const w=await basin(t,11), b=w.living.get(1);
  w.fluid.foodTrace.fill(.1);
  w.step();
  const p=b.massPoints.find(q=>q.nodeType!==N.EYE);
  const original=p.traceBaseline;
  assert.ok(original>0);
  w.fluid.foodTrace.fill(0);
  for(let i=0;i<4;i++) {
    const row=sampleOrganSenses(b,p,w.fluid,w.state.lightField,[],0,0);
    assert.equal(row[CHANGE_SLOT],changeSignal(0,original));
    assert.equal(p.traceBaseline,original);
  }
  const added=grow(b,457);
  assert.ok(added);
  assert.equal(added.traceBaseline,undefined);
  assert.equal(p.traceBaseline,original);
  const decode=()=>decodeBody(encodeBody(b),w.state,134);
  assert.equal(decode().massPoints[b.massPoints.indexOf(p)].traceBaseline,original);
  for(const bad of [-.01,1,NaN,Infinity]) {
    p.traceBaseline=bad;
    assert.throws(decode);
  }
  p.traceBaseline=original;
  for(const target of [b.maturation.pending[0].point,b.blueprintPoints[0],b.surfaceGenes]) {
    target.traceBaseline=0;
    assert.throws(decode);
    delete target.traceBaseline;
  }
  delete b.surfaceGenes.traceMemory;
  assert.throws(decode);
});

test('an ordinary exposure trains direct and recurrent connections, which offspring receive separately from the baseline',async t=>{
  const w=await basin(t), b=w.living.get(3), nd=data(b);
  const key='organ/locus/3/1/3/Trace change';
  const j=nd.policyLayout.inputs.indexOf(key), slot=nd.temporal.slots.indexOf(j);
  assert.ok(j>=0 && slot>=0);
  assert.equal(nd.temporal.weights[slot],0);
  const prior=nd.innatePolicy.weightsIH[0][j];
  for(let i=0;i<32;i++)w.step();
  assert.ok(nd.learningUpdates>0 && nd.temporal.weights[slot]!==0);
  assert.notEqual(nd.weightsIH[0][j],prior);
  assert.equal(nd.innatePolicy.weightsIH[0][j],prior);
  const mutation=config.GLOBAL_MUTATION_RATE_MODIFIER;
  try {
    config.GLOBAL_MUTATION_RATE_MODIFIER=0;
    for(const policy of [undefined,unpackPolicy(snapshotPolicy(nd))]) {
      const child=withRandomSource(mulberry32(2314),()=>new SoftBody(-1,300,215,b,false,policy));
      child.id=77;
      setOrganLoci(child,true);
      const next=data(child), k=next.policyLayout.inputs.indexOf(key), s=next.temporal.slots.indexOf(k);
      assert.ok(k>=0 && s>=0);
      assert.equal(next.weightsIH[0][k],prior+child.temporalGene.keepCore*(nd.weightsIH[0][j]-prior));
      assert.equal(next.temporal.weights[s],child.temporalGene.keepDirect*nd.temporal.weights[slot]);
      assert.equal(next.temporal.received[s],next.temporal.weights[s]);
      assert.equal(next.temporal.senses[s],0);
      assert.ok(child.massPoints.every(p=>p.traceBaseline===undefined));
    }
  } finally { config.GLOBAL_MUTATION_RATE_MODIFIER=mutation; }
});

test('inherited timescale segregates and mutates independently of receptor placement',async t=>{
  const w=await basin(t,11),[a,b]=w.population, draws=organismDraws(w.seed);
  a.surfaceGenes.traceMemory=.25;
  b.surfaceGenes.traceMemory=.75;
  const pairs=new Set();
  for (const [channel,donor] of [[draws.reproduce,null],[draws.fertilize,b]]) {
    for (let tick=1;tick<=32;tick++) {
      const d=channel(7,tick),base=donor && d.traceMemory() < .5 ? .75 : .25;
      const value=base+(d.traceMemory()-d.traceMemory())*.09*(w.controls.mutation/100);
      if (donor) pairs.add(base+'/'+(d.tracePolarity()<.5));
      const child={};
      w.dispersal.inherit(child,a,donor,channel(7,tick));
      assert.equal(child.surfaceGenes.traceMemory,value);
    }
  }
  assert.equal(pairs.size,4);
});

test('real pollen and dormant embryos preserve the inherited recipe alone and resume exactly',async t=>{
  const w=await basin(t,11);
  w.controls.mutation=0;
  for(const id of [7,3]) {
    const b=w.living.get(id);
    b.surfaceGenes.traceMemory=Number(id===7);
    b.dispersalGenes.affinity=.3;
    b.dispersalGenes.allocation=Number(id===7);
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=Math.floor(.65*b.effectiveReproductionCooldown);
  }
  w.step();
  const [m]=w.dispersal.motes;
  assert.equal(m.kind,'pollen');
  Object.assign(m,{...w.living.get(3).massPoints[1].pos,vx:0,vy:0});
  const donor=m.donor.genome.surfaceGenes;
  assert.equal(donor.traceMemory,1);
  donor.traceMemory=.5;
  await assert.rejects(restore(w));
  donor.traceMemory=1;
  const copy=await restore(w);
  t.after(()=>copy.dispose());
  w.step();copy.step();
  assert.equal(await digest(w),await digest(copy));
  const saved=await restore(copy);
  t.after(()=>saved.dispose());
  for (const v of [w,saved]) {
    const [seed]=v.dispersal.motes;
    assert.equal(seed.kind,'seed');
    const memory=seed.embryo.surfaceGenes.traceMemory;
    assert.ok(memory===0 || memory===1);
    assert.ok(seed.embryo.massPoints.every(p=>p.traceBaseline===undefined));
    Object.assign(seed,{x:165,y:315,vx:0,vy:0,readyAt:0,settleAt:0,leaving:null});
    v.state.lightField.fill(1);v.state.nutrientField.fill(1);
    v.step();
    const child=v.population.at(-1);
    assert.deepEqual([child.parentBodyId,child.pollenParentId],[3,7]);
    assert.equal(child.surfaceGenes.traceMemory,memory);
    assert.ok(child.massPoints.every(p=>p.traceBaseline===undefined));
  }
  assert.equal(await digest(w),await digest(saved));
  for(let i=0;i<5;i++){w.step();saved.step()}
  assert.equal(await digest(w),await digest(saved));
});
