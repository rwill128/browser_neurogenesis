import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { inspectRenewal, renewalPanel } from '../../sim-server/public/observatory/renewalView.mjs';
import { metabolismPanel } from '../../sim-server/public/observatory/metabolismView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function animal() {
  return {
    surfaceGenes: { renewal: .75 }, energyCostFromRenewal: 12.5,
    massPoints: [
      { ageTicks: 5100, maxAgeTicks: 5100, renewedTicks: 25, renewalStep: .25, nodeType: 3 },
      { ageTicks: 5300, maxAgeTicks: 5200, renewedTicks: 250.5, renewalStep: 0, nodeType: 6 },
      { ageTicks: 0, maxAgeTicks: 5000, nodeType: 7 },
    ].map((p, x) => ({ ...p, radius: 1, pos: { x, y: 1 } })),
    springs: [],
  };
}

test('renewal compares elapsed age to wear and counts only surviving cells, without billing the subtotal twice', () => {
  const body = animal(), renewal = inspectRenewal(body, 143);
  assert.deepEqual(renewal, { trait: .75, spent: 12.5, active: 1, beyond: 2, cells: 3,
    witness: { index: 1, age: 5300, life: 5200, delayed: 250.5 } });
  const costs = { structure: 28, neural: 1, optics: 1, action: 0, other: 0 };
  const html = metabolismPanel(body, { cells: [1, 1, 1], current: 3, matched: 3, reference: 3, renewal }, costs, 143);
  assert.match(html, /Renewal and organ costs are extra/);
  assert.match(html, /Cell 2 · Eye. Age 5,300 ticks. Wear 5,049.5 of 5,200 ticks/);
  assert.match(html, /250.5 ticks of wear postponed/);
  assert.match(html, /Lifetime renewal.*12.5 energy/);
  assert.match(html, /Lifetime tissue costs.*30 energy/);
  assert.doesNotMatch(html, /42.5 energy/);
  body.massPoints.splice(0, 2);
  const after = renewalPanel(body, inspectRenewal(body, 143), 143);
  assert.match(after, /12.5 energy/);
  assert.doesNotMatch(after, /<svg|Cell 2/);
  assert.equal(renewalPanel(body, renewal, 143), '');
});

test('earlier rules, omitted and invalid film data never invent a renewal record', () => {
  const b = animal(), good = inspectRenewal(b, 143);
  assert.equal(inspectRenewal(b, 142), undefined);
  assert.equal(renewalPanel(b, good, 142), '');
  for (const receipt of [undefined, {}, { ...good, spent: '<img>' }, { ...good, beyond: 4 },
    { ...good, active: -1 }, { ...good, witness: undefined }, { ...good, trait: 1.1 },
    ...[{ index: 3 }, { life: 0 }, { delayed: Infinity }, { delayed: 100 }, { age: 'bad' }]
      .map(bad => ({ ...good, witness: { ...good.witness, ...bad } }))])
    assert.equal(renewalPanel(b, receipt, 143), '');
  delete b.surfaceGenes.renewal;
  assert.equal(inspectRenewal(b, 143), undefined);
});

test('the selected-cell comparison survives a worker transfer and both directions of film seeking', async (t) => {
  const w = await createBasin({ rules: 143, seed: 1321, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-renewal-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'age.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const b = w.population[0], p = b.massPoints[0];
  b.surfaceGenes.renewal = .9;
  b.surfaceGenes.recycling = .8;
  // Put one test cell exactly one step from expiry. The real energy
  // budget, local material store and aging pass decide the next frame.
  Object.assign(p, { ageTicks: 4000, maxAgeTicks: 4001, reclaim: .8 });
  const frames = [];
  for (let i = 0; i < 2; i++) {
    if (i) w.step();
    const { membrane, expenses } = inspectView(w, b.id).development;
    const html = metabolismPanel(b, membrane.basal, expenses, w.rules);
    const { packet, transfer } = packView(w, b.id);
    const view = unpackDisplay(structuredClone(packet, { transfer }));
    const d = view.development;
    assert.deepEqual(d.membrane.basal.renewal, membrane.basal.renewal);
    assert.equal(metabolismPanel(view.living.get(b.id), d.membrane.basal, d.expenses, view.rules), html);
    frames.push({ data: membrane.basal.renewal, html });
    await writer.capture(w);
  }
  await writer.finish();
  assert.match(frames[0].html, /No renewal paid yet/);
  assert.equal(frames[0].data.witness, undefined);
  assert.equal(frames[1].data.beyond, 1);
  assert.equal(frames[1].data.active, 1);
  assert.ok(frames[1].data.spent > 0);
  assert.equal(frames[1].data.witness.delayed, p.renewedTicks);
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view, detail } = await movie.frame(i);
    applyViewDetail(view, await detail(b.id));
    const d = view.development;
    assert.deepEqual(d.membrane.basal.renewal, frames[i].data);
    assert.equal(metabolismPanel(view.living.get(b.id), d.membrane.basal, d.expenses, view.rules), frames[i].html);
  }
});
