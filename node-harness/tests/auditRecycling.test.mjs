import assert from 'node:assert/strict';
import test from 'node:test';
import { auditRecycling } from '../../scripts/audit-recycling.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const near = (a, b) => assert.ok(Math.abs(a-b) < 1e-9, a + ' vs ' + b);

function balance(r) {
  near(r.demand, r.reused + r.externalDemand);
  near(r.externalDemand, r.delivered + r.unmet);
  near(r.reused + r.delivered, r.captured + r.uncollected);
  near(r.captured, r.reused + r.stockChange + r.overflow);
}

async function make(t, rules = 119) {
  const w = await createBasin({ seed: 4093, scale: 1, rules, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('cell exposure counts cover pressure boundaries independently of the reporting center', async t => {
  const w = await make(t);
  w.state.depthField.fill(.9);
  let cells = 0, shallow = 0;
  const f = w.fluid, pos = w.population[0].massPoints[0].pos;
  const index = p => f.IX(Math.floor(p.x/f.scaleX), Math.floor(p.y/f.scaleY));
  const i = index(pos);
  w.state.depthField[i] = .2;
  for (const b of w.population) for (const p of b.massPoints) {
    cells++;
    shallow += index(p.pos) === i;
  }
  const { exposures, start, end } = await auditRecycling(w, 1);
  assert.equal(start, 0);
  assert.equal(end, 1);
  assert.ok(cells > shallow && shallow > 0);
  assert.equal(exposures.shelf.updates, shallow);
  assert.equal(exposures.slope.updates, 0);
  assert.equal(exposures.offshore.updates, cells - shallow);
  for (const r of [exposures.shelf,exposures.offshore]) {
    balance(r);
    assert.equal(r.reused, 0);
    assert.equal(r.delivered, r.demand);
    assert.equal(r.shortageUpdates, 0);
    assert.ok(Math.abs(r.demand - r.updates * DT) < 1e-10);
    assert.ok(r.charged > r.without);
  }
});

test('R120 bills the original tile after motion, including empty and shared partial supplies', async t => {
  function prepare(w) {
    const f = w.fluid, grid = w.state.spatialGrid;
    const index = p => f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
    const points = w.population.flatMap(b => b.massPoints);
    const counts = new Map();
    for (const p of points) counts.set(index(p), (counts.get(index(p)) ?? 0) + 1);
    const p = points.find(p => counts.get(index(p)) === 1 && p.pos.x % f.scaleX > f.scaleX - .4);
    const dry = index(p), shared = [...counts].find(([,n]) => n === 2)[0];
    // Give this body forward momentum across the edge of its billing tile.
    for (const q of w.population.find(b => b.massPoints.includes(p)).massPoints) q.prevPos.x -= .75;
    w.state.depthField.fill(.9);
    w.state.depthField[dry] = .2;
    w.state.depthField[shared] = .6;
    w.state.nutrientField.fill(.5);
    w.state.nutrientField[dry] = 0;
    const unit = grid.nutrientExchange.perUnit;
    w.state.nutrientField[shared] = DT * unit;
    return { p, dry, shared, index, n: points.length, available: w.state.nutrientField[shared] / unit };
  }
  const w = await make(t, 120), control = await make(t, 120);
  const { p, dry, shared, index, n, available } = prepare(w);
  prepare(control);
  control.step();
  const report = await auditRecycling(w, 1);
  assert.equal(report.digest, await digest(control));
  assert.notEqual(index(p), dry);
  assert.equal(w.state.nutrientField[shared], 0);
  const { shelf, slope, offshore } = report.exposures;
  for (const r of [shelf, slope, offshore]) balance(r);
  assert.equal(shelf.cells, 1);
  assert.equal(shelf.shortageCells, 1);
  assert.equal(shelf.chargedOnShortage, shelf.charged);
  assert.ok(shelf.charged > 0);
  assert.equal(shelf.unmet, DT);
  assert.equal(shelf.captured, 0);
  assert.equal(slope.shortageCells, 2);
  assert.equal(slope.shortageUpdates, 2);
  near(slope.delivered, available);
  near(slope.unmet, 2 * DT - available);
  assert.equal(offshore.cells, n - 3);
  assert.equal(offshore.shortageUpdates, 0);
  const receipts = w.population.map(b => b.lastExchange);
  for (const k of ['reused','unmet','delivered'])
    near(receipts.reduce((sum,r) => sum + r[k],0), shelf[k] + slope[k] + offshore[k]);
});

test('a measured 120 ticks preserves the uninstrumented world, removes listeners and charges real cells', async t => {
  const w = await make(t), expected = await make(t);
  const result = await auditRecycling(w, 120);
  for (let i = 0; i<120; i++) expected.step();
  assert.equal(result.digest, await digest(expected));
  assert.equal('observeRecycling' in w.state.spatialGrid, false);
  assert.ok(Object.values(result.exposures).some(x => x.reused>0 && x.cheaper>0 && x.dearer>0));
  assert.equal(result.closing.living, expected.population.length);
  assert.equal(result.kids.length, result.activity.offshore.direct + result.activity.offshore.sprouts);
  await assert.rejects(auditRecycling(w, -1));
  await assert.rejects(auditRecycling(await make(t,118), 1));
});
