import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { contactLedger, main } from '../../scripts/audit-surfaces.mjs';
import { replayShell } from '../../scripts/replay-shell.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { REPAIR_DELAY, layerWork, strike } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { contactPatch, RING_RULES, SECTORS, SECTOR_ANGLE } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { trackSurface } from '../../sim-server/public/observatory/surfaceFilm.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

// Prescribe the work delivered at contact. The actual footprint, wear,
// reserve transfer and both observer paths run as they would in the world.
function fixture() {
  const target = { pos: { x: 3, y: 4 }, radius: 2, shell: .5, localReserve: 30, policyOrigin: 'skin', nodeType: 6 };
  const prey = { id: 9, surfaceGenes: { hardness: .5 }, massPoints: [target], creatureEnergy: 30 };
  const grid = {}, world = { rules: RING_RULES, tick: 0, state: { spatialGrid: grid }, living: new Map([[9, prey]]) };
  const film = trackSurface(world, prey, 'skin'), audit = contactLedger(world);
  function hit(tick, id, angle, depth, { sectors = 4, full = false, edgeWear = 0, closingShare = 1 } = {}) {
    world.tick = tick;
    const width = target.radius * sectors * SECTOR_ANGLE;
    const work = depth * layerWork(width, prey.surfaceGenes.hardness);
    const load = { nx: -Math.cos(angle), ny: -Math.sin(angle), width, work, normalWork: work * closingShare,
      closing: 1, centerClosing: 1, normal: 1, signed: 0, available: target.localReserve };
    load.patch = contactPatch(target, load);
    const fang = { policyOrigin: 'tooth', radius: 1, edgeWear };
    const body = { id, creatureEnergy: full ? 100 : 1, currentMaxEnergy: 100, energyGainedFromPredation: 0 };
    const tooth = { item: { pointRef: target, bodyRef: prey }, radius: target.radius, tip: width / 2, d2: 5 };
    const hooks = { surfaceTick: tick, observeExchange: audit.observeExchange,
      observeStrike(...args) { audit.observeStrike(...args); grid.observeStrike(...args); } };
    const paid = strike(tooth, body, fang, hooks, .01, Infinity, load) ?? 0;
    target.localReserve -= paid;
    audit.observeLoad(body, prey, fang, target, tooth, load, load.patch.before, load.patch.after, paid);
    return paid;
  }
  return { hit, target, film, ...audit };
}

test('a rotated patch is still the same material, with separate local, opposite and whole-cell costs', () => {
  const { hit, target, film, strikes, loads } = fixture();
  assert.equal(hit(1, 1, 0, .5), 0); // Equality exposes the patch but leaves no work to feed.
  const opening = film.sample();
  assert.equal(opening.last.after, 0);
  assert.equal(opening.point.shell, .5 * (1 - 4 / SECTORS));
  assert.equal(hit(2, 2, Math.PI, .25), 0);
  target.ring.angle += Math.PI / 2;
  const paid = hit(3, 3, Math.PI / 2, .125);
  assert.ok(paid > 0);
  assert.equal(hit(4, 4, -Math.PI / 2, .5, { full: true }), 0);
  const sample = film.sample(), p = loads.patches;
  assert.equal(opening.point.ring.thickness[SECTORS / 2], .5);
  assert.equal(sample.point.ring.thickness[SECTORS / 2], 0);
  assert.deepEqual(sample.shared, { breach: opening.last, meal: sample.events[1] });
  assert.equal(sample.shared.meal.patch.start, opening.last.patch.start);
  assert.notEqual(sample.shared.meal.patch.angle, opening.last.patch.angle);
  assert.equal(strikes.laterOtherAfterBreach.energy, paid);
  assert.equal(strikes.count, 3);
  assert.equal(loads.closing, 4);
  assert.equal(loads.totalLoss, 1);
  assert.equal(p.cellLoss, .5 - target.shell);
  assert.deepEqual([p.noBudget, p.noBudgetBreaches, p.bare], [1, 1, 1]);
  assert.equal(p.noBudgetAtFullReserve, 1);
  assert.deepEqual([p.localOnlyClear, p.oppositeOnlyClear], [1, 1]);
  assert.deepEqual([p.localOnlyResidual, p.oppositeOnlyResidual], [1, 1]);
  assert.deepEqual([p.paidLocalOnlyResidual, p.blockedOppositeOnlyResidual], [1, 1]);
  assert.deepEqual([p.examples.local[0].tick, p.examples.opposite[0].tick, p.examples.noBudget[0].tick], [3, 2, 4]);
  film.stop();
});

test('an equal work threshold is distinct from work left for feeding on either side', () => {
  const { hit, loads } = fixture();
  hit(1, 1, 0, .25);
  hit(2, 2, 0, .25);
  const p = loads.patches;
  assert.equal(p.localOnlyClear, 1);
  assert.equal(p.localOnlyResidual, 0);
  assert.equal(p.paidLocalOnlyResidual, 0);
});

test('the patch audit holds the cutting edge fixed through opposite-side and friction comparisons', () => {
  const { hit, loads } = fixture();
  hit(1, 1, 0, .25);
  // A quarter layer remains here and a half layer on the opposite side.
  // A half-sharp edge can remove only 3/8 of a layer, 3/16 without friction.
  assert.ok(hit(2, 1, 0, .75, { edgeWear: .5, closingShare: .5 }) > 0);
  assert.equal(loads.coatedTips[2].neededFriction, 1);
  assert.equal(loads.patches.paidLocalOnlyResidual, 1);
  assert.equal(hit(3, 1, 0, .25, { edgeWear: 1 }), 0);
  assert.equal(loads.patches.localOnlyResidual, 1);
});

test('matching thickness on a different face cannot redirect an earlier strike to another attacker', () => {
  const { hit, strikes } = fixture();
  hit(1, 1, 0, .25);
  hit(2, 2, Math.PI, .25);
  hit(3, 1, 0, .25);
  assert.equal(strikes.repeatBreach, 1);
  assert.equal(strikes.repeatBreachByOther, 0);
  assert.equal(strikes.laterOther, 2); // Both changed attackers on this physical cell.
});

test('another footprint, possible repair or replacement ring ends evidence of sharing', () => {
  for (const mode of ['narrower', 'expired', 'replaced']) {
    const { hit, target, strikes, film } = fixture();
    hit(1, 1, 0, .5);
    hit(2, 1, 0, .1);
    if (mode === 'replaced') target.ring = structuredClone(target.ring);
    const t = mode === 'expired' ? 2 + REPAIR_DELAY : 3;
    assert.ok(hit(t, 2, 0, .1, { sectors: mode === 'narrower' ? 2 : 4 }) > 0);
    assert.equal(strikes.laterSameAfterBreach.count, 1);
    assert.equal(strikes.laterOtherAfterBreach.count, 0);
    assert.equal(film.sample().shared, null);
    film.stop();
  }
});

test('an R125 CPU audit preserves the complete world and the old scalar intervention declines it', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'patch-audit-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'at190.ngz');
  let row;
  await main(['--scale', '2', '--rules', String(RING_RULES), '--seed', '917', '--ticks', '190', '--save', source],
    result => { row = result; });
  assert.ok(row.loads.patches.contacts > 0 && row.loads.patches.cellLoss > 0);
  assert.equal(row.loads.patches.contacts, row.loads.closing);
  assert.equal(row.loads.patches.noBudget, row.loads.closing - row.strikes.count);
  const w = await createBasin({ seed: 917, habitat: 'archipelago', scale: 2, rules: RING_RULES, gpu: false });
  try {
    for (let i = 0; i < 190; i++) await w.step();
    assert.equal(await digest(w), row.digest);
  } finally { w.dispose(); }
  await assert.rejects(replayShell({ source, id: 0, locus: 'skin', breach: 191 }), /original sector thicknesses/);
});
