import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { replayFoodStock } from '../../scripts/replay-food-stock.mjs';

const first = { id: 33, cell: 2, key: 32606880067058, at: 1, until: 3 };
const second = { ...first, key: 473242677433420, at: 6, until: 14 };

async function fixture(t, rules = 117) {
  const dir = await mkdtemp(join(tmpdir(), 'stock-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const w = await createBasin({ seed: 1321, scale: 1, rules, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  const source = join(dir, 'before.ngz');
  const save = async () => writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return { w, source, save, b: w.living.get(first.id), p: w.state.particles.find(p => p.walkKey === first.key) };
}

test('an ordinary second encounter matches the unobserved world up to contact and through the final tick', async t => {
  const { w, source, save, b } = await fixture(t);
  await save();
  const initial = await digest(w);
  while (w.tick < second.at - 1) w.step();
  const before = await digest(w);
  while (w.tick < second.until) w.step();
  const expect = await digest(w);
  const { arms: { asBorn, local } } = await replayFoodStock({ source, ...second, expect });
  assert.equal(asBorn.end, expect);
  assert.equal(asBorn.gross.loose, b.energyGainedFromEating);
  assert.equal(asBorn.finalReserve, b.creatureEnergy);
  assert.deepEqual(asBorn.contact, local.contact);
  assert.deepEqual(asBorn.meals[0], local.meals[0]);
  for (const arm of [asBorn, local]) {
    assert.equal(arm.initial, initial);
    assert.equal(arm.before, before);
    assert.equal(arm.death, null);
    assert.equal(arm.observedAge, second.until);
    assert.deepEqual(arm.meals.map(m => m.key), [first.key, second.key]);
    assert.equal(arm.meals[1].gone, true);
    assert.equal(arm.meals[1].amount, arm.paid);
    assert.equal(arm.gross.loose, arm.meals[0].amount + arm.paid);
  }
  assert.equal(local.stock, 62 * asBorn.contact.nutrient);
  assert.ok(local.stock > asBorn.stock && local.paid > asBorn.paid);
  assert.notEqual(local.end, asBorn.end);
});

test('admissions on the encounter tick and death on the final tick count within the window', async t => {
  const { w, source, save, b } = await fixture(t);
  w.state.nutrientField.fill(1);
  b.creatureEnergy = b.currentMaxEnergy - 140;
  b.reproductionEnergyThreshold = b.currentMaxEnergy * 0.6;
  b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
  b.canReproduce = true;
  await save();
  const birth = await replayFoodStock({ source, ...first, until: 1 });
  for (const arm of Object.values(birth.arms)) {
    assert.deepEqual(arm.descendants, [{ id: 44, tick: 1, mother: first.id, donor: null, distance: 1 }]);
  }
  const depleted = await fixture(t);
  depleted.b.creatureEnergy = 10;
  depleted.p.planktonEnergy = 6.2;
  depleted.w.state.nutrientField.fill(0.1);
  depleted.w.state.particles.splice(0, depleted.w.state.particles.length, depleted.p);
  depleted.w.controls.food = 0;
  await depleted.save();
  const deaths = await replayFoodStock({ source: depleted.source, ...first });
  for (const arm of Object.values(deaths.arms)) {
    assert.equal(arm.death, 3);
    assert.equal(arm.observedAge, 3);
    assert.equal(arm.finalReserve, null);
    assert.equal(arm.gross.loose, arm.paid);
  }
});

test('wrong tick, animal, mouth, digest, ambiguous keys and incomplete meals cannot pass as a match', async t => {
  const { source, save, w, b, p } = await fixture(t);
  const check = (overrides, pattern) => assert.rejects(replayFoodStock({ source, ...first, ...overrides }), pattern);
  await save();
  await check({ at: 0 }, /after the save/);
  await check({ at: 2 }, /recipient or tick/);
  await check({ id: 1 }, /recipient or tick/);
  await check({ cell: 3 }, /mouth/);
  await check({ expect: '0'.repeat(64) }, /digest/);
  b.creatureEnergy = b.currentMaxEnergy;
  await save();
  await check({}, /finish the untouched grain/);
  p.foodFraction = 0.5;
  await save();
  await check({}, /intact plankton/);
  delete p.foodFraction;
  w.state.particles.find(q => q !== p).walkKey = p.walkKey;
  await save();
  await check({}, /unique grain/);
  const old = await fixture(t, 116);
  await old.save();
  await check({ source: old.source }, /predates/);
});
