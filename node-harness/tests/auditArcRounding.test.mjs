import assert from 'node:assert/strict';
import test from 'node:test';
import { arcMean, arcObserver, auditArcRounding } from '../../scripts/audit-arc-rounding.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { contactPatch, SECTORS, SECTOR_ANGLE as step } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { strike } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';

function close(a, b) { assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b); }

test('continuous rim integral splits boundary sections, wraps and caps at a half turn', () => {
  const ring = { angle: .76, thickness: Array(SECTORS).fill(0) };
  ring.thickness[0] = 1;
  ring.thickness[31] = .2;
  close(arcMean(2, step, .76 - .4 * step, ring), .7 + .3 * .2);
  close(arcMean(2, step, .76 - .4 * step + 2 * Math.PI, ring), .7 + .3 * .2);
  close(arcMean(1, .1 * step, .76, ring), 1);
  ring.thickness[16] = 1; // opposite side is outside even a very broad tip
  close(arcMean(1, 7, .76, ring), 1.2 / 16);
  assert.equal(arcMean(1, 7, 0, null, .7), .7);
  assert.equal(arcMean(1, 1, 0, null, 0), 0);
});

function fixture(shell) {
  const audit = arcObserver(), fang = {}, p = { radius: 1, shell };
  const a = { id: 1, massPoints: [fang], creatureEnergy: 10, currentMaxEnergy: 100,
    energyGainedFromPredation: 0, _resolveDyeEffectScale: () => 1 };
  const b = { id: 2, massPoints: [p], creatureEnergy: 30, currentMaxEnergy: 100, surfaceGenes: { hardness: 0 } };
  const tooth = { strength: 1, radius: 1, item: { bodyRef: b, pointRef: p } };
  const begin = tick => audit.begin([a, b], {
    ENERGY_SAPPED_PER_PREDATION_BASE: 1, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 0,
  }, tick);
  function hit(angle, width, work, available = 2) {
    const load = { nx: -Math.cos(angle), ny: -Math.sin(angle), width, work, normalWork: work,
      normal: 1, signed: 0, available };
    const patch = load.patch = contactPatch(p, load);
    const paid = strike(tooth, a, fang, { surfaceTick: 12 }, 1, Infinity, load) ?? 0;
    audit.observeLoad(a, b, fang, p, tooth, load, patch.before, patch.after, paid);
  }
  begin(12);
  return { begin, hit, p, summary: audit.summary };
}

test('a second tooth in one tick sees a newly opened notch and its still-covered edge', () => {
  const f = fixture(.8), width = step / 4;
  f.hit(0, width, .015 * width * .8); // exact equality clears material, no work left for feeding
  f.hit(.45 * step, width, .015 * width * .1);
  const { groups, examples } = f.summary();
  assert.equal(groups.uniform.loads, 1);
  assert.equal(groups.uniform.cleared, 0);
  assert.equal(groups.repeat.loads, 1);
  assert.equal(groups.repeat.paid, 1);
  assert.equal(groups.barePatch.sameWidth.lostPayments, 1);
  assert.equal(groups.bareCell.loads, 0);
  close(examples.lost.mean, .24);
  f.begin(13);
  f.p.ring.angle = 1; // joint rotation between the pass boundary and the first load
  f.hit(1 + .45 * step, width, .015 * width * .1, 0);
  assert.equal(groups.all.sameWidth.lostClearance, 2);
  assert.equal(groups.all.sameWidth.lostPayments, 1);
  assert.equal(groups.all.funded, 2);
  assert.equal(groups.repeat.loads, 1);
});

test('a broad strike distinguishes the width cap from a change in sampled thickness', () => {
  const f = fixture(.8);
  f.hit(0, 2 * Math.PI, .015 * 2 * Math.PI * .6);
  const { capped } = f.summary().groups;
  assert.equal(capped.loads, 1);
  assert.equal(capped.paid, 0);
  assert.equal(capped.sameWidth.gainedPayments, 0);
  assert.equal(capped.physical.gainedPayments, 1);
});

test('the R132 observer leaves the CPU replay byte-identical and removes hooks on failure', async () => {
  const make = () => createBasin({ rules: 132, seed: 1321, scale: 1, habitat: 'basin', gpu: false });
  const original = FangPass.prototype.finish;
  const w = await make(), other = await make();
  try {
    for (let i = 0; i < 8; i++) w.step();
    const expect = await digest(w);
    const result = await auditArcRounding(other, { ticks: 8, expect });
    assert.equal(result.digest, expect);
    assert.equal(result.end, 8);
    await assert.rejects(auditArcRounding(other, { ticks: 1, expect: 'wrong' }), /Unexpected final digest/);
    assert.equal(FangPass.prototype.finish, original);
    assert.ok(!('observeLoad' in other.state.spatialGrid));
    await assert.rejects(auditArcRounding({ rules: 131 }, { ticks: 1 }), /R132/);
  } finally { w.dispose(); other.dispose(); }
});
