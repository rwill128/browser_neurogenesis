import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { EYE_RESPONSE_RULES, inspectEyeResponses } from '../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { activeModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { eyeResponsePanel } from '../../sim-server/public/observatory/eyeResponseView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('the eye table separates inherited reflexes from the largest weight changes since birth', () => {
  const body = { massPoints: [{ nodeType: NodeType.EYE }, { nodeType: NodeType.EYE }] };
  const offsets = [.25, -.5, .75, 1, -.5, 0];
  const a = { index: 0, target: 'food', drive: .5, steer: -Math.PI / 2, signal: .08,
    learned: offsets, inherited: offsets.slice() };
  const b = { index: 1, target: 'body', drive: -.5, steer: Math.PI, signal: .001,
    learned: [.25, -.9, .875, 1, -.51, .25], inherited: offsets };
  const html = eyeResponsePanel(body, [a, b]);
  assert.match(html, /1 · Food[\s\S]*8%[\s\S]*\+0.50[\s\S]*-90.0°/);
  assert.match(html, /2 · Body[\s\S]*&lt;1%[\s\S]*-0.50[\s\S]*\+180.0°/);
  assert.deepEqual([...html.matchAll(/title="Strength [^"]+">([^<]+)/g)].map(match => match[1]),
    ['0.000', '0.000', '0.400', '0.250']);
  const dim = eyeResponsePanel(body, [{ ...a, learned: [0, -1e-7, 1e-8, 0, 0, 0], inherited: null }]);
  assert.match(dim, /Forward -1\.00e-7 · Sideways \+1\.00e-8">&lt;0\.001/);
  assert.doesNotMatch(eyeResponsePanel(body, [{ ...a, learned: null }]), /Change since birth|Violet/);
  for (const bad of [{ index: 4 }, { target: '<b>' }, { learned: [] }, { inherited: [1] },
    { steer: NaN }, { signal: -1 }, { drive: '1' }]) {
    assert.equal(eyeResponsePanel(body, [{ ...a, ...bad }]), '');
  }
  for (const rows of [undefined, [], [a, a]]) assert.equal(eyeResponsePanel(body, rows), '');
});

test('Food and body eyes requires both living specializations even when neither sees anything', () => {
  assert.equal(new Map(new Map(filterGroups).get('Feeding')).get('mixedEyes'), 'Food and body eyes');
  const food = { nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE, seesTarget: false };
  const body = { ...food, eyeTargetType: EyeTargetType.FOREIGN_BODY_POINT };
  const count = (...massPoints) => observeLife({
    rules: EYE_RESPONSE_RULES, population: [{ id: 1, massPoints }],
  }, 'mixedEyes').count;
  assert.equal(count(food, body), 1);
  assert.equal(count(body, food), 1);
  for (const other of [food, { ...body, detached: true }, { ...body, eyeTargetType: null },
    { ...body, nodeType: NodeType.EATER }]) assert.equal(count(food, other), 0);
  assert.equal(count(body, { ...body }), 0);
});

for (const rules of [181, 182]) test(`R${rules} eye targets survive worker transfer and recording`, async t => {
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const options = { gpu: false, seed: 1321, controller: 'adaptive' };
  // R182 includes a fork with one food eye and one body eye on each arm.
  const world = await createBasin({ ...options, rules, ...(rules === 182 && { habitat: 'tidelands', scale: 2 }) });
  t.after(() => world.dispose());
  for (let i = 0; i < 8; i++) world.step();
  const mixed = world.population.filter(b =>
    new Set(b.massPoints.filter(p => !p.detached && p.nodeType === NodeType.EYE).map(p => p.eyeTargetType)).size > 1);
  const animal = mixed.find(b => activeModulation(b) && (rules === 181 ||
    b.blueprintPoints.some(p => p.organRepeat && p.nodeType === NodeType.EYE)));
  assert.ok(animal);
  const expected = inspectEyeResponses(animal);
  if (rules === 182) {
    for (const target of ['food', 'body']) {
      const eyes = expected.filter(row => row.target === target);
      assert.ok(eyes.length >= 2);
      assert.equal(new Set(eyes.map(row => row.index)).size, eyes.length);
      assert.ok(new Set(eyes.map(row => row.drive)).size > 1);
    }
  }
  const live = unpackDisplay(packView(world, animal.id).packet);
  const dir = await mkdtemp(join(tmpdir(), 'ng-eye-view-'));
  const path = join(dir, 'eyes.ngv');
  const writer = await openReviewWriter(path);
  t.after(async () => {
    await writer.abort();
    await rm(dir, { recursive: true, force: true });
  });
  await writer.capture(world);
  await writer.finish();
  const recording = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await recording.frame(0);
  const n = world.population.length;
  assert.equal(activityBytes(n, EYE_RESPONSE_RULES) - activityBytes(n, EYE_RESPONSE_RULES - 1), Math.ceil(n / 8));
  for (const sample of [world, live, view]) {
    assert.equal(observeLife(sample, 'mixedEyes').count, mixed.length);
    assert.equal(observeLife(sample, 'mixedEyes', null, null, false, 'adaptiveBrain').count,
      mixed.filter(activeModulation).length);
    if (sample !== world) {
      assert.ok(sample.hasMixedEyes && sample.hasSeenMeal);
      assert.deepEqual(sample.population.filter(b => b.mixedEyes).map(b => b.id), mixed.map(b => b.id));
    }
  }
  assert.ok(view.population.every(b => b.shape === null), 'the finder did not load recorded meshes');
  applyViewDetail(view, await detail(animal.id));
  for (const sample of [world, live, view]) {
    if (sample !== world) assert.deepEqual(sample.development.eyeResponses, expected);
    details(sample, sample.living.get(animal.id));
    assert.match(pane.innerHTML, /Eye responses/);
    assert.match(pane.innerHTML, /· Food<\/th>/);
    assert.match(pane.innerHTML, /· Body<\/th>/);
    assert.match(pane.innerHTML, /Change since birth/);
    assert.doesNotMatch(pane.innerHTML, /Sight response/);
  }
  const checkpoint = Object.create(world, { step: { value: undefined } });
  unpackDisplay(packView(checkpoint, null, live.buffers).packet, live);
  assert.ok(live.hasMixedEyes && !live.hasSeenMeal);
  assert.equal(observeLife(live, 'mixedEyes').count, mixed.length);
  const legacy = await createBasin({ ...options, rules: 147 });
  t.after(() => legacy.dispose());
  unpackDisplay(packView(legacy, animal.id, live.buffers).packet, live);
  details(live, live.living.get(animal.id));
  assert.ok(!live.hasMixedEyes && live.hasSeenMeal);
  assert.equal(observeLife(live, 'mixedEyes').count, 0);
  assert.equal(live.development.eyeResponses, undefined);
  assert.match(pane.innerHTML, /Sight response/);
  assert.doesNotMatch(pane.innerHTML, /Eye responses/);
});
