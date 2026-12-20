import test from 'node:test';
import assert from 'node:assert/strict';
import { auditDepth, depthCensus, fangContacts, offshoreVisits, residence } from '../../scripts/audit-depth.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

function animal(id, x, tick) {
  return { id, observation: { tick, path: { x, y: 5, length: 0 } }, creatureEnergy: 100,
    energyGainedFromEating: 0, energyGainedFromPredation: 0, energyGainedFromPhotosynthesis: 0 };
}

function scene() {
  const b = animal(0, 5, 0);
  const n = config.REPRO_RESOURCE_MIN_NUTRIENT;
  return {
    tick: 0, births: 0, deaths: 0, population: [b], living: new Map([[0, b]]), controls: { light: 50 },
    fluid: { size: 2, scaleX: 10, scaleY: 20, IX: (x, y) => x + 2 * y,
      reefs: { light: { transmission: x => x < 10 ? .25 : 1 } } },
    state: { depthField: [.45, .82, .46, 1], lightField: [.4, .16, 1, 0],
      nutrientField: [n, n, n - .01, n - .01], particles: [
        { life: 1, pos: { x: 5, y: 25 } }, { life: 1, pos: { x: 15, y: 5 }, detritusEnergy: 7 },
        { life: 1, pos: { x: 5, y: 5 }, isEaten: true }, { life: 0, pos: { x: 15, y: 25 } },
      ] },
    dispersal: { motes: [{ kind: 'seed', x: 15, y: 25 }, { kind: 'pollen', x: 15, y: 5 },
      { kind: 'seed', consumed: true, x: 15, y: 5 }] },
  };
}

test('depth, local shade, birth resources and viable food stocks are distinct', () => {
  const { rows: { shelf, slope, offshore } } = depthCensus(scene());
  assert.deepEqual([shelf.cells, slope.cells, offshore.cells], [1, 1, 2]);
  assert.deepEqual([shelf.meanLight, shelf.birthResources, shelf.seedResources], [.05, 1, 0]);
  assert.deepEqual([slope.meanLight, slope.birthResources, slope.seedResources], [.125, 0, 0]);
  assert.deepEqual([offshore.meanLight, offshore.birthResources, offshore.seedResources], [.04, 1, 1]);
  assert.deepEqual([shelf.residents, shelf.plankton, slope.plankton, offshore.plankton], [1, 0, 1, 0]);
  assert.deepEqual([offshore.seeds, offshore.detritus, offshore.storedDetritus], [1, 1, 7]);
});

test('R106 groups by center and gives each resident equal weight across its living cells', () => {
  const w = scene();
  w.fluid.depthField = w.state.depthField;
  const a = w.population[0], b = animal(1, 8, 0);
  w.population.push(b);
  a.massPoints = [{ pos: { x: 5, y: 5 } }];
  b.massPoints = [{ pos: { x: 4, y: 5 } }, { pos: { x: 12, y: 5 } }];
  a.surfaceGenes = { optimum: .25, breadth: .5, plasticity: .25, affinity: 0 };
  b.surfaceGenes = { optimum: .75, breadth: 1, plasticity: .75, affinity: .25 };
  a.tunedDepth = .25;
  b.tunedDepth = .625;
  w.rules = 105;
  assert.equal('membrane' in depthCensus(w).rows.shelf, false);
  w.rules = 106;
  const { shelf, offshore } = depthCensus(w).rows;
  assert.deepEqual(shelf.membrane, { population: 2, depth: (.45 + (.45 + .82) / 2) / 2,
    optimum: .5, tunedDepth: .4375, breadth: .75, plasticity: .5, affinity: .125 });
  assert.deepEqual(offshore.membrane, { population: 0, depth: null, optimum: null,
    tunedDepth: null, breadth: null, plasticity: null, affinity: null });
});

test('residence uses opening centers for income, handles death, and resets on each crossing', () => {
  const w = scene(), b = w.population[0], h = residence(w);
  const journey = offshoreVisits(w, 0);
  const step = () => { w.tick++; h.observe(); journey.sample(); };
  b.observation.path.x = 15;
  b.energyGainedFromEating = 10;
  step();
  b.observation.path.length = 4;
  b.energyGainedFromEating += 6;
  b.observation.seedIntake = 2;
  b.creatureEnergy = 85;
  step();
  w.state.depthField[1] = .81;
  step();
  w.state.depthField[1] = .9;
  step();
  b.energyGainedFromPredation = 8;
  w.living.clear(); w.population = []; w.deaths++;
  step();
  const { shelf, slope, offshore } = h.finish();
  assert.deepEqual([shelf.eating, offshore.eating, offshore.fromSeeds, offshore.predation], [10, 6, 2, 8]);
  assert.deepEqual([offshore.arrivals, offshore.departures, offshore.deaths, slope.arrivals], [2, 1, 1, 1]);
  assert.deepEqual([offshore.bodyTicks, offshore.longest, offshore.longestId], [3, 2, 0]);
  assert.deepEqual(journey.visits.map(v => [v.firstTick, v.lastTick, v.end]), [[1, 2, 'left'], [4, 4, 'died']]);
  const v = journey.visits[0];
  assert.deepEqual([v.eating, v.fromSeeds, v.samples, v.nutrientPasses, v.distance, v.reserveAtEnd],
    [6, 2, 2, 2, 4, 85]);
  assert.equal(journey.visits[1].predation, 0);
  assert.throws(h.observe, /each step once/);
});

test('only count direct children of a parent observed locally since admission', () => {
  const w = scene(), h = residence(w);
  function born(id, parentBodyId, pollenParentId) {
    const b = { ...animal(id, 15, ++w.tick), parentBodyId, pollenParentId };
    w.births++; w.population.push(b); w.living.set(id, b);
    h.observe();
    return b;
  }
  const adult = born(1, 0, 0);
  born(2, 1);
  adult.observation.path.x = 5;
  w.tick++; h.observe();
  adult.observation.path.x = 15;
  w.tick++; h.observe();
  born(3, 1);
  const { offshore } = h.finish();
  assert.deepEqual([offshore.direct, offshore.sprouts, offshore.uninterruptedDirectBirths], [2, 1, 1]);
  assert.equal(h.finish().shelf.throughWindow, 1);
  w.tick += 2;
  assert.throws(h.observe, /each step once/);
});

test('a second victim is per fang per tick and the surface includes exact tangency', () => {
  const { record, totals } = fangContacts(), a = {}, b = {};
  record(1, 10, a, { nodeType: 0 }, 9, 3);
  record(1, 3, b, { nodeType: 0 }, 3, 3);
  record(1, 5, a, { nodeType: 3 }, 10, 3);
  record(2, 2, a, { nodeType: 3 }, 12, 3);
  assert.deepEqual(totals, { transfers: 4, energy: 20, outsideCore: 2, outsideEnergy: 7,
    extraVictims: 1, byTargetType: { 0: 2, 3: 2 } });
});

test('the depth audit leaves the same checkpoint bytes as ordinary CPU stepping', async () => {
  const options = { seed: 1321, habitat: 'archipelago', scale: 1, rules: 103, gpu: false };
  const baseline = await createBasin(options);
  let expected;
  try {
    for (let i = 0; i < 20; i++) baseline.step();
    expected = await digest(baseline);
  } finally { baseline.dispose(); }
  const w = await createBasin(options);
  try {
    const result = await auditDepth(w, 20, 0);
    assert.equal(result.digest, expected);
    assert.equal(result.before.minN, .58);
    assert.equal(result.id, 0);
    assert.equal(result.offshoreVisits[0].start, 'window');
    assert.equal(result.offshoreVisits[0].end, 'window');
    assert.equal('observeExchange' in w.state.spatialGrid, false);
    w.state.spatialGrid.observeExchange = () => {};
    await assert.rejects(auditDepth(w, 1), /dedicated headless/);
    assert.equal(w.tick, 20);
  } finally { w.dispose(); }
});

for (const rules of [105, 106, 107, 108, 109, 110, 111, 112]) test(`R${rules} reports both endpoints without changing the world`, async () => {
  const options = { seed: 1321, habitat: 'archipelago', scale: 1, rules, gpu: false };
  const plain = await createBasin(options);
  let expected;
  try {
    for (let i = 0; i < 5; i++) plain.step();
    expected = await digest(plain);
  } finally { plain.dispose(); }
  const w = await createBasin(options);
  try {
    const { before, after, digest: actual } = await auditDepth(w, 5);
    assert.equal(actual, expected);
    assert.deepEqual([before.tick, after.tick], [0, 5]);
    for (const endpoint of [before, after]) for (const row of Object.values(endpoint.rows)) {
      if (rules === 105) assert.equal('membrane' in row, false);
      else {
        assert.equal(row.membrane.population, row.residents);
        for (const k of ['depth', 'optimum', 'tunedDepth', 'breadth', 'plasticity', 'affinity']) {
          const v = row.membrane[k];
          if (row.residents) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, k);
          else assert.equal(v, null);
        }
      }
    }
  } finally { w.dispose(); }
});

test('funded births follow the child, separating moves, deaths, late births and later reproduction', () => {
  const w = scene();
  w.rules = 107;
  const h = residence(w);
  const next = () => { w.tick++; h.observe(); };
  const add = (id, parentBodyId, amount = 2) => {
    const b = { ...animal(id, 15, w.tick + 1), parentBodyId, provisions: { fromParent: amount } };
    w.births++; w.population.push(b); w.living.set(id, b);
    return b;
  };
  add(1, 0); const moved = add(2, 0); add(3, 0);
  next();
  moved.observation.path.x = 5;
  w.deaths++; w.population.pop(); w.living.delete(3);
  next();
  moved.observation.path.x = 15;
  add(4, 1, 0); add(5, 1, 3); next();
  while (w.tick < 601) next();
  const stats = h.finish().offshore.provisions;
  assert.deepEqual(stats, { births: 4, spent: 9, parents: 2, sameBand: 1, uninterrupted: 1,
    observed600: 3, alive600: 2, stayed600: 1, becameDirectParents: 1, localDirectChildren: 2 });
  assert.deepEqual(h.finish().offshore.provisions, stats);
});
