import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { lossCounts } from '../../sim-server/public/observatory/structuralLoss.mjs';
import { structuralView, SUPPORT_PIN, markSupport, matchesSupport } from '../../sim-server/public/observatory/structuralView.mjs';
import { plotSupport } from '../../sim-server/public/observatory/supportMarks.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function line() {
  const massPoints = [0, 1, 7, 3, 6].map((nodeType, i) => ({
    nodeType, radius: 1, pos: { x: 2.5 * i - 2, y: i % 2 }, neuronData: { isBrain: i === 3 },
  }));
  const springs = massPoints.slice(1).map((p2, i) => ({ p1: massPoints[i], p2 }));
  return { id: 1, massPoints, springs };
}

function bind(view) {
  const result = {}, title = {}, reset = { setAttribute(name, value) { this[name] = value; } };
  const section = {
    dataset: { supportKey: view.html.match(/data-support-key="([^"]+)"/)[1], tested: view.html.match(/data-tested="(\d+)"/)[1] },
    querySelector: name => ({ '.support-result': result, '.sense-picker span': title, '[data-support-reset]': reset })[name],
  };
  view.bind(section);
  const click = dataset => section.onclick({ target: { closest: () => ({ dataset }) } });
  return { click, section, result, title, reset };
}

test('the diagram counts only collateral loss and shows roles on the shed side of an equal split', () => {
  const body = line(), before = structuredClone(body);
  const { html, summary } = structuralView(body, 9);
  assert.equal(summary, '#3 · 2 at risk');
  assert.match(html, /If Cell 3 · Jet expired, 2 other cells would be shed and 2 kept/);
  assert.match(html, /Central neuron #4 · Eye #5/);
  assert.doesNotMatch(html, /Fang #1|Jet #3/);
  assert.match(html, /aria-label="Test previous cell"/);
  assert.match(html, /aria-label="Test next cell"/);
  assert.equal(html.match(/data-support-cell=/g).length, 5);
  assert.equal(html.match(/<path class=/g).length, 4);
  assert.deepEqual(body, before);
  body.springs.push({ p1: body.massPoints[4], p2: body.massPoints[0] });
  const cycle = structuralView(body, 143);
  assert.equal(cycle.summary, 'No split');
  assert.match(cycle.html, /No other cells would be shed/);
});

test('point and keyboard controls test the displayed mesh even after proxy reuse and reset after growth or seeking', () => {
  const body = line(), view = structuralView(body, 143, { added: 1 });
  const { click, section, result, title, reset } = bind(view);
  body.massPoints[0].nodeType = 9;
  body.springs.length = 0;
  click({ supportCell: '0' });
  assert.equal(title.textContent, 'Cell 1 · Fang');
  assert.match(result.innerHTML, /No other cells would be shed/);
  click({ supportStep: '-1' });
  assert.equal(title.textContent, 'Cell 5 · Eye');
  click({ supportStep: '1' });
  click({ supportStep: '1' });
  assert.equal(title.textContent, 'Cell 2 · Mouth');
  assert.match(result.innerHTML, /Shed with it<\/b> Fang #1/);
  assert.equal(reset['aria-pressed'], 'false');
  const remembered = () => structuralView(line(), 143, { added: 1 }, section);
  assert.match(remembered().html, /<span>Cell 2 · Mouth<\/span>/);
  for (const next of [
    structuralView(line(), 143, { added: 2 }, section),
    structuralView({ ...line(), id: 2 }, 143, { added: 1 }, section),
    structuralView(body, 143, { added: 1 }, section),
  ]) assert.match(next.html, /data-picked="-1"/);
  click({ supportReset: '' });
  assert.equal(reset['aria-pressed'], 'true');
  assert.equal(title.textContent, 'Cell 3 · Jet');
});

test('unsupported aging rules and incomplete or unsafe meshes cannot show a loss estimate', () => {
  assert.equal(structuralView(line(), 8), undefined);
  assert.equal(structuralView(line()), undefined);
  for (const mutate of [
    b => { b.massPoints[0].pos.x = Infinity; },
    b => { b.massPoints[0].radius = '1'; },
    b => { b.massPoints[0].nodeType = '<svg>'; },
    b => { b.springs[0].p2 = {}; },
    b => { b.massPoints[0].detached = true; },
    b => { b.massPoints.length = 1; },
  ]) {
    const b = line();
    mutate(b);
    assert.equal(structuralView(b, 143), undefined);
  }
});

test('water marks start off, follow only a matching topology and do not retarget on a stale click', () => {
  const body = line(), w = { rules: 143, living: new Map([[1, body]]) };
  const view = structuralView(body, w.rules, { added: 0 });
  assert.match(view.html, /data-support-mark aria-controls="supportMarks" aria-pressed="false"/);
  assert.doesNotMatch(structuralView(body, w.rules, {}).html, /data-support-mark/);
  const { click, section } = bind(view);
  const mark = markSupport(w, body, section);
  assert.equal(mark.index, 2);
  assert.deepEqual([...mark.lost], [3, 4]);
  body.massPoints[3].pos.x += .8;
  assert.ok(matchesSupport(w, body, mark));
  click({ supportStep: '-1' });
  const next = markSupport(w, body, section);
  assert.equal(next.index, 1);
  assert.deepEqual([...next.lost], [0]);
  assert.match(structuralView(body, w.rules, { added: 0 }, section, SUPPORT_PIN).html,
    /data-support-mark aria-controls="supportMarks" aria-pressed="true"/);
  assert.equal(matchesSupport(w, line(), next), false);
  assert.equal(matchesSupport({ ...w, rules: 8 }, body, next), false);
  assert.equal(markSupport({ ...w, buffers: [], selectedId: 2 }, body, section), undefined);
  for (const change of [
    b => { b.growthNodesAdded = 1; },
    b => { b.massPoints[3].nodeType = 7; },
    b => { b.springs[1].p2 = b.massPoints[4]; },
    b => { b.massPoints.pop(); },
  ]) {
    const changed = line();
    w.living.set(1, changed);
    change(changed);
    assert.equal(matchesSupport(w, changed, mark), false);
    assert.equal(markSupport(w, changed, section), undefined);
  }
});

test('an outlined branch follows the current pose across a periodic seam in CSS pixels', () => {
  const b = line(), w = { rules: 143, width: 600, height: 440, living: new Map([[1, b]]) };
  b.getBoundingBox = () => ({ minX: -3, maxX: 10, minY: -1, maxY: 2 });
  const { section } = bind(structuralView(b, 143, { added: 0 }));
  const mark = markSupport(w, b, section);
  const svg = { style: {}, children: Array.from({ length: 6 }, () => ({
    setAttribute(key, path) { this[key] = path; },
  })) };
  const layer = { hidden: true, firstElementChild: svg };
  const view = { x: 599, y: 439, z: 8, w: 400, h: 300 };
  plotSupport(layer, w, view, b, mark);
  assert.equal(layer.hidden, false);
  const d = i => svg.children[i].d;
  // Cell 3 is at (3,0), four units right of the camera, one down. Its
  // highlighted ring extends four screen pixels beyond the physical radius.
  assert.match(d(5), /^M220.00 158.00A12.00 12.00/);
  assert.equal(d(4), d(5));
  assert.equal((d(1).match(/A/g) ?? []).length, 4);
  assert.equal((d(3).match(/A/g) ?? []).length, 4);
  assert.doesNotMatch(d(3), /NaN|Infinity/);
  b.massPoints[2].pos.x++;
  plotSupport(layer, w, view, b, mark);
  assert.match(d(5), /^M228.00 158.00/);
  plotSupport(layer, w, { ...view, x: 300, y: 220, w: 700, h: 500, z: 1 }, b, mark);
  assert.equal(svg.style.clipPath, 'inset(30px 50px)');
  plotSupport(layer, w, view, null, mark);
  assert.equal(layer.hidden, true);
  assert.equal(d(5), '');
  plotSupport(layer, w, view, b, null);
  assert.equal(layer.hidden, true);
});

test('the selected live mesh, worker transfer and film agree, without body-specific recording fields', async t => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 143, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.population.find(b => lossCounts(b).some(n => n > 0));
  assert.ok(b);
  const dir = await mkdtemp(join(tmpdir(), 'ng-struct-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'support.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const frames = [];
  let mark;
  for (let i = 0; i < 2; i++) {
    if (i) w.step();
    const { packet, transfer } = packView(w, b.id);
    const worker = unpackDisplay(structuredClone(packet, { transfer }));
    const v = structuralView(worker.living.get(b.id), worker.rules, worker.development);
    assert.equal(v.summary, structuralView(b, w.rules).summary);
    mark ??= markSupport(worker, worker.living.get(b.id), bind(v).section);
    assert.ok(matchesSupport(worker, worker.living.get(b.id), mark));
    frames.push(v.html);
    await writer.capture(w);
  }
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view, detail } = await movie.frame(i);
    assert.equal(matchesSupport(view, view.living.get(b.id), mark), false);
    applyViewDetail(view, await detail(b.id));
    assert.ok(matchesSupport(view, view.living.get(b.id), mark));
    assert.equal(structuralView(view.living.get(b.id), view.rules, view.development).html, frames[i]);
    assert.ok(view.population.every(p => p.id === b.id || !p.shape));
  }
});
