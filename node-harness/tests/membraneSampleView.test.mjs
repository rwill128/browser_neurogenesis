import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MEMBRANE_SLOT } from '../../sim-server/public/full-sim/js/classes/membraneSense.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { lastMembraneSample } from '../../sim-server/public/observatory/membraneHistory.mjs';
import { membraneSignals } from '../../sim-server/public/observatory/membraneSampleView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const example = {
  tick: 41,
  cells: [[3, -3, 0, 2, 0, 0, .83], [6, 2, 4, 2, null, null, null], [7, 5, 0, 2, .312, .43, .24]],
  links: [[0, 1], [1, 2]],
};

test('the measured unwrapped pose uses the same scale on both axes and a fixed response scale', () => {
  const result = membraneSignals(example, 128, 45, 27);
  assert.equal(result.range, '0.000–0.312');
  assert.match(result.html, /Tick 41/);
  assert.match(result.html, /Ring around Cell 3 · Jet/);
  assert.match(result.html, /Nutrients <b>0.43.*Depth <b>24%/s);
  assert.doesNotMatch(result.html, /data-sensor="1"/);
  const coords = [...result.html.matchAll(/<circle cx="([.\d]+)" cy="([.\d]+)" r="([.\d]+)"/g)];
  const [a, b, c] = coords;
  assert.ok(Math.abs((+c[1] - a[1]) / (+b[2] - a[2]) - 2) < .001);
  const picture = { dataset: { sampleKey: '27/3,6,7' } }, map = {}, name = {};
  picture.querySelector = k => k === '.sense-map' ? map : k === '.sense-picker span' ? name : null;
  result.bind(picture);
  picture.onclick({ target: { closest: s => s === '[data-step-cell]' ? { dataset: { stepCell: '-1' } } : null } });
  assert.equal(name.textContent, 'Cell 1 · Neuron', 'skip eyes but retain a true zero');
  assert.match(map.innerHTML, /Nutrients <b>0.00/);
  assert.match(membraneSignals(example, 128, 46, 27, picture).html, /Ring around Cell 1/);
  assert.match(membraneSignals(example, 128, 46, 28, picture).html, /Ring around Cell 3/);
  const flat = structuredClone(example);
  flat.cells[0][4] = .312;
  const fill = html => html.match(/data-sensor="2" fill="([^"]+)"/)[1];
  assert.equal(fill(result.html), fill(membraneSignals(flat, 128, 45, 27).html));
});

test('a missing, future, legacy or malformed sample cannot produce a membrane reading', () => {
  const render = d => membraneSignals(d, 128, 42, 27);
  assert.equal(membraneSignals(example, 127, 42, 27), undefined);
  for (const data of [null, {}, { ...example, tick: 0 }, { ...example, tick: 43 },
    { ...example, links: [[0, 3]] }, { ...example, links: [[0, 0]] },
    { tick: 1, cells: [example.cells[1]], links: [] }]) assert.equal(render(data), undefined);
  for (const [i, k, value] of [[0, 0, 10], [1, 4, 0], [0, 1, '<img>'], [0, 2, NaN], [0, 3, 0],
    [0, 4, 1.01], [2, 5, -1], [2, 6, Infinity], [2, 4, null]]) {
    const bad = structuredClone(example);
    bad.cells[i][k] = value;
    assert.equal(render(bad), undefined);
  }
});

async function start(t, rules = 128) {
  const world = await createBasin({ rules, seed: 1321, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => world.dispose());
  return world;
}

test('the selected value is the actual neural input before uptake, independent of displayed water or later tissue', async t => {
  const w = await start(t), b = w.living.get(8);
  const pose = b.massPoints.map(p => [p.nodeType, p.pos.x, p.pos.y, p.radius]);
  const first = packView(w, b.id).packet;
  assert.equal(first.detail.development.membraneSample, undefined);
  w.step();
  const sample = inspectView(w, b.id).development.membraneSample;
  assert.deepEqual(sample.cells.map(c => c.slice(0,4)), pose);
  assert.ok(sample.cells.some(c => c[0] === NodeType.EYE));
  const input = b.brain.brainNode.neuronData.pendingState;
  for (const [i, c] of sample.cells.entries()) {
    if (c[0] === NodeType.EYE) assert.deepEqual(c.slice(4), [null, null, null]);
    else assert.equal(c[4], input[input.length - (sample.cells.length - i) * ORGAN_INPUTS + MEMBRANE_SLOT]);
  }
  const original = structuredClone(sample);
  sample.cells[0][4] = -1;
  sample.links[0].reverse();
  b.massPoints[0].pos.x += 14;
  w.state.nutrientField.fill(0);
  assert.deepEqual(lastMembraneSample(w, b), original, 'the observation retains its own pose, joints and local readings');
  const next = packView(w, null).packet;
  assert.equal(next.detail, null);
  const view = unpackDisplay(next);
  applyViewDetail(view, inspectView(w, b.id));
  assert.deepEqual(view.development.membraneSample, original);
  unpackDisplay(first, view);
  assert.equal(view.development.membraneSample, undefined);
  const old = await start(t, 127);
  packView(old);
  old.step();
  assert.equal(inspectView(old, b.id).development.membraneSample, undefined);
});

test('the jump and miniature follow the selected detail through a real recording and backward seek', async t => {
  const w = await start(t), id = 8;
  const pane = {};
  globalThis.document = { getElementById: name => name === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  function render(view, who = id) {
    details(view, view.living.get(who), false);
    const html = pane.innerHTML.match(/<section class="block" id="membraneSignals"[\s\S]*?<\/section>/)?.[0];
    assert.equal(pane.innerHTML.includes('aria-controls="membraneSignals"'), !!html);
    return html;
  }
  const dir = await mkdtemp(join(tmpdir(), 'ng-membrane-map-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'sensed.ngv'), writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  const expected = [];
  for (const tick of [0, 1, 4]) {
    while (w.tick < tick) w.step();
    const before = await digest(w);
    const view = unpackDisplay(packView(w, id).packet);
    const html = render(view);
    assert.equal(!!html, tick > 0);
    assert.equal(html, render(w));
    assert.equal(render(view, id + 1), undefined);
    expected.push(html);
    await writer.capture(w);
    assert.equal(await digest(w), before);
  }
  await writer.finish();
  const review = await openReview(new Blob([await readFile(file)]));
  for (const i of [2, 0, 1, 2]) {
    const { view, detail } = await review.frame(i);
    applyViewDetail(view, await detail(id));
    assert.equal(render(view), expected[i]);
  }
});
