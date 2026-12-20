import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../js/config.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { GRIP_SWITCHED, GRIP_THRESHOLD, LATCH_RULES } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';

const dt = 1 / 60;
const near = (a, b) => assert.ok(Math.abs(a-b)<1e-11, a+' differs from '+b);
async function fixture(t, rules = LATCH_RULES) {
  const w = await createBasin({ gpu:false, rules, seed:1321, scale:1 });
  t.after(() => w.dispose());
  const b = w.population.find(b => b.brain.brainNode && b.massPoints.some(p=>p.canBeGrabber));
  const p = b.massPoints.find(q => q.canBeGrabber);
  const nd = b.brain.brainNode.neuronData;
  const key = p.policyOrigin + '/' + p.nodeType + '/GRABBER_TOGGLE/0';
  const i = nd.policyLayout.outputs.indexOf(key);
  assert.ok(i >= 0);
  return { w, b, p, nd, i };
}

// Keep the real Gaussian sampler, channel clocks, feedback and energy
// accounting. Hold the other motors on cooldown to isolate one cell.
function drive({b,p,nd,i}, signal, cooldown=0) {
  b._prepareActuationStateForTick();
  for (const q of [...b.massPoints, ...(b.muscles ?? [])]) {
    q.actuationCooldownByChannel = { grabber: 3, node: 3, edge: 3 };
  }
  p.actuationCooldownByChannel.grabber = cooldown;
  nd.rawOutputs = new Array(nd.outputVectorSize).fill(0);
  nd.rawOutputs[i] = signal;
  nd.rawOutputs[i+1] = -3;
  b.brain._applyBrainActionsToPoints(dt);
  const a = nd.currentFrameActionDetails.find(x => x.outputIndex === i);
  assert.equal(!!a, !cooldown);
  const before = b.energyCostFromGrabbingNodes;
  b._updateEnergyBudget(dt, null);
  return { action: a, paid: b.energyCostFromGrabbingNodes - before };
}

test('one signal latches a grip and only changing state costs energy, in either direction', async t => {
  const f = await fixture(t), {p,nd,i} = f;
  const cost = dt * config.GRABBING_NODE_ENERGY_COST * config.ACTUATION_ACTIVATION_COST_MULTIPLIER;
  assert.ok(cost > 0);
  const sequence = [[0,false], [4,true], [-1,true], [0,true], [4,true], [-4,true,1],
    [-4,false], [1,false], [-4,false]];
  for (const [signal, closed, cooldown] of sequence) {
    const before = p.isGrabbing;
    const {action, paid} = drive(f, signal, cooldown);
    assert.equal(p.isGrabbing, closed);
    assert.equal(p.isFixed, false);
    assert.equal(nd.commandFeedback[i/2], closed ? 1 : -1);
    if (action) assert.equal(action.gripThreshold, before ? -GRIP_THRESHOLD : GRIP_THRESHOLD);
    assert.equal(!!(p.__actuationEvaluatedThisTick & GRIP_SWITCHED), before !== closed);
    near(paid, before !== closed ? cost : 0);
  }
});

test('the legacy motor keeps its single threshold and its per-tick charge', async t => {
  const f = await fixture(t,141);
  const {action,paid} = drive(f,1);
  assert.equal(f.p.isGrabbing,true);
  assert.equal(action.gripThreshold,undefined);
  near(paid,dt*config.GRABBING_NODE_ENERGY_COST);
  const silent = drive(f,-1,1);
  near(silent.paid,dt*config.GRABBING_NODE_ENERGY_COST*config.ACTUATION_UPKEEP_COST_FRACTION);
  assert.equal(f.p.isGrabbing,true);
  assert.equal(drive(f,-1).paid,0);
  assert.equal(f.p.isGrabbing,false);
});

test('a surviving mechanical grip can stay closed after the controller is gone', async t => {
  const f = await fixture(t), {b,p} = f;
  drive(f,4);
  for (const q of b.massPoints) if (q.neuronData) q.neuronData.isBrain = false;
  b.brain.brainNode = null;
  const spent = b.energyCostFromGrabbingNodes;
  for(let j=0;j<10;j++) b.updateSelf(dt, f.w.fluid);
  assert.ok(!b.isUnstable && b.massPoints.includes(p));
  assert.equal(p.isGrabbing,true);
  assert.equal(b.energyCostFromGrabbingNodes, spent);
});

test('issued boundaries and switch state survive restore, including credit waiting in a batch', async t => {
  const {w, b, nd, i} = await fixture(t);
  for (let t = 0; t < 24; t++) {
    w.step();
    const pending = nd.currentFrameActionDetails.find(a=>a.outputIndex===i);
    const past = nd.experienceBuffer.find(s=>s.actionDetails[i/2])?.actionDetails[i/2];
    if (!pending || !past) continue;
    const bytes = encodeBody(b), copy = decodeBody(bytes,w.state,142);
    assert.deepEqual(encodeBody(copy),bytes);
    const old = past.gripThreshold;
    delete past.gripThreshold;
    assert.throws(()=>decodeBody(encodeBody(b),w.state,142));
    past.gripThreshold = old;
    pending.gripThreshold = 0;
    assert.throws(()=>decodeBody(encodeBody(b),w.state,142));
    return;
  }
  assert.fail('Expected sampled grip actions in the current and prior decision');
});
