import test from 'node:test';
import assert from 'node:assert/strict';
import { auditReturn, returnLedger, verifyWindow } from '../../scripts/audit-return.mjs';
import { auditSurfaces } from '../../scripts/audit-surfaces.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function fixture() {
  const w = { width: 100, height: 120, tick: 1 };
  const ledger = returnLedger(w);
  const fang = { nodeType: NodeType.PREDATOR, radius: 1, pos: { x: 99, y: 10 }, policyOrigin: 'tooth' };
  const support = { radius: 1, pos: { x: 97, y: 10 } };
  const target = { radius: 1, pos: { x: 1.8, y: 10 }, ring: {}, policyOrigin: 'cell' };
  const a = { id: 1, massPoints: [fang, support], springs: [{ p1: fang, p2: support }],
    _sanitizePredatorRadiusGene: () => 1 };
  const prey = { id: 2, massPoints: [target] };
  function hit({ body = a, point = fang, victim = prey, cell = target, before = 0, after = 0,
    start = 31, count = 4, loaded = true, funded = loaded, paid = funded ? 1 : 0 } = {}) {
    const load = loaded ? { patch: { start, count, before, after } } : null;
    if (funded) ledger.observeStrike(body, victim, point, cell, paid, before, after, 1,
      1, 1, 1, 0, 0, 0, load);
    ledger.observeLoad(body, victim, point, cell, {}, load, before, after, paid);
  }
  function step(n = 1) {
    while (n--) {
      ledger.finish({ EVOLUTION_RULES: 125, PREDATOR_RADIUS_GENE_MAX: 1 });
      w.tick++;
    }
  }
  return { a, prey, target, fang, support, step, hit, t: ledger.totals };
}

test('a continuously selected pair can miss work, budget and the original material without leaving', () => {
  const { hit, step, t } = fixture();
  hit({ before: .1 }); step();
  hit({ loaded: false }); step();
  hit({ funded: false }); step();
  hit({ start: 0 }); step();
  hit(); step();
  assert.equal(t.contacts, 5);
  assert.equal(t.closing, 4);
  assert.equal(t.paid, 3);
  assert.deepEqual(t.byContact.continuous, { count: 1, energy: 1, openings: 1 });
  assert.deepEqual(t.continuous, { paidEveryLaterTick: 0, noLoad: 1, loadedUnpaid: 1, otherPatch: 1 });
  assert.equal(t.interrupted.firstExactPaymentAfterGap, 0);
});

test('a reachable target across the seam can lose selection to a different cell or animal', () => {
  const { hit, step, t, target } = fixture();
  hit({ before: .1 }); step();
  hit({ cell: { ...target, ring: {} } }); step();
  hit({ victim: { id: 3 }, cell: { ...target, ring: {} } }); step();
  step();
  hit({ loaded: false }); step();
  hit(); step();
  hit(); step();
  assert.equal(t.byContact.inReach.count, 2);
  assert.equal(t.byContact.inReach.openings, 1);
  assert.equal(t.interrupted.firstExactPaymentAfterGap, 1);
  assert.equal(t.interrupted.paidOnReentry, 0);
  assert.equal(t.interrupted.otherCell, 2);
  assert.equal(t.interrupted.otherPrey, 2);
  assert.equal(t.interrupted.unselected, 2);
  assert.equal(t.interrupted.tipSeparated, 0);
  assert.equal(t.examples.inReach[0].openingFangTrace[2].victim, 3);
});

test('a turn can take the tip off the cell before the centers move beyond maximum reach', () => {
  const { hit, step, t, support, target } = fixture();
  hit({ before: .1 }); step();
  support.pos.y = 8; step();
  support.pos.y = 10;
  hit(); step();
  target.pos.x = 5; step();
  target.pos.x = 1.8;
  hit(); step();
  hit(); step();
  assert.equal(t.byContact.outsidePose.count, 1);
  assert.equal(t.byContact.beyondReach.count, 2);
  assert.equal(t.firstLater.outsidePose.count, 1);
  assert.equal(t.firstLater.beyondReach.count, 0);
  assert.equal(t.interrupted.firstExactPaymentAfterGap, 2);
  assert.equal(t.interrupted.paidOnReentry, 2);
  assert.equal(t.openingsUsedLater, 1);
  assert.equal(t.interrupted.disksApart, 3);
  assert.ok(Math.abs(t.examples.beyondReach[0].rank - 2.8) < 1e-10);
});

test('shared loci never equate physical fangs, victims or replacement coatings', () => {
  const { a, fang, hit, step, t, target } = fixture();
  const otherFang = { ...fang }, newcomer = { ...fang };
  hit({ before: .1 });
  hit({ point: otherFang }); step(); // simultaneous, excluded
  hit({ point: otherFang }); step();
  hit({ body: { ...a, id: 4 }, point: newcomer }); step();
  hit({ cell: { ...target, ring: {} } }); step();
  target.ring = {};
  hit(); step();
  assert.equal(t.byContact.otherFang.count, 1);
  assert.equal(t.byContact.otherAnimal.count, 1);
  assert.equal(t.byContact.continuous.count, 0);
  assert.equal(t.openingsUsedLater, 1);
  assert.equal(t.laterSame.count, 1);
  assert.equal(t.laterOther.count, 1);
  assert.equal(t.examples.otherAnimal[0].receivingFangTrace.length, 3);
});

test('a draw on bare tissue cannot refresh the repair deadline and an unfunded clearance is excluded', () => {
  const { hit, step, t } = fixture();
  hit({ before: .1, funded: false }); step();
  hit(); step();
  hit({ before: .1, paid: 0 }); step(24);
  hit(); step();
  hit(); step();
  assert.equal(t.breaches, 2);
  assert.equal(t.fundedBreaches, 1);
  assert.equal(t.laterSame.count, 1);
  assert.equal(t.examples.inReach[0].tick, 27);
});

test('a real return census agrees with both the surface counts and the complete archive', async () => {
  const make = () => createBasin({ rules: 125, habitat: 'archipelago', scale: 2, seed: 917, gpu: false });
  const ticks = 190, reference = await make();
  let expected;
  try { expected = await auditSurfaces(reference, { ticks }); }
  finally { reference.dispose(); }
  const world = await make(), original = FangPass.prototype.finish;
  try {
    const row = await auditReturn(world, ticks);
    verifyWindow(row, expected);
    assert.ok(row.laterSame.count > 0 && row.contacts > row.closing);
    assert.throws(() => verifyWindow(row, { ...expected, digest: 'wrong' }), /digest/);
    assert.equal(FangPass.prototype.finish, original);
    const grid = world.state.spatialGrid;
    assert.ok(!('observeLoad' in grid) && !('observeStrike' in grid));
    const step = world.step;
    world.step = () => { throw new Error('interrupted'); };
    await assert.rejects(auditReturn(world, 1), /interrupted/);
    world.step = step;
    assert.equal(FangPass.prototype.finish, original);
    assert.ok(!('observeLoad' in grid) && !('observeStrike' in grid));
  } finally { world.dispose(); }
});
