import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { selfContact } from '../../sim-server/public/full-sim/js/engine/selfContact.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
const point = (x, y, vx = 0, vy = 0, m = 1) => ({
  pos: { x, y },
  prevPos: { x: x - vx, y: y - vy },
  force: { x: 0, y: 0 },
  mass: m,
  invMass: 1 / m,
  radius: 1,
});
const hit = (a, b, p) => selfContact({ massPoints: [p, a, b], springs: [{ p1: a, p2: b }] }, DT, 225);
function step(q) {
  const { pos: p, prevPos: v, invMass: w, force: f } = q;
  return q.isFixed ? [0, 0] : [p.x - v.x + f.x * w * DT * DT, p.y - v.y + f.y * w * DT * DT];
}
function invariants(points) {
  let x = 0,
    y = 0,
    L = 0,
    E = 0;
  for (const p of points) {
    const [u, v] = step(p),
      m = p.mass;
    x += m * u;
    y += m * v;
    L += m * (p.pos.x * v - p.pos.y * u);
    E += (m * (u * u + v * v)) / 2;
  }
  return { x, y, L, E };
}

test('a strike transfers a conservative normal impulse to both supports without moving any tissue', () => {
  const a = point(-5, 0, 0, 0.1, 0.4),
    b = point(5, 0, 0, 0.1, 1.2),
    p = point(-2.5, 2, 0, -0.1, 0.7);
  // The existing external load makes this a collision during the next step.
  p.force.y = -12000;
  const all = [p, a, b],
    before = structuredClone(all),
    start = invariants(all);
  assert.ok(hit(a, b, p));
  const end = invariants(all);
  near(start.x, end.x);
  near(start.y, end.y);
  near(start.L, end.L);
  assert.ok(end.E < start.E);
  for (const [i, q] of all.entries()) {
    assert.deepEqual(q.pos, before[i].pos);
    assert.deepEqual(q.force, before[i].force);
    near(step(q)[0], 0);
  }
  const da = step(a)[1] - 0.1,
    db = step(b)[1] - 0.1;
  near(a.mass * da, 3 * b.mass * db);
  near(p.pos.y + step(p)[1] - 0.75 * step(a)[1] - 0.25 * step(b)[1], p.radius);
});

test('a tangent, retreat, clear flyby and a degenerate edge exert no artificial force', () => {
  for (const p of [point(0, 1, 4, 0), point(0, 2, 0, 2), point(0, 3, 40, -4)]) {
    const a = point(-5, 0),
      b = point(5, 0);
    const old = structuredClone([a, b, p]);
    assert.equal(hit(a, b, p), 0);
    assert.deepEqual([a, b, p], old);
  }
  assert.equal(hit(point(0, 0), point(0, 0), point(0, 2, 0, -4)), 0);
});

test('direct and indexed swept boxes agree on impulses and rigid support order', () => {
  for (let n = 3; n <= 7; n++) {
    const massPoints = [point(-4, 0), point(4, 0), point(0, .5, 0, -1),
      point(1, -.5, 0, 2), point(-1, .6, .5, -1), point(-3, 4, 1, -5), point(0, 3)].slice(0, n);
    massPoints[0].isFixed = true;
    const springs = massPoints.slice(1).map((p2, i) => ({ p1: massPoints[i], p2 }));
    const small = { massPoints, springs }, indexed = structuredClone(small);
    // Distant resting cells enlarge the index without changing sweep reach.
    while (indexed.massPoints.length < 12) indexed.massPoints.push(point(100, 100));
    const directFaces = [], indexedFaces = [];
    const hits = selfContact(small, DT, 225, directFaces);
    assert.ok(hits > 0 && directFaces.length > 0);
    assert.equal(hits, selfContact(indexed, DT, 225, indexedFaces));
    assert.deepEqual(massPoints, indexed.massPoints.slice(0, n));
    assert.deepEqual(directFaces.map(f => massPoints.indexOf(f.point)),
      indexedFaces.map(f => indexed.massPoints.indexOf(f.point)));
  }
});

test('compression releases bounded elastic energy and leaves fixed endpoints anchored', () => {
  const a = point(-4, 0),
    b = point(4, 0),
    p = point(0, 0.4, 0, 0, 0.1);
  a.isFixed = b.isFixed = true;
  const old = structuredClone([a, b]);
  const energy = () => (225 * Math.max(0, 1 - p.pos.y) ** 2) / 2;
  const start = energy();
  for (let i = 0; i < 60; i++) {
    hit(a, b, p);
    const dy = step(p)[1];
    if (i === 0) assert.ok(dy > 0 && dy < 0.4);
    p.prevPos.y = p.pos.y;
    p.pos.y += dy;
    assert.ok(energy() + (p.mass * (dy / DT) ** 2) / 2 <= start + 1e-10);
  }
  assert.ok(p.pos.y >= 1);
  assert.deepEqual([a, b], old);
});

test('a moving rod catches a glancing strike from outside the face, including across cell mask boundaries', () => {
  for (const slot of [0, 31, 32, 63, 64, 79]) {
    const a = point(-4, 0, -0.3, 0.6),
      b = point(4, 0, 0.3, -0.6),
      p = point(-6, 3, 10, -6);
    const points = Array.from({ length: 80 }, (_, i) => point(20 + i, 20 + i));
    points[2] = a;
    points[5] = b;
    points[slot] = p;
    const body = { massPoints: points, springs: [{ p1: a, p2: b }] };
    const start = invariants(points);
    assert.ok(selfContact(body, DT, 225));
    const end = invariants(points);
    near(start.x, end.x);
    near(start.y, end.y);
    near(start.L, end.L);
    assert.ok(end.E < start.E);
    for (let i = 0; i <= 128; i++) {
      const pos = (q) => [q.pos.x + (step(q)[0] * i) / 128, q.pos.y + (step(q)[1] * i) / 128];
      const [x, y] = pos(a),
        [u, v] = pos(b),
        [r, s] = pos(p);
      assert.ok((u - x) * (s - y) - (v - y) * (r - x) > 0);
    }
    body.springs.length = 0;
    assert.equal(selfContact(body, DT, 225), 0);
  }
});

test('a rapid impact in a narrow fork rechecks the other face after momentum transfer', () => {
  const a = point(0, 0),
    b = point(30, 0),
    c = point(15 * Math.sqrt(3), 15);
  a.isFixed = b.isFixed = c.isFixed = true;
  const u = Math.cos(Math.PI / 12),
    v = Math.sin(Math.PI / 12);
  const p = point(5 * u, 5 * v, -15 * u, -15 * v);
  const body = {
    massPoints: [a, b, c, p],
    springs: [
      { p1: a, p2: b },
      { p1: a, p2: c },
    ],
  };
  assert.ok(selfContact(body, DT, 225) > 1);
  const [dx, dy] = step(p),
    x = p.pos.x + dx,
    y = p.pos.y + dy;
  assert.ok(y > 0 && x > Math.sqrt(3) * y);
  assert.ok(Math.hypot(dx, dy) < 15);
});

function crossings(body) {
  const side = (a, b, p) =>
    (b.pos.x - a.pos.x) * (p.pos.y - a.pos.y) - (b.pos.y - a.pos.y) * (p.pos.x - a.pos.x);
  let n = 0;
  for (const [i, { p1: a, p2: b }] of body.springs.entries())
    for (let j = 0; j < i; j++) {
      const { p1: c, p2: d } = body.springs[j];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) n++;
    }
  return n;
}

test('a real fold stays on its original side, with exact replay from the first contact', async (t) => {
  const basin = (rules) => createBasin({ rules, seed: 1321, scale: 1, gpu: false });
  const focus = (w) => w.population.find((b) => b.id === 26);
  const old = await basin(43);
  for (let i = 0; i < 46; i++) old.step();
  assert.ok(crossings(focus(old)) > 0);
  old.dispose();
  const w = await basin(44);
  t.after(() => w.dispose());
  for (let i = 0; i < 35; i++) w.step();
  const blob = await new Response(saveStream(w)).blob();
  async function continueTo120(basin) {
    const retained = focus(basin).massPoints.slice();
    const links = focus(basin).springs.slice();
    for (let i = 35; i < 120; i++) {
      basin.step();
      const b = focus(basin);
      assert.ok(retained.every((p) => b.massPoints.includes(p)));
      assert.ok(links.every((s) => b.springs.includes(s)));
      assert.equal(crossings(b), 0);
      assert.equal(
        b.motionGuardPositionResets + b.motionGuardAccelerationClampEvents + b.motionGuardVelocityClampEvents,
        0,
      );
    }
    const h = createHash('sha256');
    for await (const block of checkpointBlocks(basin)) h.update(block);
    return h.digest('hex');
  }
  const expected = await continueTo120(w);
  const restored = await loadStream(blob.stream());
  t.after(() => restored.dispose());
  assert.equal(await continueTo120(restored), expected);
});
