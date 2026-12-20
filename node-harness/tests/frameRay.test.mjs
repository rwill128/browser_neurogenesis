import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchedRows, validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { divideRay } from '../../sim-server/public/full-sim/js/engine/frameRay.mjs';
import { varyFrameBuds } from '../../sim-server/public/full-sim/js/engine/frameBuds.mjs';
import { armOrigin } from '../../sim-server/public/observatory/armOrigins.mjs';

const config = {
  EVOLUTION_RULES: 141, GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4,
  GROWTH_MAX_POINTS_PER_CREATURE: 24, NEW_SPRING_REST_LENGTH_MAX: 14,
};
function radial(arms, fork = false, phase = 0) {
  const points = [], springs = [], bases = [];
  function point(frameSite, x, y) {
    const id = points.length;
    points.push({ frameSite, relX: x + 6, relY: y - 7, radius: 1.2, mass: .8,
      bending: .3, policyLocus: 'locus/4/' + id, organ: [id] });
    return id;
  }
  function link(a, b) {
    const p = points[a], q = points[b];
    springs.push({ p1Index: a, p2Index: b, restLength: .97 * Math.hypot(p.relX - q.relX, p.relY - q.relY),
      stiffness: 11, damping: 2 });
  }
  point(0, 0, 0);
  for (let i = 0; i < arms; i++) {
    const t = phase + i * 2 * Math.PI / arms, c = Math.cos(t), s = Math.sin(t), key = 16 * (i + 1);
    const base = point(key + 1, 6*c, 6*s);
    link(base, 0);
    link(base, point(key + 2, 12*c, 12*s));
    if (i === 0 && fork) {
      const end = point(key + 10, 10*c - 4*s, 10*s + 4*c);
      points[end].frameBud = true;
      link(end, base);
    }
    bases.push(base);
  }
  if (arms > 2) bases.forEach((p, i) => link(bases[(i+1) % arms], p));
  return { id: 44, blueprintPoints: points, blueprintSprings: springs };
}
const divide = (b, fraction = .02, cfg = config) =>
  divideRay(b, cfg, matchedRows(b.blueprintPoints, b.blueprintSprings).get(2), fraction);
const near = (a, b) => assert.ok(Math.abs(a-b) < 1e-9, a + ' differs from ' + b);
const mass = b => b.blueprintPoints.reduce((a, p) => a + p.mass, 0);
const area = b => b.blueprintPoints.reduce((a, p) => a + p.radius ** 2, 0);

test('an entire arm with its fork can divide while retaining material, bending, links and organ identities', () => {
  const b = radial(3, true, 2.8), original = structuredClone(b);
  assert.ok(divide(b));
  assert.deepEqual(b.planChange.ray, { from: 3, to: 4, source: 1, cells: 3 });
  assert.ok(validFrame(b, 141));
  assert.equal(validFrame(b, 140), false);
  near(mass(b), mass(original));
  near(area(b), area(original));
  const points = b.blueprintPoints, cells = points.slice(-3);
  assert.deepEqual(cells.map(p => p.frameSite), [65, 66, 74]);
  for (const [i, cell] of cells.entries()) {
    assert.deepEqual(cell.organ, points[i+1].organ);
    assert.notEqual(cell.organ, points[i+1].organ);
    assert.equal(cell.frameRay, true);
    assert.equal(cell.frameBud, undefined);
    assert.equal(cell.policyLocus, undefined);
    assert.equal(cell.bending, .3);
    cell.policyLocus = 'locus/44/' + (8 + i);
  }
  assert.equal(armOrigin(b, 20), null);
  assert.equal(points[3].frameBud, true);
  assert.deepEqual(points.slice(0, 8).map(p => p.policyLocus), original.blueprintPoints.map(p => p.policyLocus));
  assert.equal(b.blueprintSprings.length, original.blueprintSprings.length + 4);
  for (const s of b.blueprintSprings) {
    const p = points[s.p1Index], q = points[s.p2Index];
    near(s.restLength, .97 * Math.hypot(p.relX - q.relX, p.relY - q.relY));
  }
});

test('incremental changes preserve spatial order around the hub even when site IDs run out of order', () => {
  const b = radial(2, false, 1.1);
  for (let count = 3; count <= 8; count++) {
    delete b.planChange;
    assert.ok(divide(b, ((count-3)%4+.2)/(count-1)));
    assert.ok(validFrame(b, 141));
    const roots = b.blueprintPoints.filter(p => (p.frameSite & 15) === 1);
    const angles = roots.map(p => Math.atan2(p.relY+7, p.relX-6)).sort((a,b) => a-b);
    assert.equal(angles.length, count);
    for (let j = 1; j < count; j++) near(angles[j]-angles[j-1], 2*Math.PI/count);
  }
  delete b.planChange;
  assert.equal(divide(b), false);
});

test('a blocked copy, incomplete ray, mirror, material floor or full body fails atomically', () => {
  for (const change of [
    b => { b.blueprintSprings.splice(3, 1); },
    b => { b.blueprintPoints[1].mass = .195; },
    b => { b.blueprintPoints[1].radius = .68; },
    b => { b.blueprintPoints[4].frameSite *= -1; },
    b => { b.blueprintPoints.push({ relX: 6+3, relY: -7-3*Math.sqrt(3), radius: 1, mass: 1 }); },
    (b, c) => { c.GROWTH_MAX_POINTS_PER_CREATURE = 6; },
    b => { b.planChange = { brace: {} }; },
  ]) {
    const b = radial(2), c = { ...config };
    change(b, c);
    const before = structuredClone(b);
    assert.equal(divide(b, .1, c), false);
    assert.deepEqual(b, before);
  }
});

test('the whole-arm mutation occupies only the unused part of the previous draw on new rules', () => {
  const b = radial(2);
  assert.equal(varyFrameBuds(b, { ...config, EVOLUTION_RULES: 140 }, .1, .2), false);
  assert.equal(varyFrameBuds(b, config, .1, .3), false);
  assert.ok(varyFrameBuds(b, config, .1, .2));
  assert.equal(b.planChange.ray.to, 3);
});
