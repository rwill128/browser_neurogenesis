import test from 'node:test';
import assert from 'node:assert/strict';
import { auditExpectation } from '../../scripts/audit-expectation.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { issueExpectation, settleExpectation, blendForecast, validAnticipation } from '../../sim-server/public/full-sim/js/classes/expectation.mjs';
import { settleTemporal, varyGene, checkedTemporalGene } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { expectationPanel } from '../../sim-server/public/observatory/expectationView.mjs';

const brain = b => b.brain?.brainNode?.neuronData;
const make = async (t, rules = 122) => {
  const w = await createBasin({ scale: 1, habitat: 'archipelago', seed: 11, rules, gpu: false });
  t.after(() => w.dispose());
  return w;
};

test('a prediction can only use settled observations and room when issued', () => {
  const body = { currentMaxEnergy: 60, creatureEnergy: 10 };
  const nd = { lastReward: 0, pendingForecast: 0 };
  issueExpectation(nd, body);
  assert.equal(nd.expectation.pending, 0);
  assert.equal(settleExpectation(nd, 50, 0), 0);
  assert.equal(nd.expectation.offset, .72);
  nd.lastReward = 50;
  body.creatureEnergy = 59.75;
  issueExpectation(nd, body);
  body.creatureEnergy = 10;
  assert.equal(settleExpectation(nd, -1, 0), .25);
  assert.equal(nd.expectation.count, 2);
  assert.equal(nd.expectation.base2, 2501);
  assert.equal(nd.expectation.error2, 2500 + 1.25**2);
  nd.lastReward = -1;
  nd.pendingForecast = -.5;
  for (let i = 0; i < 1000; i++) {
    issueExpectation(nd, body);
    const reward = i % 2 ? -1 : 1;
    settleExpectation(nd, reward, -.5);
    nd.lastReward = reward;
  }
  // Weight decay keeps the steady-state response slightly below unit
  // amplitude. Compare both phases against the same absolute tolerance.
  assert.ok(Math.abs(nd.expectation.last + 1) < .02);
  issueExpectation(nd, body);
  assert.ok(Math.abs(nd.expectation.pending - 1) < .02);
});

test('the learned correction reaches direct sensory links and products without touching older credit', () => {
  const circuit = { slots: [0], gene: { rate: .1 }, products: [{}], senses: [0,0,.5,.75],
    gradient: [0,0], trace: [2,4] };
  const act = [{ outputIndex: 0, sampledAction: 1, mean: 0 }];
  settleTemporal(circuit, act, 3, .5, undefined, -1);
  assert.deepEqual(circuit.trace, [1.5,2.75]);
  assert.deepEqual(circuit.gradient, [2,4.5]);
  settleTemporal(circuit, [], 4, .5, undefined, 100);
  assert.deepEqual(circuit.gradient, [5,10]);
});

test('anticipation uses its own founder and conception draws, with no shift in other alleles', async t => {
  const a = await make(t,121), b = await make(t);
  assert.equal(a.population.length, b.population.length);
  const seen = new Set();
  for (const [i, body] of b.population.entries()) {
    const { anticipation, ...rest } = body.temporalGene;
    assert.deepEqual(rest, a.population[i].temporalGene);
    assert.ok(validAnticipation(anticipation));
    seen.add(anticipation);
    if (brain(body)?.temporal) assert.equal(brain(body).temporal.gene.anticipation, anticipation);
    assert.equal(inspectDevelopment(body,122).anticipation, anticipation);
  }
  assert.equal(seen.size, b.population.length);
  const gene = b.population[0].temporalGene;
  for (const bad of [-.01,1.01,null,NaN,Infinity]) assert.throws(() => checkedTemporalGene({ ...gene, anticipation: bad }));
  const channels = organismDraws(912);
  for (const birth of [channels.reproduce, channels.fertilize]) {
    const a = birth(66,112), variant = varyGene(gene,1,a,122);
    assert.notEqual(variant.anticipation, gene.anticipation);
    assert.ok(validAnticipation(variant.anticipation));
    const after = [a(),a.creditTime(),a.recycling()];
    const old = birth(66,112), original = varyGene(gene,1,old,121);
    const { anticipation, ...same } = variant;
    assert.deepEqual(same,original);
    assert.deepEqual([old(),old.creditTime(),old.recycling()],after);
    assert.equal(varyGene(gene,0,birth(33,27),122).anticipation,gene.anticipation);
  }
});

test('current births start cold, use the inherited blend for fresh credit and resume mid-window', async t => {
  for (const rules of [121,122]) {
    const w = await make(t,rules);
    const b = w.population.find(b => brain(b)?.temporal), nd = brain(b);
    assert.equal(nd.expectation, undefined);
    for (let i=1; i<=8; i++) {
      w.step();
      assert.equal(nd.expectation.count,i-1);
      const step = nd.experienceBuffer.at(-1);
      if (step) assert.equal(step.immediateForecast,
        blendForecast(step.forecast, nd.expectation.last, b.temporalGene.anticipation ?? 1));
    }
    const w2 = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
    t.after(() => w2.dispose());
    assert.equal(await digest(w2),await digest(w));
    for (const [o,key,bad] of [[nd.expectation,'pending',-100], [nd.expectation,'offset',Infinity],
      [nd.expectation,'count',0], [nd.expectation,'room',-1], [nd.expectation,'error2',-1],
      [nd.expectation,'base2',NaN], [nd.experienceBuffer.at(-1),'immediateForecast',.125], [nd,'expectation',undefined]]) {
      const good = o[key];
      o[key] = bad;
      await assert.rejects(loadFrames(checkpointFrames(w),undefined,{gpu:false}));
      o[key] = good;
    }
    for (let i=0; i<42; i++) { w.step(); w2.step(); }
    assert.equal(await digest(w2),await digest(w));
    const text = expectationPanel(nd,rules,(a,b)=>a+' '+b,b.temporalGene.anticipation);
    if (rules===122) assert.match(text,/Inherited forecast weight.*Blended estimate.*Observed − blended/);
    else assert.doesNotMatch(text,/Inherited forecast weight/);
  }
});

test('the audit scores each settlement exactly once, matches a plain continuation and releases its listeners',async t=>{
  const a=await make(t), b=await make(t);
  for(let i=0;i<34;i++)a.step();
  const r=await auditExpectation(b,{ticks:34,expect:await digest(a)});
  assert.equal(r.idle.n+r.fresh.n,r.all.n);
  assert.ok(r.fresh.n>0);
  const id=b.population.find(b=>brain(b)?.expectation?.count===33).id;
  const rec=r.animals.find(v=>v.id===id);
  const e=brain(b.living.get(id)).expectation;
  assert.equal(rec.all.n,33);
  assert.equal(rec.all.base2,e.base2);
  assert.equal(rec.all.learned2,e.error2);
  await assert.rejects(auditExpectation(b,{ticks:2,onSample(){throw Error('stop');}}),/stop/);
  assert.ok(!('observeFood' in b.state.spatialGrid));
});
