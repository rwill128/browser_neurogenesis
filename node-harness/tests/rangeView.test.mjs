import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  applyViewDetail,
  geometryBytes,
  inspectView,
  packView,
  unpackView,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { livingPairs, rangeMembers } from '../../sim-server/public/observatory/rangePanel.mjs';
import { pairTracker } from '../../sim-server/public/observatory/pairTracker.mjs';

test('live choices use the smaller cohort, keep ID zero and ignore dead forms', () => {
  const population = [0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4].map((formId, id) => ({
    id,
    formId,
    observation: { regionId: id % 3 },
    getAveragePosition: () => ({ x: id, y: id + 1 }),
  }));
  const world = {
    population,
    rangePairs: [
      [2, 3],
      [0, 4],
      [1, 2],
      [3, 9],
      [0, 3],
    ],
  };
  const order = ['0/3', '1/2', '2/3', '0/4'];
  assert.deepEqual(
    livingPairs(world).map((p) => p.key),
    order,
  );
  world.population.reverse();
  assert.deepEqual(
    livingPairs(world).map((p) => p.key),
    order,
  );
  const pair = rangeMembers(world, '0/4');
  assert.equal(pair.a.length, 4);
  assert.deepEqual(pair.b, [{ id: 13, x: 13, y: 14, region: 1 }]);
  assert.deepEqual(rangeMembers(world, '0/9').b, []);
});

test('live form IDs stay independent of roots, colors, selection and a pinned census', async (t) => {
  const world = await createBasin({ seed: 1321, gpu: false });
  t.after(() => world.dispose());
  world.pinAncestry();
  const legacy = packView(world, 0).packet;
  assert.equal(legacy.counts.ranges, undefined);
  const high = 2 ** 43 + 25;
  const one = world.population[1];
  one.observation.descent = { ...one.observation.descent, form: high };
  world.divergence = { tick: 0, branches: 1, contrasts: 1 };
  world.descent.rangePairs = () => [[0, high]];
  const frame = packView(world, 0, undefined, { exactGeometry: true }).packet;
  assert.equal(frame.buffers[1].byteLength, geometryBytes(legacy.counts) + 8 * world.population.length);
  const view = unpackView(frame);
  assert.deepEqual(view.rangePairs, [[0, high]]);
  const old = view.living.get(one.id);
  assert.equal(old.formId, high);
  assert.equal(old.lineageRootId, one.lineageRootId);
  assert.equal(view.living.get(0).formId, 0);
  assert.equal(old.ancestryStatus, world.ancestralRegions.status(one));
  applyViewDetail(view, inspectView(world, 1));
  assert.equal(old.formId, high);
  assert.equal(rangeMembers(view, '0/' + high).b[0].id, one.id);
  world.divergence = { tick: 120, branches: 0, contrasts: 0 };
  const empty = packView(world, null, view.buffers).packet;
  assert.equal(frame.buffers[1], empty.buffers[1]);
  unpackView(empty, view);
  assert.equal(view.rangePairs, null);
  assert.equal(old.formId, undefined);
  delete legacy.meta.rangePairs;
  unpackView(legacy, view);
  assert.equal(view.rangePairs, null);
  assert.equal(old.formId, undefined);
});

test('tracking locks both living IDs and ends on death without selecting a replacement', (t) => {
  const marks = [0, 1].map(() => ({
    firstElementChild: { style: {}, setAttribute() {} },
    querySelector: () => ({ setAttribute() {} }),
  }));
  const root = { hidden: true, querySelectorAll: () => marks };
  const old = globalThis.document;
  globalThis.document = { getElementById: (id) => (id === 'pairFocus' ? root : {}) };
  t.after(() => {
    if (old) globalThis.document = old;
    else delete globalThis.document;
  });
  const ids = [];
  const tracker = pairTracker((b) => ids.push(b.id));
  const world = {
    version: 1,
    living: new Map(
      [0, 1, 2].map((id) => [
        id,
        {
          id,
          massPoints: [{ pos: { x: id, y: id }, radius: 3 }],
          getBoundingBox: () => ({ minY: id - 3, maxY: id + 3 }),
          getAveragePosition: () => ({ x: id, y: id }),
        },
      ]),
    ),
  };
  const starts = [];
  const camera = {
    screenPos: (p) => p,
    framePair: (a, b, first) => starts.push([a.id, b.id, first]),
    view: { w: 800, h: 450, z: 1, x: 0, y: 0 },
  };
  tracker.start(2, 0);
  assert.ok(tracker.update(world, camera));
  marks[0].firstElementChild.onclick();
  assert.deepEqual(ids, [2]);
  assert.ok(tracker.update(world, camera));
  assert.deepEqual(starts, [
    [2, 0, true],
    [2, 0, false],
  ]);
  world.living.delete(2);
  assert.equal(tracker.update(world, camera), false);
  assert.equal(tracker.active, false);
  assert.ok(root.hidden);
  assert.equal(marks[0].firstElementChild.onclick, null);
});
