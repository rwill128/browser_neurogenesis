import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { clearGeometry, reshapeLimbs } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { rowOf, specializeSection, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';

const index = (b, site) => b.blueprintPoints.findIndex(p => p.segmentSite === site);
const at = (b, site) => b.blueprintPoints[index(b, site)];
const close = (x, y) => assert.ok(Math.abs(x-y) < 1e-10, x + ' differs from ' + y);
const identity = b => b.blueprintPoints.map(p => [p.segmentSite, p.policyLocus, p.relX, p.relY]);

function link(b, a, c) {
  const p = at(b, a), q = at(b, c);
  b.blueprintSprings.push({
    p1Index: index(b, a), p2Index: index(b, c),
    restLength: Math.hypot(p.relX-q.relX, p.relY-q.relY),
  });
}

// Four sections. The two middle sections share one region, and every
// section has paired two-joint limbs. Put the reflected side first.
function plan() {
  const b = { blueprintPoints: [], blueprintSprings: [] };
  for (let n = 1; n <= 4; n++) {
    const center = n*8;
    const roles = n === 1 ? [N.EYE, N.SWIMMER, N.PREDATOR] :
      n === 4 ? [N.JET, N.ATTRACTOR, N.REPULSOR] : [N.PHOTOSYNTHETIC, N.EATER, N.JET];
    function add(site, y, depth) {
      b.blueprintPoints.push({
        relX: (n-1)*6, relY: y, mass: .6, radius: 1, policyLocus: 'locus/1/' + b.blueprintPoints.length,
        segmentSite: site, segmentGroup: n === 4 ? 3 : Math.min(n, 2), organRepeat: true,
        nodeType: roles[depth], fangAngle: roles[depth] === N.PREDATOR ? Math.sign(site)*.45 : 0,
        eyeTargetType: 0, activationIntervalGene: 2, predatorRadiusGene: 5, canBeGrabber: false,
        neuronDataBlueprint: null, thorn: false, venom: .2,
      });
    }
    add(center, 0, 0);
    if (n > 1) link(b, center-8, center);
    for (const side of [-1,1]) {
      const base = side*(center+1), tip = side*(center+2);
      add(base, side*4, 1);
      add(tip, side*7, 2);
      link(b, center, base);
      link(b, tip, base);
    }
  }
  assert.ok(validPattern(b.blueprintPoints, 186));
  assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
  return b;
}

test('a middle section can separate from its region while its own two sides stay coupled', () => {
  const b = plan(), expected = structuredClone(b);
  assert.equal(rowOf(at(b, 18)), rowOf(at(b, 26)));
  assert.ok(specializeSection(b.blueprintPoints, 2, 3));
  const group = at(b, 16).segmentGroup;
  assert.ok(!expected.blueprintPoints.some(p => p.segmentGroup === group));
  for (const site of [16, -17, 17, -18, 18]) at(expected, site).segmentGroup = group;
  assert.deepEqual(b, expected);
  assert.equal(rowOf(at(b, 17)), rowOf(at(b, -17)));
  assert.equal(rowOf(at(b, 18)), rowOf(at(b, -18)));
  assert.notEqual(rowOf(at(b, 18)), rowOf(at(b, 26)));
  assert.ok(validPattern(b.blueprintPoints, 186));
});

test('moving a boundary adopts organs by depth and reflects fangs without overwriting a local exception', () => {
  const b = plan();
  delete at(b, -17).organRepeat;
  const before = structuredClone(b);
  assert.ok(specializeSection(b.blueprintPoints, 2, 1));
  assert.deepEqual(identity(b), identity(before));
  for (const site of [16, -17, 17, -18, 18]) assert.equal(at(b, site).segmentGroup, 1);
  assert.equal(at(b, 16).nodeType, N.EYE);
  assert.equal(at(b, 17).nodeType, N.SWIMMER);
  assert.deepEqual(at(b, -17), { ...at(before, -17), segmentGroup: 1 });
  for (const side of [-1,1]) {
    assert.equal(at(b, side*18).nodeType, N.PREDATOR);
    assert.equal(at(b, side*18).fangAngle, side*.45);
    assert.deepEqual(at(b, side*26), at(before, side*26));
  }
  assert.ok(validPattern(b.blueprintPoints, 186));
  const unchanged = structuredClone(b);
  for (const [section, neighbor] of [[1,3], [1,0], [4,5], [2,2], [5,4]])
    assert.equal(specializeSection(b.blueprintPoints, section, neighbor), false);
  assert.deepEqual(b, unchanged);
});

function vector(b, from, to, x, y) {
  close(at(b,to).relX - at(b,from).relX, x);
  close(at(b,to).relY - at(b,from).relY, y);
}

test('a shared sweep stretches opposite roots equally and carries both tips without stretching their joints', () => {
  const b = plan(), angle = Math.PI / 6;
  // Preserve a small amount of pre-strain on the incoming hinge.
  const hinge = b.blueprintSprings.find(s => s.p2Index === index(b, 17));
  hinge.restLength = 3.6;
  assert.equal(reshapeLimbs(b, index(b, -17), 1.25, angle, 14), 4);
  close(hinge.restLength, 4.5);
  for (const axis of [16, 24]) for (const sign of [-1,1]) {
    const root = sign*(axis+1), tip = sign*(axis+2);
    vector(b, axis, root, -2.5, sign*5*Math.cos(angle));
    vector(b, root, tip, -1.5, sign*3*Math.cos(angle));
    close(b.blueprintSprings.find(s => s.p1Index === index(b,tip)).restLength, 3);
  }
  vector(b, 8, -10, 0, -7);
  vector(b, 32, 34, 0, 7);
  vector(b, 8, 32, 18, 0);
  assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
});

test('a tip edit leaves the roots and an independently released tip in place', () => {
  const b = plan();
  delete at(b, -26).organRepeat;
  assert.equal(reshapeLimbs(b, index(b, 18), 1.2, -Math.PI / 6, 14), 3);
  for (const axis of [16, 24]) for (const sign of [-1,1]) {
    const root = sign*(axis+1), tip = sign*(axis+2);
    vector(b, axis, root, 0, sign*4);
    if (tip === -26) vector(b, root, tip, 0, -3);
    else vector(b, root, tip, 1.8, sign*1.8*Math.sqrt(3));
  }
});

test('an old tip address does not drag a cell now attached to a different limb', () => {
  const b = plan();
  b.blueprintSprings = b.blueprintSprings.filter(s => s.p1Index !== index(b, 26));
  link(b, 26, 33);
  assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
  assert.equal(reshapeLimbs(b, index(b, 25), 1.1, .1, 14), 4);
  vector(b, 24, 26, 0, 7);
  vector(b, 33, 26, -6, 3);
  vector(b, 25, 24, 4.4*Math.sin(.1), -4.4*Math.cos(.1));
  vector(b, -25, -26, -3*Math.sin(.1), -3*Math.cos(.1));
});

test('one obstructed limb rejects the complete sweep, including the other three hinges', () => {
  const b = plan();
  // Only the last root has a brace. It would exceed 8 units, even
  // though all four unbraced roots would fit after the sweep.
  link(b, 16, 25);
  assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
  const before = structuredClone(b);
  for (const [site, stretch, bend] of [[17, 1.2, -Math.PI/6], [17, .3, 0], [16, 1.1, .1], [17, 1, NaN], [17, 1, 0]]) {
    assert.equal(reshapeLimbs(b, index(b, site), stretch, bend, 8), 0);
    assert.deepEqual(b, before);
  }
  b.blueprintSprings.pop();
  assert.equal(reshapeLimbs(b, index(b, 17), 1.2, -Math.PI/6, 8), 4);
});
