import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectExpenses, metabolismPanel } from '../../sim-server/public/observatory/metabolismView.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';

const q = { current: 14, matched: 9, reference: 3, cells: [12, 2] };
const pack = { structure: 8, neural: 3, optics: 1, action: 42, other: 4 };
const points = [0, 1].map(i => ({ pos: { x: 238 + 4*i, y: 90 }, nodeType: 6, radius: 2 }));
const body = { massPoints: points, springs: [{ p1: points[0], p2: points[1] }] };

test('the lifetime bill counts each organ and each kind of muscle expense once', () => {
  const b = { energyCostFromActuationUpkeep: 20, energyCostFromActuationEvents: 22 };
  for (const [k, n] of Object.entries({ Base: 8, Neuron: 3, Eye: 1, Swimmer: 3, Jet: 4,
    Grabbing: 5, Attractor: 6, Repulsor: 7, Emitter: 1, Eater: 0, Predator: 0, Photosynthetic: 3 }))
    b['energyCostFrom' + k + 'Nodes'] = n;
  b.energyCostFromMuscleTension = 8;
  b.energyCostFromMuscleWork = 9;
  assert.deepEqual(inspectExpenses(b, 118), pack);
  const html = metabolismPanel(body, q, pack, 118);
  assert.match(html, /58 energy/);
  assert.match(html, /Cell 1 · Eye · 12 energy\/s/);
  assert.match(html, /Cell 2 · Eye · 2 energy\/s/);
  assert.doesNotMatch(html, /primary eye/);
  assert.match(metabolismPanel(body, q, pack, 117), /primary eye/);
  b.energyCostFromEyeNodes = NaN;
  assert.equal(inspectExpenses(b, 118), undefined);
});

test('an old film or incomplete selection cannot manufacture a tissue reading', () => {
  for (const bad of [undefined, null, {}, { ...q, cells: [14] }, { ...q, cells: [1, 2] },
    { ...q, cells: [15, -1] }, { ...q, matched: 15 }, { ...q, reference: '<img>' }, { ...q, current: Infinity }])
    assert.equal(metabolismPanel(body, bad, pack, 118), '');
  assert.equal(metabolismPanel(body, q, pack, 105), '');
  assert.doesNotMatch(metabolismPanel(body, q, { ...pack, optics: '<a>' }, 118), /Lifetime tissue costs|<a>/);
  assert.match(metabolismPanel(body, { ...q, cells: [7, 7] }, undefined, 118), /Each cell/);
});

test('inspection and jump link use only the animal selected in this frame', async t => {
  const w = await createBasin({ gpu: false, rules: 118, seed: 11, habitat: 'archipelago' });
  t.after(() => w.dispose());
  const pane = {};
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  for (let i = 0; i < 6; i++) w.step();
  const [a, b] = w.population;
  const view = unpackDisplay(packView(w, a.id).packet);
  function render(world, id) {
    details(world, world.living.get(id), false);
    return pane.innerHTML;
  }
  const panel = /<section class="block metabolism"[\s\S]*?<\/section>/;
  const direct = render(w, a.id).match(panel)?.[0];
  assert.ok(direct && direct.includes('Lifetime tissue costs'));
  assert.equal(render(view, a.id).match(panel)[0], direct);
  assert.match(pane.innerHTML, /aria-controls="upkeep"/);
  assert.doesNotMatch(render(view, b.id), /upkeep-link|cost-map/);
  delete view.development.membrane.basal;
  assert.doesNotMatch(render(view, a.id), /upkeep-link|cost-map/);
});
