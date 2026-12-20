import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { metabolismPanel } from '../../sim-server/public/observatory/metabolismView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const body = { massPoints: [0, 1].map(x => ({ pos: { x, y: 0 }, radius: 1, nodeType: 2 })), springs: [] };
const pose = { current: 4, reference: 5, matched: 2, cells: [2, 2],
  recycling: { trait: .5, stock: .75, capacity: 1.5, reused: 1, fresh: 1, without: 6 } };
const bill = { cells: 4, shared: 3, reused: 1/60, delivered: 2/60, unmet: 1/60 };
const show = (lastExchange, rules = 120) => metabolismPanel(body, { ...pose, lastExchange }, undefined, rules);

test('last step uses the billed mesh and delivered material, alongside current tissue and stock', () => {
  const html = show(bill);
  assert.match(html, /estimates for the current pose/);
  assert.match(html, /0.8 of 1.5 units stored now/);
  assert.match(html, /Last step’s needs · Reused 25% · Fresh 50% · Unmet 25%/);
  assert.match(html, /3 of 4 cells/);
  assert.match(html, /width="76.50" height="7" fill="#81c3f6"/);
  assert.match(html, /costs energy even when none arrives/);
  assert.match(show({ ...bill, reused: 0, delivered: 0, unmet: 4/60 }), /Reused 0% · Fresh 0% · Unmet 100%/);
});

test('missing or damaged receipts never substitute a quote, and R119 keeps its rate split', () => {
  const absent = show(undefined);
  assert.match(absent, /No exchange recorded/);
  assert.doesNotMatch(absent, /Unmet|Shared a tile|units reused/);
  for (const bad of [{ cells: 2 }, { shared: 5 }, { shared: .5 }, { reused: NaN }, { unmet: -1 },
    { delivered: .1 }, { cells: '<img>' }, { shared: null }, { extra: true }])
    assert.equal(show({ ...bill, ...bad }), absent);
  assert.equal(show(bill, 119), show(undefined, 119));
  assert.match(show(bill, 119), /Each second, 1 units reused and 1 fresh/);
  assert.doesNotMatch(show(bill, 119), /Last step|Shared a tile/);
});

test('live, transferred and recorded details keep a detached bill, including seeks back to birth', async t => {
  const w = await createBasin({ seed: 1321, habitat: 'archipelago', rules: 120, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-draw-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, 'draw.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const b = w.population[0], frames = [];
  for (let i = 0; i < 3; i++) {
    if (i) w.step();
    const quote = inspectView(w, b.id).development.membrane.basal;
    assert.deepEqual(quote.lastExchange, b.lastExchange);
    if (i) assert.notEqual(quote.lastExchange, b.lastExchange);
    const { packet, transfer } = packView(w, b.id);
    const view = unpackDisplay(structuredClone(packet, { transfer }));
    assert.deepEqual(view.development.membrane.basal, quote);
    frames.push(quote);
    await writer.capture(w);
  }
  await writer.finish();
  assert.equal(frames[0].lastExchange, undefined);
  // Collection after the first bill affects the pose quote, never the bill just paid.
  assert.equal(frames[1].lastExchange.reused, 0);
  assert.ok(frames[1].recycling.reused > 0 && frames[2].lastExchange.reused > 0);
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [2, 0, 1, 2]) {
    const { view, detail } = await movie.frame(i);
    applyViewDetail(view, await detail(b.id));
    assert.deepEqual(view.development.membrane.basal, frames[i]);
  }
});
