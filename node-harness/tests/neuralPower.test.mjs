import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { debitCell } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { modulate, seedModulation, validModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { localWidth, advanceLocal, reverseLocal } from '../../sim-server/public/full-sim/js/classes/localMemory.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { peripheralSupply, validNeuralSupply } from '../../sim-server/public/full-sim/js/classes/neuralPower.mjs';
import { localPower, prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { GRIP_THRESHOLD } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';

function circuit() {
  const modulation = seedModulation(mulberry32(42));
  Object.assign(modulation.gene, { enabled:true, reliance:.7, plasticity:1, retention:.5 });
  return { id:4, modulation, massPoints:[{nodeType:N.NEURON},{nodeType:N.NEURON}],
    absoluteAgeTicks:0, creatureEnergy:20, currentMaxEnergy:40 };
}
function sample(b) {
  const result = modulate(b, 0, 0, 0, 0, 0, true);
  b.absoluteAgeTicks++;
  return result;
}

test('the two adaptive neurons lose their own learned outputs independently', () => {
  const b = circuit(), g = b.modulation.gene;
  g.plasticity = 0;
  g.network.fill(0);
  g.network[0] = g.network[24] = 1;
  const s = sample(b);
  s.weights[0] = s.weights[5] = .5;
  const full = structuredClone(b), partial = structuredClone(b), other = structuredClone(b);
  const prior = s.hidden.slice();
  b.massPoints[0].localPower = 0;
  partial.massPoints[0].localPower = .5;
  other.massPoints[1].localPower = 0;
  const both = sample(full), weak = sample(partial), left = sample(other), right = sample(b);
  assert.ok(weak.drive > 0 && weak.drive < both.drive);
  assert.equal(right.turn, both.turn);
  assert.equal(right.drive, 0);
  assert.equal(left.drive, both.drive);
  assert.equal(left.turn, 0);
  assert.deepEqual(right.hidden.slice(0,2), prior.slice(0,2));
  assert.deepEqual(left.hidden.slice(2), prior.slice(2));
});

test('a complete outage interrupts held effort and credit once, retaining memory and mechanical grip', () => {
  const b = circuit();
  sample(b);
  b.creatureEnergy++;
  const s = sample(b);
  const prior = structuredClone(b.modulation);
  assert.ok(prior.updates > 0);
  for (const p of b.massPoints) p.localPower = 0;
  const motor = { nodeType:N.SWIMMER, currentExertionLevel:.8, swimmerActuation:{ magnitude:.8 },
    actuationCooldownByChannel:{node:4}, canBeGrabber:true, isGrabbing:true };
  b.massPoints.push(motor);
  b.muscles = [{ excitation:.5 }];
  assert.equal(sample(b), undefined);
  assert.equal(motor.currentExertionLevel, 0);
  assert.equal(motor.swimmerActuation.magnitude, 0);
  assert.equal(b.muscles[0].excitation, 0);
  assert.equal(motor.isGrabbing, true);
  assert.equal(motor.actuationCooldownByChannel.node, 4);
  assert.deepEqual(s.hidden, prior.state.hidden);
  assert.ok(!s.trace.some(Boolean));
  assert.ok(validModulation(b));
  assert.equal(validModulation(b,149),false);
  motor.currentExertionLevel = .25; // a later command from the oscillator alone
  b.creatureEnergy += 9;
  assert.equal(sample(b), undefined);
  assert.equal(motor.currentExertionLevel, .25);
  assert.equal(b.modulation.samples, prior.samples);
  b.massPoints[0].localPower = 1;
  assert.ok(sample(b));
  assert.equal(b.modulation.updates, prior.updates);
  assert.deepEqual(s.weights, prior.state.weights);
});

async function world(t, controller) {
  const w = await createBasin({ controller, rules:150, seed:1321, scale:1, habitat:'basin', gpu:false });
  t.after(() => w.dispose());
  w.step();
  w.step();
  return w;
}

for (const controller of ['neural','adaptive']) {
  test(controller + ' resumes from a drained neuron without learning through the interruption', async t => {
    const w = await world(t, controller);
    const b = w.population.find(b => b.massPoints.length > 1 &&
      (controller === 'neural' ? b.brain.brainNode?.neuronData.pendingState : b.modulation?.state));
    const nd = b.brain?.brainNode?.neuronData;
    const neurons = b.massPoints.filter(p => p.nodeType === N.NEURON);
    const before = structuredClone(nd ? nd.hiddenState : b.modulation.state.hidden);
    const share = b.creatureEnergy/b.massPoints.length;
    for (const p of neurons) {
      debitCell(b,p,share,share);
      b.creatureEnergy -= share;
    }
    w.step();
    assert.ok(neurons.length && neurons.every(p => !localPower(p)));
    if (nd) {
      assert.equal(nd.pendingState, null);
      assert.equal(nd.experienceBuffer.length, 0);
      assert.deepEqual(nd.hiddenState, before);
      assert.ok(b.massPoints.every(p => !p.currentExertionLevel));
    } else {
      assert.equal(b.modulation.state.last, -1);
      assert.deepEqual(b.modulation.state.hidden, before);
    }
    const copy = await loadFrames(checkpointFrames(w));
    t.after(() => copy.dispose());
    for (let i=0; i<30; i++) { w.step(); copy.step(); }
    assert.equal(await digest(w), await digest(copy));
    assert.ok(neurons.every(p => localPower(p)>0));
    assert.ok(nd ? nd.pendingState : b.modulation.state.last >= 0);
  });
}

test('adaptive fallback respects the current clocks, with no additional rhythm samples', async t => {
  const w = await world(t,'adaptive');
  const b = w.population.find(b => b.modulation?.state);
  for (const p of b.massPoints) {
    p.actuationCooldownByChannel = { node:4, grabber:4 };
    p.localReserve = p.nodeType === N.NEURON ? 0 : 10;
  }
  for (const s of b.muscles ?? []) s.actuationCooldownByChannel.edge = 4;
  const samples = b.modulation.samples;
  prepareTissuePower(b);
  b._prepareActuationStateForTick();
  assert.equal(applyGeneticMotion(b),0);
  assert.equal(b.modulation.samples, samples);
  assert.equal(b.modulation.state.last, -1);
});

test('partial core supply scales a fresh neural stroke once without changing its heading or sample', async t => {
  const w = await world(t,'neural');
  const b = w.population.find(b => b.brain.brainNode && b.numSwimmerNodes);
  const p = b.massPoints.find(p => p.nodeType === N.SWIMMER);
  const core = b.brain.brainNode, nd = core.neuronData;
  const i = nd.policyLayout.outputs.indexOf(p.policyOrigin + '/' + p.nodeType + '/SWIMMER/0');
  assert.ok(i >= 0);
  function stroke(supply) {
    core.localPower = supply;
    b._prepareActuationStateForTick();
    p.actuationCooldownByChannel.node = 0;
    nd.rawOutputs = Array(nd.outputVectorSize).fill(0);
    nd.rawOutputs[i] = 2;
    nd.rawOutputs[i+1] = -3;
    b.brain._applyBrainActionsToPoints(DT);
    return { ...p.swimmerActuation, effort:p.currentExertionLevel,
      sample:nd.currentFrameActionDetails.find(a => a.outputIndex === i).sampledAction };
  }
  const full = stroke(1), weak = stroke(.5);
  assert.ok(full.magnitude > 0);
  assert.equal(full.sample, weak.sample);
  assert.equal(full.angle, weak.angle);
  assert.equal(full.effort * .5, weak.effort);
  assert.equal(full.magnitude * .5, weak.magnitude);
});

test('a neural grip command cannot close an exhausted latch, even above threshold', async t => {
  const w = await world(t,'neural');
  const b = w.population.find(b => b.brain.brainNode && b.massPoints.some(p => p.canBeGrabber && !p.neuronData));
  const p = b.massPoints.find(p => p.canBeGrabber && !p.neuronData);
  const nd = b.brain.brainNode.neuronData;
  const i = nd.policyLayout.outputs.indexOf(p.policyOrigin + '/' + p.nodeType + '/GRABBER_TOGGLE/0');
  assert.ok(i>=0);
  for (const supply of [0,1]) {
    p.localPower = supply;
    p.isGrabbing = false;
    b._prepareActuationStateForTick();
    p.actuationCooldownByChannel.grabber = 0;
    nd.rawOutputs = Array(nd.outputVectorSize).fill(0);
    nd.rawOutputs[i] = 4;
    nd.rawOutputs[i+1] = -3;
    b.brain._applyBrainActionsToPoints(DT);
    assert.equal(nd.currentFrameActionDetails.find(a => a.outputIndex === i).gripThreshold, GRIP_THRESHOLD);
    assert.equal(p.isGrabbing, !!supply);
    assert.equal(nd.commandFeedback[i/2], supply ? 1 : -1);
  }
});

test('peripheral memory and its gradients follow the supply at sampling time, including a silent step', () => {
  const theta = Array(localWidth(1)).fill(.1);
  const b = { massPoints:[{}, {localPower:.5}] };
  const nd = { inputVectorSize:2*ORGAN_INPUTS, localMemory:{ rows:[{offset:ORGAN_INPUTS,theta}] } };
  const local = nd.localMemory;
  const state = Array(nd.inputVectorSize).fill(.15), prior = [.18];
  function forward() {
    local.now = [.28];
    let output = 0;
    nd.experienceBuffer = [];
    for (const power of [.5,0,1]) {
      b.massPoints[1].localPower = power;
      const current = [0];
      advanceLocal(local, state, prior, current, .35, peripheralSupply(b,nd));
      if (!power) {
        assert.deepEqual(local.now, local.prior);
        assert.equal(current[0], 0);
      }
      output += current[0];
      nd.experienceBuffer.push({ state, prior, before:local.prior, local:local.now, supply:local.supply });
    }
    return output;
  }
  forward();
  assert.equal(validNeuralSupply(nd,150), true);
  assert.equal(validNeuralSupply(nd,149), false);
  assert.deepEqual(nd.experienceBuffer.map(s => s.supply), [[.5],[0],undefined]);
  const delta = theta.length+1, g = new Float64Array(delta+2);
  g[delta] = 1;
  for (const step of nd.experienceBuffer.reverse()) reverseLocal(local,step,g,0,delta,delta+1,.35);
  for (let k=0; k<theta.length; k++) {
    const x=theta[k], eps=1e-6;
    theta[k]=x+eps; const hi=forward();
    theta[k]=x-eps; const lo=forward();
    theta[k]=x;
    assert.ok(Math.abs((hi-lo)/(2*eps)-g[k]) < 1e-8);
  }
  nd.experienceBuffer[0].supply = [1.4];
  assert.equal(validNeuralSupply(nd,150), false);
});
