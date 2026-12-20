import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { RENEWAL_RULES } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = RENEWAL_RULES) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

const read = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function copy(t, w) {
  const back = await loadStream(saveStream(w), undefined, { gpu: false });
  t.after(() => back.dispose());
  assert.equal(await digest(back), await digest(w));
  return back;
}

async function invalidArchive(w) {
  for (const capture of [undefined, v => v.tick]) await assert.rejects(read(w, capture), /Invalid/);
}

function unpaid(b) {
  assert.equal(b.energyCostFromRenewal, undefined);
  for (const p of b.massPoints) {
    assert.equal(p.renewedTicks, undefined);
    assert.equal(p.renewalStep, undefined);
  }
}

test('renewal has an isolated founder stream and R142 resumes without the new fields', async t => {
  const old = await basin(t, 142), w = await basin(t);
  const draw = mulberry32(w.seed ^ 0x52454e57);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const { renewal, ...prior } = b.surfaceGenes;
    assert.equal(renewal, draw());
    assert.deepEqual(prior, old.living.get(b.id).surfaceGenes);
    assert.equal(b.exportBlueprint().surfaceGenes.renewal, renewal);
    unpaid(b);
  }
  const b = w.population[0], decode = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.throws(() => decode(142), /Invalid/);
  for (const owner of [b, b.blueprintPoints[0], b.massPoints[0], b.dispersalGenes]) {
    owner.renewal = 0;
    assert.throws(() => decode(), /Invalid/);
    delete owner.renewal;
  }
  for (const bad of [-.01, 1.01, NaN, Infinity, null, '1']) {
    b.surfaceGenes.renewal = bad;
    assert.throws(() => decode(), /Invalid/);
  }
  delete b.surfaceGenes.renewal;
  assert.throws(() => decode(RENEWAL_RULES), /Invalid/);
  old.step();
  const saved = await copy(t, old);
  old.step(); saved.step();
  assert.equal(await digest(saved), await digest(old));
  assert.ok(saved.population.every(p => !Object.hasOwn(p.surfaceGenes, 'renewal')));
});

test('renewal segregates and mutates independently without advancing other birth channels', async t => {
  const w = await basin(t), [a, b] = w.population, draws = organismDraws(w.seed);
  a.surfaceGenes.renewal = .25;
  b.surfaceGenes.renewal = .75;
  const rest = r => [r(), ...Object.keys(r).filter(k => k !== 'renewal').map(k => r[k]())];
  const pairs = new Set();
  for (const [channel, donor] of [[draws.reproduce, null], [draws.fertilize, b]]) {
    for (let tick = 1; tick <= 32; tick++) {
      const r = channel(7, tick), allele = donor && r.renewal() < .5 ? .75 : .25;
      const expected = allele + (r.renewal() - r.renewal()) * .09 * (w.controls.mutation / 100);
      assert.deepEqual(rest(r), rest(channel(7, tick)));
      if (donor) pairs.add(allele + '/' + (channel(7, tick).recycling() < .5));
      const child = {};
      w.dispersal.inherit(child, a, donor, channel(7, tick));
      assert.equal(child.surfaceGenes.renewal, expected);
    }
  }
  assert.equal(pairs.size, 4);
});

test('an actual direct newborn copies the recipe at zero mutation and starts without wear or a bill', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const b of w.population) b.massPoints[0].maxAgeTicks = 12;
  while (w.tick < 8) w.step();
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const children = w.population.filter(b => b.generation === 1 && b.pollenParentId == null);
  assert.ok(children.length);
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.ok(parent.energyCostFromRenewal > 0);
    assert.notEqual(child.surfaceGenes, parent.surfaceGenes);
    assert.equal(child.surfaceGenes.renewal, parent.surfaceGenes.renewal);
    unpaid(child);
  }
});

test('a paid cell resumes beyond its nominal lifetime and only the live mesh owns renewal history', async t => {
  const w = await basin(t), b = w.population[0], p = b.massPoints[0];
  Object.assign(b.surfaceGenes, { recycling: 1, renewal: 1 });
  // Compress one cell's lifetime. Its stock and charges come from the actual budget.
  p.maxAgeTicks = 10;
  while (w.tick < 10) w.step();
  assert.ok(b.massPoints.includes(p) && p.ageTicks === p.maxAgeTicks);
  assert.ok(p.renewedTicks > 0 && p.renewalStep > 0);
  assert.ok(p.senescenceScale < 1);
  assert.ok(b.energyCostFromRenewal > 0 && b.energyCostFromRenewal <= b.energyCostFromBaseNodes);
  const saved = await copy(t, w);
  const decode = () => decodeBody(encodeBody(b), w.state, RENEWAL_RULES);
  const { renewedTicks, renewalStep } = p;
  p.renewedTicks = p.renewalStep = undefined;
  assert.throws(decode, /Invalid/, 'an unserviced cell could not survive its nominal deadline');
  Object.assign(p, { renewedTicks, renewalStep });
  const scale = p.senescenceScale;
  p.senescenceScale = 1;
  assert.throws(decode, /Invalid/, 'restored strength must correspond to wear after payment');
  p.senescenceScale = scale;
  w.step(); saved.step();
  assert.equal(await digest(saved), await digest(w));
  // At full expression the closing balance is reachable, but attributing
  // it all to earlier ticks would overstate the strength of the last push.
  const last = p.renewalStep;
  assert.ok(last > 0);
  p.renewalStep = 0;
  assert.throws(decode, /Invalid/, 'impossible opening balance');
  p.renewalStep = last;
  for (const [owner, key, bad] of [
    [b, 'energyCostFromRenewal', b.energyCostFromBaseNodes + 1],
    [p, 'renewedTicks', p.ageTicks], [p, 'renewalStep', 1], [p, 'renewalStep', undefined],
    [b.surfaceGenes, 'renewal', 0], [b.surfaceGenes, 'recycling', 0],
    [b.blueprintPoints[0], 'renewedTicks', 1], [b.observation, 'energyCostFromRenewal', 1],
  ]) {
    const prior = owner[key];
    owner[key] = bad;
    assert.throws(decode, /Invalid/, key);
    if (prior === undefined) delete owner[key];
    else owner[key] = prior;
  }
  assert.doesNotThrow(decode);
  // The same class and numeric values are invalid on an unattached point.
  b.observation.extra = decode().massPoints[0];
  assert.throws(decode, /Invalid/);
  delete b.observation.extra;
  // A skipped step is valid if all credited work predates it.
  Object.defineProperty(w.state.spatialGrid, 'expressRenewal', { value: () => 0, configurable: true });
  try { w.step(); } finally { delete w.state.spatialGrid.expressRenewal; }
  assert.ok(b.massPoints.includes(p) && p.renewalStep === 0 && p.renewedTicks > 0);
  assert.doesNotThrow(decode);
});

test('a pollen allele survives cold donor, dormant seed and germination, never parental wear', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  w.living.get(7).massPoints[0].maxAgeTicks = 14;
  while (w.tick < 9) w.step();
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.surfaceGenes.renewal = Number(id === 7);
    Object.assign(b.dispersalGenes, { affinity: .3, allocation: Number(id === 7), mobilization: 1 });
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  assert.ok(w.living.get(7).energyCostFromRenewal > 0);
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  const drifting = await copy(t, w);
  const donor = m.donor, g = donor.genome.surfaceGenes;
  const unpack = rules => decodeGamete(encodeGamete(donor), rules);
  assert.equal(unpack().genome.surfaceGenes.renewal, 1);
  assert.throws(() => unpack(142), /Invalid/);
  donor.genome.energyCostFromRenewal = 1;
  assert.throws(() => unpack(), /Invalid/);
  delete donor.genome.energyCostFromRenewal;
  g.renewal = .5;
  await invalidArchive(w); // Correct range, wrong living donor.
  delete g.renewal;
  assert.throws(() => unpack(RENEWAL_RULES), /Invalid/);
  g.renewal = 1;
  w.step(); drifting.step();
  assert.equal(await digest(w), await digest(drifting));
  const cold = await copy(t, w), [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  assert.ok(dormantSeeds.has(seed) && dormantSeeds.has(cold.dispersal.motes[0]));
  const child = seed.embryo;
  assert.equal(child.surfaceGenes.renewal, 1);
  unpaid(child);
  seed.renewal = 0;
  await invalidArchive(w);
  delete seed.renewal;
  child.surfaceGenes.renewal = undefined;
  await invalidArchive(w);
  child.surfaceGenes.renewal = 1;
  child.massPoints[0].renewalStep = 0;
  await invalidArchive(w);
  child.massPoints[0].renewalStep = undefined;
  for (const world of [w, cold]) {
    Object.assign(world.dispersal.motes[0], { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    world.state.lightField.fill(1);
    world.state.nutrientField.fill(1);
    world.step();
    const born = world.population.at(-1);
    assert.deepEqual([born.parentBodyId, born.pollenParentId, born.surfaceGenes.renewal], [3, 7, 1]);
    unpaid(born);
    world.step();
  }
  assert.equal(await digest(cold), await digest(w));
});
