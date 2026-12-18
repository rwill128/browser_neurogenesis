import test from 'node:test';
import assert from 'node:assert/strict';
import { productHistory } from '../productHistory.mjs';
import {
  createTemporal,
  trainTemporal,
  LIGHT,
} from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { sigmoid } from '../../sim-server/public/full-sim/js/utils.js';

const gene = { mask: LIGHT, halfLife: 3, rate: 0.25, mix: 0 };
const sensors = [0, 1].map((i) => 'organ/locus/4/' + i + '/1/Local light');
const motor = [0, 1].map((i) => 'locus/4/2/2/EATER/' + i);

function fixture(limit = 4) {
  const policyLayout = { inputs: sensors, outputs: motor };
  const temporal = createTemporal(policyLayout, gene);
  const nd = {
    policyLayout,
    temporal,
    temporalUpdates: 0,
    returnPower: 1,
    hiddenState: [0],
    weightsHO: [[0], [0]],
    biasesO: [0, 0],
  };
  const b = { id: 4, absoluteAgeTicks: 16, generation: 2, brain: { brainNode: { neuronData: nd } } };
  const history = productHistory(limit);
  const living = new Map([[4, b]]);
  temporal.weights[2] = 0.75;
  history.start(nd, b, [{ at: 2, column: 2, motor: 0, weight: 0.75 }]);
  function decide(signal) {
    const t = nd.temporal;
    t.senses[6] = signal;
    const mean = t.weights[2] * signal;
    const key = motorKeys(motor)[0];
    const noise = motorNoise(config.EXPLORATION_SEED, b.id, b.absoluteAgeTicks, key);
    nd.currentFrameActionDetails = [
      { mean, sampledAction: noise + mean, stdDev: 1, outputIndex: 0, label: 'Feeding' },
    ];
    history.sample(nd, b);
    b.absoluteAgeTicks++;
    return noise;
  }
  function update() {
    nd.temporal.gradient[2] = 4;
    const callbacks = history.beforeTraining(nd);
    assert.ok(trainTemporal(nd.temporal, nd.returnPower));
    nd.temporalUpdates++;
    for (const done of callbacks) done();
  }
  return { nd, b, history, living, decide, update };
}

test('the shadow applies the full observed gradient and clips separately from the inherited coefficient', () => {
  const { nd, history, living, decide, update } = fixture(2);
  decide(0);
  assert.deepEqual(history.drain(living), []);
  for (let i = 0; i < 5; i++) update();
  assert.equal(nd.temporal.weights[2], 3);
  const noise = decide(0.5);
  const [r] = history.drain(living);
  assert.equal(r.reason, 'window');
  assert.equal(r.first, 0);
  assert.equal(r.updates, 5);
  assert.equal(r.peak.actual, sigmoid(noise + 1.5));
  assert.equal(r.peak.alternate, sigmoid(noise + 1.25));
  assert.deepEqual(r.peak.terms, [{ direction: false, signal: 0.5, initial: 0.75, live: 3, alternate: 2.5 }]);
  assert.deepEqual(history.drain(living), []);
});

test('later effects follow surviving material only, and partial windows explain why they ended', () => {
  for (const reason of ['links lost', 'core lost', 'body lost', 'interval ended']) {
    const { nd, b, history, living, decide } = fixture();
    decide(0.25);
    function grow(inputs) {
      const previous = nd.policyLayout;
      nd.policyLayout = { inputs, outputs: motor };
      nd.temporal = createTemporal(nd.policyLayout, gene, { source: nd.temporal, previous, living: true });
      history.remodel(nd);
    }
    grow(sensors.slice().reverse());
    decide(-0.5);
    if (reason === 'links lost') grow([sensors[1], sensors[0].replace('/4/', '/8/')]);
    if (reason === 'body lost') living.clear();
    if (reason === 'core lost') b.brain.brainNode = null;
    const [r] = history.drain(living, reason === 'interval ended');
    assert.equal(r.reason, reason);
    assert.equal(r.steps, 2);
    assert.equal(r.remaining, reason === 'links lost' ? 0 : 1);
    assert.deepEqual(history.drain(living, true), []);
  }
});
