import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { motionPhenotype } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const conditions = { gpu: false, seed: 1321 };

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
  await writer.capture(world);
  await writer.finish();
  const recording = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await recording.frame(0);
  const body = world.population[0];
  applyViewDetail(view, await detail(body.id));
  assert.equal(view.controller, 'genetic');
  assert.deepEqual(view.development.rhythm, motionPhenotype(body.motionGene));

  await mixed.capture(world);
  const neural = await createBasin(conditions);
  t.after(() => neural.dispose());
  neural.step();
  await assert.rejects(mixed.capture(neural), /incompatible world settings/);
});
