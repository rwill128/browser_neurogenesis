import assert from 'node:assert/strict';
import test from 'node:test';
import { metabolismPanel } from '../../sim-server/public/observatory/metabolismView.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const body = { massPoints: [0, 1].map(x => ({ pos: { x, y: 0 }, radius: 1, nodeType: 2 })), springs: [] };
const quote = { current: 14, reference: 4, matched: 10, cells: [9, 5] };
const data = { trait: .5, stock: .75, capacity: 1.5, reused: .5, fresh: 1.5, without: 28 };
const show = (recycling, rules = 119) => metabolismPanel(body, { ...quote, recycling }, undefined, rules);

test('the tank measures storage, the split bar measures demand, and only the energy rows share a price scale', () => {
  const html = show(data);
  assert.match(html, /Inherited trait 50%/);
  assert.match(html, /recover up to 45%/);
  assert.match(html, /0.8 of 1.5 units stored. Each second, 0.5 units reused and 1.5 fresh/);
  assert.match(html, /width="20" height="18.00"/);
  assert.match(html, /width="31.50" height="7"/);
  assert.match(html, /Here now<\/span>\s*<i><i style="width:50%.*<b>14<\/b>/);
  assert.match(html, /Without recycling<\/span>\s*<i><i style="width:100%.*<b>28<\/b>/);
  const empty = show({ ...data, stock: 0, reused: 0, fresh: 2, without: 7 });
  assert.match(empty, /Without recycling<\/span>\s*<i><i style="width:50%.*<b>7<\/b>/);
  assert.match(empty, /0 of 1.5 units stored/);
  assert.doesNotMatch(empty, /save[sd]? |savings/i);
});

test('the zero trait has no store, and an incomplete or stale observation cannot displace the original energy rows', () => {
  const bare = show({ trait: 0, stock: 0, capacity: 0, reused: 0, fresh: 2, without: 14 });
  assert.match(bare, /No store/);
  assert.match(bare, /entirely on fresh material/);
  assert.doesNotMatch(bare, /Without recycling|Infinity|NaN/);
  const legacy = show(undefined);
  assert.equal(show(data, 118), legacy);
  for (const key in data) {
    for (const bad of [NaN, Infinity, '<img>', -1, undefined, null])
      assert.equal(show({ ...data, [key]: bad }), legacy);
  }
  for (const bad of [{ trait: 1.1 }, { capacity: 1.4 }, { stock: 1.6 }, { stock: 0 }, { fresh: 2 }])
    assert.equal(show({ ...data, ...bad }), legacy);
});

test('the selected live and transported animal show the same change from collection to reuse', async t => {
  const w = await createBasin({ seed: 1321, habitat: 'archipelago', rules: 119, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0];
  b.surfaceGenes.recycling = .6;
  const before = inspectView(w, b.id).development.membrane.basal.recycling;
  assert.equal(before.stock, 0);
  assert.equal(before.reused, 0);
  w.step();
  const detail = inspectView(w, b.id), basal = detail.development.membrane.basal;
  assert.equal(basal.recycling.stock, b.massPoints.reduce((s,p) => s + p.reclaim, 0));
  assert.ok(basal.recycling.stock > 0 && basal.recycling.reused > 0);
  const live = metabolismPanel(b, basal, undefined, w.rules);
  assert.match(live, /Cell recycling/);
  const { packet, transfer } = packView(w, b.id);
  const view = unpackDisplay(structuredClone(packet, { transfer }));
  const render = () => metabolismPanel(view.living.get(b.id), view.development.membrane.basal, undefined, view.rules);
  assert.equal(render(), live);
  delete detail.development.membrane.basal.recycling;
  applyViewDetail(view, detail);
  assert.doesNotMatch(render(), /Cell recycling|Without recycling/);
  assert.match(render(), /Base upkeep/);
});
