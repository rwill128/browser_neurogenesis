import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { visitDrift } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { palette } from '../../sim-server/public/observatory/pigment.mjs';
import { REMNANT_RULES } from '../../sim-server/public/observatory/remnantView.mjs';
import { remnantPose } from '../../sim-server/public/observatory/remnantDraw.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  packView, unpackView, unpackDisplay, unpackRecording, validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = REMNANT_RULES) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const food = w.state.particles;
  food.length = 4;
  for (const [i, pigment] of [[0, 0], [2, 11]]) {
    delete food[i].planktonEnergy;
    Object.assign(food[i], { detritusEnergy: 20, size: 2, radius: 2, life: 1, remnant: pigment });
  }
  return w;
}

function samples(view) {
  const result = [];
  visitDrift(view, () => {}, p => result.push(p.remnant));
  return result;
}

test('natural fragments follow detached food through drift, bites and bleaching', async t => {
  const w = await basin(t), [p, plankton] = w.state.particles;
  assert.equal(remnantPose(plankton, 8), undefined);
  assert.equal(remnantPose(p, .2), undefined);
  const initial = remnantPose(p, 8);
  assert.equal(initial.r, p.radius);
  assert.equal(initial.color, palette[0]);
  assert.equal(takeFood(p, 20, 0, 15), 15);
  p.pos.x += 1;
  const bitten = remnantPose(p, 8);
  assert.equal(bitten.r, initial.r / 2);
  assert.equal(bitten.x, initial.x + 1);
  p.life = .65;
  const faded = remnantPose(p, 8);
  assert.ok(faded.r < bitten.r && faded.alpha < bitten.alpha);
  p.life = .6;
  assert.equal(remnantPose(p, 8), undefined);
  assert.equal(p.detritusEnergy, 5);
  assert.equal(takeFood(p, 20, 0, 10), 5);
  assert.equal(remnantPose(p, 8), undefined);
});

test('sparse tissue pigment never migrates into a reused plankton or detritus slot', async t => {
  const w = await basin(t);
  const { packet, transfer } = packView(w);
  assert.deepEqual(packet.remnants, [0, 43]);
  const wire = structuredClone(packet, { transfer });
  const previous = unpackRecording(structuredClone(wire));
  const expected = [0, undefined, 11, undefined];
  assert.deepEqual(samples(previous), expected);
  assert.equal(previous.drift.food, undefined);
  const view = unpackDisplay(wire), first = view.state.particles[0];
  assert.deepEqual(samples(view), expected);
  assert.deepEqual(samples(unpackView(wire)), expected);
  w.state.particles.shift();
  const reordered = packView(w, null, wire.buffers).packet;
  assert.deepEqual(reordered.remnants, [27]);
  unpackDisplay(reordered, view);
  assert.deepEqual(samples(view), expected.slice(1));
  assert.equal(first, view.state.particles[0]);
  assert.equal(first.remnant, undefined);
  w.state.particles[1].life = .5;
  const clear = packView(w).packet;
  assert.equal(clear.remnants, undefined);
  unpackDisplay(clear, view);
  assert.deepEqual(samples(view), [undefined, undefined, undefined]);
  assert.equal(view.state.particles[1].remnant, undefined);
  assert.deepEqual(samples(previous), expected);
  const old = packView(await basin(t, REMNANT_RULES - 1)).packet;
  assert.equal(old.remnants, undefined);
  assert.ok(samples(unpackRecording(old)).every(v => v === undefined));
});

test('recordings reject false pigments on plankton, decayed food and missing motion', async t => {
  const w = await basin(t);
  const packet = packView(w).packet;
  const meta = { ...packet.meta, rules: REMNANT_RULES - 1 };
  w.state.particles[0].life = .5;
  const faded = packView(w).packet;
  for (const decode of [unpackView, unpackDisplay, unpackRecording, validateReviewGeometry]) {
    for (const remnants of [null, [], [-1], [0.5], [12], [16], [0, 1], [43, 0], [64], ['0']])
      assert.throws(() => decode({ ...packet, remnants }), /Invalid tissue fragment/);
    assert.throws(() => decode({ ...packet, meta }), /Invalid tissue fragment/);
    assert.throws(() => decode({ ...faded, remnants: [0] }), /Invalid tissue fragment/);
    const counts = { ...packet.counts, foodMotion: undefined, foodStock: undefined, dyeLoad: undefined };
    assert.throws(() => decode({ ...packet, counts }), /Invalid tissue fragment/);
  }
});

test('seeking a recorded frame can recover consumed tissue without a parent reference', async t => {
  const w = await basin(t), dir = await mkdtemp(join(tmpdir(), 'ng-remnant-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'tissue.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  await writer.capture(w);
  assert.equal(takeFood(w.state.particles[0], 20, 0, 20), 20);
  w.step();
  await writer.capture(w);
  await writer.finish();
  const review = await openReview(new Blob([await readFile(path)]));
  for (const i of [0, 1, 0]) {
    const { view } = await review.frame(i);
    assert.equal(samples(view).includes(0), i === 0);
  }
});
