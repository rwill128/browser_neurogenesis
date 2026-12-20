import test from 'node:test';
import assert from 'node:assert/strict';
import { toothAxis, considerSurface, exposed } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { strutShields } from '../../sim-server/public/full-sim/js/engine/fangShield.mjs';
import { STRUT_RADIUS } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';

function fixture(angle = 0, x = 0, y = 0) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const point = (u, v, radius = 1) => ({ pos: { x: x + u*c - v*s, y: y + u*s + v*c }, radius });
  const fang = point(0, 0, 2), base = point(-5, 0, 2), target = point(5, 0, 1.5);
  const body = { massPoints: [base, fang], springs: [{ p1: base, p2: fang }] };
  const prey = { massPoints: [target], springs: [] };
  const tooth = toothAxis(body, fang, .5);
  const dx = target.pos.x - x, dy = target.pos.y - y;
  considerSurface(tooth, { bodyRef: prey, pointRef: target }, dx, dy, dx*dx + dy*dy, target.radius);
  return { body, prey, tooth, fang, base, target, point };
}

const bar = (p1, p2) => ({ springs: [{ p1, p2 }] });

test('a folded arm can screen a bite even with both cells outside the tooth', () => {
  const { body, tooth, fang, base, point } = fixture();
  assert.ok(Math.abs(tooth.first - 2.52) < 1e-12);
  assert.equal(strutShields(tooth, fang, body), false);
  const p = point(2.75, 5), q = point(2.75, -5);
  body.massPoints.push(p, q);
  body.springs.push({ p1: base, p2: p }, { p1: p, p2: q });
  assert.ok(strutShields(tooth, fang, body));
  q.detached = true;
  assert.equal(strutShields(tooth, fang, body), false);
  q.detached = false;
  body.springs.pop();
  assert.equal(strutShields(tooth, fang, body), false);
  assert.equal(strutShields(tooth, fang, bar(fang, q)), false);
});

test('a prey link in front can shield its own cell, a link extending behind the prey cannot', () => {
  const { tooth, fang, target, prey, point } = fixture();
  prey.springs.push({ p1: target, p2: point(8, 0) });
  assert.equal(strutShields(tooth, fang, prey), false);
  prey.springs[0].p2 = point(1, 2);
  assert.ok(strutShields(tooth, fang, prey));
  assert.equal(tooth.item.pointRef, target);
  assert.equal(strutShields(tooth, fang, bar(point(-.1, -4), point(-.1, 4))), false);
  // Only the rear end reaches the tooth's base. Its far end ahead of
  // the fang must not give the rear part a blocking surface.
  const back = point(-.6, 1), far = point(.1, 5);
  assert.equal(strutShields(tooth, fang, bar(back, far)), false);
  assert.equal(strutShields(tooth, fang, bar(far, back)), false);
  assert.equal(strutShields(tooth, fang, bar(point(2, 0), point(2, 0))), false);
  assert.equal(strutShields({ ...tooth, first: -.1 }, fang, bar(point(.1, -2), point(.1, 2))), false);
});

test('a rigid periodic image preserves rotations, spring order, first-entry ties and true gaps', () => {
  for (const angle of [0, Math.PI / 2, 1.36, -2.15]) {
    const { tooth, fang, point } = fixture(angle, 12799, 1);
    const sx = 12800, sy = -8800;
    const plane = tooth.first + tooth.tip + STRUT_RADIUS;
    for (const delta of [-1e-7, 0, 1e-7]) {
      const p = point(plane + delta, -5), q = point(plane + delta, 5, 1.8);
      for (const u of [p, q]) { u.pos.x -= sx; u.pos.y -= sy; }
      for (const other of [bar(p, q), bar(q, p)]) {
        assert.equal(strutShields(tooth, fang, other), false);
        assert.equal(strutShields(tooth, fang, other, sx, sy), delta <= 0);
      }
    }
  }
});

test('finite rounded spans include a lateral tangent, an end cap and an interior crossing', () => {
  const { tooth, fang, point } = fixture();
  const hit = (x, y, u, v) => strutShields(tooth, fang, bar(point(x, y), point(u, v)));
  const pad = tooth.tip + STRUT_RADIUS;
  assert.ok(hit(.5, pad, 8, pad));
  assert.ok(!hit(.5, pad + 1e-6, 8, pad + 1e-6));
  assert.ok(hit(1, -pad, 2, -5));
  assert.ok(!hit(1, -pad - 1e-6, 2, -5));
  assert.ok(hit(-5, 0, 7, 0));
  assert.ok(hit(2, 1, 3, -2));
  assert.ok(!hit(2, 2, 3, 7)); // Infinite line would reach the axis.
});

test('a supportless fang uses the same radial direction as disk exposure', () => {
  const { body, fang, prey, point } = fixture();
  body.springs.length = 0;
  const tooth = toothAxis(body, fang, .5), target = point(0, 3.3, 1.5);
  considerSurface(tooth, { bodyRef: prey, pointRef: target }, 0, 3.3, 3.3 ** 2, 1.5);
  assert.ok(exposed(tooth, body, fang));
  assert.equal(tooth.tip, 0);
  assert.ok(strutShields(tooth, fang, bar(point(-5, 1), point(5, 1))));
  assert.equal(strutShields(tooth, fang, bar(point(-5, 2.2), point(5, 2.2))), false);
});
