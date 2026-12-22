import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { pointFields } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { FANG_MECHANICS_RULES } from '../../sim-server/public/full-sim/js/engine/fangMechanics.mjs';
import { UPTAKE_RULES, feeder, lastCellMeal, receiveMeal, startLateContact, uptakeSignal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { grow } from '../fixtures/developmentFamily.mjs';

async function basin(t, rules = UPTAKE_RULES) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function reject(w) {
  for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
}

for (const rules of [115, UPTAKE_RULES]) {
  test(`R${rules} preserves two real payments across the boundary before the next decision`, async t => {
    const w = await basin(t, rules), b = w.living.get(5);
    const index = b.massPoints.findIndex(p => p.nodeType === NodeType.EATER), mouth = b.massPoints[index];
    const read = v => v.living.get(5).massPoints[index].intakeLastTick;
    assert.equal(read(w), undefined);
    w.state.particles.length = 2;
    for (const [i, p] of w.state.particles.entries()) {
      p.pos.copyFrom(mouth.pos);
      p.vel.x = p.vel.y = 0;
      p.detritusEnergy = (i + 1) * 2.134;
    }
    b.creatureEnergy = b.currentMaxEnergy - 18;
    b.surfaceGenes.packing = 1;
    w.state.lightField.fill(1);
    w.state.nutrientField.fill(1);
    const payments = [];
    Object.defineProperty(b, 'onParticleBite', { configurable: true, value(point, particle, amount) {
      assert.equal(point, mouth);
      payments.push(amount);
    } });
    try { w.step(); } finally { delete b.onParticleBite; }
    assert.deepEqual(payments, [4.268, 2.134]);
    assert.equal(mouth.fedLastTick, true);
    const measured = rules >= UPTAKE_RULES;
    assert.equal(lastCellMeal(mouth)?.remains, measured ? payments[0] + payments[1] : undefined);
    assert.equal(read(w), measured ? payments[0] + payments[1] : undefined);
    assert.equal(pointFields(mouth).includes('intakeLastTick'), measured);
    const file = await new Response(saveStream(w)).blob();
    const load = captureReview => loadStream(file.stream(), undefined, { gpu: false, captureReview });
    const copy = await load();
    t.after(() => copy.dispose());
    assert.equal(await load(read), read(w));
    assert.equal(lastCellMeal(copy.living.get(5).massPoints[index]), undefined);
    assert.equal(await digest(copy), await digest(w));
    w.step();
    copy.step();
    assert.equal(read(copy), measured ? 0 : undefined);
    if (measured) {
      const nd = copy.living.get(5).brain.brainNode.neuronData;
      const col = nd.policyLayout.inputs.indexOf(`organ/${mouth.policyOrigin}/${mouth.nodeType}/Uptake`);
      assert.equal(nd.pendingState[col], uptakeSignal(payments[0] + payments[1]));
    }
    while (w.tick < 14) { w.step(); copy.step(); }
    assert.equal(await digest(copy), await digest(w));
    if (!measured) {
      mouth.intakeLastTick = 0;
      await reject(w);
    }
  });
}

test('newly grown fangs and mouths can register an unpaid or paid late contact before their first reset', async t => {
  const w = await basin(t);
  const buds = [];
  for (const [id, seed] of [[1, 469], [2, 471]]) {
    const b = w.living.get(id), age = b.absoluteAgeTicks;
    const p = grow(b, seed);
    // grow advances the fixture's development clock independently of the basin.
    b.absoluteAgeTicks = age;
    assert.equal(p.ageTicks, 0);
    startLateContact(p, w.rules);
    p.feedingContact = true;
    buds.push(p);
  }
  const [fang, mouth] = buds;
  assert.deepEqual(buds.map(p => p.nodeType), [NodeType.PREDATOR, NodeType.EATER]);
  receiveMeal(mouth, 0.007);
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  fang.feedingContact = false;
  await reject(w);
  fang.feedingContact = true;
  const pending = w.living.get(1).maturation.pending[0].point;
  pending.intakeLastTick = 0;
  await reject(w);
  delete pending.intakeLastTick;
  for (let i = 0; i < 8; i++) { w.step(); copy.step(); }
  assert.equal(await digest(copy), await digest(w));
});

test('a budding fang can meet its own tissue before its first feeding reset', async t => {
  const w = await basin(t, FANG_MECHANICS_RULES);
  const b = w.living.get(1), age = b.absoluteAgeTicks;
  const p = grow(b, 469);
  b.absoluteAgeTicks = age;
  assert.equal(p.nodeType, NodeType.PREDATOR);
  assert.equal(p, b.maturation.active.point);
  startLateContact(p, w.rules);
  assert.equal(p.feedingContact, undefined);
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.deepEqual(encodeBody(read()), encodeBody(b));
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  assert.throws(() => read(FANG_MECHANICS_RULES - 1), /Invalid/);
  for (const [object, key, value] of [
    [p, 'ageTicks', 1], [p, 'fedLastTick', true], [p, 'feedingContact', false],
    [p, 'intakeLastTick', 1], [p, 'nodeType', NodeType.EATER], [p, 'thorn', true],
    [b.maturation.active, 'elapsed', 0.01]
  ]) {
    const old = object[key];
    object[key] = value;
    assert.throws(() => read(w.rules), /Invalid/, key);
    object[key] = old;
  }
  for (let i = 0; i < 8; i++) { w.step(); copy.step(); }
  assert.equal(await digest(copy), await digest(w));
});

test('a receipt needs a live feeder, a contact and flags consistent with the amount', async t => {
  const w = await basin(t), b = w.living.get(5);
  w.step();
  const mouth = b.massPoints.find(p => feeder(p.nodeType));
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  Object.assign(mouth, { fedLastTick: true, feedingContact: true, intakeLastTick: 0.007 });
  assert.deepEqual(encodeBody(read()), encodeBody(b));
  for (const amount of [0, -1, '1', null, NaN, Infinity, undefined]) {
    mouth.intakeLastTick = amount;
    assert.throws(() => read(w.rules), /Invalid/);
    if (amount !== undefined) assert.throws(() => read(), /Invalid/);
  }
  await reject(w);
  mouth.intakeLastTick = 1;
  mouth.fedLastTick = false;
  assert.throws(() => read(), /Invalid/);
  mouth.fedLastTick = true;
  mouth.feedingContact = false;
  assert.throws(() => read(), /Invalid/);
  mouth.feedingContact = true;
  const other = b.massPoints.find(p => !feeder(p.nodeType));
  Object.assign(other, { fedLastTick: false, feedingContact: true, intakeLastTick: 0 });
  await reject(w);
});

test('the donor plan and dormant embryo carry no parental receipt, even for a blocked contact', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 5]) {
    const b = w.living.get(id);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(0.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = 0.3;
    b.dispersalGenes.allocation = Number(id === 7);
  }
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind, 'pollen');
  const { genome, genes } = grain.donor;
  assert.ok(genome.blueprintPoints.every(p => p.intakeLastTick === undefined));
  for (const field of ['pressureX', 'pressureY']) {
    genome.blueprintPoints[0][field] = 0;
    await reject(w);
    delete genome.blueprintPoints[0][field];
  }
  for (const obj of [genome, genes, genome.surfaceGenes, genome.blueprintPoints[0]]) {
    obj.intakeLastTick = 0;
    await reject(w);
    delete obj.intakeLastTick;
  }
  Object.assign(grain, { ...w.living.get(5).massPoints[1].pos, vx: 0, vy: 0 });
  w.step();
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  const embryo = seed.embryo;
  assert.ok(embryo.massPoints.every(p => p.intakeLastTick === undefined));
  assert.deepEqual(encodeBody(decodeBody(encodeBody(embryo), {})), encodeBody(embryo));
  const p = embryo.massPoints.find(p => feeder(p.nodeType));
  Object.assign(p, { fedLastTick: false, feedingContact: true, intakeLastTick: 0 });
  assert.throws(() => decodeBody(encodeBody(embryo), {}), /Invalid/);
  await reject(w);
});
