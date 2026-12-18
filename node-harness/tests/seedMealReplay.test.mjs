import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { dormantSeeds, seedState } from '../../sim-server/public/observatory/seed-state.mjs';

import { journeyPanel } from '../../sim-server/public/observatory/journeyView.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';

function advance(w, tick) {
  while (w.tick < tick) w.step();
}

async function digest(w) {
  const hash = createHash('sha256');
  for await (const bytes of checkpointFrames(w)) hash.update(bytes);
  return hash.digest('hex');
}

const restore = (w) => loadFrames(checkpointFrames(w), undefined, { gpu: false });
const target = (w) => w.dispersal.motes.find((m) => m.kind === 'seed' && m.journey?.[3] === 641);

test('R84 saves a partially eaten embryo mid-meal and admits it with the exact surviving reserve', async (t) => {
  // Unedited CPU history. #8 provisioned this seed after receiving #65's
  // pollen. #91 feeds repeatedly while it is afloat, then loses contact.
  const w = await createBasin({ seed: 19, scale: 1, habitat: 'basin', rules: 84, gpu: false });
  t.after(() => w.dispose());
  advance(w, 820);
  const m = target(w);
  assert.ok(dormantSeeds.has(m));
  const cold = seedState(m),
    initial = cold.creatureEnergy,
    launch = m.journey.slice();
  assert.deepEqual([cold.parentBodyId, cold.pollenParentId], [8, 65]);
  assert.equal(m.coat, w.living.get(8).dispersalGenes.coat);
  assert.notEqual(m.coat, cold.dispersalGenes.coat);
  assert.equal(m.bitten, undefined);
  assert.equal(w.dispersal.stats.seedIntake, 0);
  w.step();
  const partial = cold.creatureEnergy;
  assert.ok(partial > 0 && partial < initial);
  const saved = await digest(w);
  const resumed = await restore(w);
  t.after(() => resumed.dispose());
  assert.equal(await digest(resumed), saved);

  const atAdmission = [];
  for (const world of [w, resumed]) {
    const seed = target(world),
      stats = world.dispersal.stats;
    const eater = world.living.get(91),
      mouth = eater.massPoints[5];
    assert.ok(dormantSeeds.has(seed));
    assert.equal(seedState(seed).creatureEnergy, partial);
    assert.deepEqual(seed.bitten, { tick: 821, eater: 91, provision: initial });
    assert.equal(seed.landed, false);
    assert.equal(seed.coat, m.coat);
    assert.equal(seed.leaving, null);
    assert.ok(mouth.feedingContact && mouth.fedLastTick);
    assert.equal(eater.observation.lastCoat, seed.coat);
    assert.equal(eater.observation.seedIntake, stats.seedIntake);
    assert.ok(Math.abs(initial - partial - stats.seedIntake) < 1e-10);

    advance(world, 838);
    assert.equal(target(world), seed);
    assert.ok(dormantSeeds.has(seed));
    const reserve = seedState(seed).creatureEnergy;
    assert.ok(reserve > 0 && reserve < partial);
    assert.equal(mouth.feedingContact, false);
    assert.equal(stats.matchedContacts, 17);
    assert.equal(stats.bittenSeeds, 1);
    assert.equal(stats.eatenSeeds, 0);
    assert.equal(stats.sproutedAfterBite, 0);
    assert.equal(eater.observation.seedIntake, stats.seedIntake);
    assert.ok(Math.abs(initial - reserve - stats.seedIntake) < 1e-10);

    advance(world, 906);
    assert.ok(dormantSeeds.has(seed));
    assert.equal(seedState(seed).creatureEnergy, reserve);
    assert.deepEqual(seed.journey, launch);
    const before = stats.germinated;
    world.step();
    assert.equal(target(world), undefined);
    assert.equal(dormantSeeds.has(seed), false);
    const child = world.living.get(151);
    assert.equal(seed.embryo, child);
    assert.equal(child.creatureEnergy, reserve);
    assert.equal(child.absoluteAgeTicks, 0);
    assert.equal(child.dispersalGenes.coat, cold.dispersalGenes.coat);
    assert.deepEqual(
      child.seedParents.map((p) => p.id),
      [8, 65],
    );
    assert.deepEqual(child.observation.descent.parents, [8, 65]);
    assert.deepEqual(child.observation.seedBite, { ...seed.bitten, remaining: reserve });
    const view = unpackDisplay(packView(world, 151).packet);
    const panel = journeyPanel(view, view.living.get(151));
    assert.match(panel, /First bite by #91/);
    assert.match(panel, /While afloat/);
    assert.match(panel, /sprouted with 9.19/);
    const journey = child.observation.journey;
    assert.deepEqual(journey.slice(0, 8), launch);
    assert.deepEqual([journey[8], journey[11], journey[12]], [907, 1, 907]);
    assert.equal(stats.germinated, before + 1);
    assert.equal(stats.sproutedAfterBite, 1);
    assert.equal(stats.eatenSeeds, 0);
    assert.equal(
      stats.bittenSeeds - stats.sproutedAfterBite,
      world.dispersal.motes.filter((m) => m.kind === 'seed' && m.bitten).length,
    );
    atAdmission.push(await digest(world));
    advance(world, 925);
  }
  assert.equal(atAdmission[1], atAdmission[0]);
  assert.equal(await digest(resumed), await digest(w));
  const grown = await restore(w);
  t.after(() => grown.dispose());
  assert.deepEqual(grown.living.get(151).observation.seedBite, w.living.get(151).observation.seedBite);
  assert.equal(await digest(grown), await digest(w));
});

test('R84 rejects out-of-bounds carriers and contradictory meal records on restore', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'basin', rules: 84, gpu: false });
  t.after(() => w.dispose());
  advance(w, 169);
  const { motes, stats } = w.dispersal;
  const seed = motes.find((m) => m.kind === 'seed'),
    pollen = motes.find((m) => m.kind === 'pollen');
  assert.ok(seed && pollen && dormantSeeds.has(seed));
  const before = await digest(w);
  async function invalid(obj, key, value) {
    const original = Object.getOwnPropertyDescriptor(obj, key);
    try {
      obj[key] = value;
      await assert.rejects(async () => (await restore(w)).dispose(), /Invalid or incompatible/, key);
    } finally {
      if (original) Object.defineProperty(obj, key, original);
      else delete obj[key];
    }
  }
  await invalid(seed, 'x', -0.25);
  await invalid(seed, 'y', w.height);
  await invalid(pollen, 'x', w.width);
  await invalid(pollen, 'y', null);
  await invalid(seed, 'vx', null);
  await invalid(seed, 'coat', 1.1);
  await invalid(seed, 'leaving', seedState(seed).pollenParentId);
  await invalid(seed, 'consumed', true);
  await invalid(seed, 'bitten', true); // No counted bites in this world.
  await invalid(seedState(seed), 'creatureEnergy', 0);
  await invalid(stats, 'seedIntake', -1);
  await invalid(stats, 'matchedContacts', stats.seedContacts + 1);
  await invalid(stats, 'eatenAfloat', stats.eatenSeeds + 1);
  await invalid(stats, 'sproutedAfterBite', stats.bittenSeeds + 1);
  assert.equal(await digest(w), before);
  assert.ok(dormantSeeds.has(seed));
});

test('an animal with fangs and no mouth can eat a compatible seed and resume the same bite', async (t) => {
  const { markedDiet, matchCoat, feedingTotals, dietPanel } =
    await import('../../sim-server/public/observatory/seedDietView.mjs');
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'basin', rules: 93, gpu: false });
  t.after(() => w.dispose());
  advance(w, 876);
  assert.equal(w.dispersal.stats.fangSeedIntake, 0);
  w.step();
  const b = w.living.get(81), stats = w.dispersal.stats;
  const m = w.dispersal.motes.find((m) => m.bitten?.eater === b.id);
  assert.ok(m && dormantSeeds.has(m));
  assert.ok(b.massPoints.some((p) => p.nodeType === 0 && p.feedingContact && p.fedLastTick));
  assert.ok(stats.fangSeedIntake > 0 && stats.fangSeedIntake <= stats.seedIntake);
  assert.ok(Math.abs(m.bitten.provision - seedState(m).creatureEnergy - stats.fangSeedIntake) < 1e-10);
  const v = unpackDisplay(packView(w, b.id).packet);
  const diet = markedDiet(v, 'coats');
  assert.equal(diet.mouths, 0);
  assert.equal(diet.fangs, 2);
  assert.equal(diet.fangIntake, stats.fangSeedIntake);
  assert.ok(matchCoat(diet, m));
  assert.match(dietPanel(diet, 'coats'), /2 fangs/);
  assert.match(feedingTotals(v.dispersal.stats), /Energy through fangs/);
  const resumed = await restore(w);
  t.after(() => resumed.dispose());
  assert.equal(await digest(resumed), await digest(w));
  advance(w, 904);
  advance(resumed, 904);
  assert.equal(await digest(resumed), await digest(w));
});
