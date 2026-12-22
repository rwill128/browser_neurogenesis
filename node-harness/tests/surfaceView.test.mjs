import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPAIR_DELAY } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { inspectSurface, pinnedCoatCell, shellFlash, surfacePanel } from '../../sim-server/public/observatory/surfaceView.mjs';
import { applyViewDetail, geometryBytes, inspectView, packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 104) {
  const w = await createBasin({ seed: 1321, rules, scale: 1, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('the inherited surface plan, actual shell and last damage on surviving cells are separate observations', () => {
  const genes = { coat: .45, hardness: .85, bias: 1 };
  const b = { surfaceGenes: genes, massPoints: [{ shell: .3 }, { shell: 0, shellHit: 9 }, {}, { shell: .1, shellHit: 3 }] };
  assert.equal(inspectSurface(b, 103), undefined);
  const s = inspectSurface(b, 104);
  assert.deepEqual(s, { ...genes, mean: .1, coated: 2, hit: 9, cell: 2 });
  const show = s => surfacePanel(s, b.massPoints.length, 9, (k, v) => k + ' ' + v);
  const panel = show(s);
  assert.match(panel, /2 of 4 cells coated/);
  assert.match(panel, /Mean thickness 10%/);
  assert.match(panel, /45% · Free ends/);
  assert.match(panel, /Hardness 85%/);
  assert.match(panel, /Cell 2 · t9/);
  assert.equal(show(undefined), '');
  assert.equal(show({ ...s, coat: '<script>' }), '');
  assert.doesNotMatch(show({ ...s, hit: 20 }), /Last hit/);
  b.massPoints.splice(1, 1);
  genes.bias = 0;
  assert.match(show(inspectSurface(b, 104)), /4\+ links[\s\S]*Cell 3 · t3/);
  assert.equal(s.bias, 1);
});

test('a cell’s target sets its build cost at its current size, independently of remaining coating', () => {
  const body = { id: 8, surfaceGenes: { coat: .98, hardness: .5, bias: 1 }, massPoints: [
    { nodeType: 1, radius: 2, coatTarget: 0 },
    { nodeType: 1, radius: 2, coatTarget: .5, shell: .25 },
    { nodeType: 6, radius: 4, coatTarget: .5, shell: .001 },
  ] };
  const data = inspectSurface(body, 179);
  body.massPoints[1].shell = body.massPoints[1].coatTarget = 1;
  assert.deepEqual(data.layers, [0, 0, .5, .25, .5, .001]);
  const show = (s, rules = 179) =>
    surfacePanel(s, 3, 0, (k, v) => k + ' ' + v, rules, false, body);
  const html = show(data);
  assert.match(html, /Shared hardness 50%/);
  assert.doesNotMatch(html, /Inherited coat|98%/);
  assert.match(html, /1 · Mouth.*Radius 2.0.*\s*<td>0%<\/td><td>0%<\/td><td>0<\/td>/);
  assert.match(html, /2 · Mouth.*Radius 2.0.*\s*<td>50%<\/td><td>25%<\/td><td>3.5<\/td>/);
  assert.match(html, /3 · Eye.*Radius 4.0.*\s*<td>50%<\/td><td>&lt;1%<\/td><td>14.0<\/td>/);
  for (const invalid of [undefined, data.layers.slice(1), [0, 0, .5, .8, .5, .001],
    [0, 0, .5, .25, 1.1, .001], [0, 0, '<script>', .25, .5, .001]])
    assert.equal(show({ ...data, layers: invalid }), '');
  const legacy = inspectSurface(body, 178);
  assert.equal(legacy.layers, undefined);
  assert.match(show(legacy, 178), /Inherited coat 98% · Free ends/);
  assert.equal(show(data, 178), '');
});

test('marking a shell follows the same cell through growth and clears if its cohort changes',()=>{
  const cells=[0,1,2].map(()=>({ radius:2, nodeType:2, coatTarget:.75, shell:.5 }));
  const body={id:0,absoluteAgeTicks:100,massPoints:cells,surfaceGenes:{coat:0,bias:0,hardness:.5}};
  const world={buffers:[], selectedId:0, development:{ages:[100,100,50]}};
  const html=surfacePanel(inspectSurface(body,179),3,100,()=>'',179,false,body,world.development.ages);
  const keys=Array.from(html.matchAll(/data-coat-cell="([^"]+)"/g),m=>m[1]);
  assert.equal(keys.length,3);
  const chosen=cells[1];
  assert.equal(pinnedCoatCell(world,body,keys[1]),chosen);
  body.absoluteAgeTicks++;
  cells.pop();
  cells.push({ ...chosen });
  world.development.ages=[101,101,0];
  assert.equal(pinnedCoatCell(world,body,keys[1]),chosen);
  assert.equal(pinnedCoatCell(world,body,keys[2]),undefined);
  cells.shift();
  world.development.ages.shift();
  assert.equal(pinnedCoatCell(world,body,keys[0]),undefined);
  assert.equal(pinnedCoatCell(world,body,keys[1]),undefined);
});

test('live and recorded coating detail must match the cell order in the rendered frame', async t => {
  const w = await basin(t, 179);
  await w.step();
  const b = w.population.find(b => b.massPoints.some(p => !p.shell) && b.massPoints.some(p => p.shell > 0));
  assert.ok(b);
  const { packet } = packView(w, b.id, undefined, { exactGeometry:true });
  for (const view of [unpackDisplay(packet), unpackRecording(packet)]) {
    assert.deepEqual(view.development.surface.layers, b.massPoints.flatMap(p => [p.coatTarget, p.shell ?? 0]));
    const wrong = structuredClone(packet.detail);
    const { layers } = wrong.development.surface;
    const i = layers.findIndex((v,j) => j % 2 && v > 0);
    const j = layers.findIndex((v,j) => j % 2 && !v);
    [layers[i],layers[j]] = [layers[j],layers[i]];
    assert.throws(() => applyViewDetail(view, wrong), /Invalid coating detail/);
    assert.deepEqual(view.development.surface, packet.detail.development.surface);
    const animal = view.living.get(b.id);
    if (animal.source) assert.equal(animal.shape, null);
  }
});

test('eager and lazy displays retain shell and repair delay without disturbing census, form or local cell flags', async t => {
  const w = await basin(t);
  w.pinAncestry();
  const b = w.population[1], [p, q, r] = b.massPoints;
  p.shell = .376;
  q.shell = .00001;
  r.shell = 0;
  r.shellHit = 0;
  p.impactLoad = .5;
  const { packet, transfer } = packView(w, b.id, undefined, { exactGeometry: true });
  const { counts } = packet;
  assert.equal(counts.surface, counts.points);
  assert.equal(transfer[1].byteLength, geometryBytes({ ...counts, surface: 0 }) + counts.points * 2);
  const wire = structuredClone(packet, { transfer });
  const view = unpackDisplay(wire), film = unpackRecording(wire);
  const borrow = makeShapeReader();
  const recorded = film.living.get(b.id);
  assert.equal(borrow(recorded).massPoints[2].shellHit, 0);
  assert.equal(recorded.shape, null);
  assert.equal(borrow(film.population[0]).massPoints[2].shellHit, undefined);
  for (const source of [w, view, film]) {
    assert.equal(observeLife(source, 'shellHit').count, 1);
    assert.equal(observeLife(source, 'shellBreach').body.id, b.id);
  }
  assert.ok(film.population.every(b => b.shape === null));
  for (const frame of [view, film]) {
    const body = frame.living.get(b.id);
    assert.equal(body.ancestryStatus, w.ancestralRegions.status(b));
    assert.equal(body.formId, b.observation.descent.form);
    assert.ok(body.massPoints[0].impactPressure > .7);
    assert.equal(body.massPoints[0].shell, Math.round(.376 * 255) / 255);
    assert.equal(body.massPoints[1].shell, 1 / 255);
    const target = body.massPoints[2];
    assert.equal(target.shell, 0);
    assert.equal(shellFlash(target, 0), 1);
    assert.ok(shellFlash(target, REPAIR_DELAY) > 0);
    assert.equal(shellFlash(target, REPAIR_DELAY + 1), 0);
    assert.equal(shellFlash(target, -1), 0);
    assert.deepEqual(frame.development.surface, inspectSurface(b, 104));
  }
  const old = await basin(t, 103);
  const legacy = packView(old, b.id).packet;
  assert.equal(legacy.counts.surface, undefined);
  assert.equal(legacy.detail.development.surface, undefined);
  const proxy = view.living.get(b.id).massPoints[2];
  unpackDisplay(legacy, view);
  assert.equal(observeLife(view, 'shellBreach').count, 0);
  assert.equal(proxy.shellHit, undefined);
  assert.equal(proxy.shell, undefined);
  assert.equal(borrow(unpackRecording(legacy).population[0]).massPoints[0].shell, undefined);
  assert.equal(recorded.massPoints[2].shellHit, 0);
});

for (const rules of [104, 179]) test('R' + rules + ' recorded shell can be inspected after a seek and remains distinct from an earlier bare sample', async t => {
  const w = await basin(t, rules);
  const dir = await mkdtemp(join(tmpdir(), 'ng-surface-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'surface.ngv');
  const writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  await w.step();
  const b = w.population.find(b => b.massPoints[0]?.shell > 0);
  assert.ok(b);
  b.massPoints[0].shellHit = w.tick;
  await writer.capture(w);
  await writer.finish();
  const file = await openReview(new Blob([await readFile(path)]));
  for (const index of [1, 0, 1]) {
    const { view, detail } = await file.frame(index);
    const body = view.living.get(b.id);
    assert.equal(observeLife(view, 'shellHit').count, index);
    assert.equal(observeLife(view, 'shellBreach').count, 0);
    assert.equal(body.shape, null);
    const info = await detail(b.id);
    applyViewDetail(view, info);
    if (index) {
      assert.equal(body.massPoints[0].shellHit, w.tick);
      assert.deepEqual(view.development.surface, inspectView(w, b.id).development.surface);
    } else {
      assert.equal(body.massPoints[0].shellHit, undefined);
      assert.equal(view.development.surface.coated, 0);
    }
  }
});
