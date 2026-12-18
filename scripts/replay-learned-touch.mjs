// One observed decision, replayed with the real engine and four copies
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
if (args.length && (args.length !== 2 || args[0] !== '--record' || !args[1]))
  throw new Error('Usage: node scripts/replay-learned-touch.mjs [--record NEW_DIRECTORY]');
const recording = args[1];
const source = 'organ/locus/562/5/7/';
const port = 'locus/562/3/7/JET/0';
const fork = 'c5d373495498c6912530cf26ad75b6f27ec385f3b4b0a6340bf631349ed17587';
const observed = '15be57eb1fd7e1f2bd551470895e2c17e4399bb8c07a02375d085c5a0064b056';
const withheld = '93074cf0c1f52b1758c6a161ba22b9d00e4fa7aa5acb3f11554a758a42c98f10';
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
    assert.equal(await digest(w), fork);
    const { file } = await checkpointWriter(directory, 0, 1)(w);
    return { file, initial: start.values };
  } finally {
    await lane.close();
    w.dispose();
  }
}

async function replay({ file, initial }, reset, hide) {
  const w = await readWorld(file, undefined, { gpu: false });
  const lane = await enableParallelWater(w);
  let writer;
  try {
    assert.equal(await digest(w), fork);
    const body = w.living.get(562),
      sensor = body.massPoints[5],
      jet = body.massPoints[3];
    const { nd, row, columns, indices, weights, values } = wiring(body);
    assert.equal(nd.learningUpdates, 29);
    assert.equal(nd.temporalUpdates, 18);
    close(values[0], 0.8874411938193293);
    close(values[1], 1.1753469158332301);
    const pressure = impactPressure(sensor.impactLoad);
    close(pressure, 0.12000961704380245);
    assert.ok(!sensor.reefContact && !sensor.feedingContact);
    if (recording && !reset) {
      writer = await openReviewWriter(join(recording, hide ? 'hidden.ngv' : 'sensed.ngv'));
      await writer.capture(w);
    }
    // Leave the actual impact, the current memory and all other cells
    // intact. The normal solver supplies fresh contact on the next tick.
    if (reset)
      indices.forEach((k, j) => {
        weights[k] = initial[j];
      });
    if (hide) sensor.impactLoad = undefined;
    w.step();
    assert.equal(w.tick, 295);
    if (!reset) assert.equal(await digest(w), hide ? withheld : observed);
    const after = wiring(body);
    assert.deepEqual(after.values, reset ? initial : values);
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
      while (w.tick <= 331) {
        if (writer) await writer.capture(w);
        if (w.tick === 331) break;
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
  const expected = [0.9319440964766159, 0, 0.20753519243846738, 0.2117779972053203];
  for (const [i, result] of results.entries()) {
    close(result.draw, full.draw);
    close(result.effort, expected[i]);
  }
  assert.ok(Math.hypot(full.flow.x, full.flow.y) > 0);
  assert.deepEqual([masked.flow.x, masked.flow.y], [0, 0]);
  const distance = Math.hypot(full.center[0] - masked.center[0], full.center[1] - masked.center[1]);
  close(distance, 0.5901319824668002);
  console.log(
    JSON.stringify(
      {
        tick: 295,
        organism: 562,
        jetCell: 4,
        touchCell: 6,
        centerDistanceAt331: distance,
        decisions: results.map(({ reset, hide, effort, flow }) => ({ reset, hide, effort, flow })),
      },
      null,
      2,
    ),
  );
} finally {
  if (!recording) await rm(directory, { recursive: true, force: true });
}
