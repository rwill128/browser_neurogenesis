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
import { formKey, livingPairs, rangeComparison, rangeMembers } from '../../sim-server/public/observatory/rangePanel.mjs';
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
  assert.equal(legacy.counts.ranges, world.population.length);
  // An old frame without range IDs ends at the ancestry plane. Removing
  // only the count would decode form IDs as shell bytes and reinterpret
  // food energy as bound dye. Keep the individual byte-count check too.
  delete legacy.counts.ranges;
  const withoutIds = geometryBytes(legacy.counts);
  for (const key of ['surface','foodMotion','foodStock','dyeLoad']) delete legacy.counts[key];
  delete legacy.rings;
  legacy.buffers[1] = legacy.buffers[1].slice(0,geometryBytes(legacy.counts));
  const high = 2 ** 43 + 25;
  const one = world.population[1];
  one.observation.descent = { ...one.observation.descent, form: high };
  world.divergence = { tick: 0, branches: 1, contrasts: 1 };
  world.descent.rangePairs = () => [[0, high]];
  const frame = packView(world, 0, undefined, { exactGeometry: true }).packet;
  assert.equal(frame.buffers[1].byteLength, withoutIds + 8 * world.population.length);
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
  assert.equal(old.formId, high);
  assert.equal(view.hasFormIds, true);
  assert.equal(rangeComparison(view, '0/' + high, 0).members.b[0].id, one.id);
  delete legacy.meta.rangePairs;
  unpackView(legacy, view);
  assert.equal(view.rangePairs, null);
  assert.equal(old.formId, undefined);
  assert.equal(view.hasFormIds, false);
  assert.equal(view.hasDyeLoad, false);
  assert.equal(old.massPoints[0].dyeLoad, undefined);
  assert.equal(rangeComparison(view, '0/' + high, 0).unknown, true);
});

test('manual form IDs preserve order and reject aliases, duplicate IDs and inexact numbers', () => {
  assert.equal(formKey(' #9007199254740991 ', '0'), '9007199254740991/0');
  assert.equal(formKey('000', '001'), '0/1');
  for (const id of ['-1', '', ' ', '#', '1.1', '3e2', '0x10', 'a', '9007199254740992', '002'])
    assert.equal(formKey('2', id), null);
});

test('a pinned comparison follows forms through turnover, missing rankings and temporary absence', () => {
  const body = (id, form, x, regionId, age) => ({
    id,
    lineageRootId: id % 3,
    observation: { descent: { form }, regionId },
    absoluteAgeTicks: age,
    getAveragePosition: () => ({ x, y: 10 }),
  });
  const key = formKey('12', '0');
  const world = {
    tick: 0,
    rangePairs: [[0, 12]],
    population: [body(1, 0, 110, 1, 0), body(2, 12, 10, 1, 0)],
  };
  const initial = rangeComparison(world, key, 0);
  assert.ok(initial.listed);
  assert.equal(initial.members.joinedA, 0);
  assert.deepEqual(initial.observation.nearest, { a: 2, b: 1, distance: 100 });
  // The tick-zero resident has age 120 and is not counted as a recruit.
  world.tick = 120;
  world.rangePairs = [[0, 40], [12, 40]];
  world.population = [
    body(8, 40, 1, 2, 1), body(7, 12, 150, 2, 1), body(6, 12, 15, 1, 119), body(1, 0, 0, 1, 120),
  ];
  assert.equal(rangeComparison(world, key).observation, null);
  const current = rangeComparison(world, key, 0);
  assert.equal(current.listed, false);
  assert.equal(current.members.joinedA, 2);
  assert.equal(current.members.joinedB, 0);
  assert.equal(current.observation.overlap, 0.5);
  assert.deepEqual(current.observation.neighbors.a.map((p) => p.id), [6]);
  assert.equal(current.observation.nearA, 0.5);
  world.rangePairs = null;
  world.population.pop();
  const absent = rangeComparison(world, key, 0);
  assert.equal(absent.unknown, false);
  assert.equal(absent.observation, null);
  assert.equal(absent.members.b.length, 0);
  world.population.push(body(9, 0, 450, 3, 0));
  const later = rangeComparison(world, key, 0);
  assert.equal(later.observation.nearest, null);
  assert.deepEqual(later.observation.neighbors, { a: [], b: [] });
  assert.equal(later.members.joinedB, 1);
  assert.equal(later.observation.overlap, 0);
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

test('a feeding pair marks only its two organs and opens the current sample after a seek', (t) => {
  const marks = [0, 1].map(() => {
    const ring = {};
    return {
      ring,
      firstElementChild: { style: {}, setAttribute() {} },
      querySelector: (name) => ({ setAttribute(key, value) { if (name === 'circle') ring[key] = value; } }),
    };
  });
  const root = { hidden: true, querySelectorAll: () => marks };
  const old = globalThis.document;
  globalThis.document = { getElementById: (id) => (id === 'pairFocus' ? root : {}) };
  t.after(() => {
    if (old) globalThis.document = old;
    else delete globalThis.document;
  });
  const camera = {
    screenPos: p => p, framePair() {},
    view: { w: 800, h: 450, z: 1, x: 0, y: 0 },
  };
  function sample(tick) {
    const living = new Map([0, 1].map(id => [id, {
      id, tick,
      massPoints: [0, 1, 2].map(nodeType => ({ pos: { x: 100 * nodeType + id, y: tick }, radius: 2, nodeType })),
      getBoundingBox: () => ({ minY: tick - 2, maxY: tick + 2 }),
      getAveragePosition: () => ({ x: 100, y: tick }),
    }]));
    return { tick, version: -tick, living };
  }
  let seen;
  const tracker = pairTracker(b => { seen = b; });
  tracker.start(0, 1, { start: 11, end: 23 });
  tracker.update(sample(23), camera);
  assert.deepEqual(marks.map(m => m.ring.cx), [100, 1]);
  const earlier = sample(11);
  tracker.update(earlier, camera);
  marks[0].firstElementChild.onclick();
  assert.equal(seen, earlier.living.get(0));
  assert.deepEqual(marks.map(m => m.ring.cy), [11, 11]);
  tracker.update(sample(44), camera);
  assert.equal(tracker.active, false);
  assert.ok(root.hidden);
});
