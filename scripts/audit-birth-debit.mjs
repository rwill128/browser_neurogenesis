// Observe the parent gate, physical placement trials, material bill and admission
// of direct offspring. Use a private world. No counterfactual admission is made.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { SoftBody } from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import { BIRTH_DEBIT, FOOD_YIELD, needed, PROVISION_RULES, SITE_PAYMENT_RULES } from '../sim-server/public/full-sim/js/classes/provisions.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { depthBand } from './audit-depth.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

// The field is Float32. Distinguish a clamp against insufficient *opening*
// material from the rounding of an otherwise fully funded withdrawal.
export function birthBill(before, carried, after) {
  const requested = Math.max(0, BIRTH_DEBIT - carried / FOOD_YIELD);
  assert.equal(after, Math.fround(Math.max(0, before - requested)), 'Unexpected birth debit');
  return { before, after, carried, requested, withdrawn: before - after, shortfall: Math.max(0, requested - before) };
}

function counts(local) {
  return { gates: 0, denied: 0, rollFailed: 0, noSiteTest: 0, allSitesBlocked: 0,
    ...(local && { unaffordableSites: 0, blockedByPayment: 0, toppedUp: 0 }),
    broods: 0, sites: 0, reliefSites: 0, direct: 0, supplemented: 0, underfunded: 0 };
}

let observing = false;
export async function auditBirthDebit(w, { ticks, checkTick, expect, progress } = {}) {
  assert.ok(w.rules >= PROVISION_RULES && w.habitat === 'archipelago', 'Use an Archipelago with provisions');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0);
  const start = w.tick, stop = start + ticks, gpu = !!w.fluid.solver;
  if (checkTick !== undefined) assert.ok(Number.isSafeInteger(checkTick) && checkTick > start && checkTick < stop);
  const { config } = w.fluid, field = w.state.nutrientField;
  assert.equal(config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING, BIRTH_DEBIT);
  assert.equal(config.REPRO_RESOURCE_FIELD_MIN_CLAMP, 0);
  assert.equal(config.globalNutrientMultiplier, 1);
  const threshold = config.REPRO_RESOURCE_MIN_NUTRIENT;
  const firstBirths = w.births, firstSprouts = w.dispersal.stats.germinated;
  const local = w.rules >= SITE_PAYMENT_RULES;
  const attempts = { shelf: counts(local), slope: counts(local), offshore: counts(local) };
  const parents = new Set(), denied = new Set(), payments = [], queue = [];
  let cooldown = 0, turn, check;
  const initialDigest = await digest(w);
  const proto = SoftBody.prototype;
  const gate = proto._reproductionResourceScale, charge = proto._applyReproductionResourceDebitAt;
  const reproduce = proto.reproduce;
  const tile = (x, y) => w.fluid.IX(Math.floor(x / w.fluid.scaleX), Math.floor(y / w.fluid.scaleY));
  const distance = (x, y, u, v) => Math.hypot(wrapDelta(x-u, w.width), wrapDelta(y-v, w.height));

  // Instrument the real calls for this field only. Ignore speculative checks
  // made outside reproduce(), including any ready-but-deferred parent.
  assert.ok(!observing, 'Use a dedicated replay');
  observing = true;
  proto._reproductionResourceScale = function (center, sample) {
    const result = gate.apply(this, arguments);
    if (turn?.body === this) {
      const depth = w.state.depthField[sample.idx];
      turn.parent = { id: this.id, x: center.x, y: center.y, tile: sample.idx, depth,
        nutrient: sample.nutrient, held: this.provisions.held };
      turn.count = attempts[depthBand(depth)];
      turn.count.gates++;
      parents.add(this.id);
      if (!result) {
        turn.count.denied++;
        denied.add(this.id);
        turn.denied = true;
      }
    }
    return result;
  };
  proto._applyReproductionResourceDebitAt = function (x, y, carried = 0) {
    if (turn?.body !== this) return charge.apply(this, arguments);
    const { parent, count } = turn;
    const minimum = needed(parent.nutrient, threshold);
    const i = tile(x, y), before = field[i], depth = w.state.depthField[i];
    const result = charge.apply(this, arguments);
    const bill = birthBill(before, carried, field[i]);
    if (local) {
      // Independently reconstruct both obligations in concentration units.
      assert.equal(bill.shortfall, 0);
      assert.ok(carried >= minimum);
      assert.ok(Math.abs(carried / FOOD_YIELD - Math.max(minimum / FOOD_YIELD, BIRTH_DEBIT - before)) < 1e-15);
      bill.topUp = carried - minimum;
      if (bill.topUp > 0) count.toppedUp++;
    } else assert.equal(carried, minimum);
    count.direct++;
    if (carried > 0) count.supplemented++;
    if (bill.shortfall > 0) count.underfunded++;
    const heldAfter = this.provisions.held;
    payments.push({ tick: w.tick, parent, x, y, tile: i, depth, distance: distance(parent.x, parent.y, x, y),
      ...bill, heldAfter, relief: turn.relief });
    return result;
  };
  proto.reproduce = function (options) {
    if (this.nutrientField !== field) return reproduce.apply(this, arguments);
    if (this.failedReproductionCooldown > 0) {
      cooldown++;
      return reproduce.apply(this, arguments);
    }
    const from = payments.length, failed = this.reproductionSuppressedByFertilityRoll;
    const space = options.birthSpace, s = turn = { body: this, sites: 0, clear: 0 };
    try {
      const kids = reproduce.call(this, { ...options, birthSpace: { ...space, canPlace(...args) {
        s.sites++;
        s.count.sites++;
        s.relief = args.length > 4;
        if (s.relief) s.count.reliefSites++;
        const clear = space.canPlace(...args);
        if (clear) s.clear++;
        return clear;
      } } });
      assert.equal(kids.length, payments.length - from);
      if (local) {
        assert.ok(kids.length <= s.clear);
        s.count.unaffordableSites += s.clear - kids.length;
      } else assert.equal(kids.length, s.clear);
      if (kids.length) s.count.broods++;
      else if (!s.denied) {
        if (this.reproductionSuppressedByFertilityRoll > failed) s.count.rollFailed++;
        else if (s.clear) s.count.blockedByPayment++;
        else if (s.sites) s.count.allSitesBlocked++;
        else s.count.noSiteTest++;
      }
      let held = s.parent.held;
      for (const [index, child] of kids.entries()) {
        const row = payments[from + index];
        assert.equal(child.parentBodyId, this.id);
        held -= row.carried;
        assert.equal(held, row.heldAfter);
        row.sibling = index + 1;
        row.brood = kids.length;
        queue.push({ child, row });
      }
      return kids;
    } finally { turn = undefined; }
  };
  try {
    while (w.tick < stop) {
      await advance(w, gpu);
      for (const { child, row } of queue) {
        assert.ok(w.living.get(child.id) === child && child.observation.tick === row.tick);
        assert.equal(child.provisions.fromParent, row.carried);
        const { x, y } = child.getAveragePosition(), i = tile(x, y);
        row.child = { id: child.id, x, y, tile: i, depth: w.state.depthField[i],
          distanceFromDebit: distance(x, y, row.x, row.y) };
      }
      queue.length = 0;
      if (w.tick === checkTick) check = { tick: w.tick, digest: await digest(w) };
      if ((w.tick - start) % 600 === 0 || w.tick === stop) progress?.(w.tick, payments.length, attempts);
    }
  } finally {
    proto.reproduce = reproduce;
    proto._applyReproductionResourceDebitAt = charge;
    proto._reproductionResourceScale = gate;
    observing = false;
  }
  const sprouts = w.dispersal.stats.germinated - firstSprouts;
  assert.equal(w.births - firstBirths, payments.length + sprouts);
  const end = await digest(w);
  if (expect !== undefined) assert.equal(end, expect, 'Reference digest differs');
  return { seed: w.seed, scale: w.scale, rules: w.rules, start, tick: w.tick, initialDigest, check, digest: end,
    threshold, cooldown, attempts, distinctParentsChecked: parents.size, distinctParentsDenied: denied.size,
    sprouts, direct: payments.length, payments };
}

async function main() {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, ticks: { type: 'string' }, 'check-tick': { type: 'string' },
    expect: { type: 'string' }, 'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  const usage = 'node scripts/audit-birth-debit.mjs --resume WORLD.ngz --ticks N [--native-gpu --check-tick T --expect SHA256]';
  if (v.help) return console.log(usage);
  if (!v.resume || !v.ticks) throw new Error(usage);
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Select the original solver');
    const result = await auditBirthDebit(w, { ticks: Number(v.ticks), expect: v.expect,
      checkTick: v['check-tick'] === undefined ? undefined : Number(v['check-tick']),
      progress: (tick, direct, a) => console.error(w.seed, tick, { direct,
        underfunded: Object.values(a).reduce((n, r) => n + r.underfunded, 0) }) });
    console.log(JSON.stringify(result));
  } finally { w.dispose(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
