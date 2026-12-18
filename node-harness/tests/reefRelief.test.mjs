import test from 'node:test';
import assert from 'node:assert/strict';
import { sweptLinkContains } from '../../sim-server/public/observatory/reefRelief.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { crossed } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';

// Reduced Twilight Reef #938 and #2740. Keep every mass and only the
// opposing limb. x,y,previous x,y,radius,mass and last support normal.
const pose = [
  [27.22138, 59.16918, 27.44821, 59.15766, 2.21201, 0.69674],
  [33.62684, 57.59584, 33.26437, 57.80792, 1.90133, 0.49514],
  [41.02133, 55.51603, 41.34934, 55.17295, 1.86625, 0.43452],
  [47.98956, 54.70662, 47.76779, 53.15427, 1.83181, 0.53179, -0.7266173061, -0.68704242262],
  [53.48718, 58.14333, 53.36505, 55.53114, 1.79801, 0.50111, -0.32128780504, -0.94698159767],
  [60.15574, 64.38203, 61.90142, 65.42406, 1.76483, 0.45609, 0.9917684334, -0.12804442395],
  [22.95483, 54.14114, 23.04747, 54.42419, 1.90133, 0.49514],
  [19.03954, 48.10331, 18.95288, 48.31978, 1.86625, 0.43452, -0.23918050849, 0.97097512036],
  [15.68261, 41.7754, 15.42569, 42.10456, 1.83181, 0.53179, -0.59623745211, 0.80280813443],
  [12.40272, 35.67604, 11.95896, 36.12386, 1.79801, 0.50111, -0.86799450302, 0.4965738039],
  [9.05693, 29.74818, 8.42751, 30.31047, 1.76483, 0.45609],
];
function mesh(massPoints, links) {
  return { massPoints, springs: links.map(([a, b]) => ({ p1: massPoints[a], p2: massPoints[b] })) };
}
function motion(points) {
  let x = 0,
    y = 0,
    m = 0,
    px = 0,
    py = 0,
    l = 0,
    k = 0;
  for (const { pos, prevPos, mass } of points) {
    const u = pos.x - prevPos.x,
      v = pos.y - prevPos.y;
    x += pos.x * mass;
    y += pos.y * mass;
    m += mass;
    px += u * mass;
    py += v * mass;
    l += (pos.x * v - pos.y * u) * mass;
    k += (u * u + v * v) * mass;
  }
  return [px, py, l - (x * py - y * px) / m, k];
}
function run(rules, { offset = 0, history = true, blocker = false, distant = false } = {}) {
  const point = (x, y, radius, mass = 1, u = x, v = y) => ({
    pos: { x: x + offset, y },
    prevPos: { x: u + offset, y: v },
    radius,
    mass,
  });
  const a = mesh(
    pose.map(([x, y, u, v, r, m]) => point(x, y, r, m, u, v)),
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [0, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 10],
      [1, 6],
    ],
  );
  const b = mesh(
    [
      point(24.30015, 63.52105, 1.3604),
      point(21.18973, 59.57274, 1.36368),
      point(19.7662, 54.86041, 1.36696),
    ],
    [
      [0, 1],
      [1, 2],
    ],
  );
  const softBodyPopulation = [a, b];
  if (blocker) softBodyPopulation.push(mesh([point(63.71128, 52.25796, 1)], []));
  if (distant) softBodyPopulation.push(mesh([point(10, 175, 1), point(134, 175, 1)], [[0, 1]]));
  const snapshot = [
    { id: 1, x: 26.53646 + offset, y: 27.97844, vx: 0, vy: 0, mass: 14.41961, radius: 14.95527, fixed: true },
    {
      id: 2,
      x: 56.11126 + offset,
      y: 58.00691,
      vx: -1.1055,
      vy: 8.9617,
      mass: 4.71325,
      radius: 7.86686,
      fixed: false,
    },
  ];
  const reefs = createReefs({
    config: { WORLD_WIDTH: 256, WORLD_HEIGHT: 256, EVOLUTION_RULES: rules, IS_WORLD_WRAPPING: true },
    state: { softBodyPopulation, particles: [] },
    snapshot,
  });
  const points = a.massPoints;
  if (history)
    pose.forEach(([, , , , , , nx, ny], i) => {
      if (nx !== undefined) points[i].reefContact = { id: i < 6 ? 2 : 1, nx, ny, gripped: i === 3 };
    });
  points[3].canBeGrabber = points[3].isGrabbing = true;
  reefs.recordPair(a, b);
  reefs.step(1 / 60);
  let crossings = 0;
  for (const { p1, p2 } of a.springs)
    for (const q of b.springs) {
      const u = p1.pos,
        v = p2.pos,
        x = q.p1.pos,
        y = q.p2.pos;
      if (crossed(u.x, u.y, v.x, v.y, x.x, x.y, y.x, y.y)) crossings++;
    }
  return { points, crossings, rock: snapshot[1], grips: a.reefGrips };
}
test('multiple translations may jam a limb, release a displaced grip without changing the measured impulse', () => {
  for (const offset of [0, 210]) {
    const old = run(88, { offset }),
      next = run(89, { offset });
    assert.equal(old.crossings, 2);
    assert.deepEqual(run(89, { offset, distant: true }), next);
    assert.equal(next.crossings, 0);
    assert.equal(old.grips, 1);
    assert.equal(next.grips, 0);
    assert.equal(next.rock.grips, 0);
    assert.equal(next.rock.vx, old.rock.vx);
    assert.equal(next.rock.vy, old.rock.vy);
    const pressure = (p) => p.reefContact?.pressure;
    assert.deepEqual(next.points.map(pressure), old.points.map(pressure));
    const reference = motion(old.points);
    motion(next.points).forEach((v, i) => assert.ok(Math.abs(v - reference[i]) < 1e-9));
    for (const [i, p] of next.points.entries())
      for (const [j, q] of next.points.entries()) {
        const d = Math.hypot(pose[i][0] - pose[j][0], pose[i][1] - pose[j][1]);
        assert.ok(Math.abs(Math.hypot(p.pos.x - q.pos.x, p.pos.y - q.pos.y) - d) < 1e-9);
      }
  }
});
test('no speculative turn through a third animal or without supporting contact history', () => {
  for (const options of [{ history: false }, { blocker: true }])
    assert.deepEqual(run(89, options), run(88, options));
});

test('a deep but fully resolved translation keeps the existing support and pose', () => {
  function step(rules) {
    const body = mesh(
      [
        [9, -4],
        [7, -7],
        [9, -6],
      ].map(([x, y]) => ({
        pos: { x: 100 + x, y: 100 + y },
        prevPos: { x: 100 + x, y: 100 + y },
        mass: 1,
        radius: 1,
        canBeGrabber: true,
        isGrabbing: true,
      })),
      [
        [0, 1],
        [1, 2],
      ],
    );
    const snapshot = [{ id: 1, x: 100, y: 100, radius: 10, mass: 10, fixed: true, vx: 0, vy: 0 }];
    const reefs = createReefs({
      config: { WORLD_WIDTH: 256, WORLD_HEIGHT: 256, EVOLUTION_RULES: rules, IS_WORLD_WRAPPING: true },
      state: { softBodyPopulation: [body], particles: [] },
      snapshot,
    });
    reefs.step(1 / 60);
    return { points: body.massPoints, grips: body.reefGrips };
  }
  const original = step(88);
  assert.ok(original.points.every((p) => Math.hypot(p.pos.x - 100, p.pos.y - 100) >= 11 - 1e-7));
  assert.ok(original.points[1].reefContact.gripped);
  assert.deepEqual(step(89), original);
});

test('a link sweeping a disk center exactly along the diagonal is still blocked', () => {
  const a = { x: 0, y: 0 },
    b = { x: 10, y: 0 },
    c = { x: 0, y: 10 },
    d = { x: 10, y: 10 };
  for (const p of [
    { x: 5, y: 5 },
    { x: 4.99, y: 5 },
    { x: 5.01, y: 5 },
  ]) {
    assert.ok(sweptLinkContains(p, a, b, c, d));
    assert.ok(sweptLinkContains(p, b, a, d, c));
  }
  assert.ok(!sweptLinkContains({ x: 15, y: 15 }, a, b, c, d));
  assert.ok(!sweptLinkContains({ x: 5, y: 0 }, a, b, a, b));
});
