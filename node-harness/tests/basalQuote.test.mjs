import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { basalQuote, inspectMembrane, membraneUpkeep, transport } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const basin = (rules = 117) => createBasin({ rules, seed: 1321, scale: 1, habitat: 'archipelago', gpu: false });

test('unequal cells across the seam agree with three actual base bills before acclimation', async t => {
  const w = await basin(106);
  t.after(() => w.dispose());
  const b = w.population[0], f = w.fluid, water = b.nutrientField;
  const g = Object.assign(b.surfaceGenes, { optimum: .125, affinity: .65, plasticity: .8, breadth: .2 });
  b.tunedDepth = g.optimum;
  const left = f.IX(f.size - 1, 0), right = f.IX(0, 0);
  const indices = b.massPoints.map((p,i) => {
    Object.assign(p.pos, { x: i % 2 ? .01 : -.01, y: 1 });
    return i % 2 ? right : left;
  });
  water[left] = .04; // Below the metabolic floor.
  water[right] = 1.5;
  f.depthField[left] = .875;
  f.depthField[right] = .125;
  const { BASE_NODE_EXISTENCE_COST: rate, MIN_NUTRIENT_VALUE: floor } = f.config;
  const estimate = inspectMembrane(b, w.rules, f).basal;
  const expected = indices.map(i => {
    const z = f.depthField[i], n = Math.max(floor, water[i]);
    const cost = rate * (1 / transport(g, g.optimum, z, n)) * (1 + membraneUpkeep(g));
    assert.equal(basalQuote(g, g.optimum, z, n, rate), cost);
    return cost;
  });
  assert.ok(expected[0] > expected[1]);
  assert.deepEqual(estimate.cells, expected);
  assert.equal(estimate.current, expected.reduce((s,x) => s + x, 0));
  assert.ok(estimate.matched < estimate.current && estimate.reference < estimate.current);

  function charge() {
    b.tunedDepth = g.optimum;
    b.energyCostFromBaseNodes = 0;
    b._updateEnergyBudget(DT, f, water, b.lightField);
    return b.energyCostFromBaseNodes;
  }
  assert.equal(charge(), expected.reduce((s,x) => s + x * DT, 0));
  assert.ok(b.tunedDepth > g.optimum);
  f.depthField[left] = g.optimum;
  assert.ok(Math.abs(charge() / DT - estimate.matched) < 1e-10);
  f.depthField[left] = .875;
  water.fill(1);
  assert.ok(Math.abs(charge() / DT - estimate.reference) < 1e-10);
});

test('old rules, omitted or invalid cells and opt-out never invent a basal reading', () => {
  const g = { optimum: 0, plasticity: 0, breadth: 0, affinity: 0 };
  const body = { massPoints: [0, 1].map(x => ({ pos: { x, y: 0 } })), surfaceGenes: g, tunedDepth: 0 };
  const f = { scaleX: 1, scaleY: 1, IX: x => x, depthField: [0, 0],
    config: { BASE_NODE_EXISTENCE_COST: 2, MIN_NUTRIENT_VALUE: .1, globalNutrientMultiplier: .5 } };
  assert.equal(inspectMembrane(body, 105, f), undefined);
  assert.equal(inspectMembrane(body, 106, f).basal, undefined);
  body.nutrientField = [1, 2];
  const { basal, ...rest } = inspectMembrane(body, 106, f);
  assert.deepEqual(basal, { current: 6, matched: 6, reference: 4, cells: [4, 2] });
  assert.deepEqual(inspectMembrane(body, 106, f, false), rest);
  assert.deepEqual(inspectMembrane(body, 106, { ...f, config: undefined }), rest);
  for (const bad of [undefined, '1', null, NaN, Infinity, -.1]) {
    body.nutrientField[1] = bad;
    assert.deepEqual(inspectMembrane(body, 106, f), rest);
  }
  body.nutrientField[1] = 1;
  f.depthField[1] = 1.1;
  assert.equal(inspectMembrane(body, 106, f).basal, undefined);
});

// Simulate a pre-feature inspector without changing any physical state.
function legacyDetail(w, id) {
  const data = inspectView(w, id);
  delete data.development.membrane.basal;
  return data;
}

test('live, transferred and recorded details agree, clear on missing samples and preserve the world', async t => {
  const w = await basin(), b = w.population[0];
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-basal-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, 'basal.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const expected = [];
  for (let i = 0; i < 3; i++) {
    if (i) w.step();
    const before = await digest(w);
    const live = inspectDevelopment(b, w.rules, w.fluid).membrane.basal;
    assert.equal(live.cells.length, b.massPoints.length);
    const { packet, transfer } = packView(w, b.id);
    const view = unpackDisplay(structuredClone(packet, { transfer }));
    assert.deepEqual(view.development.membrane.basal, live);
    applyViewDetail(view, legacyDetail(w, b.id));
    assert.equal(view.development.membrane.basal, undefined);
    if (i === 1) {
      await writer.capture({
        tick: w.tick,
        snapshot: () => packView(w, null, undefined, { exactGeometry: true }).packet,
        inspectGroup: (from, to) => w.population.slice(from, to).map(x => legacyDetail(w, x.id)),
      });
      expected.push(undefined);
    } else {
      await writer.capture(w);
      expected.push(live);
    }
    assert.equal(await digest(w), before);
  }
  await writer.finish();
  assert.notDeepEqual(expected[0], expected[2]);
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [2, 1, 0, 1, 2]) {
    const { view, detail } = await movie.frame(i);
    applyViewDetail(view, await detail(b.id));
    assert.deepEqual(view.development.membrane.basal, expected[i]);
  }
});
