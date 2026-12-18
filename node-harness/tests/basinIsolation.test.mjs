import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runtimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';

async function digest(world) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(world)) hash.update(frame);
  return hash.digest('hex');
}

function checkActive(w) {
  assert.equal(runtimeState.fluidField, w.fluid);
  assert.equal(runtimeState.softBodyPopulation, w.population);
  assert.equal(runtimeState.mutationStats, w.state.mutationStats);
}

function advance(w, steps) {
  for (let i = 0; i < steps; i++) {
    const x = w.width - 30,
      y = w.height - 55;
    if (w.tick === 3) w.brush('feed', x, y);
    if (w.tick === 12) w.brush('shade', x, y);
    if (w.tick === 20) w.brush('stir', x, y, -2, 0.1);
    w.step();
    checkActive(w);
  }
}

test('two concurrent starts with different sizes and rules reproduce their solo worlds through birth', async (t) => {
  const trials = [
    { gpu: false, rules: 48, scale: 2, seed: 7319, habitat: 'rapids' },
    { gpu: false, rules: 21, scale: 1, seed: 1321, habitat: 'twilight' },
  ];
  const expected = [];
  for (const options of trials) {
    const w = await createBasin(options);
    try {
      advance(w, 125);
      assert.ok(w.births > 0);
      expected.push(await digest(w));
    } finally {
      w.dispose();
    }
  }
  const [a, b] = await Promise.all(trials.map((options) => createBasin(options)));
  t.after(() => {
    a.dispose();
    b.dispose();
  });
  assert.equal(a.fluid.config.WORLD_WIDTH, a.width);
  assert.equal(b.fluid.config.WORLD_WIDTH, b.width);
  for (let i = 0; i < 125; i++) {
    advance(a, 1);
    advance(b, 1);
  }
  assert.equal(await digest(a), expected[0]);
  assert.equal(await digest(b), expected[1]);
});

test('two copies of a save can alternate steps and save the idle copy without sharing water or particle budget', async (t) => {
  const source = await createBasin({ gpu: false, rules: 48, scale: 1, seed: 7319 });
  source.controls.food = 93;
  advance(source, 5);
  const file = await new Response(saveStream(source)).blob();
  advance(source, 9);
  const earlier = await digest(source);
  advance(source, 19);
  const expected = await digest(source);
  source.dispose();
  const copy = () => loadStream(file.stream(), undefined, { gpu: false });
  const [a, b] = await Promise.all([copy(), copy()]);
  t.after(() => {
    a.dispose();
    b.dispose();
  });
  for (let i = 0; i < 9; i++) {
    advance(a, 1);
    advance(b, 1);
  }
  advance(b, 4);
  assert.notEqual(a.checkpoint.emissionDebt, b.checkpoint.emissionDebt);
  assert.equal(await digest(a), earlier);
  checkActive(b);
  advance(a, 19);
  a.dispose();
  advance(b, 15);
  assert.equal(await digest(b), expected);
});
