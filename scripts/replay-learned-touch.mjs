// Two observed decisions, each replayed with the real engine and four copies
// of the same pre-action world. See docs/BODY-IMPACTS.md for interpretation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpointWriter, readWorld } from './run-world.mjs';
import { openReviewWriter } from './review-writer.mjs';
import { enableParallelWater } from './parallel-water.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';
import { motorFlow } from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { impactPressure } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';

const args = process.argv.slice(2);
const child = args[0] === '--offspring';
if (child) args.shift();
const organism = child ? 2141 : 562;
const tick = child ? 1380 : 295;
const end = tick + 36;
if (args.length && (args.length !== 2 || args[0] !== '--record' || !args[1]))
  throw new Error('Usage: node scripts/replay-learned-touch.mjs [--offspring] [--record NEW_DIRECTORY]');
const recording = args[1];
const source = 'organ/locus/562/5/7/';
const port = 'locus/562/3/7/JET/0';
const parentFork = 'c5d373495498c6912530cf26ad75b6f27ec385f3b4b0a6340bf631349ed17587';
const fork = child ? '92a078107625fce3ad7ae914807556aee0c2e2e1de8b9a2642292bf7769e1d25' : parentFork;
const observed = child
  ? '568c807ef321c5a8b2ae3e6c2a223284933fe1e1a5a39db4964fc351537b210b'
  : '15be57eb1fd7e1f2bd551470895e2c17e4399bb8c07a02375d085c5a0064b056';
const withheld = child
  ? 'd511ac39fbed40bd1f39a4b77a55fdbb0d3b193118f5412df9c82a3a44d5b931'
  : '93074cf0c1f52b1758c6a161ba22b9d00e4fa7aa5acb3f11554a758a42c98f10';
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b);

async function digest(world) {
  const hash = createHash('sha256');
  for await (const block of checkpointBlocks(world)) hash.update(block);
  return hash.digest('hex');
}

// Resolve by persistent input and output names. Each pair of output
// scalars (mean and scale) shares one row of sensory-history weights.
function wiring(body) {
  const nd = body.brain.brainNode.neuronData;
  const { inputs, outputs } = nd.policyLayout;
  const { slots, weights } = nd.temporal;
  const row = outputs.indexOf(port);
  assert.ok(row >= 0 && row % 2 === 0);
  const columns = ['Contact', 'Contact pressure'].map((name) => inputs.indexOf(source + name));
  const indices = columns.map((column) => {
    const j = slots.indexOf(column);
    assert.ok(column >= 0 && j >= 0);
    return slots.length * (row / 2) + j;
  });
  return { nd, row, columns, indices, weights, values: indices.map((i) => weights[i]) };
}

async function seed(directory) {
  const w = await createBasin({ rules: 70, scale: 4, seed: 7319, gpu: false });
  const lane = await enableParallelWater(w);
  try {
    const b = w.living.get(562);
    const start = wiring(b),
      layout = start.nd.policyLayout,
      cells = b.massPoints.slice();
    assert.equal(start.nd.learningUpdates, 0);
    assert.deepEqual(start.values, [0, 0]);
    while (w.tick < 294) {
      w.step();
      assert.equal(w.living.get(562), b);
      assert.equal(b.brain.brainNode.neuronData, start.nd);
      assert.equal(start.nd.policyLayout, layout);
      assert.equal(b.massPoints.length, cells.length);
      for (const [i, p] of cells.entries()) assert.equal(b.massPoints[i], p);
    }
    assert.equal(await digest(w), parentFork);
    let inherited;
    if (child) {
      // Track the two named connections through the first birth which
      // transmitted nonzero values to a matching controller.
      while (w.tick < 1184) {
        assert.ok(!w.living.has(organism));
        w.step();
      }
      const newborn = w.living.get(organism);
      assert.equal(newborn.parentBodyId, b.id);
      assert.equal(newborn.absoluteAgeTicks, 0);
      assert.equal(w.living.get(562), b);
      assert.equal(await digest(w), '17bb6959dee94efb93caaa77ec67c2a79390c3453293d7bbd7a08ea6294b2a40');
      const parent = wiring(b),
        next = wiring(newborn);
      const fraction = next.nd.temporal.gene.keepDirect;
      close(fraction, 0.06741598160102646);
      assert.equal(next.nd.learningUpdates, 0);
      assert.equal(next.nd.temporalUpdates ?? 0, 0);
      const passed = parent.values.map((x) => fraction * x);
      assert.deepEqual(next.values, passed);
      inherited = { birthTick: w.tick, parent: b.id, fraction, parentWeights: parent.values, passed };
      const born = next.nd.policyLayout;
      while (w.tick < tick - 1) {
        w.step();
        assert.equal(w.living.get(organism), newborn);
        assert.equal(newborn.brain.brainNode.neuronData.policyLayout, born);
      }
      assert.equal(await digest(w), fork);
    }
    const { file } = await checkpointWriter(directory, 0, 1)(w);
    return { file, initial: start.values, inherited };
  } finally {
    await lane.close();
    w.dispose();
  }
}

async function replay({ file, initial, inherited }, reset, hide) {
  const w = await readWorld(file, undefined, { gpu: false });
  const lane = await enableParallelWater(w);
  let writer;
  try {
    assert.equal(await digest(w), fork);
    const body = w.living.get(organism),
      sensor = body.massPoints[5],
      jet = body.massPoints[3];
    const { nd, row, columns, indices, weights, values } = wiring(body);
    const pressure = impactPressure(sensor.impactLoad);
    let without = initial;
    if (inherited) {
      close(pressure, 0.08804284690928117);
      assert.equal(nd.temporalUpdates, 12);
      const received = indices.map((k) => nd.temporal.received[k]);
      assert.deepEqual(received, inherited.passed);
      // Remove only the recorded contribution at decision time. Keep the
      // child's intervening changes, including the sign reversal on touch.
      without = values.map((value, i) => value - received[i]);
      close(values[0], -0.1463682489065154);
      close(values[1], 0.2726075220719809);
    } else {
      assert.equal(nd.learningUpdates, 29);
      assert.equal(nd.temporalUpdates, 18);
      close(values[0], 0.8874411938193293);
      close(values[1], 1.1753469158332301);
      close(pressure, 0.12000961704380245);
    }
    assert.ok(!sensor.reefContact && !sensor.feedingContact);
    if (recording && !reset) {
      writer = await openReviewWriter(join(recording, hide ? 'hidden.ngv' : 'sensed.ngv'));
      await writer.capture(w);
    }
    // Leave the actual impact, the current memory and all other cells
    // intact. The normal solver supplies fresh contact on the next tick.
    if (reset)
      indices.forEach((k, j) => {
        weights[k] = without[j];
      });
    if (hide) sensor.impactLoad = undefined;
    w.step();
    assert.equal(w.tick, tick);
    if (!reset) assert.equal(await digest(w), hide ? withheld : observed);
    const after = wiring(body);
    assert.deepEqual(after.values, reset ? without : values);
    assert.deepEqual(
      columns.map((k) => nd.pendingState[k]),
      hide ? [0, 0] : [1, pressure],
    );
    const action = nd.currentFrameActionDetails.find((a) => a.outputIndex === row);
    close(jet.currentExertionLevel, Math.max(0, Math.tanh(action.sampledAction)));
    const decision = {
      reset,
      hide,
      effort: jet.currentExertionLevel,
      flow: { ...motorFlow(jet) },
      draw: (action.sampledAction - action.mean) / action.stdDev,
      inputs: nd.pendingState.slice(),
    };
    if (!reset) {
      while (w.tick <= end) {
        if (writer) await writer.capture(w);
        if (w.tick === end) break;
        w.step();
      }
      const { x, y } = body.getAveragePosition();
      decision.center = [x, y];
    }
    if (writer) await writer.finish();
    return decision;
  } finally {
    await writer?.abort();
    await lane.close();
    w.dispose();
  }
}

if (recording) await mkdir(recording);
const directory = recording ?? (await mkdtemp(join(tmpdir(), 'neurogenesis-touch-')));
try {
  const start = await seed(directory);
  const results = [];
  for (const reset of [false, true])
    for (const hide of [false, true]) results.push(await replay(start, reset, hide));
  const [full, masked, restored, both] = results;
  assert.deepEqual(full.inputs, restored.inputs);
  assert.deepEqual(masked.inputs, both.inputs);
  assert.equal(full.inputs.filter((v, i) => v !== masked.inputs[i]).length, 2);
  const expected = child
    ? [0.3723147742085101, 0.2253973885693405, 0.27688701526152726, 0.317124865548607]
    : [0.9319440964766159, 0, 0.20753519243846738, 0.2117779972053203];
  for (const [i, result] of results.entries()) {
    close(result.draw, full.draw);
    close(result.effort, expected[i]);
  }
  assert.ok(Math.hypot(full.flow.x, full.flow.y) > 0);
  if (!child) assert.deepEqual([masked.flow.x, masked.flow.y], [0, 0]);
  const distance = Math.hypot(full.center[0] - masked.center[0], full.center[1] - masked.center[1]);
  close(distance, child ? 0.04193786917628531 : 0.5901319824668002);
  console.log(
    JSON.stringify(
      {
        tick,
        organism,
        inherited: start.inherited,
        jetCell: 4,
        touchCell: 6,
        ['centerDistanceAt' + end]: distance,
        decisions: results.map(({ reset, hide, effort, flow }) => ({ reset, hide, effort, flow })),
      },
      null,
      2,
    ),
  );
} finally {
  if (!recording) await rm(directory, { recursive: true, force: true });
}
