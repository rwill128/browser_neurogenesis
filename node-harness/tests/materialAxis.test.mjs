import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  decodeBody,
  encodeBody,
  decodeGamete,
  encodeGamete,
} from '../../sim-server/public/observatory/specimens.mjs';
import { donorForCross, restDonor } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { bodyHeading } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import {
  anchorSurvivors,
  inheritedHeading,
  restHeading,
} from '../../sim-server/public/full-sim/js/classes/materialAxis.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

const offset = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const near = (a, b) => assert.ok(Math.abs(offset(a, b)) < 1e-10, `${a} vs ${b}`);
function plan(rows) {
  return rows.map(([relX, relY], i) => ({ relX, relY, radius: 2, policyLocus: 'locus/19/' + i }));
}
function pose(points, angle = 0) {
  const x = 14320,
    y = -8,
    c = Math.cos(angle),
    s = Math.sin(angle);
  return {
    restAxis: restHeading(points),
    brain: {},
    blueprintPoints: points,
    massPoints: points.map((p) => {
      const pos = { x: x + c * p.relX - s * p.relY, y: y + s * p.relX + c * p.relY };
      return {
        policyOrigin: p.policyLocus,
        pos,
        prevPos: { ...pos },
        mass: 1,
        ageTicks: 5,
        radius: p.radius,
      };
    }),
  };
}
const axis = (b) => bodyHeading(b, { x: 14320, y: -8 });
test('the axis at a central cell cutoff is continuous, including across a world seam', () => {
  const pts = plan([
    [1, 0],
    [0, 7],
    [-5, -1],
    [4, -6],
  ]);
  const a = pose(pts),
    b = pose(pts);
  for (const [subject, d] of [
    [a, -1e-6],
    [b, 1e-6],
  ]) {
    subject.massPoints[0].pos.x += d;
    subject.massPoints[2].pos.x -= d;
  }
  const old = (b) => bodyHeading({ massPoints: b.massPoints }, { x: 14320, y: -8 });
  assert.ok(Math.abs(offset(old(a), old(b))) > 1.5);
  assert.ok(Math.abs(offset(axis(a), axis(b))) < 1e-6);
  for (const angle of [-2, 0, 1.5, Math.PI]) {
    const b = pose(pts, angle);
    near(axis(b), b.restAxis + angle);
    b.massPoints.reverse();
    b.massPoints.splice(1, 1);
    b.massPoints.unshift({ policyOrigin: 'dev/locus/19/1', pos: { x: 14500, y: 90 } });
    near(axis(b), b.restAxis + angle);
    for (const p of b.massPoints) {
      p.pos.x -= 14400;
      p.pos.y += 10560;
    }
    near(axis(b), b.restAxis + angle);
  }
});

test('a new limb, reordered sites and a lifetime pose cannot redefine the inherited direction', () => {
  const points = plan([
    [2, 0],
    [3, 6],
    [-5, -6],
  ]);
  const a = pose(points, 1.52);
  a.restAxis = 2.74;
  const child = [...points].reverse().map((p) => ({ ...p, relX: -p.relY + 7, relY: p.relX - 3 }));
  child.unshift({ relX: 900, relY: 13, policyLocus: null });
  near(inheritedHeading(a, child), a.restAxis + Math.PI / 2);
  near(inheritedHeading(a, child.slice(0, 2)), restHeading(child.slice(0, 2)));
});

test('shedding a bent arm preserves the incoming heading and held command, including complete turnover', () => {
  const b = pose(
    plan([
      [0, 6],
      [4, -3],
      [-4, -3],
    ]),
    -0.73,
  );
  b.brain.heading = -1.1;
  b.massPoints[0].pos.x += 15;
  const before = axis(b);
  b.massPoints.shift();
  const uncorrected = axis(b);
  assert.ok(Math.abs(offset(before, uncorrected)) > 0.4);
  anchorSurvivors(b, before);
  near(axis(b), before);
  assert.equal(b.brain.heading, -1.1);
  b.massPoints = [
    { policyOrigin: 'dev/a', pos: { x: 12, y: 7 } },
    { policyOrigin: 'dev/b', pos: { x: 14, y: 7 } },
  ];
  anchorSurvivors(b, before);
  b.massPoints[1].pos = { x: 12, y: 9 };
  near(axis(b), before + Math.PI / 2);
  const h = axis(b);
  b.massPoints.pop();
  anchorSurvivors(b, h);
  near(axis(b), h);
  b.massPoints.push({ policyOrigin: 'dev/c', pos: { x: 20, y: -2 } });
  const saved = structuredClone(b);
  near(axis(b), h);
  assert.deepEqual(b, saved);
  near(bodyHeading(b, {}, true), h);
  assert.equal(b.brain.replacementAxis.points.length, 2);
});

test('a detached pollen genome retains the axis and rejects a missing or nonphysical direction', async (t) => {
  const w = await createBasin({ rules: 92, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[5];
  b.restAxis = 0.713;
  const g = { genome: b.exportBlueprint(), record: { id: b.id }, genes: { ...b.dispersalGenes } };
  const cold = restDonor(g);
  g.genome.restAxis = -1;
  const genome = donorForCross(cold).genome;
  assert.equal(genome.restAxis, 0.713);
  for (const angle of [undefined, NaN, 2 * Math.PI]) {
    g.genome.restAxis = angle;
    assert.throws(() => decodeGamete(encodeGamete(g), 92));
  }
  const imported = withRandomSource(mulberry32(11), () => new SoftBody(320, 300, 210, genome, true));
  near(imported.restAxis, 0.713);
  const child = withRandomSource(mulberry32(115), () => new SoftBody(-1, 300, 210, b));
  assert.ok(child.planChange?.duplication);
  near(child.restAxis, inheritedHeading(b, child.blueprintPoints));
});

test('a live cell loss hands the frame to real survivors and round-trips without a second adjustment', async (t) => {
  const w = await createBasin({ rules: 92, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[5];
  const far = b.massPoints.at(-1);
  far.pos.y += 3;
  far.maxAgeTicks = 1;
  const h = bodyHeading(b),
    prior = b.restAxis;
  b._applyNodeAgingAndSenescence(() => {});
  assert.ok(b.massPoints.length >= 2);
  near(bodyHeading(b), h);
  assert.equal(b.restAxis, prior);
  assert.ok(b.brain.replacementAxis);
  b.brain.initialize();
  const bytes = encodeBody(b),
    r = decodeBody(bytes, w.state, 92);
  near(bodyHeading(r), h);
  assert.deepEqual(encodeBody(r), bytes);
  assert.throws(() => decodeBody(bytes, w.state, 91));
  r.brain.replacementAxis.points[0].policyLocus = r.brain.replacementAxis.points[1].policyLocus;
  assert.throws(() => decodeBody(encodeBody(r), w.state, 92));
});

test('the dual dial uses stored forward at observation and current travel, with no guessed legacy bearing', async (t) => {
  const { inspectMotion, motionPanel } = await import('../../sim-server/public/observatory/motorView.mjs');
  const w = await createBasin({ rules: 92, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  w.step();
  const b = w.population.find((b) => inspectMotion(b)?.forward !== undefined);
  const read = inspectMotion(b);
  assert.equal(read.forward, b.brain.heading);
  assert.equal(read.sensed.length, 3);
  const label = motionPanel({ ...read, vx: 1, vy: 0, forward: -Math.PI / 2 });
  assert.match(label, /Travel now, 0 degrees clockwise from right/);
  assert.match(label, /Forward at last decision, 270 degrees clockwise from right/);
  assert.doesNotMatch(motionPanel({ ...read, forward: undefined }), /Forward at last decision|bearing-key/);
  assert.doesNotMatch(motionPanel({ ...read, forward: Infinity }), /Forward at last decision|Infinity/);
  assert.match(motionPanel({ ...read, vx: 0, vy: 0 }), /At rest/);
  const embryo = withRandomSource(mulberry32(4), () => new SoftBody(-1, 300, 210, b));
  anchorSurvivors(embryo, 1);
  assert.ok(embryo.brain.replacementAxis);
  assert.throws(() => decodeBody(encodeBody(embryo), {}, 92));
});
