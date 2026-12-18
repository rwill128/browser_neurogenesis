import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { stepWorld, rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, encodeParticles } from '../../sim-server/public/observatory/specimens.mjs';

const tick = (w, options) => stepWorld(w.state, 1 / 60, {
  config, rng: w.checkpoint.rng, maintainCreatureFloor: false, maintainParticleFloor: false,
  applySelectedPointPush: false, applyEmitters: false, captureStepTiming: false,
  captureRemovalDetails: false, ...options,
});

async function replay(useContactBounds) {
  const w = await createBasin({ seed: 1321, gpu: false, scale: 2 });
  const result = [];
  for (let t = 1; t <= 16; t++) {
    const step = tick(w, { useContactBounds });
    assert.equal(w.state.spatialGrid.contactBounds, null);
    if (t % 4 !== 0) continue;
    const h = createHash('sha256');
    for (const b of w.population) h.update(encodeBody(b));
    h.update(encodeParticles(w.state.particles));
    for (const field of [w.state.lightField, w.state.nutrientField, w.fluid.Vx, w.fluid.Vy,
      w.fluid.densityR, w.fluid.densityG, w.fluid.densityB]) h.update(field);
    result.push([step.populations, h.digest('hex')]);
  }
  w.dispose();
  return result;
}

test('bounded and unbounded contacts preserve bodies, training, food and all seven fields', async () => {
  assert.deepEqual(await replay(true), await replay(false));
});

async function movingPrey(t, { x, radius, predationRadius }) {
  const w = await createBasin({ rules: 60, seed: 17, gpu: false });
  t.after(() => w.dispose());
  const [hunter, prey] = w.population;
  w.population.length = 2;
  w.state.particles.length = 0;
  const p = hunter.massPoints[0], q = prey.massPoints[0];
  for (const [b, point, x] of [[hunter, p, 61], [prey, q, 93]]) {
    b.__newbornStabilityApplied = true;
    b.massPoints = [point];
    b.springs = [];
    point.pos.x = x;
    point.pos.y = 60;
    point.radius = 1;
    point.reefGripOnly = true;
    point.force.x = point.force.y = 0;
  }
  p.nodeType = NodeType.PREDATOR;
  p.currentExertionLevel = 1;
  hunter._computePredatorRadius = () => predationRadius;
  const initial = prey.creatureEnergy;
  prey.updateSelf = () => {
    q.pos.x = x; // The grid entry remains in column 3 even if the point crosses a boundary.
    q.radius = radius;
    prey.massPoints = []; // The old grid still holds q until the next rebuild.
  };
  hunter.updateSelf = dt => {
    assert.ok(hunter.spatialGrid.contactBounds);
    hunter._finalizeUpdateAndCheckStability(dt);
  };
  tick(w, { useContactBounds: true, allowReproduction: false });

  assert.equal(w.state.spatialGrid.contactBounds, null);
  rebuildSpatialGrid(w.state, config);
  assert.equal(w.state.spatialGrid.contactBounds, null);
  return { taken: initial - prey.creatureEnergy, force: p.force.x };
}

test('a removed endpoint that crossed a cell remains a valid predation target beyond touching range', async t => {
  const hit = await movingPrey(t, { x: 68, radius: 1, predationRadius: 10 });
  assert.ok(hit.taken > 0);
  assert.equal(hit.force, 0);
});

test('the radius bound expands when an original endpoint grows before leaving the body', async t => {
  const hit = await movingPrey(t, { x: 73, radius: 8, predationRadius: 2 });
  assert.equal(hit.taken, 0);
  assert.ok(hit.force < 0);
});

test('alternate island ordering uses the unpruned contact pass', async t => {
  const w = await createBasin({ seed: 77, gpu: false });
  t.after(() => w.dispose());
  let observed = 0;
  for (const b of w.population) {
    b.updateSelf = () => {
      observed++;
      assert.equal(b.spatialGrid.contactBounds, null);
    };
  }
  tick(w, { useContactBounds: true, creatureExecutionMode: 'islands_shuffled', allowReproduction: false });
  assert.equal(observed, w.founders);
});
