import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { inspectMembrane, transport, membraneUpkeep } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { RECYCLING_RULES, collectionRate, machineryCost, materialPrice, reclaimCapacity, retained, reuseFraction } from '../../sim-server/public/full-sim/js/classes/recycling.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const close = (a, b, e = 1e-10) => assert.ok(Math.abs(a-b) < e, a + ' vs ' + b);

test('spent material is recovered after work, with finite storage, overflow, and no new energy', () => {
  for (const trait of [0, 1e-8, .17, .5, 1]) {
    const cap = reclaimCapacity(trait);
    let pool = 0, used = 0, fresh = 0, discarded = 0, duration = 0;
    for (let step = 0; step < 1200; step++) {
      const dt = step % 61 ? DT : .25;
      const price = [1/2, 28, 1, 14, 20][Math.floor(step / 100) % 5];
      const r = reuseFraction(pool, price, dt);
      if (!step) assert.equal(r, 0);
      assert.ok(r >= 0 && r <= 1 && r*dt <= pool + 1e-14);
      const charge = materialPrice(price, r, machineryCost(trait));
      close(charge, (1-r)*price + r + .18*trait**2);
      assert.ok(charge >= Math.min(1, price));
      if (!trait) assert.equal(charge, price);
      const next = retained(pool, r, dt, collectionRate(trait), cap);
      assert.ok(next >= 0 && next <= cap);
      const excess = pool + .9*trait*dt - r*dt - next;
      assert.ok(excess > -1e-14);
      used += r*dt;
      fresh += (1-r)*dt;
      discarded += excess + (1-.9*trait)*dt;
      duration += dt;
      pool = next;
      close(fresh, discarded + pool);
      close(used + fresh, duration);
    }
  }
});

async function fixture(t, rules = RECYCLING_RULES) {
  const w = await createBasin({ rules, scale: 1, seed: 4093, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0], g = b.surfaceGenes, f = w.fluid;
  Object.assign(g, { optimum: .5, breadth: 0, plasticity: 0, affinity: 0 });
  if (rules >= RECYCLING_RULES) g.recycling = 1;
  b.tunedDepth = .5;
  b.muscles = null;
  b.creatureEnergy = 600;
  b.massPoints = [1,-1].map(x => ({ pos: { x, y: 50 }, nodeType: NodeType.EYE, radius: 2 }));
  b._recountNodeTypeCaches();
  const [a,c] = b.massPoints.map(p => f.IX(Math.floor(p.pos.x/f.scaleX), Math.floor(p.pos.y/f.scaleY)));
  f.depthField.fill(.5);
  b.lightField.fill(0);
  b.nutrientField[a] = 2;
  b.nutrientField[c] = .125;
  function step() { b._updateEnergyBudget(DT, f, b.nutrientField, b.lightField); }
  function inspect() { return inspectMembrane(b, rules, f).basal; }
  return { w, b, g, f, a, c, step, inspect };
}

test('two real eye cells pay differently across a periodic seam, fresh after travel or replacement', async t => {
  const { b, g, f, a, c, step, inspect } = await fixture(t);
  const rate = f.config.BASE_NODE_EXISTENCE_COST;
  const [rich, poor] = b.massPoints;
  const first = inspect();
  assert.equal(first.recycling.stock, 0);
  assert.equal(first.recycling.reused, 0);
  assert.equal(first.recycling.fresh, 2);
  close(first.current, rate * (.5 + 8 + 2*.18));
  for (let i=0; i<240; i++) {
    const snapshot = inspect(), r = snapshot.recycling;
    const before = b.energyCostFromBaseNodes, eyes = b.energyCostFromEyeNodes, energy = b.creatureEnergy;
    close(r.stock, (poor.reclaim ?? 0) + (rich.reclaim ?? 0));
    close(r.capacity, 3);
    close(r.fresh + r.reused, 2);
    close(r.without, rate * (.5 + 8));
    step();
    close(b.energyCostFromBaseNodes - before, DT * snapshot.current);
    // The two organs keep paying their full local charges, even in darkness.
    close(b.energyCostFromEyeNodes - eyes, DT * .35 * 8.5);
    close(energy - b.creatureEnergy, DT * (snapshot.current + .35*8.5));
  }
  const later = inspect();
  assert.ok(later.cells[0] > rate * .5 && later.cells[1] < rate * 8);
  assert.equal(rich.reclaim, 1.5);
  assert.ok(poor.reclaim < rich.reclaim);
  const small = poor.reclaim, large = rich.reclaim;
  [poor.pos, rich.pos] = [rich.pos, poor.pos];
  const now = inspect();
  assert.ok(now.cells[0] < later.cells[1]);
  assert.equal(large, rich.reclaim);
  assert.equal(small, poor.reclaim);
  b.massPoints[0] = { pos: rich.pos, nodeType: NodeType.EYE, radius: 2 };
  close(inspect().cells[0], rate * (8+.18));
  assert.equal(inspect().recycling.stock, small);
  assert.equal(b.nutrientField[a], 2);
  assert.equal(b.nutrientField[c], .125);
  assert.equal(g.recycling, 1);
});

test('alternate exposures reprice fresh and recovered material for this same pose', async t => {
  const { b, f, g, a, c, inspect, step } = await fixture(t);
  Object.assign(g, { recycling: .72, breadth: .6, plasticity: .41, affinity: .35 });
  f.depthField[a] = .875;
  f.depthField[c] = .0625;
  for (let i=0;i<12;i++) step();
  const hold = b.massPoints.map(p => p.reclaim);
  const pose = inspect();
  const price = (i, z, n) => {
    const fresh = transport(g,b.tunedDepth,z,n);
    const fraction = hold[i] / (hold[i]+fresh);
    return f.config.BASE_NODE_EXISTENCE_COST * (1 + membraneUpkeep(g)) *
      ((1-fraction)/fresh + fraction + .18 * .72**2);
  };
  close(pose.matched, price(0,b.tunedDepth,2) + price(1,b.tunedDepth,.125));
  close(pose.reference, price(0,.875,1) + price(1,.0625,1));
  assert.deepEqual(b.massPoints.map(p => p.reclaim), hold);
  for (const value of [-1, NaN, Infinity, 1.1]) {
    b.massPoints[0].reclaim = value;
    assert.equal(inspect(), undefined);
  }
});

test('zero expression has exactly the previous energy trajectory and no spendable stock', async t => {
  const run = async rules => {
    const { b, g, inspect, step } = await fixture(t, rules);
    if (rules >= RECYCLING_RULES) g.recycling = 0;
    const record = [];
    for (let i=0; i<80; i++) {
      step();
      record.push([b.creatureEnergy, b.energyCostFromBaseNodes, inspect().current]);
    }
    for (const p of b.massPoints) assert.equal(p.reclaim, rules >= RECYCLING_RULES ? 0 : undefined);
    return record;
  };
  assert.deepEqual(await run(118), await run(119));
});

test('selected live poses carry the same stock and comparisons to the worker without debiting twice', async t => {
  const w = await createBasin({ rules: 119, scale: 1, seed: 6101, gpu: false });
  t.after(() => w.dispose());
  for (let tick=0;tick<16;tick++) w.step();
  const b = w.population[0], before = await digest(w);
  const live = inspectView(w, b.id).development.membrane.basal;
  assert.ok(live.recycling.stock > 0 && live.recycling.reused > 0);
  const {packet, transfer} = packView(w, b.id);
  const payload = unpackDisplay(structuredClone(packet,{ transfer }));
  assert.deepEqual(payload.development.membrane.basal, live);
  assert.equal(await digest(w), before);
});
