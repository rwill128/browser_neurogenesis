import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { EXCHANGE_RULES, validExchange } from '../../sim-server/public/full-sim/js/classes/recycling.mjs';
import { checkpointFrames, loadFrames, saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { concentrationPerUnit, NutrientExchange } from '../../sim-server/public/observatory/exchange.mjs';
import { nutrientFootprint, drawNutrients } from '../../sim-server/public/observatory/nutrients.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const close = (a, b, tolerance = 1e-12) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b);
const footprint = nutrientFootprint({ scaleX: 600/96, scaleY: 440/96 }, 119);

test('a second of unrecycled requests has the same integrated demand as five rich-water draws', () => {
  for (const scale of [1,4,8,24,40]) {
    const size = 96 * scale;
    // Track just the historical disk around the center on a sparse field.
    const f = { size, scaleX: 600*scale/size, scaleY: 440*scale/size, IX: (x,y) => y*size+x };
    const uptake = nutrientFootprint(f, 119), field = {};
    for (const { x,y } of uptake.offsets) field[f.IX(x+size/2,y+size/2)] = 1;
    assert.equal(uptake.offsets.length, 97);
    for (let i=0; i<5; i++) drawNutrients(field, f, uptake, { x: 300*scale, y: 220*scale }, 1);
    const expected = Object.values(field).reduce((s,x) => s + 1 - x, 0);
    close(concentrationPerUnit(uptake), expected);
    close(concentrationPerUnit(uptake), .3706105324074076);
  }
});

test('independent of visit order, cells share what remains after birth and collect only actual turnover', () => {
  function run(reverse) {
    const pool = new NutrientExchange(4, footprint), field = new Float64Array(16).fill(.5);
    const a = { id: 0 }, b = { id: 7 }, cells = [{ reclaim: 1 }, {}, {}, {}], draws = [];
    pool.begin({ observeDraw: (...args) => draws.push(args) });
    const ra = pool.startBody(a), rb = pool.startBody(b);
    const requests = [[a,ra,cells[0],0,.75], [b,rb,cells[1],0,0], [a,ra,cells[2],1,0], [a,ra,cells[3],1,0]];
    for (const [owner,r,p,i,u] of reverse ? requests.reverse() : requests)
      pool.request(owner, r, p, i, DT, u, 1);
    field[0] = .25 * 1.25 * DT * pool.perUnit;
    cells[0].detached = true;
    pool.finish(field, DT);
    assert.equal(draws.length, 2);
    close(field[0], 0);
    close(field[1], .5 - 2 * DT * pool.perUnit);
    assert.equal(field[2], .5);
    close(cells[0].reclaim, 1 - .75*DT + .9*(.75 + .25*.25)*DT);
    close(cells[1].reclaim, .9*.25*DT);
    close(cells[2].reclaim, .9*DT);
    close(ra.reused, .75*DT);
    close(ra.unmet, .75*.25*DT);
    close(rb.delivered, .25*DT);
    assert.equal(ra.shared, 1);
    assert.equal(rb.shared, 1);
    assert.ok(validExchange(ra) && validExchange(rb));
    assert.ok(pool.claims.every(c => !c.point && !c.receipt && !c.body));
    assert.deepEqual([pool.used, pool.count, pool.slots.some(Boolean)], [0,0,false]);
    const copy = structuredClone([ra,rb,cells]);
    // New tissue on this now dry tile inherits neither the previous claim nor its stock.
    const fresh = {};
    pool.begin({});
    pool.request(a, pool.startBody(a), fresh, 0, DT, 0, 1);
    pool.finish(field, DT);
    assert.deepEqual(ra, { cells: 1, shared: 0, reused: 0, delivered: 0, unmet: DT });
    assert.equal(fresh.reclaim, 0);
    assert.equal(field[0], 0);
    return copy;
  }
  assert.deepEqual(run(false), run(true));
});

async function world(t, rules = EXCHANGE_RULES) {
  const w = await createBasin({ scale: 1, seed: 4093, habitat: 'archipelago', gpu: false, rules });
  t.after(() => w.dispose());
  return w;
}

test('the actual pre-motion tile is debited once, including across the periodic seam', async t => {
  const w = await world(t), g = w.state.spatialGrid, f = w.fluid;
  const a = w.population[0], p = a.massPoints[0], dx = -1 - p.pos.x;
  for (const q of a.massPoints) q.pos.x += dx;
  const sites = new Map(), visited = new Set(), rates = new Map();
  Object.defineProperties(g, {
    quoteMaintenance: {value(b,q) {
      const i = f.IX(Math.floor(q.pos.x/f.scaleX), Math.floor(q.pos.y/f.scaleY));
      sites.set(q,i);
      rates.set(i, (rates.get(i) ?? 0) + DT);
    }},
    observeDraw: {value(i,pre,post,demand,share) {
      assert.ok(!visited.has(i));
      visited.add(i);
      close(demand, rates.get(i));
      const amount = demand * g.nutrientExchange.perUnit;
      close(share, Math.min(1,pre/amount));
      assert.equal(post, Math.fround(Math.max(0,pre-amount)));
    }},
    observeRecycling: {value(b,q,trait,before,after,dt,reused,price,charged,raw,share,i) {
      assert.equal(sites.get(q),i);
      assert.equal(reused,0);
      close(after, .9*trait*share*dt);
    }}
  });
  w.step();
  assert.equal(sites.get(p) % f.size, f.size-1);
  assert.equal(rates.size, visited.size);
  assert.ok(validExchange(a.lastExchange));
  assert.equal(g.nutrientExchange.active, false);
});

test('exchange survives both save formats and rejects invalid receipts and negative water', async t => {
  const w = await world(t), restore = () => loadFrames(checkpointFrames(w), undefined, { gpu:false });
  const newborn = await restore();
  assert.equal(newborn.population[0].lastExchange, undefined);
  newborn.dispose();
  for (let i=0; i<15; i++) w.step();
  const a = await restore(), b = await loadStream(saveStream(w),undefined,{gpu:false});
  t.after(() => { a.dispose(); b.dispose(); });
  for (let i=0; i<12; i++) { w.step(); a.step(); b.step(); }
  const hash = await digest(w);
  assert.equal(await digest(a), hash);
  assert.equal(await digest(b), hash);
  for (const field of [w.state.nutrientField, w.checkpoint.baseNutrients]) {
    const saved = field[0];
    field[0] = -.01;
    await assert.rejects(restore);
    field[0] = saved;
  }
  const animal = w.population[0], r = animal.lastExchange;
  for (const invalid of [undefined, {...r,shared:r.cells+1}, {...r,unmet:1}, {...r,delivered:-1}, {...r,owner:2}]) {
    animal.lastExchange = invalid;
    await assert.rejects(restore);
  }
  animal.lastExchange = r;
  const old = await world(t,119);
  old.step();
  assert.equal(old.population[0].lastExchange, undefined);
  old.population[0].lastExchange = r;
  await assert.rejects(() => loadFrames(checkpointFrames(old), undefined, {gpu:false}));
});

test('a worker stock forecast is conditional on full delivery and unchanged local reserves', () => {
  const pool = new NutrientExchange(4, footprint);
  const field = new Float32Array(16).fill(.5);
  const body = {id:7};
  const cells = [{reclaim:.1}, {reclaim:.1}, {reclaim:.1}];
  pool.begin({});
  const receipt = pool.startBody(body);
  for (const [i,p] of cells.entries()) {
    const forecast = .1 + DT * .9;
    pool.request(body,receipt,p,i,DT,0,1,1,0,0,.1,0,forecast);
  }
  // A birth consumed the first tile. The second cell renewed tissue.
  field[0] = 0;
  cells[1].reclaim = .04;
  pool.finish(field,DT);
  close(cells[0].reclaim,.1);
  close(cells[1].reclaim,.04 + DT*.9);
  close(cells[2].reclaim,.1 + DT*.9);
  close(receipt.unmet,DT);
  close(receipt.delivered,2*DT);
});
