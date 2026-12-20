import test from 'node:test';
import assert from 'node:assert/strict';
import { auditBirthDebit, birthBill } from '../../scripts/audit-birth-debit.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { BIRTH_DEBIT, CAPACITY, FOOD_YIELD, packMeal } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';

test('a Float32 remainder is distinct from a shortfall and from a bad debit', () => {
  const full = birthBill(1, 0, Math.fround(1 - BIRTH_DEBIT));
  assert.notEqual(full.withdrawn, BIRTH_DEBIT);
  assert.equal(full.shortfall, 0);
  assert.equal(birthBill(.125, 0, 0).shortfall, BIRTH_DEBIT - .125);
  assert.equal(birthBill(0, CAPACITY, 0).shortfall, 0);
  assert.throws(() => birthBill(1, 0, 1), /Unexpected birth debit/);
});

// This parent places a child across the periodic seam on the first tick.
// Change the substrate only in the immediate area of the parent's gate.
async function gradient(t, nutrient, store = false) {
  const w = await createBasin({ rules: 127, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0], f = w.fluid, p = b.getAveragePosition();
  b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
  b.canReproduce = true;
  b.numOffspring = 1;
  b.creatureEnergy = b.currentMaxEnergy;
  if (store) {
    b.surfaceGenes.packing = 1;
    b.energyGainedFromEating = 100;
    packMeal(b, 'particles', 100);
  }
  w.state.nutrientField.fill(0);
  w.state.lightField.fill(1);
  const x = Math.floor(p.x / f.scaleX), y = Math.floor(p.y / f.scaleY);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
    w.state.nutrientField[f.IX(x + dx, y + dy)] = nutrient;
  return w;
}

test('real parent gate, seam placement and provision receipt agree with untouched replay', async t => {
  const control = await gradient(t, .29, true);
  control.step();
  const expected = await digest(control);
  const w = await gradient(t, .29, true);
  const a = await auditBirthDebit(w, { ticks: 1, expect: expected });
  assert.equal(a.direct, 1);
  assert.equal(a.sprouts, 0);
  const [r] = a.payments;
  assert.equal(a.attempts.offshore.underfunded, 1);
  assert.equal(a.attempts.offshore.supplemented, 1);
  assert.ok(r.y > w.height && r.child.y < w.height && r.child.distanceFromDebit < 1e-9);
  assert.notEqual(r.tile, r.parent.tile);
  assert.equal(r.child.tile, r.tile);
  assert.equal(r.before, 0);
  assert.equal(r.withdrawn, 0);
  assert.equal(r.carried, w.living.get(r.child.id).provisions.fromParent);
  assert.equal(r.shortfall, BIRTH_DEBIT - r.carried / FOOD_YIELD);
  assert.ok(r.shortfall > 0 && r.heldAfter >= r.shortfall * FOOD_YIELD);
});

test('failed gates never count as placements and a failed observation releases its hooks', async t => {
  const w = await gradient(t, 0);
  const { reproduce, _reproductionResourceScale, _applyReproductionResourceDebitAt } = SoftBody.prototype;
  const a = await auditBirthDebit(w, { ticks: 1 });
  assert.equal(a.direct, 0);
  assert.equal(a.attempts.offshore.denied, 1);
  assert.equal(a.attempts.offshore.sites, 0);
  await assert.rejects(auditBirthDebit(w, { ticks: 1, progress() { throw new Error('observer stop'); } }), /observer stop/);
  assert.equal(SoftBody.prototype.reproduce, reproduce);
  assert.equal(SoftBody.prototype._reproductionResourceScale, _reproductionResourceScale);
  assert.equal(SoftBody.prototype._applyReproductionResourceDebitAt, _applyReproductionResourceDebitAt);
});
