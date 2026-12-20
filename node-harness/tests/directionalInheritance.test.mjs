import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { DIRECTIONAL_RULES } from '../../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { donorForCross } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { inspectView } from '../../sim-server/public/observatory/viewPacket.mjs';

const eye = p => p.nodeType === NodeType.EYE;
const noAxis = p => p.eyeAxisX === undefined && p.eyeAxisY === undefined;
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function basin(t, rules = DIRECTIONAL_RULES) {
  const w = await createBasin({ rules, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('directionality has its own founder draw and independent direct and sexual assortment', async t => {
  const old = await basin(t, 114), w = await basin(t);
  const founder = mulberry32(w.seed ^ 0x44495245);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const prior = old.living.get(b.id), { directionality, ...other } = b.surfaceGenes;
    assert.equal(directionality, founder());
    assert.deepEqual(other, prior.surfaceGenes);
    assert.deepEqual(b.dispersalGenes, prior.dispersalGenes);
    assert.ok(b.massPoints.every(noAxis));
  }
  const [a, b] = w.population, draws = organismDraws(w.seed), combinations = new Set();
  a.surfaceGenes.directionality = 0;
  b.surfaceGenes.directionality = 1;
  const others = d => [d(), d.sensitivity(), d.packing(), d.growthAnchor(), d.growthTurns(), d.growthStroke()];
  for (const channel of [draws.reproduce, draws.fertilize]) {
    const donor = channel === draws.fertilize ? b : null;
    for (let tick = 1; tick <= 24; tick++) {
      const draw = channel(7, tick), isolated = draw.directionality;
      const from = donor && isolated() < 0.5 ? b : a;
      const value = from.surfaceGenes.directionality +
        (isolated() - isolated()) * 0.09 * (w.controls.mutation / 100);
      assert.deepEqual(others(draw), others(channel(7, tick)));
      if (donor) combinations.add([from.id, channel(7, tick).sensitivity() < 0.5].join('/'));
      const child = {};
      w.dispersal.inherit(child, a, donor, channel(7, tick));
      assert.equal(child.surfaceGenes.directionality, Math.max(0, Math.min(1, value)));
    }
  }
  assert.equal(combinations.size, 4);
});

test('direct offspring inherit the allele with no scan, and selected scans replay exactly', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const children = w.population.filter(b => b.generation === 1 && b.pollenParentId == null);
  assert.ok(children.some(b => b.massPoints.some(eye)));
  for (const child of children) {
    const parent = w.living.get(child.parentBodyId);
    assert.equal(child.surfaceGenes.directionality, parent.surfaceGenes.directionality);
    assert.ok(child.massPoints.every(noAxis));
  }
  const b = w.population.find(b => b.massPoints.some(p => eye(p) && Math.hypot(p.eyeAxisX, p.eyeAxisY) > 0));
  assert.ok(b);
  const vision = v => inspectView(v, b.id).development.vision;
  const selected = vision(w);
  assert.ok(selected?.eyes.length);
  const file = await new Response(saveStream(w)).blob();
  const read = captureReview => loadStream(file.stream(), undefined, { gpu: false, captureReview });
  const copy = await read();
  t.after(() => copy.dispose());
  const axes = body => body.massPoints.filter(eye).map(p => [p.eyeAxisX, p.eyeAxisY]);
  assert.deepEqual(axes(copy.living.get(b.id)), axes(b));
  assert.deepEqual(vision(copy), selected);
  assert.deepEqual(await read(vision), selected);
  assert.equal(await digest(copy), await digest(w));
  for (let i = 0; i < 5; i++) { w.step(); copy.step(); }
  assert.equal(await digest(copy), await digest(w));
});

// Control contact only. The tick-one release address makes #7 the source
// of the new allele. The ordinary dispersal code performs fertilization.
async function release(t) {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.surfaceGenes.directionality = Number(id === 7);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(0.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = 0.3;
    b.dispersalGenes.allocation = Number(id === 7);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  return w;
}

test('pollen, a resting embryo and its first scan survive independent cold restarts', async t => {
  const w = await release(t), pollen = await restore(w);
  t.after(() => pollen.dispose());
  assert.equal(await digest(pollen), await digest(w));
  const { genome } = donorForCross(pollen.dispersal.motes[0].donor);
  assert.equal(genome.surfaceGenes.directionality, 1);
  assert.ok(genome.blueprintPoints.every(noAxis));
  w.step();
  pollen.step();
  assert.equal(await digest(pollen), await digest(w));
  const saved = await restore(pollen);
  t.after(() => saved.dispose());
  // Decode just one branch while a legacy world owns the global config.
  await basin(t, 114);
  const embryo = w.dispersal.motes[0].embryo;
  assert.equal(embryo.surfaceGenes.directionality, 1);
  assert.ok(embryo.massPoints.every(noAxis));
  for (const v of [w, saved]) {
    const [m] = v.dispersal.motes;
    assert.equal(m.kind, 'seed');
    Object.assign(m, { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
    v.state.lightField.fill(1);
    v.state.nutrientField.fill(1);
    v.step();
    const child = v.population.at(-1);
    assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
    assert.equal(child.surfaceGenes.directionality, 1);
    assert.ok(child.massPoints.every(noAxis));
    v.step();
    assert.ok(child.massPoints.some(p => eye(p) && Number.isFinite(p.eyeAxisX) && Number.isFinite(p.eyeAxisY)));
  }
  assert.equal(await digest(w), await digest(saved));
});

test('sampled axes must be paired, bounded by the allele and accompanied by their origin', async t => {
  const old = await basin(t, 114);
  old.step();
  const prior = old.population[0], oldEye = prior.massPoints.find(eye);
  const legacy = rules => decodeBody(encodeBody(prior), old.state, rules);
  assert.deepEqual(encodeBody(legacy(114)), encodeBody(prior));
  assert.throws(() => legacy(115), /Invalid/);
  prior.surfaceGenes.directionality = 0;
  assert.throws(() => legacy(114), /Invalid/);
  delete prior.surfaceGenes.directionality;
  oldEye.eyeAxisX = oldEye.eyeAxisY = 0;
  for (const rule of [114, undefined]) assert.throws(() => legacy(rule), /Invalid/);

  const w = await basin(t), b = w.population[0], p = b.massPoints.find(eye);
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  const reject = () => {
    for (const rule of [115, undefined]) assert.throws(() => read(rule), /Invalid/);
  };
  p.eyeAxisX = p.eyeAxisY = 0;
  reject();
  p.eyeAxisX = p.eyeAxisY = undefined;
  b.surfaceGenes.directionality = 0.5;
  w.step();
  p.eyeAxisX = -0.3;
  p.eyeAxisY = 0.4;
  assert.deepEqual(encodeBody(read()), encodeBody(b));
  const origin = [p.eyeScanX, p.eyeScanY];
  p.eyeScanX = p.eyeScanY = undefined;
  reject();
  [p.eyeScanX, p.eyeScanY] = origin;
  for (const key of ['eyeAxisX', 'eyeAxisY', 'eyeScanX', 'eyeScanY']) {
    const original = p[key];
    for (const value of [undefined, null, '0', Infinity, NaN]) {
      p[key] = value;
      reject();
    }
    p[key] = original;
  }
  p.eyeAxisY = 0.4001;
  reject();
  p.eyeAxisY = 0.4;
  for (const key of ['directionality', 'sensitivity']) {
    const original = b.surfaceGenes[key];
    for (const value of [undefined, null, NaN, -0.01, 1.01]) {
      b.surfaceGenes[key] = value;
      reject();
    }
    b.surfaceGenes[key] = original;
  }
  p.eyeAxisX = p.eyeAxisY = undefined;
  reject();
  for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
});

test('both import paths reject divergent donor genes and misplaced axes, including zero vectors', async t => {
  const w = await release(t);
  async function invalid(obj, key, value) {
    const original = obj[key];
    try {
      obj[key] = value;
      for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
    } finally {
      if (original === undefined) delete obj[key];
      else obj[key] = original;
    }
  }
  const { genome, genes } = w.dispersal.motes[0].donor;
  await invalid(genome.surfaceGenes, 'directionality', 0.5);
  await invalid(genome.surfaceGenes, 'directionality', undefined);
  for (const obj of [genome, genome.surfaceGenes, genes, genome.blueprintPoints[0], w.population[0].massPoints.find(p => !eye(p))])
    await invalid(obj, 'eyeAxisX', 0);
  w.step();
  const embryo = w.dispersal.motes[0].embryo;
  await invalid(embryo.surfaceGenes, 'directionality', undefined);
  const p = embryo.massPoints.find(eye);
  p.eyeAxisX = p.eyeAxisY = 0;
  assert.throws(() => decodeBody(encodeBody(embryo), {}), /Invalid/);
  for (const review of [undefined, v => v.tick]) await assert.rejects(restore(w, review), /Invalid/);
});
