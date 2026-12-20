import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const waiting = 'waitingPolicy', active = 'lateController';

function checkFinders(view, key) {
  const other = key === waiting ? active : waiting;
  const found = observeLife(view, key);
  assert.equal(found.count, 1);
  assert.equal(found.body.id, 45);
  assert.equal(observeLife(view, other).count, 0);
  assert.equal(observeLife(view, key, null, null, false, other).count, 0);
  if (view.buffers) {
    assert.equal(view.hasLateControllers, true);
    assert.equal(found.body.observation.policyParentId, 22);
    assert.equal(found.body.waitingPolicy, key === waiting);
    assert.equal(found.body.brain?.brainNode.neuronData.latePolicyAge, key === active ? 1 : undefined);
  }
}

// A real direct birth at tick 596, followed by a controlled growth event.
// Transfer the actual buffers so the test never reuses the sender's arrays.
function transferView(w, key) {
  checkFinders(w, key);
  const { packet, transfer } = packView(w, 45);
  const frame = structuredClone(packet, { transfer });
  assert.deepEqual(frame.lateControllers, [w.population.indexOf(w.living.get(45)), 22, key === waiting ? -1 : 1]);
  for (const view of [unpackDisplay(frame), unpackRecording(frame)]) {
    checkFinders(view, key);
    assert.equal(view.development.trialOptions.includes('inheritance'), key === waiting);
  }
  return frame;
}

test('first neuron finders distinguish a pending copy from inherited wiring across transfers and seeks', async t => {
  const [, rows] = filterGroups.find(([group]) => group === 'Development');
  for (const k of [waiting, active]) assert.ok(rows.some(([key]) => key === k));
  const w = await createBasin({ rules: 146, scale: 1, seed: 6113, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-late-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'growth.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  while (w.tick < 596) w.step();
  const before = transferView(w, waiting);
  await writer.capture(w);
  w.step();
  const b = w.living.get(45);
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  Object.assign(b.growthGenome, {
    growthChancePerTick: 1, growthStages: [], growthProgram: [{ op: 'GROW' }],
    growthPlan: { branchDepthCap: 8, symmetryMode: 'none' },
    nodesPerGrowthWeights: [{ count: 1, weight: 1 }],
    newNodeTypeWeights: [{ nodeType: N.NEURON, weight: 1 }],
    distanceRangeWeights: [{ key: 'near', min: 1, max: 10, weight: 1 }],
  });
  assert.ok(withRandomSource(mulberry32(1), () => b._attemptGrowthStep(DT)));
  const after = transferView(w, active);
  await writer.capture(w);
  await writer.finish();

  await t.test('proxies clear the donor, pending state and first expression age on older frames', () => {
    const display = unpackDisplay(before), proxy = display.living.get(45);
    for (const packet of [after, before]) {
      checkFinders(unpackDisplay(packet, display), packet === after ? active : waiting);
      const old = unpackDisplay({ ...packet, detail: null, lateControllers: undefined }, display);
      assert.equal(old.hasLateControllers, false);
      assert.equal(old.living.get(45), proxy);
      assert.equal(proxy.observation.policyParentId, null);
      for (const key of [waiting, active]) assert.equal(observeLife(old, key).count, 0);
    }
  });

  await t.test('review keeps the finder and selected trial in sync without unpacking meshes', async () => {
    const movie = await openReview(new Blob([await readFile(path)]));
    for (const i of [1, 0, 1]) {
      const frame = await movie.frame(i);
      checkFinders(frame.view, i ? active : waiting);
      assert.ok(frame.view.population.every(p => !p.shape));
      const detail = await frame.detail(45);
      assert.equal(detail.development.trialOptions.includes('inheritance'), !i);
    }
  });

  await t.test('rosters reject invalid slots, donors, ages and conflicts with controller activity', () => {
    const error = /Invalid neural inheritance/;
    const [slot, donor] = before.lateControllers;
    for (const lateControllers of [
      null, {}, [slot, donor], [slot, donor, -1, slot, donor, -1], [w.population.length, donor, -1],
      [slot, 0, -1], [slot, -1, -1], [slot, String(donor), -1], [slot, donor, -2], [slot, donor, 0],
    ]) assert.throws(() => unpackRecording({ ...before, lateControllers }), error);
    for (const age of [-1, 0.5, '1', 2])
      assert.throws(() => unpackRecording({ ...after, lateControllers: [slot, donor, age] }), error);
    assert.throws(() => unpackRecording({ ...before, meta: { ...before.meta, rules: 145 } }), error);
  });
});
