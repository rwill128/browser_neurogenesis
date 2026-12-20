import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { followRecycling, replayRecycling } from '../../scripts/replay-recycling.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

async function fixture(t, rules = 119) {
  const w = await createBasin({ rules, seed: 1321, scale: 1, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  return w;
}

async function save(t, w) {
  const dir = await mkdtemp(join(tmpdir(), 'recycling-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'birth.ngz');
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return source;
}

function balance({ material: m, basal: c, tissue: t, series, exposures }) {
  near(m.demand, m.reused + m.externalDemand);
  near(m.externalDemand, m.delivered + m.unmet);
  near(m.delivered + m.reused, m.uncollected + m.captured);
  near(m.delivered, m.uncollected + m.overflow + m.shed + m.died + m.held + (m.renewalMaterial ?? 0));
  near(m.captured, m.held + m.overflow + m.shed + m.died + m.reused + (m.renewalMaterial ?? 0));
  const sum = k => Object.values(exposures).reduce((acc, row) => acc + row[k], 0);
  for (const k of ['demand','delivered','unmet','captured','reused','overflow','shortageUpdates']) near(m[k], sum(k));
  near(c.charged, sum('charged'));
  near(c.chargedOnShortage, sum('chargedOnShortage'));
  near(c.saved, c.recovery - c.machinery - (c.renewalWork ?? 0));
  near(c.saved, c.raw - c.charged);
  assert.equal(t.initial + t.added, series.at(-1).cells + t.shed + t.died);
}

test('unobserved and observed worlds match, new tissue starts empty and only expression changes', async t => {
  const w = await fixture(t), source = await save(t, w);
  const id = 12, ticks = 11;
  for (let i = 0; i < ticks; i++) w.step();
  const expect = await digest(w);
  const r = await replayRecycling({ source, id, ticks, every: 5, expect });
  const { organic, off, full } = r.arms;
  assert.equal(r.reference, expect);
  assert.equal(organic.end, expect);
  assert.notEqual(off.end, expect);
  assert.notEqual(full.end, expect);
  assert.equal(organic.trait, w.living.get(id).surfaceGenes.recycling);
  assert.equal(off.trait, 0);
  assert.equal(full.trait, 1);
  assert.ok(organic.first.decision.choices.length > 0);
  for (const arm of [organic, off, full]) {
    assert.ok(!('renewalMaterial' in arm.material || 'renewalWork' in arm.basal));
    assert.deepEqual(arm.first, organic.first);
    assert.equal(arm.first.cells.length, 7);
    assert.equal(arm.tissue.added, 1);
    assert.deepEqual(arm.series.map(x => x.tick), [1, 5, 10, 11]);
    const first = arm.series[0];
    assert.equal(first.raw, off.series[0].raw);
    assert.equal(first.reused, 0);
    assert.equal(first.recovery, 0);
    assert.equal(arm.material.unmet, 0);
    assert.equal(arm.material.shortageCells, 0);
    near(first.held, .9 * arm.trait * 7 / 60);
    near(off.series[0].reserve - first.reserve, first.machinery);
    near(arm.material.captured, .9 * arm.trait * arm.material.demand);
    assert.ok(arm.baseIncludingShell >= arm.basal.charged);
    balance(arm);
  }
  assert.equal(off.material.reused, 0);
  assert.equal(off.basal.saved, 0);
  assert.ok(full.material.reused > organic.material.reused && organic.material.reused > 0);
  await assert.rejects(replayRecycling({ source, id, ticks: 1, expect: 'wrong' }), /reference digest/);
});

test('R143 lifetime material closes across renewal, loss of the paying cell and continued life', async t => {
  const w = await fixture(t, 143), id = 33, b = w.living.get(id), ticks = 15;
  // A short lifetime exercises actual collection, renewal and removal
  // without preloading a birth save with used stock.
  b.massPoints[2].maxAgeTicks = 8;
  const source = await save(t, w);
  for (let i = 0; i < ticks; i++) w.step();
  const r = await replayRecycling({ source, id, ticks, every: 1, expect: await digest(w) });
  near(r.arms.organic.basal.renewalWork, b.energyCostFromRenewal);
  for (const arm of Object.values(r.arms)) {
    balance(arm);
    assert.ok(arm.tissue.shed >= 1 && arm.death === null);
    assert.equal(arm.material.renewalMaterial > 0, arm.trait > 0);
    assert.equal(arm.basal.renewalWork > 0, arm.trait > 0);
    const sum = k => Object.values(arm.exposures).reduce((s, row) => s + row[k], 0);
    near(arm.basal.renewalWork, sum('renewalWork'));
    near(arm.material.renewalMaterial, sum('renewalMaterial'));
    near(arm.series.at(-1).renewalMaterial, arm.material.renewalMaterial);
    near(arm.series.at(-1).renewalWork, arm.basal.renewalWork);
    assert.equal(arm.series[0].renewalWork, 0);
  }
});

test('a real R120 shortfall limits capture but leaves the initial cost of the attempt intact', async t => {
  const w = await fixture(t, 120), id = 33, b = w.living.get(id), cells = b.massPoints.length;
  // Less than one step of supply in each occupied tile. The second step
  // can still reuse some of the material captured from the first one.
  w.state.nutrientField.fill(.00001);
  const initialNutrient = w.state.nutrientField[0], source = await save(t, w);
  const receipts = [];
  for (let i = 0; i < 3; i++) {
    w.step();
    receipts.push({ ...b.lastExchange });
  }
  const result = await replayRecycling({ source, id, ticks: 3, every: 1, expect: await digest(w) });
  const { organic, off, full } = result.arms;
  assert.equal(organic.end, result.reference);
  let delivered = 0, unmet = 0, reused = 0;
  for (const [i, r] of receipts.entries()) {
    delivered += r.delivered;
    unmet += r.unmet;
    reused += r.reused;
    near(organic.series[i].delivered, delivered);
    near(organic.series[i].unmet, unmet);
    near(organic.series[i].reused, reused);
  }
  for (const arm of [organic, off, full]) {
    balance(arm);
    assert.equal(arm.material.shortageCells, cells);
    assert.equal(arm.material.shortageUpdates, 3 * cells);
    near(arm.basal.chargedOnShortage, arm.basal.charged);
    const first = arm.series[0];
    for (const p of arm.first.cells) {
      assert.equal(p.nutrient, initialNutrient);
      assert.equal(p.pricingNutrient, .1);
    }
    near(first.meanNutrient, initialNutrient);
    near(first.meanPricingNutrient, .1);
    near(arm.meanPricingNutrient, .1);
    assert.ok(arm.meanNutrient < first.meanNutrient);
    assert.ok(first.unmet > 0 && first.delivered > 0);
    near(first.held, .9 * arm.trait * first.delivered);
    near(first.charged, first.raw + first.machinery);
    near(arm.material.captured, .9 * arm.trait * (arm.material.reused + arm.material.delivered));
  }
  assert.ok(full.series[1].reused > 0);
  assert.equal(off.material.reused, 0);
  assert.ok(full.material.unmet < off.material.unmet);

  // The legacy world used the price floor with implicit full delivery.
  const previous = await fixture(t, 119);
  previous.state.nutrientField.fill(.00001);
  const old = await followRecycling(previous, { id, ticks: 1, mode: 'full' });
  near(old.meanNutrient, initialNutrient);
  near(old.meanPricingNutrient, .1);
  near(old.basal.charged, full.series[0].charged);
  near(old.material.delivered, old.material.demand);
  assert.ok(old.material.captured > full.series[0].held);
  balance(old);
});

test('focal expression leaves other cells, inherited traits and a real newborn unchanged', async t => {
  const controls = [];
  for (const mode of ['organic', 'off', 'full']) {
    const w = await fixture(t), b = w.living.get(33);
    const gene = b.surfaceGenes.recycling;
    w.state.nutrientField.fill(1);
    b.creatureEnergy = b.currentMaxEnergy - 140;
    b.reproductionEnergyThreshold = b.currentMaxEnergy * .6;
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.canReproduce = true;
    const row = await followRecycling(w, { id: b.id, ticks: 1, mode });
    assert.equal(b.surfaceGenes.recycling, gene);
    assert.equal(row.children.length, 1);
    assert.equal(row.children[0].mother, b.id);
    const child = w.living.get(row.children[0].id);
    assert.ok(child.massPoints.every(p => p.reclaim === undefined));
    assert.equal(child.surfaceGenes.recycling, row.children[0].gene);
    assert.ok(row.transferred > 0 && row.loose > 0);
    controls.push({ children: row.children, loose: row.loose, neighbors: w.population.filter(n => n !== b)
      .map(n => [n.id, n.creatureEnergy, n.massPoints.map(p => p.reclaim)]) });
    balance(row);
    if (mode === 'organic') {
      const next = await replayRecycling({ source: await save(t, w), id: child.id, ticks: 2 });
      assert.equal(next.start, 1);
      assert.equal(next.arms.organic.end, next.reference);
      assert.equal(next.gene, child.surfaceGenes.recycling);
      assert.equal(next.arms.full.series[0].reused, 0);
      assert.ok(next.arms.full.series[1].reused > 0);
    }
  }
  assert.deepEqual(controls[0], controls[1]);
  assert.deepEqual(controls[0], controls[2]);
});

test('stock leaves with a shed cell, death and overflow have separate ledgers', async t => {
  const id = 33;
  for (const trial of ['shed', 'died', 'overflow']) {
    const w = await fixture(t), b = w.living.get(id);
    if (trial === 'shed') b.massPoints[2].maxAgeTicks = 3;
    if (trial === 'died') b.creatureEnergy = .3;
    const ticks = trial === 'overflow' ? 240 : 5;
    const row = await followRecycling(w, { id, ticks, mode: 'full' });
    balance(row);
    for (const key of ['shed', 'died', 'overflow']) assert.equal(row.material[key] > 0, key === trial);
    if (trial === 'shed') assert.equal(row.tissue.shed, 1);
    if (trial === 'died') {
      assert.equal(row.death, 1);
      assert.equal(row.cause, 'energy_depleted');
      assert.equal(row.finalReserve, null);
      assert.equal(row.material.held, 0);
      assert.equal(row.series.at(-1).tick, ticks);
    }
    if (trial === 'overflow') near(row.material.held, 1.5 * b.massPoints.length);
  }
});

test('an older or midlife save cannot enter, and failure releases detached hooks', async t => {
  const w = await fixture(t), b = w.living.get(33), grid = w.state.spatialGrid;
  const follow = (options = {}) => followRecycling(w, { id: b.id, ticks: 2, ...options });
  await assert.rejects(follow({ mode: 'inherited' }), /Unknown expression/);
  await assert.rejects(follow({ every: 0 }), /positive tick/);
  await assert.rejects(follow({ id: 99999 }), /living animal/);
  b.massPoints[2].reclaim = .001;
  await assert.rejects(follow(), /birth save/);
  delete b.massPoints[2].reclaim;
  grid.expressRecycling = () => 1;
  await assert.rejects(follow(), /dedicated world/);
  assert.equal(grid.expressRecycling(), 1);
  delete grid.expressRecycling;
  const step = t.mock.method(w, 'step', () => {
    assert.equal(Object.getOwnPropertyDescriptor(grid, 'expressRecycling').enumerable, false);
    throw Error('interrupted');
  });
  await assert.rejects(follow(), /interrupted/);
  for (const key of ['expressRecycling', 'observeRecycling', 'quoteMaintenance']) assert.ok(!(key in grid));
  step.mock.restore();
  w.step();
  await assert.rejects(follow(), /birth save/);
  const old = await fixture(t, 118);
  await assert.rejects(followRecycling(old, { id: 33, ticks: 1 }), /predates cellular recycling/);
});
