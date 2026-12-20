import assert from 'node:assert/strict';
import test from 'node:test';
import { auditJointStrain, jointReading } from '../../scripts/audit-joint-strain.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { toothLoad } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const point = (x, y, vx = 0, vy = 0) =>
  ({ pos: { x, y }, prevPos: { x: x - vx, y: y - vy }, invMass: 1 });
const basin = () => createBasin({ rules: 136, scale: 1, seed: 4093, habitat: 'basin', gpu: false });

test('signed strain uses unloaded length across a seam and tracks physical joints through reordering', () => {
  const history = new WeakMap();
  const a = point(598, 7, 3, -2), b = point(604, 7, 3, -2);
  const edge = { p1: a, p2: b, restLength: 8, muscleTension: 12, activation: 1 };
  const first = jointReading(edge, history, 12);
  assert.equal(first.strain, -.25);
  assert.equal(first.rate, 0); // rigid translation
  assert.equal(first.change, null);

  // Wrap the entire body and exchange endpoint order. The transverse
  // velocity drops out of the projection, even though it is large.
  edge.p1 = b;
  edge.p2 = a;
  Object.assign(a, point(-2, 8, 0, 1));
  Object.assign(b, point(8, 8, 4, -12));
  const next = jointReading(edge, history, 13);
  assert.equal(next.strain, .25);
  assert.equal(next.change, .5);
  assert.equal(next.rate, .5);
  assert.equal(next.priorRate, 0);

  // An identical address or the same array slot cannot bridge tissue loss.
  assert.equal(jointReading({ ...edge }, history, 14).change, null);
  edge.p2 = point(-2, 8);
  assert.equal(jointReading(edge, history, 14).change, null);
  edge.restLength = 10;
  assert.equal(jointReading(edge, history, 15).change, null);
  assert.equal(jointReading(edge, history, 17).change, null);
  edge.p2.pos.x = 8;
  assert.equal(jointReading(edge, history, 18).rate, null);
});

test('a supported tooth reaction changes axial momentum without changing the measured length', () => {
  const fang = point(0, 0, 1), root = point(-10, 0, 1), target = point(4, 0);
  const edge = { p1: root, p2: fang, restLength: 10 }, history = new WeakMap();
  const tooth = { ux: 1, uy: 0, tip: 1, first: 2, radius: 1, x: 4, y: 0,
    item: { pointRef: target, bodyRef: { springs: [] } } };
  assert.equal(jointReading(edge, history, 0).rate, 0);
  const result = toothLoad(tooth, { springs: [edge] }, fang);
  assert.equal(result.impulse, .5);
  const loaded = jointReading(edge, history, 1);
  assert.equal(loaded.strain, 0);
  assert.equal(loaded.change, 0);
  assert.equal(loaded.rate, -.05);
});

test('ordinary R136 CPU flight, strikes and neural readings leave the whole-world digest unchanged', async t => {
  const control = await basin(), ticks = 125;
  let expect;
  try {
    for (let i = 0; i < ticks; i++) control.step();
    expect = await digest(control);
  } finally {
    control.dispose();
  }
  const w = await basin();
  t.after(() => w.dispose());
  const { events, local, links, end, following } = await auditJointStrain(w, { ticks, expect });
  assert.equal(end, expect);
  assert.ok(events.strikes > events.paid && events.paid > 0);
  assert.ok(events.decisions > 0 && events.verifiedColumns > events.decisions);
  assert.equal(events.samePose, events.verifiedColumns);
  assert.equal(events.cells, local.all.samples + events.isolated);
  assert.equal(local.ordinary.samples + local.paid.samples + local.noPayment.samples, local.all.samples);
  assert.equal(local.beforeStrike.samples, local.strikeOnset.samples);
  assert.ok(local.strikeOnset.samples && local.afterStrike.samples && local.fangStrike.samples && local.target.samples);
  assert.ok(local.pushingMotor.samples && local.coasting.change.above);
  assert.ok(links.rigid.samples && links.otherSoft.samples && following.n > following.moved);
  for (const key of ['observeStrike', 'observeFood', 'observeRecoil'])
    assert.equal(key in w.state.spatialGrid, false);
});

test('an occupied grid or a failed step leaves no hooks behind', async () => {
  const grid = { observeStrike() {} }, prior = grid.observeStrike;
  const w = { rules: 136, tick: 0, state: { spatialGrid: grid }, population: [], fluid: {},
    step() { throw new Error('failed step'); } };
  await assert.rejects(auditJointStrain(w, { ticks: 1 }), /existing observers/);
  assert.equal(grid.observeStrike, prior);
  delete grid.observeStrike;
  await assert.rejects(auditJointStrain(w, { ticks: 1 }), /failed step/);
  assert.deepEqual(Object.getOwnPropertyNames(grid), []);
  await assert.rejects(auditJointStrain(w, { ticks: 0 }), /Invalid horizon/);
  await assert.rejects(auditJointStrain({ ...w, rules: 135 }, { ticks: 1 }), /R136/);
});
