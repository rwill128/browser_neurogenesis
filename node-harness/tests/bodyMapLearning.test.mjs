import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { NodeType, RLRewardStrategy } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { validCommands, validCommandColumns } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { coreColumns } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { varyCoreInputs } from '../../sim-server/public/full-sim/js/classes/coreInheritance.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { previewOutputs } from '../../sim-server/public/observatory/foodBearing.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const start = rules => createBasin({ rules, seed: 7319, habitat: 'basin', scale: 1, gpu: false });
const data = b => b.brain.brainNode.neuronData;
const isMap = key => key.startsWith('pose/') || key.startsWith('image/');

function checkLayout(b) {
  const d = data(b), inputs = d.policyLayout.inputs;
  const expected = [];
  for (const p of b.massPoints) {
    const key = p.policyOrigin + '/' + p.nodeType;
    expected.push('pose/' + key + '/forward', 'pose/' + key + '/lateral');
    if (p.nodeType === NodeType.EYE) {
      const eye = 'image/' + key + '/' + p.eyeTargetType;
      expected.push(eye + '/forward', eye + '/lateral');
    }
  }
  assert.equal(d.inputVectorSize, inputs.length);
  assert.equal(d.bodyMapWidth, expected.length);
  assert.equal(d.motionStart, inputs.indexOf('motion/forward'));
  assert.deepEqual(inputs.slice(d.motionStart - expected.length, d.motionStart), expected);
  assert.deepEqual(inputs.filter(isMap), expected);
}

test('R113 adds silent position and image columns without shifting founder draws or opening actions', async () => {
  async function opening(rules) {
    const w = await start(rules);
    try {
      assert.equal(config.RLRewardStrategy_MUTATION_CHANCE, 0);
      const bodies = w.population.slice();
      const rng = w.checkpoint.rng.getState();
      const policies = bodies.map(b => {
        const d = data(b), { inputs, outputs } = d.policyLayout;
        if (rules === 112) {
          assert.equal(d.bodyMapWidth, undefined);
          assert.ok(!inputs.some(isMap));
        } else {
          checkLayout(b);
          for (const source of [d, d.innatePolicy]) {
            for (const row of source.weightsIH)
              assert.ok(row.slice(d.motionStart - d.bodyMapWidth, d.motionStart).every(x => x === 0));
          }
        }
        const keep = (_, i) => !isMap(inputs[i]);
        assert.equal(b.rewardStrategy, RLRewardStrategy.ENERGY_CHANGE);
        return [b.id, inputs.filter(keep), outputs, d.weightsIH.map(row => Array.from(row).filter(keep))];
      });
      await w.step();
      return [rng, policies, bodies.map(b => [data(b).rawOutputs, data(b).currentFrameActionDetails])];
    } finally {
      w.dispose();
    }
  }
  assert.deepEqual(await opening(113), await opening(112));
});

test('real lifetime updates let both tissue and sight change a freshly sampled motor mean', async t => {
  const w = await start(113);
  t.after(() => w.dispose());
  for (let i = 0; i < 12; i++) await w.step();
  const kinds = new Set();
  // At the decision boundary, compare the same state with just one group
  // of learned connections put back at its zero opening value.
  const grid = w.state.spatialGrid;
  grid.observeFood = {
    sight() {},
    bite() {},
    decision(brain, input) {
      const d = brain.brainNode.neuronData;
      if (!d.learningUpdates) return;
      const full = previewOutputs(d, input);
      const controls = ['pose/', 'image/'].map(prefix => {
        const slots = d.policyLayout.inputs.map(k => k.startsWith(prefix));
        const weightsIH = d.weightsIH.map((row, i) =>
          row.map((x, j) => slots[j] ? d.innatePolicy.weightsIH[i][j] : x));
        return [prefix, previewOutputs({ ...d, weightsIH }, input)];
      });
      return () => {
        assert.deepEqual(d.rawOutputs, full);
        for (const { outputIndex: i, mean } of d.currentFrameActionDetails) {
          if (!/\/(SWIMMER|JET)\//.test(d.policyLayout.outputs[i])) continue;
          for (const [prefix, control] of controls)
            if (Math.abs(mean - control[i]) > 1e-8) kinds.add(prefix);
        }
      };
    },
  };
  try {
    await w.step();
  } finally {
    delete grid.observeFood;
  }
  assert.deepEqual(kinds, new Set(['pose/', 'image/']));
});

test('a growing eye keeps the old eye’s learned address distinct and passes weights without readings', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = 113;
    const parent = withRandomSource(mulberry32(9), () => new Founder(65, 300, 215));
    const d = data(parent), old = d.policyLayout.inputs;
    const key = old.find(k => k.startsWith('image/'));
    const j = old.indexOf(key);
    d.weightsIH[0][j] = 0.5;
    const eye = grow(parent, 3286);
    assert.equal(eye?.nodeType, NodeType.EYE);
    checkLayout(parent);
    const next = d.policyLayout.inputs;
    assert.notEqual(next.indexOf(key), j);
    assert.equal(d.weightsIH[0][next.indexOf(key)], 0.5);
    const added = next.filter(k => isMap(k) && !old.includes(k));
    assert.equal(added.length, 4);
    for (const k of added) assert.ok(d.weightsIH.every(row => row[next.indexOf(k)] === 0));

    for (const source of [d, unpackPolicy(snapshotPolicy(d))]) {
      const child = withRandomSource(mulberry32(2314), () => new SoftBody(-1, 300, 215, parent, false, source));
      checkLayout(child);
      const n = data(child), slot = n.policyLayout.inputs.indexOf(key);
      assert.equal(n.innatePolicy.weightsIH[0][slot], 0);
      assert.equal(n.weightsIH[0][slot], child.temporalGene.keepCore * 0.5);
      assert.equal(n.pendingState, null);
      for (const k of added) {
        assert.ok(!n.policyLayout.inputs.includes(k));
        assert.ok(n.pendingGrowth.inputs.has(k));
      }
    }
  }));

test('an inherited map connection can mutate without overwriting the learned residual', async t => {
  const w = await start(113);
  t.after(() => w.dispose());
  const parent = data(w.population.find(b => data(b).policyLayout.inputs.some(k => k.startsWith('image/'))));
  const { inputs } = parent.policyLayout;
  const active = coreColumns(parent.policyLayout);
  const settings = { MUTATION_CHANCE_BOOL: 0.05, GLOBAL_MUTATION_RATE_MODIFIER: 1, MUTATION_RATE_PERCENT: 0.125 };
  for (const prefix of ['pose/', 'image/']) {
    const child = unpackPolicy(structuredClone(snapshotPolicy(parent)));
    const j = inputs.findIndex(k => k.startsWith(prefix));
    const slot = active.indexOf(j);
    assert.ok(slot >= 0);
    // Select a single incoming allele on the first shared hidden unit.
    const draws = [0, (slot + 0.5) / (active.length + 1 + child.biasesH.length), 0.75];
    const edits = [];
    child.weightsIH[0][j] = 0.25;
    varyCoreInputs(child, parent, inputs.map((_, i) => i), settings, () => draws.shift() ?? 0.99, k => edits.push(k));
    assert.deepEqual(edits, ['sensoryInput']);
    assert.equal(child.innatePolicy.weightsIH[0][j], 0.125);
    assert.equal(child.weightsIH[0][j], 0.375);
    assert.equal(parent.weightsIH[0][j], 0);
  }
});

test('specimens and pollen require a complete, ordered map with the right tissue and target roles', async t => {
  const w = await start(113);
  t.after(() => w.dispose());
  const b = w.population.find(b => b.massPoints.some(p => p.nodeType === NodeType.EYE));
  const bytes = encodeBody(b);
  const pollen = unpackPolicy(snapshotPolicy(data(b))).policyLayout;
  assert.equal(validCommands(b, 113), true);
  assert.equal(validCommandColumns(pollen, true, undefined, 113), true);
  assert.equal(validCommandColumns(pollen, true, undefined, 112), false);
  assert.throws(() => decodeBody(bytes, w.state, 112), /specimen/);
  for (const prefix of ['pose/', 'image/']) {
    const j = pollen.inputs.findIndex(k => k.startsWith(prefix));
    assert.ok(j >= 0);
    for (const damage of [
      inputs => inputs.splice(j, 1),
      inputs => { inputs[j + 1] = inputs[j]; },
      inputs => { inputs[j] = inputs[j].replace(/\/(\d+)\/forward$/, (_, n) => '/' + (n === '0' ? 1 : 0) + '/forward'); },
    ]) {
      const copy = decodeBody(bytes, w.state, 113);
      const layout = structuredClone(pollen);
      damage(data(copy).policyLayout.inputs);
      damage(layout.inputs);
      assert.equal(validCommands(copy, 113), false);
      assert.equal(validCommandColumns(layout, true, undefined, 113), false);
      assert.throws(() => decodeBody(encodeBody(copy), w.state, 113), /specimen/);
    }
  }
  const copy = decodeBody(bytes, w.state, 113);
  delete data(copy).bodyMapWidth;
  assert.throws(() => decodeBody(encodeBody(copy), w.state, 113), /specimen/);

  // A grain has no living anatomy for comparison. Even a coordinated
  // alias in both independent blocks must not identify two cells as one.
  const [a, other] = b.massPoints.filter(p => p.nodeType !== NodeType.EYE);
  const address = p => p.policyOrigin + '/' + p.nodeType + '/';
  const inputs = pollen.inputs.map(k =>
    k.startsWith('pose/') || k.startsWith('organ/') ? k.replace(address(other), address(a)) : k);
  assert.ok(new Set(inputs).size < inputs.length);
  assert.equal(validCommandColumns({ ...pollen, inputs }, true, undefined, 113), false);
});

test('R113 restores an open learning window and continues byte for byte through its next update', async t => {
  const w = await start(113);
  t.after(() => w.dispose());
  for (let i = 0; i < 8; i++) await w.step();
  const frames = [];
  const before = await digest(w, frames);
  const copy = await loadFrames(ReadableStream.from(frames), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), before);
  const b = copy.population.find(x => data(x).experienceBuffer.length && data(x).outputVectorSize);
  const prior = data(b).learningUpdates;
  for (let i = 0; i < 6; i++) {
    await w.step();
    await copy.step();
  }
  assert.ok(data(b).learningUpdates > prior);
  assert.equal(await digest(copy), await digest(w));
});
