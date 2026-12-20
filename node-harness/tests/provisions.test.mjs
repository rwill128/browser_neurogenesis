import test from 'node:test';
import assert from 'node:assert/strict';
import { followProvisions } from '../../scripts/replay-provisions.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { CAPACITY, emptyProvisions, needed, packMeal, spendProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { recycle } from '../../sim-server/public/observatory/recycling.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b);

test('no payment for failed placement, cooldown, darkness or a short liquid reserve', async t => {
  const w = await createBasin({ rules: 107, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0];
  b.canReproduce = true;
  b.numOffspring = 1;
  b.surfaceGenes.packing = 1;
  b.creatureEnergy = b.currentMaxEnergy;
  packMeal(b, 'particles', 100);
  const p = b.provisions, before = { ...p }, energy = b.creatureEnergy;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(.25);
  const center = b.getAveragePosition();
  const n = w.state.nutrientField.slice();
  const light = config.REPRO_RESOURCE_MIN_LIGHT;
  try {
    config.REPRO_RESOURCE_MIN_LIGHT = .2;
    assert.equal(b._reproductionResourceScale(center, { nutrient: .25, light: 0 }), 0);
    assert.ok(b._reproductionResourceScale(center, { nutrient: .25, light: 1 }) > 0);
  } finally { config.REPRO_RESOURCE_MIN_LIGHT = light; }
  let attempts = 0, reservations = 0;
  const run = allow => {
    const birthSpace = { canPlace() { attempts++; return allow; }, reserve() { reservations++; } };
    const random = mulberry32(138);
    let first = true;
    return withRandomSource(() => first ? (first = false, 0) : random(), () => b.reproduce({ birthSpace }));
  };
  b.creatureEnergy = 1;
  assert.deepEqual(run(true), []);
  assert.equal(attempts, 0);
  b.creatureEnergy = energy;
  assert.deepEqual(run(false), []);
  assert.ok(attempts > 0 && b.failedReproductionCooldown > 0);
  const count = attempts;
  assert.deepEqual(run(true), []);
  assert.equal(attempts, count);
  assert.equal(reservations, 0);
  assert.equal(b.creatureEnergy, energy);
  assert.deepEqual(p, before);
  assert.deepEqual(w.state.nutrientField, n);
  b.failedReproductionCooldown = 0;
  const [child] = run(true);
  assert.equal(reservations, 1);
  near(p.spent, needed(.25, .58));
  near(p.spent, child.provisions.fromParent);
  near(w.state.nutrientField.reduce((a, v, i) => a + n[i] - v, 0) + p.spent / 62, .28);
});

test('zero allocation, saturation, exact payment and terminal recycling conserve the unsunk share', () => {
  const b = { creatureEnergy: 100, surfaceGenes: { packing: 0 }, provisions: emptyProvisions(),
    massPoints: [{ pos: { x: 1, y: 2 }, prevPos: { x: 1, y: 2 } }] };
  packMeal(b, 'prey', 50);
  assert.deepEqual(b.provisions, emptyProvisions());
  b.surfaceGenes.packing = 1;
  packMeal(b, 'seeds', 40);
  packMeal(b, 'prey', 40);
  packMeal(b, 'particles', 20);
  const p = b.provisions;
  near(p.held, CAPACITY);
  near(p.seeds, 10);
  near(p.prey, CAPACITY - 10);
  assert.equal(p.particles, 0);
  near(b.creatureEnergy + b.autonomousInvestment, 100);
  assert.throws(() => spendProvisions(b, {}, CAPACITY + .01), /Insufficient/);
  const child = {};
  spendProvisions(b, child, needed(.29, .58));
  near(child.provisions.fromParent, CAPACITY / 2);
  assert.equal(child.provisions.held, 0);
  const state = { particles: [] };
  for (let i = 0; i < 2; i++) recycle(b, state, { ENERGY_PER_PARTICLE: 62, PARTICLE_POPULATION_CEILING: 4 },
    mulberry32(31), .01);
  assert.equal(state.particles.length, 1);
  near(state.particles[0].detritusEnergy + p.spent, 100);
  assert.equal(p.held + b.creatureEnergy, 0);
});

test('withholding access leaves accumulated food and the normal gate intact after the replay', async t => {
  for (const withhold of [false, true]) {
    const w = await createBasin({ rules: 107, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
    t.after(() => w.dispose());
    w.state.lightField.fill(1);
    w.state.nutrientField.fill(.25);
    const p = w.population[0];
    p.surfaceGenes.packing = 1;
    p.creatureEnergy = p.currentMaxEnergy;
    p.energyGainedFromEating = 100;
    packMeal(p, 'particles', 100);
    p.ticksSinceBirth = p.effectiveReproductionCooldown + 1;
    p.canReproduce = true;
    p.numOffspring = 1;
    const report = await followProvisions(w, { id: p.id, ticks: 1, withhold });
    assert.equal(Object.hasOwn(p, '_reproductionResourceScale'), false);
    assert.equal(report.children.length, withhold ? 0 : 1);
    assert.equal(report.firstDenial, withhold ? 1 : null);
    near(report.last.held + (report.children[0]?.receipt ?? 0), CAPACITY);
    if (withhold) assert.ok(p._reproductionResourceScale(p.getAveragePosition()) > 0);
  }
});

test('an alternate packing gene starts at birth with the same budget and reaches offspring through ordinary inheritance', async t => {
  const w = await createBasin({ rules:119, seed:11, scale:1, habitat:'archipelago', gpu:false });
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  const b = w.population[0];
  b.surfaceGenes.packing = .125;
  b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
  b.canReproduce = true;
  b.numOffspring = 1;
  b.creatureEnergy = b.currentMaxEnergy;
  const stock = b.creatureEnergy;
  const before = b.surfaceGenes.recycling;
  await assert.rejects(followProvisions(w,{ id:b.id,ticks:1,packingDelta:1 }),/allele/);
  await assert.rejects(followProvisions(w,{ id:b.id,ticks:1,packingDelta:.125,withhold:true }),/intervention/);
  const r = await followProvisions(w,{ id:b.id,ticks:1,packingDelta:.125 });
  assert.equal(r.opening.energy,stock);
  assert.equal(r.opening.held,0);
  assert.equal(r.original,.125);
  assert.equal(r.packing,.25);
  assert.equal(r.children.length,1);
  const c = r.children[0];
  assert.equal(c.packing,.25);
  assert.equal(w.living.get(c.id).surfaceGenes.recycling,before);
  await assert.rejects(followProvisions(w,{ id:b.id,ticks:1,packingDelta:.1 }),/birth save/);
});
