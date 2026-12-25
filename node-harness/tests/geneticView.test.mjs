import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { motionPhenotype } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const conditions = { gpu: false, seed: 1321 };

test('food steering shows inherited direction and timing in live and transferred rhythm views', async t => {
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const show = (w, id) => {
    details(w, w.living.get(id));
    return pane.innerHTML;
  };
  for (const controller of ['genetic', 'adaptive']) {
    const w = await createBasin({ ...conditions, controller, rules: 207, habitat: 'tidelands', scale: 4 });
    try {
      const b = w.population.find(b => b.numEaterNodes && !b.numEyeNodes && (b.numJetNodes || b.numSwimmerNodes));
      assert.ok(b);
      Object.assign(b.motionGene, { foodSense: 1, foodApproach: .75, foodCross: .75, foodLead: .7 });
      const view = unpackDisplay(packView(w, b.id).packet);
      for (const v of [w, view]) {
        const html = show(v, b.id);
        assert.match(html, /Toward food 0\.5, Clockwise 0\.5, Aim ahead 12 ticks/);
        assert.match(html, /rotate\(45 214 36\)/);
        assert.match(html, /without eyes or a brain/);
      }
      Object.assign(b.motionGene, { foodApproach: .25, foodCross: .25, foodLead: .25 });
      assert.match(show(w, b.id), /Away from food 0\.5, Counterclockwise 0\.5, Aim behind 15 ticks/);
      b.motionGene.foodSense = 0;
      assert.match(show(w, b.id), /Food steering<\/span><b>Off/);
      assert.match(show(view, b.id), /Aim ahead 12 ticks/);
      view.development.rhythm.foodLead = 31;
      assert.doesNotMatch(show(view, b.id), /Food steering/);
    } finally { w.dispose(); }
  }
});

test('inherited steering shows the decoded push and motion response only for the new rhythms', async t => {
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  for (const [controller, rules] of [['adaptive', 195], ['genetic', 195], ['genetic', 194], ['neural', 195], ['neural', 196]]) {
    const w = await createBasin({ ...conditions, controller, rules, habitat: 'tidelands', scale: 4 });
    try {
      const b = w.population.find(b => b.numJetNodes && b.numSwimmerNodes);
      const direction = controller === 'genetic' ? 1 : -1;
      if (b.motionGene?.jetOffset !== undefined)
        Object.assign(b.motionGene, { sweep: .5, jetOffset: .5 + direction * .25, motionGain: .5 + direction * .25 });
      const view = unpackDisplay(packView(w, b.id).packet);
      details(view, view.living.get(b.id));
      assert.doesNotMatch(pane.innerHTML, /Depth effect at 100%/);
      if (controller === 'neural' || rules === 194) {
        assert.doesNotMatch(pane.innerHTML, /Jet push offset|Momentum response|Stroke sweep/);
      } else {
        assert.match(pane.innerHTML, /Stroke sweep<\/span><b>±45°/);
        assert.ok(pane.innerHTML.includes('Jet push offset</span><b>' + (direction > 0 ? '+' : '-') + '90°'));
        assert.match(pane.innerHTML, direction > 0 ? /follow recent motion/ : /oppose recent motion/);
      }
    } finally { w.dispose(); }
  }
});

test('current motor depth is separate from held effort in live and packed views', async t => {
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const w = await createBasin({ ...conditions, controller: 'adaptive', rules: 196, habitat: 'tidelands', scale: 4 });
  t.after(() => w.dispose());
  const b = w.population.find(b => b.numJetNodes && b.numSwimmerNodes);
  b.motionGene.depthDrive = .25;
  const f = w.fluid, slot = p => f.IX(Math.floor(p.pos.x/f.scaleX), Math.floor(p.pos.y/f.scaleY));
  const first = b.massPoints.find(p => p.nodeType === N.JET);
  f.depthField.fill(.25);
  f.depthField[slot(first)] = .75;
  first.currentExertionLevel = .9;
  const view = unpackDisplay(packView(w, b.id).packet);
  const m = view.development.motors.find(row => row.index === b.massPoints.indexOf(first));
  assert.equal(m.depth, .75);
  assert.equal(m.command, .9);
  for (const v of [w, view]) {
    details(v, v.living.get(b.id), true, m.key);
    assert.doesNotMatch(pane.innerHTML, /Food steering/);
    assert.match(pane.innerHTML, /Depth effect at 100%<\/span><b>−0\.500/);
    assert.match(pane.innerHTML, /Jet \d+ at 75\.0% depth<\/span><b>−0\.375/);
    assert.match(pane.innerHTML, /Held effort can reflect an earlier depth/);
    assert.doesNotMatch(pane.innerHTML, /Depth cues/);
  }
  f.depthField[slot(first)] = 0;
  details(w, b, true, m.key);
  assert.match(pane.innerHTML, /Jet \d+ at 0\.0% depth<\/span><b>0</);
  assert.equal(first.currentExertionLevel, .9);
  assert.equal(m.depth, .75);
});

test('depth cues show the last body sample and inherited gains, even after the live water changes', async t => {
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const w = await createBasin({ ...conditions, controller: 'adaptive', rules: 197, habitat: 'tidelands', scale: 4 });
  t.after(() => w.dispose());
  const b = w.population.find(b => b.numJetNodes && b.numSwimmerNodes);
  Object.assign(b.motionGene, { depthMemory: .5, trendDrive: .25, trendTurn: .75, gradientDrive: .75, gradientTurn: .25 });
  const show = v => {
    details(v, v.living.get(b.id));
    return pane.innerHTML;
  };
  assert.match(show(w), /No sample yet · 16-tick memory/);
  const f = w.fluid;
  f.depthField.fill(.75);
  w.step();
  assert.match(show(w), /Gradient 0.000, no gradient/);
  f.depthField.fill(.25);
  const center = b.getAveragePosition();
  for (const p of b.massPoints) if (p.pos.x > center.x)
    f.depthField[f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY))] = .5;
  w.step();
  const sample = { ...b.depthSense };
  assert.ok(sample.trend < 0 && sample.x > 0 && sample.baseline === .75);
  f.depthField.fill(1);
  const view = unpackDisplay(packView(w, b.id).packet);
  assert.deepEqual(view.development.depthSense, sample);
  for (const v of [w, view]) {
    const html = show(v);
    assert.match(html, /Last sample at age 1 · 16-tick memory/);
    assert.match(html, /remembered depth 75%\. Trend −/);
    assert.match(html, /Shallowing/);
    assert.match(html, /−0\.500 drive · \+90\.0° sweep/);
    assert.match(html, /\+0\.500 drive · −1\.000 aim/);
    assert.match(html, /Aim favors shallower water/);
    const degrees = Math.round(360 + 180 * Math.atan2(sample.y, sample.x) / Math.PI) % 360;
    assert.ok(html.includes('Direction of deeper water · ' + degrees + ' degrees clockwise from right'));
  }
  w.step();
  assert.ok(b.depthSense.trend > 0);
  assert.deepEqual(view.development.depthSense, sample);
  view.development.depthSense.age += 100;
  assert.doesNotMatch(show(view), /Depth cues/);
  assert.match(show(view), /Inherited rhythm/);
});

test('a genetic inspector shows the actual rhythm and physical trials, then clears on a neural frame', async t => {
  const world = await createBasin({ ...conditions, controller: 'genetic' });
  t.after(() => world.dispose());
  const body = world.population.find(b => b.numEaterNodes && (b.numJetNodes || b.numSwimmerNodes));
  world.step();
  const { packet } = packView(world, body.id);
  const view = unpackDisplay(packet);
  assert.equal(view.controller, 'genetic');
  assert.deepEqual(view.development.rhythm, motionPhenotype(body.motionGene));
  assert.deepEqual(view.development.trialOptions, ['motor', 'mouth']);
  assert.equal(packet.detail.neural, undefined);

  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  view.canCompare = true;
  details(view, view.living.get(body.id));
  assert.match(pane.innerHTML, /Inherited rhythm/);
  assert.match(pane.innerHTML, /Command ticks/);
  const motor = view.development.motors[0];
  assert.ok(Number.isFinite(motor.offset));
  details(view, view.living.get(body.id), true, motor.key);
  assert.match(pane.innerHTML, /Gold shows the timing of (Jet|Swimmer)/);
  assert.match(pane.innerHTML, /Two futures/);
  assert.doesNotMatch(pane.innerHTML, /Neural activity|Learning updates|Learning across generations|The brain/);

  const neural = await createBasin(conditions);
  t.after(() => neural.dispose());
  const next = packView(neural, body.id, view.buffers).packet;
  assert.equal(Object.hasOwn(next.meta, 'controller'), false);
  unpackDisplay(next, view);
  assert.equal(Object.hasOwn(view, 'controller'), false);
  assert.equal(view.development.rhythm, undefined);
  details(view, view.living.get(body.id));
  assert.doesNotMatch(pane.innerHTML, /Genetic rhythms|Inherited rhythm/);
  assert.match(pane.innerHTML, /Learning updates/);
});

test('a recording keeps the rhythm and rejects appending a different controller under the same seed', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-genetic-view-'));
  const path = join(dir, 'rhythm.ngv');
  const world = await createBasin({ ...conditions, controller: 'genetic' });
  const writer = await openReviewWriter(path);
  const mixed = await openReviewWriter(join(dir, 'mixed.ngv'));
  t.after(async () => {
    world.dispose();
    await writer.abort();
    await mixed.abort();
    await rm(dir, { recursive: true, force: true });
  });
  world.step();
  await writer.capture(world);
  await writer.finish();
  const recording = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await recording.frame(0);
  const body = world.population.find(b => b.depthSense);
  applyViewDetail(view, await detail(body.id));
  assert.equal(view.controller, 'genetic');
  assert.deepEqual(view.development.rhythm, motionPhenotype(body.motionGene));
  assert.deepEqual(view.development.depthSense, body.depthSense);

  await mixed.capture(world);
  const neural = await createBasin(conditions);
  t.after(() => neural.dispose());
  neural.step();
  neural.step();
  await assert.rejects(mixed.capture(neural), /incompatible world settings/);
});
