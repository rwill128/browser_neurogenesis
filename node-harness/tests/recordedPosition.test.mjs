import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  traceRecordedDescent,
  recordedRoute,
  retainedRoles,
} from '../../sim-server/public/observatory/recordedDescent.mjs';
import { routeColors, routeTint, routeProfile } from '../../sim-server/public/observatory/recordedRoutes.mjs';
import { crossPanel } from '../../sim-server/public/observatory/crossView.mjs';

const { sample } = JSON.parse(
  readFileSync(new URL('../fixtures/jet-siblings.json', import.meta.url), 'utf8'),
);
const recording = {
  ticks: sample.map((r) => r.tick),
  parents: async (i) => sample[i].rows.toReversed(),
};
const follow = (origin, index, role, source = recording) =>
  traceRecordedDescent(source, origin, undefined, undefined, { index, role, number: 1 });
const ids = (trace, id) => recordedRoute(trace, id).map((p) => p.id);

test('8× seed 7319 shows a jet retained, repurposed and lost from the living body', async () => {
  const t = await follow(6721, 1, 7);
  t.tissueMode = true;
  assert.equal(t.position.locus, 'locus/1287/1');
  assert.deepEqual(ids(t, 12432), [6721, 7502, 10615, 12432]);
  assert.deepEqual(ids(t, 12747), [6721, 7502, 10615, 11468, 12747]);
  assert.equal(t.paths.get(11313).position.previous, 6721);
  assert.equal(t.paths.get(11313).position.via, 'Seed parent');
  assert.deepEqual(
    t.inheritance.map((s) => [s.living, s.present, s.changed]),
    [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [1, 1, 0],
      [1, 1, 0],
      [3, 3, 0],
      [5, 5, 1],
      [5, 5, 1],
      [4, 2, 1],
    ],
  );
  assert.deepEqual(t.inheritance[6].split, [11468, 12432]);
  assert.equal(t.inheritance[8].split, undefined);
  t.index = 8;
  assert.equal(routeTint(t, 11468), routeColors.source);
  assert.equal(routeTint(t, 12432), routeColors.changed);
  assert.equal(routeTint(t, 12747), routeColors.descendant);
  assert.equal(retainedRoles(t.paths.get(12432), 8), 1 << 9);
  t.index = 6;
  assert.equal(routeTint(t, 11468), routeColors.descendant);
  assert.equal(retainedRoles(t.paths.get(11468), 6), 1 << 7);
  const world = {
    recorded: true,
    recordedTrace: t,
    regions: { areas: [{}, {}, { name: 'Sunlit shelf 3' }] },
    selectedId: 11468,
    development: {
      motors: [
        { key: 'motor-locus%2F1287%2F2', jet: true, flow: { x: 4, y: 3 } },
        { key: 'motor-locus%2F1287%2F1', jet: true, flow: { x: 0, y: 0.10176 } },
      ],
    },
  };
  assert.match(routeProfile(world, 11468), /Water impulse · 0.102/);
  t.index = 8;
  assert.doesNotMatch(routeProfile(world, 11468), /Water impulse/);
  assert.match(routeProfile(world, 11468), /Plan only/);
  const emitter = await follow(3773, 1, 4);
  for (const id of [6721, 11313]) {
    assert.ok(emitter.paths.has(id), 'structural parent is a real ancestor');
    assert.equal(emitter.paths.get(id).position, undefined, 'both jets came from another branch');
  }
});

test('the same position and role from a different parent cannot substitute for inheritance', async () => {
  // Both branches have identical swimmers. #4 received this position from
  // pollen #3, with #1 supplying a shorter but irrelevant structural path.
  const rows = [
    { id: 1, parent: -1, donor: -1, cells: [1, 11, 1, 45] },
    { id: 2, parent: 1, donor: -1, cells: [1, 45, 1, 11] },
    { id: 3, parent: 2, donor: -1, cells: [1, 11, 1, 45] },
    { id: 4, parent: 1, donor: 3, cells: [1, 45, 1, 11], alleles: { frame: 1, imports: [1] } },
    { id: 5, parent: 4, donor: -1, cells: [1, 9] },
    { id: 6, parent: 5, donor: -1, cells: [1, 11] },
    { id: 7, parent: 6, donor: -1, cells: [7, 11] },
    { id: 9, parent: 8, donor: -1, cells: [1, 11] },
  ];
  const source = { ticks: [10], parents: async () => rows.slice() };
  const t = await follow(1, 0, 5, source);
  assert.deepEqual(ids(t, 4), [1, 4]);
  t.tissueMode = true;
  assert.deepEqual(ids(t, 4), [1, 2, 3, 4]);
  assert.equal(t.paths.get(4).position.index, 1);
  assert.equal(t.paths.get(4).position.via, 'Pollen');
  assert.equal(t.paths.get(6).position.role, 5);
  assert.equal(t.paths.get(6).position.changed, true, 'a reversal still includes an earlier change');
  assert.equal(t.paths.get(7).position, undefined);
  assert.equal(t.paths.has(9), false);
  await assert.rejects(follow(1, 0, 6, source), /inherited tissue/);
  await assert.rejects(follow(1, 50, 5, source), /inherited tissue/);
  delete rows[3].alleles;
  await assert.rejects(follow(1, 0, 5, source), /inherited tissue/);
  await assert.rejects(
    follow(1, 0, 5, { ticks: [1], parents: async () => [{ id: 1, parent: -1, donor: -1 }] }),
    /missing/,
  );
});

test('select the actual inherited plan index even if only one of several cells differed', () => {
  const body = { id: 6721, parentBodyId: 1287, pollenParentId: 3773 };
  const data = {
    cross: { frame: 3773, copied: 4, shared: [[1, 7, 4, 0]] },
    points: [2, 7, 6, 3].map((r) => [0, 0, 1, r]),
  };
  assert.doesNotMatch(crossPanel(body, data, 1287), /data-position/);
  assert.match(
    crossPanel(body, data, 1287, true),
    /data-descendants="6721" data-position="1" data-number="1" data-role="7"/,
  );
});
