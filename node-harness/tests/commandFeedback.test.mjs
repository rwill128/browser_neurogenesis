import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { sigmoid } from '../../js/utils.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { remapCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { temporalUnits } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { withDevelopmentFamily, grow } from '../fixtures/developmentFamily.mjs';

const options = { gpu: false, seed: 1321, scale: 1 };
const data = (b) => b.brain.brainNode.neuronData;
const start = (d) => d.policyLayout.inputs.findIndex((k) => k.startsWith('cmd/'));
const run = (seed, fn) => withRandomSource(mulberry32(seed), fn);

test('silent command connections preserve all initial draws and carry a distinct maintenance cost', async () => {
  async function first(rules) {
    const w = await createBasin({ ...options, rules });
    try {
      const original = w.population.slice();
      const before = original.map((b) => {
        const d = data(b),
          { inputs, outputs } = d.policyLayout;
        if (rules === 59) assert.equal(d.commandFeedback, undefined);
        else {
          const n = outputs.length / 2;
          assert.deepEqual(d.commandFeedback, Array(n).fill(0));
          assert.equal(d.inputVectorSize, inputs.length);
          for (let i = 0; i < n; i++) {
            const col = inputs.length - b.massPoints.length * ORGAN_INPUTS - n + i;
            assert.equal(inputs[col], 'cmd/' + outputs[2 * i]);
            assert.ok(d.weightsIH.every((row) => row[col] === 0));
          }
          const plain = { ...d, inputVectorSize: inputs.length - n, commandFeedback: undefined };
          const expected =
            (n * (1 + d.hiddenLayerSize)) /
            (1 + plain.inputVectorSize + 2 * d.hiddenLayerSize + outputs.length);
          assert.ok(Math.abs(temporalUnits(d) - temporalUnits(plain) - expected) < 1e-12);
        }
        return { inputs: inputs.filter((k) => !k.startsWith('cmd/')), outputs, id: b.id };
      });
      await w.step();
      return original.map((b, i) => [before[i], data(b).rawOutputs, data(b).currentFrameActionDetails]);
    } finally {
      w.dispose();
    }
  }
  assert.deepEqual(await first(60), await first(59));
});

test('the next observation reads issued commands and respects independent cooldowns', async (t) => {
  const w = await createBasin({ ...options, rules: 60 });
  t.after(() => w.dispose());
  const kinds = new Set();
  let holding = 0,
    learned = 0;
  const bodies = w.population.slice();
  for (let tick = 1; tick <= 14; tick++) {
    const before = bodies.map((b) => [data(b).policyLayout, data(b).commandFeedback.slice()]);
    await w.step();
    for (const [i, b] of bodies.entries()) {
      const d = data(b),
        [layout, prev] = before[i];
      if (layout !== d.policyLayout || !w.living.has(b.id)) continue;
      const offset = start(d),
        now = d.commandFeedback;
      if (!now.length) continue;
      assert.deepEqual(d.pendingState.slice(offset, offset + now.length), prev);
      const samples = new Map(d.currentFrameActionDetails.map((a) => [a.outputIndex, a.sampledAction]));
      for (let j = 0; j < now.length; j++) {
        const k = 2 * j,
          cmd = samples.get(k);
        if (cmd === undefined) {
          assert.equal(now[j], prev[j]);
          holding++;
          continue;
        }
        const key = layout.outputs[k],
          kind = key.startsWith('muscle/') ? 'muscle' : key.split('/').at(-2);
        kinds.add(kind);
        let expected;
        if (kind === 'GRABBER_TOGGLE') expected = sigmoid(cmd) > 0.5 ? 1 : -1;
        else if (kind === 'SWIMMER' || kind === 'JET') {
          expected = key.endsWith('/0')
            ? sigmoid(cmd) * Math.cos(samples.get(k + 2))
            : sigmoid(samples.get(k - 2)) * Math.sin(cmd);
        } else if (kind === 'muscle') expected = Math.max(0, Math.tanh(cmd));
        else expected = sigmoid(cmd);
        assert.ok(Math.abs(now[j] - expected) < 1e-14, key);
        if (d.weightsIH.some((row) => row[offset + j] !== 0)) learned++;
      }
    }
  }
  for (const kind of [
    'EMITTER',
    'SWIMMER',
    'EATER',
    'PREDATOR',
    'JET',
    'ATTRACTOR',
    'REPULSOR',
    'GRABBER_TOGGLE',
  ])
    assert.ok(kinds.has(kind));
  assert.ok(holding && learned);
});

test('growth remaps held commands by material while seeds and pollen can carry only the weights', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 60;
    const b = run(6, () => new Founder(65, 300, 215));
    b.growthGenome.growthProgram[0].site.fidelity = 1;
    const d = data(b);
    d.commandFeedback.fill(0.25);
    const old = d.policyLayout;
    const organ = grow(b, 3283);
    assert.ok(organ);
    const inputs = d.policyLayout.inputs;
    const col = inputs.findIndex((k) => k.startsWith('cmd/dev/'));
    assert.ok(col >= 0);
    for (const [i, x] of d.commandFeedback.entries()) {
      assert.equal(x, old.outputs.includes(d.policyLayout.outputs[2 * i]) ? 0.25 : 0);
    }
    d.weightsIH[0][col] = 0.125;
    const key = inputs[col];
    const pollen = unpackPolicy(snapshotPolicy(d));
    assert.equal(pollen.commandFeedback, undefined);
    for (const donor of [d, pollen]) {
      const child = run(2314, () => new SoftBody(-1, 300, 215, b, false, donor));
      child.id = 77;
      setOrganLoci(child, true);
      const copy = decodeBody(encodeBody(child), {});
      const next = data(copy);
      assert.ok(next.commandFeedback.every((x) => x === 0));
      assert.ok(next.pendingGrowth.inputs.has(key));
      assert.equal(grow(copy, 426).policyOrigin, organ.policyOrigin);
      const j = next.policyLayout.inputs.indexOf(key);
      assert.ok(j >= 0);
      assert.equal(next.weightsIH[0][j], 0.125 * copy.temporalGene.keepCore);
      assert.equal(next.commandFeedback[j - start(next)], 0);
    }
  }));

test('an ambiguous or incomplete output pair cannot supply held commands', () => {
  assert.deepEqual(remapCommands([0.25, 0.8], Array(6), [0, 1, 2, 3, 0, 1]), [0, 0.8, 0]);
  assert.deepEqual(remapCommands([0.25, 0.8], Array(4), [2, 1, 0, undefined]), [0, 0]);
});

test('save and load preserve the held values and reject corrupt command observations', async (t) => {
  const w = await createBasin({ ...options, rules: 60 });
  t.after(() => w.dispose());
  await w.step();
  const b = w.population[0],
    n = data(b);
  assert.ok(n.commandFeedback.some(Boolean));
  const bytes = encodeBody(b),
    other = decodeBody(bytes, w.state);
  assert.deepEqual(encodeBody(other), bytes);
  assert.deepEqual(data(other).commandFeedback, n.commandFeedback);
  for (const corrupt of [
    (nd) => {
      nd.commandFeedback[0] = -0.5;
    }, // red setting
    (nd) => {
      nd.policyLayout.inputs[0] = 'cmd/extra';
    },
    (nd) => {
      nd.policyLayout.outputs[1] = 'broken-pair';
    },
    (nd) => {
      nd.weightsIH[0] = nd.weightsIH[0].slice(1);
    },
    (nd) => {
      const k = start(nd);
      for (const i of [0, 1]) nd.policyLayout.outputs[i] = 'locus/99/1/5/SWIMMER/' + i;
      nd.policyLayout.inputs[k] = 'cmd/' + nd.policyLayout.outputs[0];
    },
  ]) {
    const clone = decodeBody(bytes, w.state);
    corrupt(data(clone));
    assert.throws(() => decodeBody(encodeBody(clone), w.state), /specimen frame/);
  }
  for (const bad of [undefined, [], [...n.commandFeedback.slice(1), 1.1]]) {
    data(other).commandFeedback = bad;
    assert.throws(() => decodeBody(encodeBody(other), w.state), /specimen frame/);
  }
});

test('held muscle excitation follows both endpoints and vanishes with the muscle', async (t) => {
  const w = await createBasin({ ...options, rules: 60 });
  t.after(() => w.dispose());
  const b = w.population.find((b) => b.springs.some((s) => !s.isRigid));
  const s = b.springs.find((s) => !s.isRigid);
  s.contractility = 0.2;
  run(91, () => b.brain.initialize());
  const d = data(b),
    j = d.policyLayout.outputs.findIndex((k) => k.startsWith('muscle/'));
  assert.ok(j >= 0);
  const key = 'cmd/' + d.policyLayout.outputs[j];
  const slot = d.policyLayout.inputs.indexOf(key);
  assert.equal(d.commandFeedback[j / 2], 0);
  d.biasesO[j] = 10;
  d.biasesO[j + 1] = -3;
  await w.step();
  assert.equal(d.pendingState[slot], 0);
  assert.ok(s.excitation > 0.9);
  assert.equal(d.commandFeedback[j / 2], s.excitation);
  const first = s.excitation;
  s.actuationCooldownByChannel.edge = 2;
  d.biasesO[j] = -10;
  await w.step();
  assert.equal(d.pendingState[slot], first);
  assert.equal(d.commandFeedback[j / 2], first);
  s.contractility = 0;
  run(92, () => b.brain.initialize());
  assert.ok(!d.policyLayout.inputs.includes(key));
  s.contractility = 0.2;
  run(93, () => b.brain.initialize());
  assert.equal(d.commandFeedback[d.policyLayout.inputs.indexOf(key) - start(d)], 0);
});

test('a checkpoint cannot switch motor feedback on or off by changing only the rule number', async () => {
  for (const [from, to] of [
    [59, 60],
    [60, 59],
  ]) {
    const w = await createBasin({ ...options, rules: from });
    let bytes;
    try {
      await w.step();
      bytes = Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
    } finally {
      w.dispose();
    }
    const n = bytes.readUInt32LE(0);
    const header = bytes.toString('utf8', 4, 4 + n);
    const change = header.replace('"rules":' + from, '"rules":' + to);
    assert.notEqual(header, change);
    assert.equal(bytes.write(change, 4), n);
    await assert.rejects(loadFrames(new Response(bytes).body, undefined, { gpu: false }), /checkpoint/);
  }
});
