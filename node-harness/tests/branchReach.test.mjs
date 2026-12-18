import test from 'node:test';
import assert from 'node:assert/strict';
import { extendedBranch, branchLabel } from '../../sim-server/public/observatory/branchReach.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { RecordedBody } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { bodyComparison } from '../../sim-server/public/observatory/development.mjs';
import { nodeNames } from '../../sim-server/public/observatory/tissues.mjs';
import { setMotorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';

function animal(
  coords = [
    [0, 0],
    [-2, 2],
    [-2, -2],
    [3, 0],
    [6, 0],
  ],
  links = [
    [0, 1],
    [0, 2],
    [0, 3],
    [3, 4],
  ],
) {
  const massPoints = coords.map(([x, y], i) => ({ pos: { x, y }, radius: 1, nodeType: i === 4 ? 6 : 2 }));
  const springs = links.map(([a, b]) => ({ p1: massPoints[a], p2: massPoints[b] }));
  return { id: 0, absoluteAgeTicks: 400, generation: 2, massPoints, springs, observation: { regionId: 1 } };
}

test('reach follows live links at any scale, including link reversal and same-count rewiring', () => {
  const b = animal(),
    arm = extendedBranch(b);
  assert.deepEqual(arm, { tip: 4, role: 6, activity: '', reach: 6, beyond: 6, diameter: 2, path: [0, 3, 4] });
  for (const p of b.massPoints) {
    const { x, y } = p.pos;
    p.pos = { x: 9000 - 2 * y, y: 8000 + 2 * x };
    p.radius *= 2;
  }
  for (const s of b.springs.reverse()) [s.p1, s.p2] = [s.p2, s.p1];
  assert.deepEqual(extendedBranch(b), { ...arm, reach: 12, beyond: 12, diameter: 4 });
  b.springs[0].p2 = b.massPoints[1];
  assert.equal(extendedBranch(b), null);
  assert.deepEqual(arm.path, [0, 3, 4]);
});

test('a loop, an unbranched body, a folded tip and one stretched link do not qualify', () => {
  assert.equal(
    extendedBranch(
      animal(undefined, [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 4],
        [4, 0],
      ]),
    ),
    null,
  );
  assert.equal(
    extendedBranch(
      animal(undefined, [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 4],
      ]),
    ),
    null,
  );
  const b = animal();
  b.massPoints[4].pos.x = 4.99;
  assert.equal(extendedBranch(b), null);
  b.massPoints[4].pos.x = 6;
  b.massPoints[1].pos.x = 3.1;
  assert.equal(extendedBranch(b), null);
  b.massPoints[1].pos.x = 3;
  assert.equal(extendedBranch(b).beyond, 3);
  b.massPoints[3].pos.x = 1;
  assert.equal(extendedBranch(b), null);
});

test('only measured activity on a qualifying tip matches, with region and ID zero intact', () => {
  const b = animal(),
    world = { population: [b], tick: 800 },
    tip = b.massPoints[4];
  const find = () => observeLife(world, 'activeTip', 1);
  b.massPoints[3].nodeType = 6;
  b.massPoints[3].seesTarget = true;
  assert.equal(observeLife(world, 'reach').count, 1);
  assert.equal(find().count, 0);
  tip.seesTarget = true;
  assert.equal(find().body.id, 0);
  assert.equal(observeLife(world, 'activeTip', 0).count, 0);
  assert.equal(branchLabel(extendedBranch(b)), 'Eye · 2 links · saw a target');
  tip.nodeType = 0;
  tip.feedingContact = true;
  assert.equal(find().count, 0);
  tip.fedLastTick = true;
  assert.equal(extendedBranch(b).activity, 'Fed');
  tip.nodeType = 7;
  tip.currentExertionLevel = 1;
  assert.equal(find().count, 0);
  setMotorFlow(tip, 0, -0.01);
  assert.equal(find().count, 1);
  setMotorFlow(tip, 0, 0);
  assert.equal(find().count, 0);
});

test('prefer measured activity on a shorter exposed arm, then the farther tip', () => {
  const b = animal(
    [
      [0, 0],
      [-4, 0],
      [-8, 0],
      [3, 0],
      [6, 0],
      [0, 2],
    ],
    [
      [0, 1],
      [1, 2],
      [0, 3],
      [3, 4],
      [0, 5],
    ],
  );
  assert.equal(extendedBranch(b).tip, 2);
  b.massPoints[4].seesTarget = true;
  assert.equal(extendedBranch(b).tip, 4);
  b.massPoints[2].nodeType = 1;
  b.massPoints[2].fedLastTick = true;
  assert.equal(extendedBranch(b).tip, 2);
});

test('recorded filters respect offsets and legacy signals without retaining any cell objects', () => {
  const a = animal(),
    source = { points: new Float32Array(6 + 5 * 6), links: new Uint32Array([9, 9, 0, 1, 0, 2, 0, 3, 3, 4]) };
  for (const [i, p] of a.massPoints.entries())
    source.points.set([p.pos.x, p.pos.y, p.radius, p.nodeType * 4, 4, 1], 6 + i * 6);
  const b = new RecordedBody(0, source, 6, 2);
  b.cellCount = 5;
  b.springCount = 4;
  assert.equal(extendedBranch(b).activity, '');
  source.eyeBearings = true;
  assert.equal(extendedBranch(b).activity, 'Saw a target');
  source.points[33] = 5 * 4;
  assert.equal(extendedBranch(b).activity, '');
  source.motorVectors = true;
  assert.equal(extendedBranch(b).activity, 'Pushed water');
  assert.equal(b.shape, null);
  source.links[9] = 1;
  assert.equal(extendedBranch(b), null);
  assert.equal(b.shape, null);
});

test('the branch mark applies only to the living drawing and describes the actual tip', () => {
  const b = animal();
  const d = {
    points: [
      [0, 0, 1, 2],
      [-2, 2, 1, 2],
      [-2, -2, 1, 2],
    ],
    links: [
      [0, 1],
      [0, 2],
    ],
    ages: [400, 400, 400, 150, 98],
  };
  b.massPoints[4].seesTarget = true;
  const html = bodyComparison(b, d, nodeNames, true);
  assert.match(html, /Eye · 2 links · saw a target/);
  assert.match(html, /Tip at cell 5 · grew after birth/);
  assert.match(html, /6.0 units · 3.0 cell diameters/);
  assert.doesNotMatch(html.split('</figure>')[0], /polyline/);
  assert.match(html.split('</figure>')[1], /polyline/);
  assert.doesNotMatch(bodyComparison(b, d, nodeNames, false), /branch-measure|polyline/);
});
