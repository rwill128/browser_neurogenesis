import test from 'node:test';
import assert from 'node:assert/strict';
import { regionalSurvey, regionalChange } from '../../sim-server/public/observatory/regionalSurvey.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

const place = (id) => ({
  id,
  births: 0,
  deaths: 0,
  arrivals: { bodies: 0, seeds: 0, pollen: 0 },
  departures: { bodies: 0 },
});
const resident = (regionId, absoluteAgeTicks, light, particles, prey) => ({
  observation: { regionId },
  absoluteAgeTicks,
  energyGainedFromPhotosynthesis: light,
  energyGainedFromEating: particles,
  energyGainedFromPredation: prey,
});

test('resident diets weight individuals equally, exclude empty meals and use current location and age', () => {
  const w = {
    tick: 600,
    regions: { areas: [place(0), place(1), place(2)] },
    population: [
      resident(0, 120, 50, 50, 0),
      resident(0, 599, 0, 0, 1),
      resident(0, 119, 1, 0, 0),
      resident(0, 600, 0, 1, 0),
      resident(0, 355, 0, 0, 0),
      resident(1, 112, 0, 0, 0),
    ],
  };
  const first = regionalSurvey(w);
  assert.deepEqual(first.rows[0].all, { eligible: 5, contributors: 4, shares: [0.375, 0.375, 0.25] });
  assert.deepEqual(first.rows[0].young, { eligible: 3, contributors: 2, shares: [0.25, 0.25, 0.5] });
  assert.equal(first.rows[1].all.shares, null);
  assert.equal(first.rows[2].all.eligible, 0);
  assert.equal(first.rows[2].young.shares, null);
  const traveler = w.population[0];
  traveler.observation.regionId = 2;
  traveler.energyGainedFromEating = 0;
  assert.deepEqual(regionalSurvey(w).rows[2].all.shares, [1, 0, 0]);
  assert.deepEqual(first.rows[0].young.shares, [0.25, 0.25, 0.5]);
});

test('two-way crossings and births reconcile across a reverse seek without counting seed or pollen traffic as residents', () => {
  const area = place(0);
  const w = { tick: 51, regions: { areas: [area] }, population: [resident(0, 300, 2, 1, 1)] };
  const start = regionalSurvey(w);
  w.tick += 100;
  w.population.push(resident(0, 20, 1, 2, 0));
  Object.assign(area, { births: 6, deaths: 4 });
  Object.assign(area.arrivals, { bodies: 2, seeds: 23, pollen: 822 });
  area.departures.bodies = 3;
  const end = regionalSurvey(w);
  const delta = {
    start: 51,
    end: 151,
    before: 1,
    after: 2,
    births: 6,
    deaths: 4,
    arrivals: 2,
    departures: 3,
    seeds: 23,
    pollen: 822,
    net: 1,
  };
  assert.deepEqual(regionalChange(start, end, 0), delta);
  assert.deepEqual(regionalChange(end, start, 0), delta);
  assert.equal(regionalChange(start, start, 0), null);
  assert.equal(regionalChange(null, end, 0), null);
  assert.equal(regionalChange(start, end, 1), null);
  end.rows[0].deaths++;
  assert.equal(regionalChange(start, end, 0), null);
  end.rows[0].deaths--;
  end.rows[0].births = end.rows[0].deaths = -1;
  assert.equal(regionalChange(start, end, 0), null);
});

test('a viewer marker retains independent counters and diets across reused display objects', async (t) => {
  const world = await createBasin({ scale: 4, gpu: false, seed: 7319 });
  t.after(() => world.dispose());
  function next(previous) {
    const { packet, transfer } = packView(world);
    return unpackView(structuredClone(packet, { transfer }), previous);
  }
  const first = next();
  const marked = regionalSurvey(first);
  assert.deepEqual(marked, regionalSurvey(world));
  for (let i = 0; i < 14; i++) world.step();
  const second = next(first);
  assert.equal(first, second);
  const now = regionalSurvey(second);
  assert.deepEqual(now, regionalSurvey(world));
  const balances = now.rows.map((row) => regionalChange(marked, now, row.id));
  assert.ok(balances.every(Boolean));
  assert.equal(
    balances.reduce((sum, row) => sum + row.net, 0),
    world.births - world.deaths,
  );
  assert.equal(
    balances.reduce((sum, row) => sum + row.arrivals - row.departures, 0),
    0,
  );
});
