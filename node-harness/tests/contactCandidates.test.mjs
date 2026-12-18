import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

// Use the real reverse update. The first body to integrate moves and sheds
// a point before the next body queries its original bucket.
async function contact({ rules = 60, before = 73, x = 63, radius = 1, reach = 0, width = 0, count = 1, alias = false }, bounded) {
  const w = await createBasin({ rules, seed: 17, scale: 1, gpu: false });
  const cols = config.GRID_COLS;
  try {
    if (alias) config.GRID_COLS = 2;
    const [hunter, prey] = w.population;
    w.population.length = 2;
    w.state.particles.length = 0;
    for (const b of w.population) {
      b.__newbornStabilityApplied = true;
      b.springs.length = 0;
    }
    const [a, b, c] = hunter.massPoints;
    hunter.massPoints = [a, b, c];
    for (const [p, px, py] of [[a, alias ? 3 : 60, 60], [b, 29, 30], [c, 77 + width, 31 + width]]) {
      p.nodeType = p === a ? N.PREDATOR : N.PHOTOSYNTHETIC;
      p.reefGripOnly = true;
      p.currentExertionLevel = 1;
      p.radius = 1;
      Object.assign(p.pos, { x: px, y: py });
      p.force.x = p.force.y = 0;
    }
    let calls = 0;
    hunter._computePredatorRadius = () => { calls++; return reach; };
    const q = prey.massPoints[0];
    q.radius = 1;
    q.reefGripOnly = true;
    Object.assign(q.pos, { x: before, y: 60 });
    prey.massPoints = [q];
    // The final entry still needs to be visited if the candidate buffer
    // fills. Earlier entries lie inside the body box, away from the hunter.
    for (let i = 1; i < count; i++) {
      const p = Object.create(q);
      p.pos = { x: 47, y: 53 };
      prey.massPoints.unshift(p);
    }
    const initial = prey.creatureEnergy;
    prey.updateSelf = () => {
      q.pos.x = x;
      q.radius = radius;
      prey.massPoints = [];
    };
    hunter.updateSelf = dt => hunter._finalizeUpdateAndCheckStability(dt);
    stepWorld(w.state, DT, {
      config, rng: w.checkpoint.rng, useContactBounds: bounded, allowReproduction: false,
      maintainCreatureFloor: false, maintainParticleFloor: false, applyEmitters: false,
      applySelectedPointPush: false,
    });
    assert.equal(calls, rules >= 61 ? 0 : 1);
    assert.equal(w.state.spatialGrid.contactBounds, null);
    return { taken: initial - prey.creatureEnergy, force: a.force.x };
  } finally {
    config.GRID_COLS = cols;
    w.dispose();
  }
}

async function compare(options) {
  const expected = await contact(options, false);
  const actual = await contact(options, true);
  assert.deepEqual(actual, expected);
  return actual;
}

test('body-level pruning keeps crossing, growing and nearly tangent endpoints in the original stencil', async () => {
  assert.ok((await compare({ x: 72, radius: 8 })).force < 0);
  assert.ok((await compare({ x: 63.3 - 2 ** -45 })).force < 0);
  assert.equal((await compare({ x: 63.3 + 2 ** -45 })).force, 0);
  assert.ok((await compare({ before: -1, x: -1, radius: 2, alias: true })).force > 0);
  // The third organ sees the old column, but the predator's own stencil did not.
  assert.deepEqual(await compare({ before: 100, x: 61, reach: 1.5 }), { taken: 0, force: 0 });
});

test('a long predator reach and crowded or sprawling bodies retain the full scan', async () => {
  assert.ok((await compare({ x: 69, reach: 10 })).taken > 0);
  assert.ok((await compare({ count: 129, x: 61 })).force < 0);
  assert.ok((await compare({ width: 140, x: 61 })).force < 0);
});

test('passive fangs feed at the collision surface with and without body pruning', async () => {
  for (const extra of [{}, { count: 129 }, { width: 140 }]) {
    const hit = await compare({ rules: 61, ...extra, x: 63.3 - 2 ** -45 });
    assert.ok(hit.taken > 0 && hit.force < 0);
    const miss = await compare({ rules: 61, ...extra, x: 63.3 + 2 ** -45, reach: 10 });
    assert.deepEqual(miss, { taken: 0, force: 0 });
  }
});

test('a moving or enlarged endpoint can reach a passive fang from two buckets away', async () => {
  for (const state of [{ before: 97, x: 63 }, { before: 97, x: 97, radius: 22 }]) {
    const hit = await compare({ ...state, rules: 61 });
    assert.ok(hit.taken > 0 && hit.force < 0);
  }
  const outside = await compare({ rules: 61, before: 97, x: 97, radius: 21 });
  assert.deepEqual(outside, { taken: 0, force: 0 });
});
