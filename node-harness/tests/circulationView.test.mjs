import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { debitCell } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { tissueColor } from '../../sim-server/public/observatory/tissues.mjs';
import { circulationPanel, inspectCirculation } from '../../sim-server/public/observatory/circulationView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function chain() {
  // One continuous local pose across the periodic seam.
  const massPoints = [-4, 4, 12].map((x, i) => ({ pos: { x, y: 3 }, radius: 4, localReserve: [1, .001, 4][i] }));
  const springs = massPoints.slice(1).map((p2, i) => ({ p1: massPoints[i], p2 }));
  return { massPoints, springs };
}
const show = (b, levels, rules = 110) => circulationPanel(b, levels, (k, v) => k + ' ' + v, rules);

test('a reserve snapshot preserves mesh order and the diagram compares fill area with the fullest cell', () => {
  const b = chain(), levels = inspectCirculation(b, 110);
  b.massPoints[1].localReserve = 6;
  assert.deepEqual(levels, [1, .001, 4]);
  const html = show(b, levels);
  assert.match(html, /Lowest · cell 2 &lt;0.01/);
  assert.match(html, /Fullest · cell 3 4.00/);
  assert.match(html, /<title>Cell 1 · 1.00 energy<\/title>/);
  const fills = [...html.matchAll(/<circle cx="([^"]+)" cy="[^"]+" r="([^"]+)" [^>]*fill-opacity=/g)];
  assert.equal(fills.length, 3);
  assert.ok(+fills[0][1] < +fills[1][1] && +fills[1][1] < +fills[2][1]);
  assert.ok(Math.abs(2 * +fills[0][2] - +fills[2][2]) < .02);
  assert.match(show(b, [0, 2, 4]), /Lowest · cell 1 0.00/);
});

test('missing, incomplete, invalid or old readings cannot label a cell, and negligible contrasts stay hidden', () => {
  const b = chain();
  assert.equal(inspectCirculation(b, 109), undefined);
  assert.equal(show(b, [0, 1, 2], 109), '');
  for (const levels of [undefined, null, {}, [], [0, 1], [0, 1, 2, 3], [0, 0, 0], [1, 1.009, 1]])
    assert.equal(show(b, levels), '');
  for (const value of [undefined, NaN, Infinity, -1, null, '2', '<svg>']) {
    b.massPoints[1].localReserve = value;
    assert.equal(inspectCirculation(b, 110), undefined);
    assert.equal(show(b, [0, value, 2]), '');
  }
  for (const p of b.massPoints) delete p.localReserve;
  assert.equal(inspectCirculation(b, 110), undefined);
  b.massPoints[1].radius = 0;
  assert.equal(show(b, [0, 1, 2]), '');
  b.massPoints[1].radius = 4;
  b.massPoints[1].pos.x = Infinity;
  assert.equal(show(b, [0, 1, 2]), '');
});

test('local work map identifies the actual tissues and makes no claim about what drained them', () => {
  const b = chain();
  const types = [N.EYE, N.JET, N.PHOTOSYNTHETIC];
  b.massPoints.forEach((p,i) => { p.nodeType = types[i]; });
  const map = show(b, [1, 0, 4], 151);
  assert.match(map, /id="cellReserves"/);
  assert.match(map, /5.00 energy/);
  assert.match(map, /Lowest · Jet 2 0.00/);
  assert.match(map, /Fullest · Chloroplast 3 4.00/);
  assert.match(map, /<title>Eye 1 · 1.00 energy<\/title>/);
  assert.equal((map.match(/stroke-width="1.6"/g) ?? []).length, 2);
  for (const type of types) assert.ok(map.includes('fill="' + tissueColor(type) + '"'));
  assert.doesNotMatch(map, /After contact|bite|fang|NaN/);
  const past = show(b, [1, 0, 4], 150);
  assert.match(past, /After contact/);
  assert.doesNotMatch(past, /id="cellReserves"|spend energy/);
});

test('nearly even, empty and single-cell reserves are readable without false extremes', () => {
  const b = chain();
  for (const levels of [[1, 1, 1], [5, 5.02, 5], [0, 0, 0]]) {
    const map = show(b, levels, 151);
    assert.match(map, /Average per cell/);
    assert.doesNotMatch(map, /stroke-width="1.6"|Lowest|Fullest|NaN|Infinity/);
  }
  for (const levels of [[1, 2], [0, NaN, 3], [1, -1, 2], [0, Infinity, 1]]) {
    assert.equal(show(b, levels, 151), '');
  }
  b.massPoints.length = 1;
  b.massPoints[0].nodeType = N.EATER;
  const solo = show(b, [.125], 151);
  assert.match(solo, /Mouth 1 0.13 energy/);
  assert.doesNotMatch(solo, /<svg|Lowest|Fullest/);
});

async function basin(t, rules) {
  const w = await createBasin({ seed: 11, scale: 1, rules, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

function inspector(t) {
  const pane = {};
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  return (view, id, full = false) => {
    details(view, view.living.get(id), false);
    if (full) return pane.innerHTML;
    return pane.innerHTML.match(/<section class="block circulation">[\s\S]*?<\/section>/)?.[0] ?? '';
  };
}

test('R151 links the live reserve map and impaired cell details without a bite history', async t => {
  const w = await basin(t, 151), render = inspector(t);
  const b = w.population.find(body => body.massPoints.length > 1);
  const levels = b.massPoints.map((p,i) => p.localReserve = i ? 40 : 1);
  const view = unpackDisplay(packView(w,b.id).packet);
  assert.deepEqual(view.development.circulation,levels);
  for (const source of [w,view]) {
    const html = render(source,b.id,true);
    assert.match(html,/aria-controls="cellReserves"[\s\S]*?1 inactive/);
    assert.ok(html.indexOf('id="cellReserves"') > 0 && html.indexOf('id="cellReserves"') < html.indexOf('id="cellPower"'));
  }
  for (const p of b.massPoints) p.localReserve = 40;
  unpackDisplay(packView(w,b.id,view.buffers).packet,view);
  const healthy = render(view,b.id,true);
  assert.match(healthy,/aria-controls="cellReserves"/);
  assert.match(healthy,/Average per cell/);
  assert.doesNotMatch(healthy,/id="cellPower"/);
  delete view.development.circulation;
  assert.doesNotMatch(render(view,b.id,true),/cellReserves/);
});

test('changing selection or reusing a packet from R109 cannot retain a previous distribution', async t => {
  const w = await basin(t, 110), [a, b] = w.population, render = inspector(t);
  a.massPoints.forEach((p, i) => { p.localReserve = i; });
  const view = unpackDisplay(packView(w, a.id).packet);
  assert.match(render(view, a.id), /Cell reserves/);
  assert.equal(render(view, b.id), '');
  applyViewDetail(view, inspectView(w, b.id));
  assert.equal(render(view, b.id), '');
  applyViewDetail(view, inspectView(w, a.id));
  assert.ok(view.development.circulation);
  const old = await basin(t, 109);
  unpackDisplay(packView(old, a.id).packet, view);
  assert.equal(view.development.circulation, undefined);
  view.development.circulation = a.massPoints.map(p => p.localReserve);
  assert.equal(render(view, a.id), '');
});

test('selected details agree across live, worker and indexed recording seeks before and after a local withdrawal', async t => {
  const w = await basin(t, 110), b = w.population[0], render = inspector(t);
  const dir = await mkdtemp(join(tmpdir(), 'ng-circulation-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, 'cell.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  // Film geometry is Float32. Compare the actual cell readings independently of SVG rounding.
  const labels = view => render(view, b.id).match(/<title>Cell [^<]+<\/title>/g) ?? [];
  const samples = [];
  for (let tick = 0; tick < 3; tick++) {
    if (tick) w.step();
    if (tick === 1) {
      const share = b.creatureEnergy / b.massPoints.length;
      debitCell(b, b.massPoints[1], share, share);
      b.creatureEnergy -= share;
    }
    const levels = tick ? b.massPoints.map(p => p.localReserve) : undefined;
    const titles = labels(w);
    assert.equal(titles.length, tick ? b.massPoints.length : 0);
    assert.deepEqual(inspectView(w, b.id).development.circulation, levels);
    const { packet, transfer } = packView(w, b.id);
    const worker = unpackDisplay(structuredClone(packet, { transfer }));
    assert.deepEqual(worker.development.circulation, levels);
    assert.deepEqual(labels(worker), titles);
    samples.push({ levels, titles });
    await writer.capture(w);
  }
  await writer.finish();
  assert.equal(samples[1].levels[1], 0);
  assert.ok(samples[2].levels[1] > 0);
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [2, 0, 1, 2]) {
    const { view, detail } = await movie.frame(i);
    applyViewDetail(view, await detail(b.id));
    assert.deepEqual(view.development.circulation, samples[i].levels);
    assert.deepEqual(labels(view), samples[i].titles);
  }
});
