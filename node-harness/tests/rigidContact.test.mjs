import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { selfContact, supportLoad } from '../../sim-server/public/full-sim/js/engine/selfContact.mjs';
import { Vec2 } from '../../sim-server/public/full-sim/js/utils.js';

function cell(x, y, vy = 0, mass = 1) {
  return { pos: { x, y }, prevPos: { x, y: y - vy }, force: { x: 0, y: 0 }, radius: 1, mass, invMass: 1 / mass };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' != ' + b);

test('the rigid solve shares load even when a compressed tip is already moving away', () => {
  function run(supported, fixed) {
    const a = cell(-3, 0), b = cell(3, 0), p = cell(0, 0.1, 0.34), u = cell(0, 5);
    a.isFixed = b.isFixed = fixed;
    const strut = { p1: p, p2: u, isRigid: true, restLength: 5.76 };
    const body = { massPoints: [a, b, p, u], springs: [{ p1: a, p2: b }, { p1: b, p2: u }, strut], _tempVec1: new Vec2() };
    const faces = [];
    assert.equal(selfContact(body, 1 / 60, 225, faces), 0);
    assert.equal(faces.length, 3);
    p.prevPos.y = p.pos.y;
    p.pos.y += 0.34;
    SoftBody.prototype._projectRigidSpringConstraints.call(body, supported ? faces : null);
    near(a.pos.y, b.pos.y);
    if (fixed) near(a.pos.y, 0);
    for (const q of body.massPoints) near(q.pos.y - q.prevPos.y, q === p ? 0.34 : 0);
    assert.ok(Math.abs(u.pos.y - p.pos.y - strut.restLength) <= 0.001 * strut.restLength);
    return p.pos.y - a.pos.y;
  }
  assert.ok(run(false, false) < 0);
  assert.ok(run(true, false) > 0);
  assert.ok(run(true, true) > 0);
});

test('intersecting pressure constraints share the same displacement and cannot amplify it', () => {
  const tip = cell(0, 0.05, 0.4, 0.6), root = cell(0, 5, -0.2, 1.5);
  const massPoints = [tip, root], springs = [], faces = [];
  for (let i = 0; i < 5; i++) {
    const a = cell(-4, -i * 0.02, 0.03, 1.1);
    const b = cell(5, 0.01 * i, -0.07, 0.8);
    massPoints.push(a, b);
    springs.push({ p1: a, p2: b });
  }
  selfContact({ massPoints, springs }, 1 / 60, 225, faces);
  assert.ok(faces.length >= 15);
  const before = structuredClone(massPoints);
  const mu = 0.3, mv = mu * tip.mass / root.mass;
  supportLoad(faces, tip, root, 0, 1, mu, mv);
  for (const key of ['pos', 'prevPos']) {
    tip[key].y -= mu;
    root[key].y += mv;
  }
  let x = 0, y = 0, angular = 0, squared = 0;
  for (const [i, q] of massPoints.entries()) {
    const old = before[i], dx = q.pos.x - old.pos.x, dy = q.pos.y - old.pos.y;
    near(dx, q.prevPos.x - old.prevPos.x);
    near(dy, q.prevPos.y - old.prevPos.y);
    x += q.mass * dx;
    y += q.mass * dy;
    angular += q.mass * (old.pos.x * dy - old.pos.y * dx);
    squared += q.mass * (dx * dx + dy * dy);
  }
  near(x, 0);
  near(y, 0);
  near(angular, 0);
  assert.ok(squared < tip.mass * mu * mu + root.mass * mv * mv);
  const settled = structuredClone(massPoints);
  supportLoad(faces, tip, root, 0, 1, 0, 0);
  assert.deepEqual(massPoints, settled);
});
