import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { membranePanel } from '../../sim-server/public/observatory/membraneView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const row = (label, value) => label + ' ' + value;
const show = data => membranePanel(data, row, row);
const example = { optimum: .25, tuned: .5, depth: .5, conductance: .79, breadth: 0, plasticity: 1, affinity: .65 };

test('three comparable depths keep inherited and acquired settings distinct from measured transport', () => {
  const html = show(example);
  assert.match(html, /Inherited best depth 25%, current best depth 50%, mean depth under cells 50%/);
  assert.match(html, /Mean conductance 79% of peak/);
  assert.match(html, /Breadth 0%.*Plasticity 100%.*Affinity 65%/);
  assert.match(html, /12% to base cell upkeep/);
  assert.match(show({ ...example, tuned: .999, depth: .001 }), /current best depth &gt;99%, mean depth under cells &lt;1%/);
  assert.equal(show(undefined), '');
  for (const k of Object.keys(example))
    for (const value of [undefined, -1, 1.01, NaN, '<svg>', '0.5']) assert.equal(show({ ...example, [k]: value }), '');
});

function inspector(t) {
  const pane = {};
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  return (w, id) => {
    details(w, w.living.get(id), false);
    return pane.innerHTML.match(/<section class="block">\s*<div class="sectionhead"><h2>Cell membranes<\/h2>[\s\S]*?<\/section>/)?.[0] ?? '';
  };
}

async function basin(t, rules) {
  const w = await createBasin({ seed: 11, rules, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('a reused view clears absent data and a pending selection never borrows another membrane', async t => {
  const render = inspector(t), w = await basin(t, 105);
  const [a, b] = w.population;
  const packet = packView(w, a.id).packet;
  assert.equal(render(w, a.id), '');
  assert.equal(packet.detail.development.membrane, undefined);
  const view = unpackDisplay(packet);
  view.development = { ...view.development, membrane: example };
  assert.equal(render(view, a.id), '');
  assert.equal(render(view, b.id), '');
  unpackDisplay(packet, view);
  assert.equal(render(view, a.id), '');
});

test('the selected membrane matches direct, worker and film observations across a backward seek', async t => {
  const render = inspector(t), w = await basin(t, 106), b = w.population[0];
  const dir = await mkdtemp(join(tmpdir(), 'ng-membrane-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, 'membrane.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const panels = [];
  w.state.depthField.fill(.75);
  b.surfaceGenes.optimum = b.tunedDepth = .25;
  b.surfaceGenes.plasticity = 1;
  for (const steps of [0, 12]) {
    for (let i = 0; i < steps; i++) await w.step();
    const view = unpackDisplay(packView(w, b.id).packet);
    const html = render(w, b.id);
    assert.match(html, /Inherited best depth 25%, current best depth .*mean depth under cells 75%/);
    assert.equal(render(view, b.id), html);
    panels.push(html);
    await writer.capture(w);
  }
  assert.ok(b.tunedDepth > .25);
  assert.notEqual(panels[0], panels[1]);
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view, detail } = await movie.frame(i);
    applyViewDetail(view, await detail(b.id));
    assert.equal(render(view, b.id), panels[i]);
  }
});
