import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { expectationPanel, inspectExpectation } from '../../sim-server/public/observatory/expectationView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const reading = (label, value) => label + ' ' + value;
const render = (nd, rules = 121) => expectationPanel(nd, rules, reading);
const make = rules => createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
const brain = (w, id) => w.living.get(id).brain.brainNode.neuronData;

test('signed error uses the settled learned forecast and both RMS errors cover the same ticks', () => {
  const e = { last: -.5, error2: 16, base2: 36, count: 4, pending: 7, offset: 1 };
  const nd = { lastReward: .75, lastForecast: .25, expectation: e };
  const chart = render(nd);
  assert.match(chart, /Observed − learned \+1\.250/);
  assert.match(chart, /RMS error over 4 ticks/);
  assert.match(chart, /Prior mean 3\.000 · Learned 2\.000/);
  assert.match(chart, /−0\.500/);
  assert.match(chart, /\+0\.750/);
  assert.match(render({ ...nd, lastReward: -.75 }), /Observed − learned −0\.250/);
  assert.deepEqual(inspectExpectation(nd, 121), { count: 4, last: -.5, error2: 16, base2: 36 });
  assert.equal(inspectExpectation(nd, 120), undefined);
  const legacy = render(nd, 120);
  assert.match(legacy, /Expected before acting 0\.250Difference 0\.500/);
  assert.doesNotMatch(legacy, /learned|RMS/);
});

test('empty, absent and invalid readings cannot look like perfect predictions', () => {
  const nd = { lastReward: 0, lastForecast: 0, expectation: { count: 1, last: 0, error2: 0, base2: 0 } };
  assert.match(render(nd), /RMS error over 1 tick in this brain/);
  assert.doesNotMatch(render(nd), /NaN|Infinity/);
  for (const fields of [
    { expectation: undefined }, { lastReward: null }, { lastForecast: undefined },
    { lastReward: 1 }, ...[{ count: -2 }, { count: 1.5 }, { last: null }, { base2: NaN },
      { error2: Infinity }, { last: '<script>' }].map(bad => ({ expectation: { ...nd.expectation, ...bad } })),
  ]) assert.doesNotMatch(render({ ...nd, ...fields }), /<svg|<script>|RMS|NaN|Infinity/);
});

test('selected forecasts agree live, in worker packets and on backward seeks in a real recording', async t => {
  const w = await make(121);
  t.after(() => w.dispose());
  const id = w.population.find(b => b.brain?.brainNode?.neuronData?.outputVectorSize).id;
  const pane = {};
  globalThis.document = { getElementById: name => name === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  const neural = view => {
    details(view, view.living.get(id), false);
    return pane.innerHTML.match(/<h2>Neural activity<\/h2>[\s\S]*?<\/section>/)[0];
  };
  const dir = await mkdtemp(join(tmpdir(), 'ng-expectation-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, 'expectation.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const packets = [], panels = [];
  for (const tick of [0, 1, 8]) {
    while (w.tick < tick) w.step();
    const before = await digest(w);
    panels.push(neural(w));
    const { packet, transfer } = packView(w, id);
    packets.push(structuredClone(packet, { transfer }));
    await writer.capture(w);
    assert.equal(await digest(w), before);
  }
  await writer.finish();
  assert.doesNotMatch(panels[0], /RMS error/);
  assert.match(panels[1], /No energy forecast has settled/);
  assert.match(panels[2], /RMS error over 7 ticks/);
  const snapshot = packets[2].detail.neural.expectation;
  assert.notEqual(snapshot.last, brain(w, id).expectation.pending);
  assert.deepEqual(Object.keys(snapshot).sort(), ['base2', 'count', 'error2', 'last']);
  const captured = inspectView(w, id);
  w.step();
  assert.deepEqual(captured.neural.expectation, snapshot);
  const movie = await openReview(new Blob([await readFile(path)]));
  let proxy;
  for (const i of [2, 0, 1, 2]) {
    proxy = unpackDisplay(packets[i], proxy);
    const { view, detail } = await movie.frame(i);
    applyViewDetail(view, await detail(id));
    for (const replay of [proxy, view]) {
      assert.deepEqual(brain(replay, id).expectation, packets[i].detail.neural.expectation);
      assert.equal(neural(replay), panels[i]);
    }
  }
  const incomplete = structuredClone(captured);
  delete incomplete.neural.lastReward;
  applyViewDetail(proxy, incomplete);
  assert.equal(brain(proxy, id).lastReward, undefined);
  assert.doesNotMatch(neural(proxy), /RMS error/);
  delete captured.neural.expectation;
  applyViewDetail(proxy, captured);
  assert.equal(brain(proxy, id).expectation, undefined);
  assert.doesNotMatch(neural(proxy), /RMS error/);
  const legacy = await make(120);
  t.after(() => legacy.dispose());
  for (let i = 0; i < 3; i++) legacy.step();
  unpackDisplay(packets[2], proxy);
  const old = packView(legacy, id).packet;
  assert.ok(!('expectation' in old.detail.neural));
  unpackDisplay(old, proxy);
  assert.equal(brain(proxy, id).expectation, undefined);
  assert.match(neural(proxy), /Expected before acting/);
});
