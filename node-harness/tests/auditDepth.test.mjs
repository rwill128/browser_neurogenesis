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
