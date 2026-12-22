import test from 'node:test';
import assert from 'node:assert/strict';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import {
  digestibility,
  halfWidth,
  seedDiet,
  inheritDiet,
  validDiet,
} from '../../sim-server/public/observatory/seedDiet.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import {
  dietPanel,
  markedDiet,
  matchCoat,
  feedingTotals,
} from '../../sim-server/public/observatory/seedDietView.mjs';
import { packView, unpackDisplay, activityBytes } from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const maternal = { coat: 0.01, digestion: 0.99, breadth: 0 };
const paternal = { coat: 0.72, digestion: 0.35, breadth: 1 };

test('two mouths on one dormant seed keep a common identity through its final bite',()=>{
  const m={kind:'seed',x:13,y:10,landed:true,coat:.35,embryo:{creatureEnergy:40}},motes=[m];
  const rows=[],stats={},meals=seedMeals(motes,stats,{GRID_COLS:1,GRID_ROWS:1,GRID_CELL_SIZE:24,ENERGY_PER_PARTICLE:30});
  const grid={observeSeedBite(b,p,seed,child,tick,gain,match,activity){
    assert.equal(seed,m);assert.equal(child,m.embryo);
    assert.equal(p,b.mouth);
    rows.push([b.id,tick,gain,match,activity,child.creatureEnergy]);
  }};
  function feed(id,room,genes=paternal){
    const mouth={pos:{x:10,y:10},radius:1};
    const body={id,mouth,spatialGrid:grid,creatureEnergy:1,currentMaxEnergy:1+room,
      energyGainedFromEating:0,observation:{},dispersalGenes:genes,
      _getDyeEcologyStateAtBodyCenter(){},_resolveDyeEffectScale(){return 1}};
    meals.touch(body,mouth,10,10);
  }
  meals.reset(1/60,1,71);meals.index(0,m,m.x,m.y);
  feed(3,99,maternal);feed(4,0);feed(5,3);
  assert.equal(rows.length,1);
  assert.equal(rows[0][2],3);
  meals.finish();assert.equal(motes.length,1);
  meals.reset(1,1,72);meals.index(0,m,m.x,m.y);
  feed(6,99);feed(7,99);meals.finish();
  const match=digestibility(paternal,m.coat);
  assert.deepEqual(rows,[[5,71,3,match,1,37],[6,72,37,match,1,0]]);
  assert.equal(motes.length,0);
  assert.equal(stats.seedIntake,40);
});

test('the chemistry wraps, excludes resistant coats and conserves total digestive activity', () => {
  const broad = { ...maternal, breadth: 1 };
  assert.ok(Math.abs(digestibility(maternal, 0.01) - 0.75) < 1e-12);
  assert.equal(digestibility(maternal, 0), digestibility(maternal, 1));
  assert.equal(digestibility(maternal, 0.07), 0);
  assert.ok(digestibility(broad, 0.07) > 0);
  assert.ok(digestibility(broad, 0.99) < digestibility(maternal, 0.99));
  for (const breadth of [0, 0.1, 0.25, 0.5, 0.95, 1]) {
    const g = { ...maternal, breadth };
    assert.ok(halfWidth(breadth) <= 0.24 + Number.EPSILON);
    assert.equal(digestibility(g, 0.49), 0);
    let integral = 0,
      count = 0;
    for (let i = 0; i < 10000; i++) {
      const value = digestibility(g, (i + 0.5) / 10000);
      integral += value / 10000;
      if (value > 0) count++;
    }
    assert.equal(count, Math.round(20000 * halfWidth(breadth)));
    assert.ok(Math.abs(integral - (4 * 0.04) / 3) < 1e-7);
  }
});

test('three independent diet alleles segregate without moving the travel, growth or body streams', () => {
  const draws = organismDraws(326);
  const parent = { ...maternal };
  seedDiet(parent, () => assert.fail('initialized founder was redrawn'));
  const exact = {};
  inheritDiet(exact, parent, parent, 0, () => assert.fail('unexpected draw'));
  assert.deepEqual(exact, parent);
  for (let mask = 0; mask < 8; mask++) {
    let bit = 0;
    const child = {};
    inheritDiet(child, parent, paternal, 0, () => (mask & (1 << bit++) ? 0.25 : 0.75));
    ['coat', 'digestion', 'breadth'].forEach((key, i) =>
      assert.equal(child[key], (mask & (1 << i) ? paternal : maternal)[key]),
    );
  }
  const mutate = (draw) => {
    const g = {};
    inheritDiet(g, parent, parent, 1, draw.seedDiet);
    assert.ok(validDiet(g));
    return g;
  };
  const live = draws.reproduce(7, 45),
    control = organismDraws(326).reproduce(7, 45);
  const first = mutate(live);
  assert.notEqual(first.digestion, parent.digestion);
  assert.notDeepEqual(first, mutate(live));
  for (const next of [(d) => d(), (d) => d.seedTravel(), (d) => d.growthStroke()])
    assert.equal(next(live), next(control));
  assert.deepEqual(first, mutate(draws.reproduce(7, 45)));
  assert.notDeepEqual(first, mutate(draws.fertilize(7, 45)));
  assert.notDeepEqual(first, mutate(draws.reproduce(7 + 2 ** 32, 45)));
  assert.deepEqual(parent, maternal);
  for (const value of [null, 1.2, NaN, -0.01, '0.1'])
    assert.equal(validDiet({ ...parent, coat: value }), false);
});

test('an incompatible resting seed gives tactile feedback and can wait indefinitely until a matching mouth arrives', () => {
  const m = { kind: 'seed', x: 13, y: 10, landed: true, coat: 0.35, embryo: { creatureEnergy: 40 } };
  const stats = {},
    motes = [m];
  const meals = seedMeals(motes, stats, {
    GRID_COLS: 1,
    GRID_ROWS: 1,
    GRID_CELL_SIZE: 24,
    ENERGY_PER_PARTICLE: 62,
  });
  const p = { pos: { x: 10, y: 10 }, radius: 1, fedLastTick: false };
  const b = {
    id: 0,
    creatureEnergy: 1,
    currentMaxEnergy: 101,
    energyGainedFromEating: 0,
    observation: {},
    dispersalGenes: maternal,
    _getDyeEcologyStateAtBodyCenter() {},
    _resolveDyeEffectScale() {
      return 0.5;
    },
  };
  for (let tick = 1; tick <= 10000; tick++) {
    meals.reset(1 / 60, 1, tick);
    meals.index(0, m, m.x, m.y);
    meals.touch(b, p, 10, 10);
    meals.finish();
  }
  assert.equal(p.feedingContact, true);
  assert.equal(p.fedLastTick, false);
  assert.equal(b.observation.resistantCoat, m.coat);
  assert.equal(b.observation.lastCoat, undefined);
  assert.equal(stats.seedContacts, 10000);
  assert.equal(stats.matchedContacts, 0);
  assert.equal(stats.seedIntake, 0);
  assert.equal(m.embryo.creatureEnergy, 40);
  b.dispersalGenes = paternal;
  b.currentMaxEnergy = 1;
  meals.touch(b, p, 10, 10);
  assert.equal(stats.matchedContacts, 1);
  assert.equal(m.bitten, undefined);
  b.currentMaxEnergy = 101;
  meals.touch(b, p, 10, 10);
  assert.equal(stats.bittenSeeds, 1);
  assert.equal(p.fedLastTick, true);
  assert.equal(b.observation.lastCoat, m.coat);
  assert.ok(Math.abs(stats.seedIntake - 31 / 6) < 1e-10);
  assert.equal(m.embryo.creatureEnergy + b.creatureEnergy, 41);
  assert.match(feedingTotals(stats), /Still dormant after a bite/);
});

test('the selected diet, coat overlay and both lifetime filters survive transfer and clear on reuse', async (t) => {
  const w = await createBasin({ seed: 1321, rules: 84, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const b = w.population.find((b) => b.massPoints.some((p) => p.nodeType === 1));
  const o = b.observation;
  Object.assign(b.dispersalGenes, maternal);
  const packet = (prev) => {
    const { packet, transfer } = packView(w, b.id, prev?.buffers);
    return unpackDisplay(structuredClone(packet, { transfer }), prev);
  };
  const view = packet();
  assert.equal(view.hasSeedDiet, true);
  const n = w.population.length;
  assert.equal(activityBytes(n, 84) - activityBytes(n, 83), 2 * Math.ceil(n / 8));
  const diet = markedDiet(view, 'coats');
  assert.ok(diet.mouths > 0);
  assert.equal(markedDiet(view, null), undefined);
  assert.equal(matchCoat(diet, { kind: 'pollen', coat: 0.99 }), false);
  assert.equal(matchCoat(diet, { kind: 'seed', coat: 0.01 }), true);
  assert.equal(matchCoat(diet, { kind: 'seed', coat: 0.7 }), false);
  assert.equal(matchCoat(diet, { kind: 'seed' }), false);
  assert.match(dietPanel(diet, 'coats'), /Hide matching coats/);
  assert.equal(dietPanel(undefined), '');
  assert.equal(feedingTotals({}), '');
  o.seedIntake = 0.25;
  o.lastCoat = 0.015;
  o.seedBite = { tick: 22, eater: 56, provision: 100, remaining: 42 };
  const paid = packet(view);
  for (const k of ['seedMeal', 'survivedSeed']) assert.equal(observeLife(paid, k).count, 1);
  assert.deepEqual(paid.living.get(b.id).observation.seedBite, o.seedBite);
  assert.equal(paid.development.diet.intake, 0.25);
  delete o.seedIntake;
  delete o.lastCoat;
  delete o.seedBite;
  const clean = packet(paid);
  for (const k of ['seedMeal', 'survivedSeed']) assert.equal(observeLife(clean, k).count, 0);
  assert.equal(clean.living.get(b.id).observation.seedBite, undefined);
  assert.equal(clean.development.diet.intake, 0);
});
