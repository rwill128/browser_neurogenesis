import test from 'node:test';
import assert from 'node:assert/strict';
import { NutrientExchange } from '../../sim-server/public/observatory/exchange.mjs';
import { eligibleBudget } from '../../sim-server/public/observatory/ownerBudget.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { NEXT_STOCK, RATE_STRIDE, REUSED } from '../../sim-server/public/full-sim/js/engine/metabolicRates.mjs';
import { validExchange } from '../../sim-server/public/full-sim/js/classes/recycling.mjs';

const dt = 1 / 60;
const exchange = () => new NutrientExchange(4, { offsets:[{ weight:1 }] });

function turn(pool, owned, reverse) {
  const field = new Float32Array(16).fill(.5);
  const draws = [];
  pool.begin({ observeDraw:(...draw) => draws.push(draw) });
  const local = { id:3 }, a = { id:2, surfaceGenes:{recycling:.5} };
  const b = { id:7, surfaceGenes:{recycling:.8} };
  const requests = [
    [a, [3, 4, 4, 0], [.2, .35, .1, .4]],
    [b, [5, 3], [.1, .25]],
  ];
  const receipt = pool.startBody(local);
  const left = { reclaim:.06 }, right = { reclaim:.07 };
  const cells = [];
  let shed;
  if (reverse) requests.reverse();
  for (const [body, indices, fractions] of requests) {
    if (body === a) pool.request(local, receipt, left, 3, dt, .3, .5);
    const r = pool.startBody(body);
    const first = 5, n = indices.length, rates = first + 2*n;
    const data = new Float64Array(new SharedArrayBuffer((rates+n*RATE_STRIDE)*8)).fill(NaN);
    body.massPoints = indices.map(() => ({reclaim:.1}));
    cells.push(...body.massPoints);
    for (let i=0, row=rates; i<n; i++, row+=RATE_STRIDE) {
      // The fourth cell was repriced on tile zero. Its stale quoted
      // values must never enter the patch demand or the final stock.
      const missed = indices[i] === 0;
      data[row+2] = .1;
      data[row+REUSED] = missed ? .99 : fractions[i];
      data[row+NEXT_STOCK] = missed ? .6 : .13;
      data[first+i] = missed ? -1 : indices[i];
      if (missed) data[first+n+i] = fractions[i];
      if (!owned) pool.request(body, r, body.massPoints[i], indices[i], dt, fractions[i],
        body.surfaceGenes.recycling, 1, 0, 0, .1, 0, missed ? undefined : .13);
    }
    if (owned) pool.requestOwner(body, r, data, first, rates, dt);
    if (body === a) {
      body.massPoints[1].reclaim = .02; // Tissue renewed after pricing.
      [shed] = body.massPoints.splice(2, 1, {reclaim:0}); // The shed cell keeps its original claim.
    }
  }
  pool.request(local, receipt, right, 4, dt, .2, .5);
  field[3] = dt * pool.perUnit / 4; // A birth used most of the shared tile.
  pool.finish(field, dt);
  assert.equal(a.massPoints[2].reclaim, 0);
  assert.equal(shed.reclaim, .13);
  assert.ok(a.massPoints[1].reclaim < .1);
  assert.ok(a.massPoints[3].reclaim < .13);
  assert.ok(a.lastExchange.unmet > 0 && b.lastExchange.unmet > 0);
  const receipts = [a.lastExchange, b.lastExchange, receipt];
  assert.ok(receipts.every(validExchange));
  assert.ok(pool.claims.every(c => !c.point && !c.receipt && !c.body));
  assert.ok(pool.owners.every(o => !o.data && !o.receipt));
  assert.equal(pool.count + pool.ownerCount + pool.used, 0);
  return { field, draws, receipts, cells, left, right };
}

test('ordered owner batches share draws with local bills and retain the original cells', () => {
  const control = exchange(), live = exchange();
  for (const reverse of [false, true]) {
    assert.deepEqual(turn(live, true, reverse), turn(control, false, reverse));
    // The same slots may all settle locally after a missed deadline.
    assert.deepEqual(turn(live, false, reverse), turn(control, false, reverse));
  }
});

test('detailed recycling observers retain every local charge and the original cell order', async t => {
  const world = await createBasin({ seed:1467904446, rules:204, controller:'adaptive', gpu:false });
  t.after(() => world.dispose());
  const body = world.population[0], grid = body.spatialGrid, pool = grid.nutrientExchange;
  const observed = [];
  assert.ok(eligibleBudget(body));
  grid.observeRecycling = (...args) => observed.push(args);
  pool.begin(grid);
  delete grid.observeRecycling;
  // The exchange retains the observer until settlement, even when the
  // live hook is removed between submission and the body's turn.
  assert.equal(eligibleBudget(body), false);
  grid.observeRecycling = pool.observer;
  body._updateEnergyBudget(dt, world.fluid, body.nutrientField, body.lightField);
  pool.finish(body.nutrientField, dt);
  assert.equal(observed.length, body.massPoints.length);
  for (const [i, row] of observed.entries()) {
    assert.equal(row[0], body);
    assert.equal(row[1], body.massPoints[i]);
    assert.ok(row[7] > 0 && row[8] > 0 && row[9] > 0);
  }
  assert.equal(pool.owners.length, 0);
});
