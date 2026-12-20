import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MIN_RESPONSE } from '../../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { RECEPTOR_RULES } from '../../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const find = w => observeLife(w, 'dimSight');
const eyeOf = b => b.massPoints.find(p => p.nodeType === NodeType.EYE);

test('dim sight requires an eye with a target and raw light strictly below the unit-gain threshold', () => {
  const [, group] = filterGroups.find(([, rows]) => rows.some(([key]) => key === 'seedSight'));
  assert.ok(group.some(([key, label]) => key === 'dimSight' && label === 'Seeing in dim light'));
  const eye = { nodeType: NodeType.EYE, seesTarget: true, nearestTargetMagnitude: .9 };
  const w = { rules: RECEPTOR_RULES, population: [{ id: 0, massPoints: [eye] }] };
  for (const raw of [undefined, NaN, -1, 0, MIN_RESPONSE, 1]) {
    eye.eyeIrradiance = raw;
    assert.equal(find(w).count, 0);
  }
  eye.eyeIrradiance = MIN_RESPONSE - Number.EPSILON;
  assert.equal(find(w).count, 1);
  eye.seesTarget = false;
  assert.equal(find(w).count, 0);
  eye.seesTarget = true;
  eye.nodeType = NodeType.EATER;
  assert.equal(find(w).count, 0);
  eye.nodeType = NodeType.EYE;
  w.rules--;
  assert.equal(find(w).count, 0);
});

test('a separate sight bit survives worker transfer and movie playback, and resets on reuse', async t => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: RECEPTOR_RULES, gpu: false });
  t.after(() => w.dispose());
  const n = w.population.length;
  const observers = [w.population[7], w.population[8], w.population.at(-1)];
  for (const b of observers) Object.assign(eyeOf(b), {
    seesTarget: true, nearestTargetDirection: 0, nearestTargetMagnitude: .12, eyeIrradiance: .012,
  });
  eyeOf(observers[1]).eyeSeedCoat = 0;
  const { packet, transfer } = packView(w);
  // Dim sight, a previously seen meal and a food-bearing command change.
  assert.equal(packet.counts.activities - activityBytes(n, RECEPTOR_RULES - 1), 3 * Math.ceil(n / 8));
  const live = unpackDisplay(structuredClone(packet, { transfer }));
  const dir = await mkdtemp(join(tmpdir(), 'dim-sight-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'eyes.ngv'), writer = await openReviewWriter(path);
  try {
    await writer.capture(w);
    await writer.finish();
  } finally {
    await writer.abort();
  }
  const recording = await openReview(new Blob([await readFile(path)]));
  const { view: film } = await recording.frame(0);
  for (const sample of [w, live, film]) {
    assert.equal(find(sample).count, 3);
    assert.equal(observeLife(sample, 'seedSight', null, null, false, 'dimSight').body.id, observers[1].id);
    if (sample === w) continue;
    assert.equal(sample.hasDimSight, true);
    assert.deepEqual(sample.population.filter(b => b.seesDim).map(b => b.id), observers.map(b => b.id));
  }
  assert.ok(film.population.every(b => b.shape === null), 'no recorded meshes loaded by the filter');
  for (const b of observers) eyeOf(b).eyeIrradiance = MIN_RESPONSE;
  unpackDisplay(packView(w, null, live.buffers).packet, live);
  assert.equal(find(live).count, 0);
  assert.equal(find(film).count, 3);
  eyeOf(observers[0]).eyeIrradiance = .01;
  unpackDisplay(packView(w, null, live.buffers).packet, live);
  assert.equal(find(live).count, 1);
  // An older recording can use the same IDs but has no dim-sight plane.
  const legacy = Object.create(w, { rules: { value: RECEPTOR_RULES - 1 } });
  unpackDisplay(packView(legacy, null, live.buffers).packet, live);
  assert.equal(live.hasDimSight, false);
  assert.equal(find(live).count, 0);
  assert.ok(live.population.every(b => b.seesDim === false));
  assert.equal(observeLife(live, 'seedSight').count, 1);
});
