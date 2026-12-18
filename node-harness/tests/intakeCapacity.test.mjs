import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { NodeType as N, MovementType as M } from '../../js/classes/constants.js';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  saveStream,
  loadStream,
  checkpointFrames,
  loadFrames,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { createHash } from 'node:crypto';

async function chamber(t, kind, rules = 66) {
  const w = await createBasin({ seed: 7319, rules, gpu: false });
  t.after(() => w.dispose());
  const [b, prey] = w.population;
  const [p] = b.massPoints;
  b.massPoints = [p];
  b.brain.brainNode = null;
  b.springs = [];
  b.setNutrientField(null);
  Object.assign(p, {
    nodeType: kind,
    neuronData: null,
    radius: 2,
    movementType: M.FIXED,
    currentExertionLevel: 0,
  });
  Object.assign(p.pos, { x: 23, y: 10 });
  b.calculateCurrentMaxEnergy();
  b.creatureEnergy = b.currentMaxEnergy;
  prey.creatureEnergy = 10;
  const grid = Array.from({ length: config.GRID_ROWS * config.GRID_COLS }, () => []);
  b.setSpatialGrid(grid);
  const bucket = grid[1];
  const q = { pos: { x: 25, y: 10 }, radius: 1 };
  const food = { ...q, size: 1, life: 0.9, isEaten: false, detritusEnergy: 4, walkKey: 73, walkAge: 51 };
  if (kind === N.EATER) bucket.push({ type: 'particle', particleRef: food });
  else for (let i = 0; i < 2; i++) bucket.push({ type: 'softbody_point', pointRef: q, bodyRef: prey });
  return { b, p, food, prey, bucket, step: () => b._finalizeUpdateAndCheckStability(DT) };
}

test('contact survives satiety with no command, debit, reward or feeding flash', async (t) => {
  for (const kind of [N.EATER, N.PREDATOR]) {
    const { b, p, food, prey, bucket, step } = await chamber(t, kind);
    const old = structuredClone(food);
    step();
    assert.equal(p.fedLastTick, false);
    assert.equal(sampleOrganSenses(b, p)[6], 1);
    assert.equal(prey.creatureEnergy, 10);
    assert.deepEqual(food, old);
    assert.equal(b.energyGainedFromEating + b.energyGainedFromPredation, 0);
    b.creatureEnergy -= 1;
    step();
    assert.equal(b.creatureEnergy, 25);
    assert.equal(p.fedLastTick, true);
    assert.equal(b.energyGainedFromEating + b.energyGainedFromPredation, 1);
    if (kind === N.PREDATOR) assert.equal(prey.creatureEnergy, 9);
    else {
      assert.equal(food.foodFraction, 0.75);
      assert.equal(food.radius, Math.sqrt(0.75));
      assert.equal(food.size, food.radius);
      assert.equal(food.detritusEnergy, 3);
      for (const k of ['walkKey', 'walkAge', 'life', 'isEaten']) assert.equal(food[k], old[k]);
      b.creatureEnergy -= 10;
      step();
      assert.equal(b.creatureEnergy, 18);
      assert.equal(food.isEaten, true);
      assert.equal(food.life, 0);
    }
    bucket.length = 0;
    step();
    assert.equal(sampleOrganSenses(b, p)[6], 0);
    assert.equal(p.fedLastTick, false);
  }
});

test('capacity follows local yield, a second consumer can only take the remaining material once', () => {
  const p = { size: 2, radius: 2, life: 1 };
  assert.equal(takeFood(p, 40, 30, 40), 10);
  assert.equal(p.foodFraction, 0.75);
  assert.equal(takeFood(p, 20, 0, 100), 15);
  assert.equal(takeFood(p, 60, 0, 100), 0);
  const crumb = { size: 1, radius: 1, life: 1, detritusEnergy: 1e-22 };
  assert.equal(takeFood(crumb, 62, 24, 25), 0);
  assert.equal(crumb.life, 1);
  assert.equal(takeFood(crumb, 62, 0, 25), 1e-22);
});

test('earlier passive rules retain full debit and gross counters even at capacity', async (t) => {
  const mouth = await chamber(t, N.EATER, 65);
  mouth.step();
  assert.equal(mouth.food.isEaten, true);
  assert.equal(mouth.b.energyGainedFromEating, 4);
  assert.equal(mouth.p.feedingContact, undefined);
  const fang = await chamber(t, N.PREDATOR, 65);
  fang.step();
  assert.ok(fang.prey.creatureEnergy < 10);
  assert.equal(fang.b.creatureEnergy, 25);
  assert.equal(fang.p.feedingContact, undefined);
});

test('a partial food particle and an unpaid contact survive exact continuation and invalid state is rejected', async (t) => {
  const w = await createBasin({ seed: 7319, gpu: false, rules: 66 });
  t.after(() => w.dispose());
  await w.step();
  const p = w.population.flatMap((b) => b.massPoints).find((p) => p.nodeType <= 1);
  p.fedLastTick = false;
  p.feedingContact = true;
  const food = w.state.particles.find((p) => !p.isEaten && p.foodFraction === undefined);
  assert.equal(takeFood(food, 40, 5, 25), 20);
  const blob = await new Response(saveStream(w)).blob();
  const restored = await loadStream(blob.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  const hash = async (b) =>
    createHash('sha256')
      .update(new Uint8Array(await new Response(checkpointFrames(b)).arrayBuffer()))
      .digest('hex');
  assert.equal(await hash(w), await hash(restored));
  for (let i = 0; i < 4; i++) {
    await w.step();
    await restored.step();
  }
  assert.equal(await hash(w), await hash(restored));
  const restore = () => loadFrames(new Response(checkpointFrames(w)).body, undefined, { gpu: false });
  const q = w.state.particles[0];
  const prev = q.foodFraction;
  q.foodFraction = 1.5;
  await assert.rejects(restore());
  q.foodFraction = prev;
  p.feedingContact = false;
  p.fedLastTick = true;
  await assert.rejects(restore());
});
