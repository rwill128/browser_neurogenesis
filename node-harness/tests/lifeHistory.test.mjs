import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { reproductionWait, pollenRateScale } from '../../sim-server/public/full-sim/js/engine/germline.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import {
  experiencePanel,
  recordChild,
  inspectExperience,
  validExperience,
} from '../../sim-server/public/observatory/experience.mjs';
import { packView, unpackDisplay, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

async function digest(w) {
  const h = createHash('sha256');
  for await (const f of checkpointFrames(w)) h.update(f);
  return h.digest('hex');
}
const basin = async (t, rules) => {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
};
const advance = (w, n) => {
  while (w.tick < n) w.step();
};

test('maturation extends the shared wait and leaves the cost of building extra tissue unchanged', () => {
  for (const gene of [50, 164, 20000]) {
    const single = [{ mass: 0.54 }];
    const dozen = Array.from({ length: 12 }, () => ({ mass: 0.54 }));
    const mixed = dozen.concat({ mass: 0.01, policyOrigin: 'dev/petal' });
    assert.equal(reproductionWait(gene, single, 96), 4 * gene);
    for (const points of [single, dozen, mixed]) {
      const old = reproductionWait(gene, points, 95);
      const next = reproductionWait(gene, points, 96);
      assert.equal(next - old, 3 * gene);
      const rate = pollenRateScale({ reproductionCooldownGene: gene, effectiveReproductionCooldown: next });
      assert.ok(Math.abs(next * rate - old) < 1e-9);
    }
  }
});

test('fresh bodies start together with paired anatomy, energy fractions and independent inherited clocks', async (t) => {
  const old = await basin(t, 95),
    w = await basin(t, 96);
  assert.equal(DT, 1 / 60);
  assert.equal(old.population.length, w.population.length);
  assert.ok(old.population.some((b) => b.ticksSinceBirth > 0));
  for (const b of w.population) {
    const earlier = old.living.get(b.id);
    assert.equal(b.ticksSinceBirth, 0);
    assert.equal(b.absoluteAgeTicks, 0);
    assert.equal(b.currentMaxEnergy, earlier.currentMaxEnergy * 4);
    assert.equal(b.creatureEnergy, earlier.creatureEnergy * 4);
    assert.equal(b.reproductionCooldownGene, earlier.reproductionCooldownGene);
    assert.equal(
      b.effectiveReproductionCooldown,
      earlier.effectiveReproductionCooldown + 3 * b.reproductionCooldownGene,
    );
    assert.deepEqual(
      b.massPoints.map((p) => [p.nodeType, p.pos.x, p.pos.y]),
      earlier.massPoints.map((p) => [p.nodeType, p.pos.x, p.pos.y]),
    );
    assert.ok(b.massPoints.every((p) => p.maxAgeTicks >= 4640 && p.maxAgeTicks <= 6440));
    assert.equal(earlier.observation.experience, undefined);
    assert.deepEqual(b.observation.experience, { choices: 0, updates: 0, first: null });
  }
  for (const v of [old, w, old, w]) {
    v.step();
    assert.equal(config.ENERGY_PER_MASS_POINT_BONUS, v === old ? 25 : 100);
    assert.equal(config.NODE_MAX_AGE_TICKS_MIN, v === old ? 1160 : 4640);
  }
  const young = w.living.get(7);
  let prev = young.observation.experience.choices;
  let held = 0;
  while (w.tick < 100) {
    w.step();
    const fresh = !!young.brain.brainNode.neuronData.currentFrameActionDetails.length;
    assert.equal(young.observation.experience.choices - prev, +fresh);
    if (!fresh) held++;
    prev = young.observation.experience.choices;
  }
  assert.ok(held > 40);
  assert.equal(young.observation.experience.updates, 9);
  assert.equal(w.dispersal.stats.released, 0);
  assert.equal(w.births, 0);
});

test('first direct birth, seed parent and pollen donor freeze separate histories at admission across a cold save', async (t) => {
  const w = await basin(t, 96);
  advance(w, 711);
  assert.equal(w.births, 0);
  assert.equal(w.living.get(8).observation.experience.first, null);
  w.step();
  assert.deepEqual(w.living.get(8).observation.experience.first, {
    id: 11,
    route: 'direct',
    age: 712,
    choices: 712,
    updates: 71,
  });
  assert.equal(w.living.get(8).ticksSinceBirth, 0);
  assert.equal(w.living.get(11).absoluteAgeTicks, 0);
  assert.equal(w.living.get(11).observation.experience.choices, 0);
  advance(w, 971);
  assert.equal(w.dispersal.stats.pollinated, 1);
  assert.equal(w.living.get(7).observation.experience.first, null);
  assert.equal(w.living.get(9).observation.experience.first, null);
  const open = () => loadFrames(checkpointFrames(w), undefined, { gpu: false });
  const r = await open();
  t.after(() => r.dispose());
  assert.equal(await digest(r), await digest(w));
  for (const v of [w, r]) {
    advance(v, 1059);
    for (const [id, route, choices] of [
      [7, 'seed', 353],
      [9, 'pollen', 1059],
    ]) {
      const b = v.living.get(id),
        first = b.observation.experience.first;
      assert.deepEqual(first, { id: 14, route, age: 1059, choices, updates: 105 });
      assert.ok(validExperience(b, v.state.nextSoftBodyId));
      const frozen = inspectExperience(b);
      assert.notEqual(frozen.first, first);
      assert.ok(experiencePanel(frozen, v.living).includes('data-body="14"'));
    }
    const view = unpackDisplay(packView(v, 7).packet);
    assert.deepEqual(view.development.experience, inspectExperience(v.living.get(7)));
    const saved = view.development.experience;
    v.step();
    unpackView(packView(v, 14, view.buffers).packet, view);
    assert.equal(view.development.experience.first, null);
    assert.equal(saved.age, 1059);
    assert.equal(saved.first.age, 1059);
    assert.equal(v.living.get(7).observation.experience.first.age, 1059);
  }
  assert.equal(await digest(w), await digest(r));
  const born = await open();
  t.after(() => born.dispose());
  assert.equal(await digest(w), await digest(born));
  const life = w.living.get(7).observation.experience;
  for (const [o, key, bad] of [
    [life, 'choices', 1061],
    [life, 'updates', -1],
    [life.first, 'age', 1061],
    [life.first, 'id', 7],
    [life.first, 'route', 'unknown'],
    [life.first, 'route', 'pollen'],
    [life.first, 'route', 'direct'],
    [life.first, 'id', 9],
    [life.first, 'choices', 1000],
    [life.first, 'choices', 0],
    [life.first, 'updates', 0],
    [w.living.get(7).brain.brainNode.neuronData, 'learningUpdates', life.updates + 1],
    [life, 'first', null],
  ]) {
    const value = o[key];
    o[key] = bad;
    await assert.rejects(open(), /Invalid or incompatible/);
    o[key] = value;
  }
  const old = await basin(t, 95);
  assert.equal(unpackDisplay(packView(old, 7).packet).development.experience, undefined);
  assert.equal(experiencePanel(undefined, old.living), '');
  old.living.get(7).observation.experience = true;
  await assert.rejects(
    loadFrames(checkpointFrames(old), undefined, { gpu: false }),
    /Invalid or incompatible/,
  );
});

test('an interrupted controller clock belongs to the animal, including births while it has no brain', async (t) => {
  const w = await basin(t, 96);
  advance(w, 54);
  const b = w.living.get(7);
  const counter = b.observation.experience;
  assert.equal(counter.updates, 5);
  const before = { ...counter };
  const neuron = b.brain.brainNode;
  b.brain.brainNode = null;
  advance(w, 59);
  assert.deepEqual(counter, before);
  assert.equal(inspectExperience(b).age, 59);
  b.brain.brainNode = neuron;
  advance(w, 74);
  assert.ok(counter.choices > before.choices);
  assert.ok(counter.updates > before.updates);
  const silent = {
    id: 7,
    absoluteAgeTicks: 59,
    observation: { offspring: 0, experience: { choices: 0, updates: 0, first: null } },
  };
  recordChild(silent, 26, 'direct');
  const initial = { ...silent.observation.experience.first };
  recordChild(silent, 27, 'direct');
  assert.equal(silent.observation.offspring, 2);
  assert.deepEqual(silent.observation.experience.first, initial);
  assert.equal(initial.updates, 0);
  assert.equal(initial.choices, 0);
  assert.ok(validExperience(silent, 28));
});
