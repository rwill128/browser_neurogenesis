import assert from 'node:assert/strict';
import test from 'node:test';
import { varyFrameBuds } from '../../sim-server/public/full-sim/js/engine/frameBuds.mjs';
import { validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';

const config = {
  GROWTH_MAX_POINTS_PER_CREATURE: 24, GROWTH_DISTANCE_MIN: 4, GROWTH_DISTANCE_MAX: 9,
  NEW_SPRING_REST_LENGTH_MAX: 14, GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4,
};
function frame(continuation = 1, reflected = true) {
  const blueprintPoints = [0, 17, 18, reflected ? -33 : 33, reflected ? -34 : 34].map((frameSite, i) => ({
    relX: 0, relY: [0, 5, 10, -5, -10][i], frameSite, radius: 1.4, mass: 0.7,
    policyLocus: 'locus/10/' + i, nodeType: i, channels: [0, i],
  }));
  const blueprintSprings = [[0, 1], [2, 1], [0, 3], [3, 4]].map(([p1Index, p2Index]) => ({
    p1Index, p2Index, restLength: 5, stiffness: 11,
  }));
  const growthPlan = { bend: Math.PI / 3, extension: 1, taper: 1, continuation };
  return { blueprintPoints, blueprintSprings, growthGenome: { growthPlan } };
}
function close(a, b) { assert.ok(Math.abs(a-b) < 1e-9, a + ' != ' + b); }

test('one mutation extends reflected arms with independent material and conserved mass and area', () => {
  const b = frame();
  b.growthGenome.growthPlan.taper = 0.84;
  assert.ok(varyFrameBuds(b, config, 0.1, 0.11));
  assert.deepEqual(b.planChange, { buds: { row: 2, copies: 2, fork: false } });
  assert.ok(validFrame(b, 140));
  const p = b.blueprintPoints;
  assert.deepEqual(p.slice(5).map(q => q.frameSite), [19, -35]);
  close(p[5].relX, -5 * Math.sqrt(3) / 2);
  close(p[5].relX, p[6].relX);
  close(p[5].relY, -p[6].relY);
  for (const [i, j] of [[2, 5], [4, 6]]) {
    close(p[i].mass + p[j].mass, 0.7);
    close(p[i].radius**2 + p[j].radius**2, 1.4**2);
    close(p[j].radius / p[i].radius, 0.84);
    assert.equal(p[j].policyLocus, undefined);
    assert.equal(p[j].frameBud, true);
    assert.equal(p[j].nodeType, p[i].nodeType);
    assert.notEqual(p[j].channels, p[i].channels);
    assert.deepEqual(b.blueprintSprings[j-1], {p1Index: i, p2Index: j, restLength: 5, stiffness: 11});
  }
});

test('rotated branches turn the same way, and forks use the earlier joint', () => {
  const b = frame(0, false);
  assert.ok(varyFrameBuds(b, config, 0.1, 0.11));
  assert.ok(validFrame(b, 140));
  assert.deepEqual(b.planChange.buds, { row: 2, copies: 2, fork: true });
  const [a, c] = b.blueprintPoints.slice(5);
  close(a.relX, -c.relX);
  close(a.relY, -c.relY);
  close(a.relY, 7.5);
  assert.deepEqual([a.frameSite, c.frameSite], [26, 42]);
  assert.deepEqual(b.blueprintSprings.slice(4).map(s => s.p1Index), [1, 3]);
});

test('a new row is itself inheritable and eligible to divide in the next generation', () => {
  const b = frame();
  b.growthGenome.growthPlan.bend = 0;
  assert.ok(varyFrameBuds(b, config, 0.1, 0.11));
  delete b.planChange;
  assert.ok(varyFrameBuds(b, config, 0.1, 0.23));
  assert.deepEqual(b.planChange.buds, { row: 3, copies: 2, fork: false });
  assert.deepEqual(b.blueprintPoints.slice(-2).map(p => p.frameSite), [20, -36]);
  assert.ok(validFrame(b, 140));
  delete b.planChange;
  const before = structuredClone(b);
  assert.equal(varyFrameBuds(b, config, 0.1, 0.11), false);
  assert.deepEqual(b, before);
});

test('the entire proposal fails without modifying either side when the last arm is obstructed or too small', () => {
  for (const change of [
    b => b.blueprintPoints.push({relX: -4.4, relY: -12.5, radius: 1, mass: 0.5}),
    b => b.blueprintPoints[4].mass = 0.18,
    b => b.blueprintPoints[4].radius = 0.65,
    b => b.blueprintSprings.pop(),
    b => { b.planChange = { division: true }; },
    (_, c) => c.GROWTH_MAX_POINTS_PER_CREATURE = 6,
    (_, c) => c.NEW_SPRING_REST_LENGTH_MAX = 4,
  ]) {
    const b = frame(), c = {...config};
    change(b, c);
    const before = structuredClone(b);
    assert.equal(varyFrameBuds(b, c, 0.1, 0.11), false);
    assert.deepEqual(b, before);
  }
});

test('division samples only the unused portion of the point addition draw', () => {
  for (const [chance, draw] of [[0, 0], [1, 0.99], [0.1, 0.09], [0.1, 0.191], [0.1, 1]]) {
    assert.equal(varyFrameBuds(frame(), config, chance, draw), false);
  }
  assert.ok(varyFrameBuds(frame(), config, 0.1, 0.189));
});
