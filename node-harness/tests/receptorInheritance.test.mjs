import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { grow } from '../fixtures/developmentFamily.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { pointFields } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { MIN_RESPONSE } from '../../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorForCross } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 111) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}
const unsampled = p => p.pigmentReady === undefined && p.eyeIrradiance === undefined &&
  p.eyeScanX === undefined && p.eyeScanY === undefined;
const eye = p => p.nodeType === NodeType.EYE;
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function digest(w) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(w)) hash.update(frame);
  return hash.digest('hex');
}

test('uniform founder sensitivity and independent assortment leave earlier R110 draws unchanged', async t => {
  const old = await basin(t, 110), w = await basin(t);
  const founder = mulberry32(w.seed ^ 0x52455449);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const prior = old.living.get(b.id), { sensitivity, ...genes } = b.surfaceGenes;
    assert.equal(sensitivity, founder());
    assert.deepEqual(genes, prior.surfaceGenes);
    assert.deepEqual(b.dispersalGenes, prior.dispersalGenes);
    assert.ok(b.massPoints.every(unsampled));
    assert.ok(!pointFields(b.massPoints.find(eye)).includes('pigmentReady'));
    for (const key of ['pigmentReady', 'eyeIrradiance', 'eyeScanX', 'eyeScanY'])
      assert.ok(prior.massPoints.every(p => !Object.hasOwn(p, key)));
  }
  const [a, b] = w.population, sources = organismDraws(w.seed), parents = new Set();
  a.surfaceGenes.sensitivity = 0;
  b.surfaceGenes.sensitivity = 1;
  const other = d => [d(), d.packing(), d.membrane(), d.surface(), d.growthAnchor(), d.growthTurns()];
  const rate = w.controls.mutation / 100;
  assert.ok(rate > 0);
  for (const next of [sources.reproduce, sources.fertilize]) {
    const donor = next === sources.fertilize ? b : null;
    for (let tick = 1; tick <= 12; tick++) {
      const draw = next(7, tick), s = draw.sensitivity;
      const from = donor && s() < .5 ? donor : a;
      if (donor) parents.add(from.id);
      const expected = from.surfaceGenes.sensitivity + (s() - s()) * .09 * rate;
      assert.deepEqual(other(draw), other(next(7, tick)));
      const child = {};
      w.dispersal.inherit(child, a, donor, next(7, tick));
      assert.equal(child.surfaceGenes.sensitivity, Math.max(0, Math.min(1, expected)));
    }
  }
  assert.equal(parents.size, 2);
});

test('direct births inherit sensitivity and start without the parent’s pigment or last sighting', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const p of w.population) {
    p.ticksSinceBirth = p.effectiveReproductionCooldown + 1;
    p.creatureEnergy = p.currentMaxEnergy;
    p.canReproduce = true;
  }
  w.step();
  const children = w.population.filter(b => b.generation === 1 && b.pollenParentId == null);
  assert.ok(children.some(c => c.massPoints.some(eye)));
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.ok(parent.massPoints.some(p => eye(p) && p.pigmentReady < 1));
    assert.equal(child.surfaceGenes.sensitivity, parent.surfaceGenes.sensitivity);
    assert.ok(child.massPoints.every(unsampled));
  }
  const file = await new Response(saveStream(w)).blob();
  const resumed = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => resumed.dispose());
  assert.equal(await digest(resumed), await digest(w));
  for (let i = 0; i < 6; i++) { w.step(); resumed.step(); }
  assert.equal(await digest(resumed), await digest(w));
});

// The ordinary release address for donor #7 at tick one selects the
// paternal allele. Control compatibility and contact, then allow fusion.
async function grain(t) {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.surfaceGenes.sensitivity = Number(id === 7);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 7);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  return w;
}

test('cold grain and embryo restarts carry the donor allele through real germination', async t => {
  const w = await grain(t), pollen = await restore(w);
  t.after(() => pollen.dispose());
  assert.equal(await digest(pollen), await digest(w));
  for (const copy of [w, pollen]) {
    const { genome, record } = donorForCross(copy.dispersal.motes[0].donor);
    assert.equal(record.id, 7);
    assert.equal(genome.surfaceGenes.sensitivity, 1);
    assert.ok(unsampled(genome.surfaceGenes) && genome.blueprintPoints.every(unsampled));
    copy.step();
  }
  assert.equal(await digest(pollen), await digest(w));
  const resumed = await restore(pollen);
  t.after(() => resumed.dispose());
  assert.equal(await digest(resumed), await digest(w));
  // Inspect just one branch while an older world is active. Its first
  // subsequent eye reading must still serialize in the ordinary order.
  const other = await basin(t, 110);
  assert.ok(w.dispersal.motes[0].embryo.massPoints.every(unsampled));
  other.dispose();
  for (const copy of [w, resumed]) {
    const m = copy.dispersal.motes[0];
    assert.equal(m.kind, 'seed');
    const embryo = decodeBody(seedFrame(m, encodeBody), {});
    assert.equal(embryo.surfaceGenes.sensitivity, 1);
    assert.ok(embryo.massPoints.some(eye) && embryo.massPoints.every(unsampled));
    Object.assign(m, { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    copy.state.lightField.fill(1);
    copy.state.nutrientField.fill(1);
    copy.step();
    const child = copy.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
    assert.equal(child.surfaceGenes.sensitivity, 1);
    assert.ok(child.massPoints.every(unsampled));
    copy.step();
    assert.ok(child.massPoints.some(p => eye(p) && p.pigmentReady < 1));
  }
  assert.equal(await digest(resumed), await digest(w));
});

test('exact pre-integration eye origins survive a restart, and early R111 records may lack both coordinates', async t => {
  const w = await basin(t);
  const eyes = w.population.flatMap(b => b.massPoints.filter(eye));
  const origins = eyes.map(p => [p.pos.x, p.pos.y]);
  w.step();
  assert.ok(eyes.some(p => p.seesTarget) && eyes.some(p => !p.seesTarget));
  assert.deepEqual(eyes.map(p => [p.eyeScanX, p.eyeScanY]), origins);
  const b = w.population[0], p = b.massPoints.find(eye);
  p.eyeScanX = -1 - Number.EPSILON;
  p.eyeScanY = w.height + Math.PI;
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.deepEqual(encodeBody(read()), encodeBody(b));
  for (const key of ['eyeScanX', 'eyeScanY']) {
    const original = p[key];
    for (const bad of [undefined, Infinity, -Infinity, NaN, null, '0']) {
      p[key] = bad;
      assert.throws(() => read(111), /Invalid/);
      assert.throws(() => read(), /Invalid/);
    }
    p[key] = original;
  }
  // An early frame carries the previous response without the ray overlay.
  for (const p of eyes) p.eyeScanX = p.eyeScanY = undefined;
  const early = await restore(w);
  t.after(() => early.dispose());
  assert.equal(await digest(early), await digest(w));
  for (const v of [w, early, copy]) v.step();
  assert.equal(await digest(early), await digest(copy));
  assert.equal(await digest(early), await digest(w));
});

test('an ordinary sighting requires a plausible signal, normalized distance and bearing, while a miss clears all three', async t => {
  const w = await basin(t);
  w.step();
  const detected = p => eye(p) && p.seesTarget && p.eyeSeedCoat === -1;
  const blank = p => eye(p) && !p.seesTarget;
  for (const match of [detected, blank]) {
    const b = w.population.find(body => body.massPoints.some(match));
    const p = b.massPoints.find(match);
    const read = rules => decodeBody(encodeBody(b), w.state, rules);
    assert.deepEqual(encodeBody(read(111)), encodeBody(b));
    const bad = p.seesTarget ? {
      eyeTransmission: [0, MIN_RESPONSE - Number.EPSILON, p.pigmentReady + .0001, 1.1],
      nearestTargetMagnitude: [-.001, 1.001],
      nearestTargetDirection: [-Math.PI - .001, Math.PI + .001],
    } : { eyeTransmission: [.1], nearestTargetMagnitude: [.1], nearestTargetDirection: [-.1] };
    for (const [key, values] of Object.entries(bad)) {
      const original = p[key];
      for (const value of [...values, undefined, NaN, Infinity, '0']) {
        p[key] = value;
        assert.throws(() => read(111), /Invalid/);
        assert.throws(() => read(), /Invalid/);
      }
      p[key] = original;
    }
    if (!p.seesTarget) continue;
    p.eyeTransmission = 0;
    for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
    p.eyeScanX = p.eyeScanY = undefined;
    for (const [signal, range, angle] of [[MIN_RESPONSE, 0, -Math.PI], [p.pigmentReady + Number.EPSILON, 1, Math.PI]]) {
      Object.assign(p, { eyeTransmission: signal, nearestTargetMagnitude: range, nearestTargetDirection: angle });
      assert.deepEqual(encodeBody(read(111)), encodeBody(b));
    }
  }
});

test('old, malformed, missing and misaddressed receptor data are rejected even in headerless specimens', async t => {
  const old = await basin(t, 110), prior = old.population[0], oldEye = prior.massPoints.find(eye);
  old.step();
  const legacy = () => decodeBody(encodeBody(prior), old.state, 110);
  assert.deepEqual(encodeBody(legacy()), encodeBody(prior));
  prior.surfaceGenes.sensitivity = .5;
  assert.throws(legacy, /Invalid/);
  delete prior.surfaceGenes.sensitivity;
  oldEye.eyeScanX = oldEye.eyeScanY = 0;
  assert.throws(legacy, /Invalid/);
  delete oldEye.eyeScanX;
  delete oldEye.eyeScanY;
  oldEye.pigmentReady = 1;
  oldEye.eyeIrradiance = 0;
  assert.throws(legacy, /Invalid/);
  const w = await basin(t);
  w.step();
  const b = w.living.get(1), p = b.massPoints.find(eye);
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.deepEqual(encodeBody(read()), encodeBody(b));
  for (const value of [undefined, null, NaN, -1, 1.01, '1']) {
    for (const [object, key] of [[b.surfaceGenes, 'sensitivity'], [p, 'pigmentReady'], [p, 'eyeIrradiance']]) {
      const original = object[key];
      object[key] = value;
      assert.throws(() => read(111), /Invalid/);
      assert.throws(() => read(), /Invalid/);
      object[key] = original;
    }
  }
  p.seesTarget = !p.seesTarget;
  assert.throws(() => read(111), /Invalid/);
  p.seesTarget = !p.seesTarget;
  grow(b, 457);
  for (const object of [b.surfaceGenes, b.blueprintPoints[0], b.massPoints.find(q => !eye(q)), b.maturation.pending[0].point]) {
    object.eyeScanX = object.eyeScanY = 0;
    assert.throws(() => read(111), /Invalid/);
    object.eyeScanX = object.eyeScanY = undefined;
    object.pigmentReady = 1;
    object.eyeIrradiance = 0;
    assert.throws(() => read(111), /Invalid/);
    assert.throws(() => read(), /Invalid/);
    object.pigmentReady = object.eyeIrradiance = undefined;
  }
  p.pigmentReady = p.eyeIrradiance = undefined;
  assert.throws(() => read(111), /Invalid/);
  p.eyeScanX = p.eyeScanY = undefined;
  assert.throws(() => read(111), /Invalid/);
});

test('review and resume reject divergent pollen, contaminated blueprints and pre-exposed embryos', async t => {
  const w = await grain(t);
  async function invalid(obj, key, value) {
    const original = obj[key];
    obj[key] = value;
    for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
    if (original === undefined) delete obj[key];
    else obj[key] = original;
  }
  const { genome: donor, genes } = w.dispersal.motes[0].donor;
  await invalid(donor.surfaceGenes, 'sensitivity', .5);
  await invalid(donor.surfaceGenes, 'pigmentReady', .8);
  await invalid(genes, 'eyeIrradiance', 0);
  await invalid(donor.blueprintPoints[0], 'eyeIrradiance', 0);
  await invalid(donor.blueprintPoints[0], 'eyeScanX', -2);
  w.step();
  const embryo = w.dispersal.motes[0].embryo;
  await invalid(embryo.surfaceGenes, 'sensitivity', undefined);
  const p = embryo.massPoints.find(eye);
  p.eyeScanX = 0;
  p.eyeScanY = 1;
  assert.throws(() => decodeBody(encodeBody(embryo), {}), /Invalid/);
  p.eyeScanX = p.eyeScanY = undefined;
  p.pigmentReady = 1;
  p.eyeIrradiance = 0;
  assert.throws(() => decodeBody(encodeBody(embryo), {}), /Invalid/);
  for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
});
