import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { RAY_RULES } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { bodyComparison, inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { observeLife, filters } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';

const find = w => observeLife(w, 'extraRay');
const draw = (b, d) => bodyComparison(b, d, nodeNames, true);
const rings = html => (html.match(/stroke="#ffb15e"/g) ?? []).length;

async function basin(t, rules = RAY_RULES) {
  const w = await createBasin({ seed: 1321, rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

// A fixed conception draw chooses a real mutation. Let normal admission
// assign its loci, ID and birth description.
function admit(w, parent, seed) {
  const child = withRandomSource(mulberry32(seed), () => new SoftBody(-1, 300, 210, parent));
  w.dispersal.inherit(child, parent);
  child.setNutrientField(w.state.nutrientField);
  child.setLightField(w.state.lightField);
  child.setParticles(w.state.particles);
  child.setSpatialGrid(w.state.spatialGrid);
  const step = w.dispersal.step;
  try {
    w.dispersal.step = () => [child];
    w.step();
  } finally {
    w.dispersal.step = step;
  }
  assert.equal(w.living.get(child.id), child);
  return child;
}

test('a second arm gain marks only the new copy and tracks its living cells by material address', async t => {
  const w = await basin(t);
  const parent = admit(w, w.living.get(19), 1);
  const b = admit(w, parent, 1);
  assert.deepEqual(b.planChange.ray, { from: 3, to: 4, source: 1, cells: 3 });
  assert.match(b.observation.change, /Gained a radial arm · 3 → 4 · \+3 inherited cells/);
  assert.equal(b.blueprintPoints.filter(p => p.frameRay).length, 6);
  const d = inspectDevelopment(b, w.rules);
  assert.deepEqual(d.rayCells, b.massPoints.slice(-3).map(p => b.massPoints.indexOf(p)));
  assert.equal(rings(draw(b, d)), 6);
  assert.match(draw(b, d), /Copied arm 1 · 3 of 3 new cells remain/);
  // A replacement at the old index and a different order after loss.
  b.massPoints.reverse();
  b.massPoints[0].policyOrigin = 'locus/9999/0';
  const changed = inspectDevelopment(b, w.rules);
  assert.deepEqual(changed.rayCells, [2, 1, -1]);
  assert.equal(rings(draw(b, changed)), 5);
  assert.match(draw(b, changed), /2 of 3 new cells remain/);
  assert.equal(rings(draw(b, { ...changed, rayCells: [0, 1, 999] })), 3);
  for (const invalid of [{ source: 0 }, { to: 5 }, { cells: 500 }]) {
    const planChange = { ray: { ...b.planChange.ray, ...invalid } };
    assert.equal(rings(draw(b, { ...changed, planChange })), 0);
  }
  // A descendant can inherit the marks without gaining a new arm.
  b.planChange = null;
  assert.equal(rings(draw(b, inspectDevelopment(b, w.rules))), 0);
  assert.equal(find(w).count, 1);
  assert.equal(find(w).body, parent);
});

test('the birth finder and a copied side branch survive a film seek and a history-free preview', async t => {
  const w = await basin(t);
  assert.equal(new Map(filters).get('extraRay'), 'Gained a radial arm');
  const dir = await mkdtemp(join(tmpdir(), 'extra-ray-'));
  const path = join(dir, 'birth.ngv'), writer = await openReviewWriter(path);
  t.after(async () => { await writer.abort(); await rm(dir, { recursive: true, force: true }); });
  await writer.capture(w);
  const b = admit(w, w.living.get(0), 4);
  assert.deepEqual(b.blueprintPoints.slice(-6).map(p => p.frameSite), [49, 50, 51, 52, 53, 61]);
  await writer.capture(w);
  await writer.finish();
  const { packet, transfer } = packView(w, b.id);
  const view = unpackDisplay(structuredClone(packet, { transfer }));
  for (const v of [w, view]) {
    assert.equal(find(v).count, 1);
    assert.equal(find(v).body.id, b.id);
    assert.equal(observeLife(v, 'extraRay', null, null, false, 'reshaped').count, 1);
    assert.equal(observeLife(v, 'armBuds').count, 0);
    assert.equal(observeLife(v, 'duplicatedArm').count, 0);
  }
  assert.equal(view.hasExtraRay, true);
  const film = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view: frame, detail } = await film.frame(i);
    assert.equal(find(frame).count, i);
    assert.ok(frame.population.every(b => !b.shape));
    if (i) {
      const d = (await detail(b.id)).development;
      assert.deepEqual(d.rayCells, view.development.rayCells);
      assert.equal(rings(draw(frame.living.get(b.id), d)), 12);
    }
  }
  const frozen = Object.create(w, { step: { value: undefined } });
  unpackDisplay(packView(frozen, b.id, view.buffers).packet, view);
  assert.equal(view.hasSeenMeal, false);
  assert.equal(find(view).count, 1);
  const n = w.population.length;
  for (const history of [false, true])
    assert.equal(activityBytes(n, RAY_RULES, history) - activityBytes(n, RAY_RULES - 1, history), Math.ceil(n / 8));

  // R140 stores seenMeal where R141 stores extraRay. Both the old bud
  // and meal filters must still work when reusing a newer display.
  const old = await basin(t, RAY_RULES - 1);
  packView(old);
  const bud = admit(old, old.living.get(4), 1);
  const part = (body, role) => body.massPoints.find(p => p.nodeType === role);
  const eater = old.population.find(body => part(body, NodeType.EYE) && part(body, NodeType.EATER));
  const observer = old.state.spatialGrid.observeFood;
  const food = { pos: { x: 40, y: 50 }, radius: 1 };
  observer.sight(eater, part(eater, NodeType.EYE), food);
  old.step();
  observer.bite(eater, part(eater, NodeType.EATER), food, 1);
  unpackDisplay(packView(old, null, view.buffers).packet, view);
  assert.equal(view.hasExtraRay, false);
  assert.equal(view.living.get(eater.id).seenMeal, true);
  assert.equal(view.living.get(bud.id).armBuds, true);
  assert.equal(find(view).count, 0);
});
