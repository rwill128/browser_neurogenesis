import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { crossed } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';

function fixture(rules, supported = false) {
  const make = (id, cells, links) => {
    const massPoints = cells.map(([x, y, radius = 1]) => ({
      mass: 1,
      invMass: 1,
      radius,
      pos: { x, y },
      prevPos: { x, y },
    }));
    return { id, massPoints, springs: links.map(([i, j]) => ({ p1: massPoints[i], p2: massPoints[j] })) };
  };
  // The long limb reaches the other strut even though the cells stay apart.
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
  const b = make(
    2,
    [
      [126.1875, 86],
      [126.1875, 94],
    ],
    [[0, 1]],
  );
  const config = { WORLD_WIDTH: 256, WORLD_HEIGHT: 256, GRID_CELL_SIZE: 24, EVOLUTION_RULES: rules };
  const state = { softBodyPopulation: [a, b], particles: [] };
  const reefs = createReefs({
    state,
    config,
    snapshot: [{ id: 1, x: 100, y: 100, vx: 0, vy: 0, radius: 10, mass: 1, fixed: true }],
  });
  const p = a.massPoints[0];
  p.prevPos.x += 2;
  if (supported) {
    b.reefContacts = 1;
    b.massPoints[1].reefContact = { id: 1, gripped: false };
  }
  const pass = new CollisionPass(),
    scratch = { starts: [0, 4, 6], points: [] };
  pass.begin(state.softBodyPopulation, scratch);
  pass.boxes.set([109, 133, 88, 123, 120, 130, 84, 96]);
  for (const body of [a, b]) {
    for (const p of body.massPoints) scratch.points.push({ pointRef: p, x0: p.prevPos.x, y0: p.prevPos.y });
  }
  let pairs = 0;
  pass.finish(
    state.softBodyPopulation,
    config,
    rules >= 75
      ? (u, v) => {
          ++pairs;
          reefs.recordPair(u, v);
        }
      : undefined,
  );
  if (rules >= 75) assert.equal(pairs, 1);
  const crossing = () => {
    const [u, v] = a.massPoints,
      [x, y] = b.massPoints;
    return crossed(u.pos.x, u.pos.y, v.pos.x, v.pos.y, x.pos.x, x.pos.y, y.pos.x, y.pos.y);
  };
  assert.ok(!crossing());
  return { a, b, state, reefs, crossing, step: (observe) => reefs.step(1 / 60, null, null, observe) };
}

test('an unopposed neighbor takes the residual without changing the terrain response or velocity', () => {
  const old = fixture(75),
    guarded = fixture(76);
  const before = structuredClone(guarded.b.massPoints);
  old.step();
  guarded.step();
  assert.ok(old.crossing());
  assert.ok(!guarded.crossing());
  assert.deepEqual(guarded.a.massPoints, old.a.massPoints);
  const x = guarded.a.massPoints[1].pos.x + 0.32;
  for (let i = 0; i < before.length; i++) {
    const p = guarded.b.massPoints[i],
      prior = before[i];
    assert.ok(Math.abs(p.pos.x - x) < 1e-12);
    assert.equal(p.pos.y, prior.pos.y);
    for (const k of ['x', 'y'])
      assert.ok(Math.abs(p.pos[k] - p.prevPos[k] - (prior.pos[k] - prior.prevPos[k])) < 1e-10);
  }
});

test('do not move a retired, pinned or obstructed receiver', () => {
  for (const mode of ['retired', 'fixed', 'rock', 'neighbor']) {
    const { a, b, state, reefs, step } = fixture(76);
    const prior = b.massPoints[0].pos.x;
    if (mode === 'retired') b.springs.length = 0;
    if (mode === 'fixed') b.massPoints[0].isFixed = true;
    if (mode === 'rock')
      reefs.rocks.push({ id: 2, x: prior + 2.25, y: 86, vx: 0, vy: 0, radius: 1, mass: 1, fixed: true });
    if (mode === 'neighbor') {
      const q = { pos: { x: prior + 1.25, y: 86 }, radius: 0.2 };
      reefs.recordPair(b, { massPoints: [q], springs: [] });
    }
    const seen = [];
    step((q) => seen.push([q.id, q.massPoints[0].pos.x]));
    assert.equal(b.massPoints[0].pos.x, prior, mode);
    assert.ok(a.massPoints[1].pos.x > prior);
    assert.deepEqual(
      seen,
      state.softBodyPopulation.map((q) => [q.id, q.massPoints[0].pos.x]),
    );
  }
});

test('a retired pair cannot affect the next step and new contacts can resume', () => {
  const { a, b, step, crossing, reefs } = fixture(76);
  const points = structuredClone([...a.massPoints, ...b.massPoints]);
  const reset = () =>
    [...a.massPoints, ...b.massPoints].forEach((p, i) => Object.assign(p, structuredClone(points[i])));
  step();
  assert.ok(!crossing());
  reset();
  step();
  assert.ok(crossing());
  reset();
  reefs.recordPair(a, b);
  step();
  assert.ok(!crossing());
});

test('the earlier animal can move too, and both observers see the final poses in population order', () => {
  for (const support of [false, true]) {
    const normal = fixture(76, support),
      first = fixture(76, support);
    first.state.softBodyPopulation.reverse();
    const observed = [];
    normal.step();
    first.step((q) => observed.push([q.id, q.massPoints[0].pos.x]));
    assert.equal(first.crossing(), support);
    assert.deepEqual(normal.a.massPoints, first.a.massPoints);
    assert.deepEqual(normal.b.massPoints, first.b.massPoints);
    assert.deepEqual(
      observed,
      first.state.softBodyPopulation.map((q) => [q.id, q.massPoints[0].pos.x]),
    );
  }
});

test('a turn into two different neighbors cannot pick a winner from enumeration order', () => {
  for (const reverse of [false, true]) {
    const { a, b, state, reefs, step } = fixture(76);
    const c = structuredClone(b);
    c.id = 3;
    for (const p of c.massPoints) {
      p.pos.x += 0.01;
      p.prevPos.x += 0.01;
    }
    const before = [b, c].map((q) => q.massPoints[0].pos.x);
    reefs.recordPair(a, c);
    state.softBodyPopulation.push(c);
    if (reverse) state.softBodyPopulation.reverse();
    step();
    assert.deepEqual(
      [b, c].map((q) => q.massPoints[0].pos.x),
      before,
    );
  }
});
