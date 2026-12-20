import assert from 'node:assert/strict';
import test from 'node:test';
import { limbFunction } from '../../scripts/limb-function.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { setMotorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { receiveMeal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('opening mesh observers reconcile real gross income and propulsion without changing the world', async t => {
  const make = () => createBasin({ rules: 143, seed: 11, scale: 1, habitat: 'basin', gpu: false });
  const w = await make(), control = await make();
  t.after(() => { w.dispose(); control.dispose(); });
  const trackers = w.population.map(b => [b, limbFunction(w, b, new Set(b.massPoints))]);
  const grid = w.state.spatialGrid;
  let pushes = 0, sightings = 0, income = 0;
  assert.ok(!('observeRecoil' in grid));
  Object.defineProperty(grid, 'observeRecoil', { configurable: true, value() { pushes++; } });
  try {
    for (let step = 0; step < 3; step++) {
      control.step();
      w.step();
      for (const [, observer] of trackers) observer.sample(w);
    }
  } finally { delete grid.observeRecoil; }
  let discharges = 0;
  for (const [body, observer] of trackers) {
    const r = observer.summary();
    assert.equal(r.ticks, 3);
    assert.equal(r.remaining, r.cells.length);
    assert.ok(Math.abs(r.intake - body.energyGainedFromEating - body.energyGainedFromPredation) < 1e-10);
    assert.equal(r.seeds, body.observation.seedIntake ?? 0);
    assert.equal(!!r.pushTicks, r.waterImpulse > 0);
    discharges += r.pushTicks;
    income += r.intake;
    sightings += r.sawTicks;
  }
  assert.equal(discharges, pushes);
  assert.ok(income > 0 && sightings > 0 && pushes > 0);
  assert.equal(await digest(w), await digest(control));
});

const cell = nodeType => ({ nodeType, ageTicks: 4, intakeLastTick: 0 });
function fixture(massPoints) {
  const b = { id: 2, massPoints };
  const w = { rules: 143, tick: 7, living: new Map([[b.id, b]]) };
  return { b, w };
}

test('multi-source payments aggregate once per cell-tick through shedding and same-slot replacement', () => {
  const mouth = cell(N.EATER), fang = cell(N.PREDATOR);
  mouth.policyOrigin = 'locus/2/1';
  const { w, b } = fixture([cell(N.NEURON), mouth, fang]);
  const opening = new Set([fang, mouth]), trail = limbFunction(w, b, opening);
  opening.clear();
  w.tick++;
  mouth.ageTicks++; fang.ageTicks++;
  receiveMeal(mouth, 1, w.tick, 'plankton');
  receiveMeal(mouth, 2, w.tick, 'remains');
  receiveMeal(mouth, 3, w.tick, 'seeds');
  receiveMeal(fang, 4, w.tick, 'prey');
  receiveMeal(fang, 5, w.tick, 'seeds');
  trail.sample(w);
  const first = trail.summary();
  assert.deepEqual([first.paidTicks, first.intake, first.seeds, first.prey], [2, 15, 8, 4]);
  w.tick++;
  // Remove a preceding cell and the fang. The mouth touches without pay.
  b.massPoints = [mouth];
  mouth.ageTicks++; fang.ageTicks++;
  mouth.feedingContact = true;
  mouth.intakeLastTick = fang.intakeLastTick = 0;
  trail.sample(w);
  w.tick++;
  // A last loose meal can precede age-out in the same update.
  mouth.ageTicks++;
  receiveMeal(mouth, 7, w.tick, 'plankton');
  const other = { ...cell(N.EATER), policyOrigin: mouth.policyOrigin };
  b.massPoints[0] = other;
  receiveMeal(other, 100, w.tick, 'seeds');
  trail.sample(w);
  w.tick++;
  other.ageTicks++;
  receiveMeal(other, 100, w.tick, 'remains');
  trail.sample(w);
  const r = trail.summary();
  assert.deepEqual([r.start, r.end, r.ticks, r.remaining, r.cellTicks], [7, 11, 4, 0, 5]);
  assert.deepEqual(r.cells.map(c => [c.cell, c.origin, c.lostAt]), [[2, 'locus/2/1', 10], [3, null, 9]]);
  assert.deepEqual([r.contactTicks, r.paidTicks, r.intake, r.plankton, r.remains], [4, 3, 22, 8, 2]);
  assert.equal(first.cells[0].lostAt, null);
});

test('held effort, discharge, sight and a real hold are distinct and early death cannot repeat them', () => {
  const p = cell(N.JET), eye = cell(N.EYE);
  const { w, b } = fixture([p, eye]);
  const trail = limbFunction(w, b, new Set([p, eye]));
  Object.assign(p, { canBeGrabber: true, isGrabbing: true, currentExertionLevel: .75 });
  setMotorFlow(p);
  w.tick++; p.ageTicks++; eye.ageTicks++;
  trail.sample(w);
  p.reefContact = { gripped: true };
  eye.seesTarget = true;
  setMotorFlow(p, .3, -.4);
  w.tick++; p.ageTicks++; eye.ageTicks++;
  trail.sample(w);
  w.living.delete(b.id);
  w.tick++;
  trail.sample(w);
  const r = trail.summary();
  assert.deepEqual([r.pushTicks, r.effort, r.waterImpulse], [1, 1.5, .5]);
  assert.deepEqual([r.cellTicks, r.closedTicks, r.grippedTicks, r.sawTicks], [4, 2, 1, 1]);
  assert.ok(r.cells.every(c => c.lostAt === w.tick));
});

test('reject foreign tissue, old histories, duplicate samples and discontinuous clocks', () => {
  const p = cell(N.EATER), { w, b } = fixture([p]), points = new Set([p]);
  assert.throws(() => limbFunction(w, b, new Set([{ ...p }])), /outside/);
  assert.throws(() => limbFunction({ ...w, rules: 115 }, b, points), /R116/);
  const trail = limbFunction(w, b, points);
  assert.throws(() => trail.sample(w), /once per advance/);
  w.tick++;
  assert.throws(() => trail.sample({ ...w }), /same world/);
  trail.sample(w);
  w.tick += 2;
  assert.throws(() => trail.sample(w), /once per advance/);
});
