import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { BIRTH_DEBIT, CAPACITY, FOOD_YIELD, needed, sitePayment, SITE_PAYMENT_RULES } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

test('one provision payment covers both constraints, including dry and nearly dry sites', () => {
  assert.equal(sitePayment(0, 1, 0), 0);
  assert.equal(sitePayment(3, 1, 2), null);
  assert.equal(sitePayment(0, 0, CAPACITY), CAPACITY);
  assert.equal(sitePayment(0, 0, CAPACITY - 1e-9), null);
  assert.equal(sitePayment(0, NaN, CAPACITY), null);
  // R127 #909 had already committed 7.56. The missing 2.17 comes out
  // of the same store. The child carries a single receipt for both parts.
  const floor = needed(.32733866572380066, .58), available = .12297024577856064;
  const cost = sitePayment(floor, available, CAPACITY);
  assert.equal(cost, (BIRTH_DEBIT - available) * FOOD_YIELD);
  assert.equal(sitePayment(floor, available, cost), cost);
  assert.equal(sitePayment(floor, available, cost - .001), null);
  for (let exponent = 0; exponent <= 149; exponent++) {
    const n = Math.fround(.247 * 2 ** -exponent);
    const charge = sitePayment(0, n, CAPACITY);
    assert.ok(charge >= 0 && charge <= CAPACITY);
    assert.ok(BIRTH_DEBIT - charge / FOOD_YIELD <= n);
  }
});

// Isolate payment from collisions. Keep the actual embryo, placement stream,
// reserve accounting and tile coordinates. Set the substrate before any trials.
async function attempt({ rules = SITE_PAYMENT_RULES, held = 0, parent = 1, stock = 0, supplied = [], siblings = 1,
  blocked = false } = {}) {
  const w = await createBasin({ rules, habitat: 'archipelago', scale: 1, seed: 11, gpu: false });
  try {
    const b = w.population[0], field = w.state.nutrientField, f = w.fluid;
    const tile = (x,y) => f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
    const center = b.getAveragePosition();
    field.fill(stock);
    field[tile(center.x, center.y)] = parent;
    for (const i of supplied) field[i] = 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.numOffspring = siblings;
    b.canReproduce = true;
    b.offspringSpawnRadius = 40;
    b.provisions.held = held;
    const admitted = [], trials = [], embryos = new Set(), payments = [], draws = [];
    const birthSpace = {
      canPlace(child, p, population, index, dx, dy) {
        const { x, y } = child.getAveragePosition();
        embryos.add(child);
        trials.push({ tile: tile(x + (dx ?? 0), y + (dy ?? 0)), relief: dx !== undefined });
        return !blocked;
      },
      reserve(child) { admitted.push(child); },
    };
    const debit = b._applyReproductionResourceDebitAt;
    b._applyReproductionResourceDebitAt = function (x, y, cost) {
      const i = tile(x,y), before = field[i];
      debit.call(this, x, y, cost);
      payments.push({ tile: i, before, after: field[i], cost });
    };
    const rng = mulberry32(138);
    const kids = withRandomSource(() => {
      const u = rng();
      draws.push(u);
      return draws.length === 1 ? 0 : u;
    }, () => b.reproduce({ birthSpace }));
    assert.equal(kids.length, admitted.length);
    assert.equal(kids.length, payments.length);
    for (const [i, child] of kids.entries()) {
      assert.equal(child, admitted[i]);
      assert.equal(child.provisions?.fromParent ?? 0, payments[i].cost);
      assert.equal(child.provisions?.held ?? 0, 0);
    }
    return { payments, trials, draws, embryos: embryos.size, held: b.provisions.held, spent: b.provisions.spent,
      births: b.provisions.births, energy: b.creatureEnergy, maximum: b.currentMaxEnergy,
      completed: b.reproductionEventsCompleted, cooldown: b.failedReproductionCooldown };
  } finally {
    w.dispose();
  }
}

test('ordinary funded placements and their draws match R128 exactly', async () => {
  for (const q of [{ stock: 1 }, { parent: .3, stock: .2, held: CAPACITY, siblings: 2 }]) {
    const result = await attempt(q);
    assert.equal(result.payments.length, q.siblings ?? 1);
    assert.deepEqual(result, await attempt({ ...q, rules: 128 }));
  }
});

test('an unfunded attempt takes no payment and leaves no ghost reservation or child', async () => {
  const old = await attempt({ rules: 128 });
  assert.equal(old.payments.length, 1);
  const failed = await attempt({ held: 1 });
  assert.deepEqual(failed, await attempt({ held: 1, blocked: true }));
  assert.equal(failed.held, 1);
  assert.equal(failed.energy, failed.maximum);
  assert.equal(failed.spent + failed.births + failed.completed + failed.payments.length, 0);
  assert.ok(failed.cooldown > 0);
  assert.equal(failed.embryos, 1);
  assert.equal((await attempt({ parent: .25, stock: 1 })).trials.length, 0);
});

test('the same embryo can retry a solvent ordinary or relief site with the correct local charge', async () => {
  const dry = await attempt();
  for (const site of [dry.trials[1], dry.trials.find(s => s.relief && !dry.trials.some(q => !q.relief && q.tile === s.tile))]) {
    const r = await attempt({ supplied: [site.tile] });
    assert.equal(r.embryos, 1);
    assert.deepEqual(r.trials.at(-1), site);
    assert.deepEqual(r.payments, [{ tile: site.tile, before: 1, after: Math.fround(1 - BIRTH_DEBIT), cost: 0 }]);
    assert.deepEqual(r.draws, dry.draws.slice(0, r.draws.length));
    if (site.relief) assert.equal(r.draws.length, dry.draws.length);
  }
});

test('recheck remaining stores per sibling, supplement a partial tile once and never spend twice', async () => {
  const partial = await attempt({ held: CAPACITY, parent: .29, stock: .05 });
  assert.equal(partial.payments.length, 1);
  assert.equal(partial.spent, (BIRTH_DEBIT - Math.fround(.05)) * FOOD_YIELD);
  assert.equal(partial.payments[0].after, 0);
  assert.equal(partial.births, 1);
  const dry = await attempt({ siblings: 2, held: CAPACITY });
  assert.equal(dry.payments.length, 1);
  assert.equal(dry.held, 0);
  assert.equal(dry.spent, CAPACITY);
  assert.equal(dry.embryos, 2);
  assert.ok(dry.trials.length > 1 && dry.trials.every(s => !s.relief));
});
