import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { crossed, crossesDuringShift } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';

function make(id, cells, links = [[0, 1]]) {
  const massPoints = cells.map(([x, y, radius = 1]) => ({
    mass: 1,
    invMass: 1,
    radius,
    pos: { x, y },
    prevPos: { x, y },
  }));
  return { id, massPoints, springs: links.map(([i, j]) => ({ p1: massPoints[i], p2: massPoints[j] })) };
}

function fixture(rules, reverse = false) {
  // A distal limb rests on another animal. Restoring the old hold would
  // sweep that limb up through its neighbor. Catching on the right is safe.
  const a = make(
    1,
    [
      [111, 100, 2],
      [125, 90, 1.1875 - 0.32],
      [130, 114],
      [132, 122],
    ],
    [
      [0, 1],
      [0, 2],
      [2, 3],
    ],
  );
  const b = make(2, [
    [121, 88.8125],
    [129, 88.8125],
  ]);
  const config = { WORLD_WIDTH: 256, WORLD_HEIGHT: 256, GRID_CELL_SIZE: 24, EVOLUTION_RULES: rules };
  const state = { softBodyPopulation: [a, b], particles: [] };
  const reefs = createReefs({
    state,
    config,
    snapshot: [{ id: 1, x: 100, y: 100, vx: 0, vy: 0, radius: 10, mass: 1, fixed: true }],
  });
  const p = a.massPoints[0];
  p.prevPos.x += 2;
  p.canBeGrabber = p.isGrabbing = true;
  p.reefContact = { id: 1, gripped: true, nx: Math.cos(0.17), ny: -Math.sin(0.17) };
  a.reefGrips = 1;
  const pass = new CollisionPass(),
    scratch = { starts: [0, 4, 6], points: [] };
  pass.begin(state.softBodyPopulation, scratch);
  pass.boxes.set([109, 133, 88, 123, 120, 130, 84, 96]);
  for (const body of [a, b])
    for (const pointRef of body.massPoints)
      scratch.points.push({ pointRef, x0: pointRef.prevPos.x, y0: pointRef.prevPos.y });
  let pairs = 0;
  pass.finish(
    state.softBodyPopulation,
    config,
    reefs.recordPair &&
      ((u, v) => {
        pairs++;
        if (reverse) reefs.recordPair(v, u);
        else reefs.recordPair(u, v);
      }),
  );
  assert.equal(pairs, rules >= 75 ? 1 : 0);
  const crossing = () => {
    const [u, v] = a.massPoints,
      [x, y] = b.massPoints;
    return crossed(u.pos.x, u.pos.y, v.pos.x, v.pos.y, x.pos.x, x.pos.y, y.pos.x, y.pos.y);
  };
  assert.ok(!crossing());
  return { a, b, crossing, step: () => reefs.step(1 / 60) };
}

test('a grip blocked by a neighbor reattaches at the swept rock contact from either pair order', () => {
  for (const reverse of [false, true]) {
    const old = fixture(74, reverse),
      guarded = fixture(75, reverse);
    old.step();
    guarded.step();
    assert.ok(old.crossing());
    assert.ok(!guarded.crossing());
    assert.equal(guarded.a.reefGrips, 1);
    const p = guarded.a.massPoints[0];
    assert.equal(p.reefContact.id, 1);
    assert.ok(p.reefContact.nx > 0.999);
    assert.ok(Math.abs(p.reefContact.ny) < 0.001);
  }
});

test('retired links and contacts from the previous tick cannot block an old hold', () => {
  for (const retired of [false, true]) {
    const { a, b, step, crossing } = fixture(75);
    if (retired) b.springs.length = 0;
    else {
      const initial = structuredClone(a.massPoints);
      step();
      assert.ok(!crossing());
      a.massPoints.forEach((p, i) => Object.assign(p, initial[i]));
    }
    step();
    assert.ok(crossing());
    assert.ok(a.massPoints[0].reefContact.ny < -0.16);
  }
});

test('a clasp cannot pull a link completely across a shorter or longer span', () => {
  for (const y of [1, 4]) {
    const a = make(1, [
      [0, -2],
      [0, 2],
    ]);
    const b = make(2, [
      [3, -y],
      [3, y],
    ]);
    assert.ok(crossesDuringShift(a, b, 6, 0));
    assert.ok(crossesDuringShift(b, a, -6, 0));
    assert.ok(!crossesDuringShift(a, b, 2, 0));
    assert.ok(!crossesDuringShift(a, b, 6, 15));
  }
  const a = make(1, [
    [0, -2],
    [0, 2],
  ]);
  const b = make(2, [
    [-1, 0],
    [1, 0],
  ]);
  assert.ok(!crossesDuringShift(a, b, 3, 0));
});
