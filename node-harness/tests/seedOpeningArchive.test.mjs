import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { livingSprouts, openingPanel } from '../../sim-server/public/observatory/openingView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { dormantSeeds, seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { OPENING_RULES } from '../../sim-server/public/observatory/seedOpening.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });

async function copy(t, w) {
  const back = await restore(w);
  t.after(() => back.dispose());
  assert.equal(await digest(back), await digest(w));
  return back;
}

// Exercise both consumers of an untrusted archive before the review reader
// can discard the donor, dormant anatomy or learning history.
async function rejects(w, owner, key, value) {
  const saved = Object.getOwnPropertyDescriptor(owner, key);
  try {
    if (value === undefined) delete owner[key];
    else owner[key] = value;
    for (const review of [undefined, v => v.tick]) {
      await assert.rejects(restore(w, review), /Invalid/, `accepted ${key} = ${value}`);
    }
  } finally {
    if (saved) Object.defineProperty(owner, key, saved);
    else delete owner[key];
  }
}

async function pollen(t, rules = OPENING_RULES) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  while (w.tick < 9) w.step();
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 7);
    if (rules >= OPENING_RULES) b.dispersalGenes.mobilization = 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
  }
  w.step();
  assert.equal(w.dispersal.motes[0].kind, 'pollen');
  return w;
}

function cross(w) {
  Object.assign(w.dispersal.motes[0], { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  w.step();
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  assert.ok(dormantSeeds.has(seed));
  return seed;
}

function bite(w, seed) {
  const eater = w.living.get(0), mouth = eater.massPoints.find(p => p.nodeType === NodeType.EATER);
  eater.dispersalGenes.digestion = seed.coat;
  eater.creatureEnergy = eater.currentMaxEnergy / 2;
  Object.assign(seed, { ...mouth.pos, vx: 0, vy: 0, leaving: null });
  w.step();
  assert.equal(seed.bitten.eater, eater.id);
  assert.ok(seedState(seed).creatureEnergy < seed.bitten.provision);
  assert.ok(dormantSeeds.has(seed));
}

function open(w) {
  Object.assign(w.dispersal.motes[0], { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
  w.state.lightField.fill(w.rules >= OPENING_RULES ? 0 : 1);
  w.state.nutrientField.fill(1);
  w.step();
  const child = w.population.at(-1);
  assert.deepEqual([child.parentBodyId, child.pollenParentId], [3, 7]);
  return child;
}

test('cold solar work and the bitten reserve resume independently, then pay once at a dark landing', async t => {
  const w = await pollen(t), resumed = await copy(t, w);
  const seed = cross(w);
  cross(resumed);
  assert.equal(await digest(w), await digest(resumed));
  assert.equal(seed.solarWork, 0);
  const cold = await copy(t, w);
  bite(w, seed);
  bite(cold, cold.dispersal.motes[0]);
  assert.equal(await digest(w), await digest(cold));
  const bitten = await copy(t, w), [saved] = bitten.dispersal.motes;
  assert.ok(dormantSeeds.has(saved) && saved.solarWork > 0);
  const before = seedState(saved).creatureEnergy, solar = saved.solarWork;
  const child = open(w), q = child.observation.opening;
  open(bitten);
  assert.equal(await digest(w), await digest(bitten));
  assert.equal(q.light, 0);
  assert.equal(q.before, before);
  assert.equal(child.observation.seedBite.remaining, before);
  assert.equal(q.solar, solar);
  assert.ok(q.paid > 0 && q.paid === q.work - solar);
  assert.equal(child.creatureEnergy, before - q.paid);
  const sprout = await copy(t, w);
  for (let i = 0; i < 4; i++) { w.step(); sprout.step(); }
  assert.equal(await digest(w), await digest(sprout));
  assert.notEqual(child.creatureEnergy, before - q.paid);
  assert.deepEqual(await restore(w, v => v.living.get(child.id).observation.opening), q);
});

test('donor and dormant recipes cannot smuggle work, cached collectors or a different allele', async t => {
  const w = await pollen(t), [grain] = w.dispersal.motes;
  await rejects(w, grain, 'solarWork', 0);
  await rejects(w, grain.donor.genes, 'mobilization', .99); // In range but not this living donor.
  await rejects(w, grain.donor.genes, 'mobilization', undefined);
  await rejects(w, w.living.get(0).dispersalGenes, 'mobilization', -1);
  const seed = cross(w);
  for (const work of [undefined, null, -1, .01]) await rejects(w, seed, 'solarWork', work);
  bite(w, seed);
  await rejects(w, seed, 'solarWork', seedState(seed).massPoints.length * w.fluid.config.BASE_NODE_EXISTENCE_COST + .01);
  await rejects(w, seed, 'opening', {});
  const embryo = seed.embryo;
  for (const field of ['collectors', 'aperture']) await rejects(w, embryo, field, 1);
  await rejects(w, embryo, 'observation', { opening: {} });
  for (const bad of [undefined, NaN, 1.01]) await rejects(w, embryo.dispersalGenes, 'mobilization', bad);
});

test('a sprout receipt must explain the journey, the last seed bite and the actual admission reserve', async t => {
  const w = await pollen(t);
  bite(w, cross(w));
  const child = open(w), o = child.observation, q = o.opening;
  await rejects(w, o, 'opening', undefined);
  await rejects(w, o, 'donor', null);
  await rejects(w, o, 'seedBite', { ...o.seedBite, remaining: q.before - 1 });
  await rejects(w, o, 'opening', { ...q, limit: q.limit / 2 });
  // Bookkeeping balances, but the price cannot be reproduced at this depth.
  await rejects(w, o, 'opening', { ...q, depth: 1 });
  await rejects(w, o.path.energy, 0, o.path.energy[0] - 1);
  await rejects(w, w.living.get(3).observation, 'opening', q);
  // A manually placed seed may have no full journey or opening evidence.
  delete o.seedExposure;
  delete o.journey;
  await rejects(w, o, 'opening', q);
  delete o.opening;
  await copy(t, w);
});

test('the previous rules retain light-gated germination with no opening fields', async t => {
  const w = await pollen(t, OPENING_RULES - 1), [grain] = w.dispersal.motes;
  await rejects(w, grain.donor.genes, 'mobilization', 0);
  await rejects(w, w.living.get(0).dispersalGenes, 'mobilization', 0);
  const seed = cross(w);
  assert.equal(seed.solarWork, undefined);
  await rejects(w, seed, 'solarWork', 0);
  bite(w, seed);
  const saved = await copy(t, w), child = open(w);
  open(saved);
  assert.equal(await digest(w), await digest(saved));
  assert.equal(child.observation.opening, undefined);
  assert.equal(child.creatureEnergy, child.observation.seedBite.remaining);
  await copy(t, w);
  await rejects(w, child.observation, 'opening', {});
});

test('finder and film preserve the opening after the habitat changes, without leaving stale details', async t => {
  const dir = await mkdtemp(join(tmpdir(),'ng-sprout-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const file = join(dir,'sprout.ngv'), film = await openReviewWriter(file);
  const w = await pollen(t);
  bite(w,cross(w));
  let child;
  try {
    await film.capture(w);
    child = open(w);
    w.state.lightField.fill(1);
    w.step();
    await film.capture(w);
    await film.finish();
  } finally { await film.abort(); }
  const q = child.observation.opening, id = child.id;
  const view = unpackDisplay(packView(w,id).packet);
  const assertReadout = v => {
    assert.equal(observeLife(v,'dimSprout').count,1);
    assert.equal(observeLife(v,'deepSprout').count,Number(q.depth >= .82));
    assert.equal(observeLife(v,'reserveSprout').count,1);
    assert.match(livingSprouts(v),/Alive from seed · 1/);
    assert.match(openingPanel(v.living.get(id).observation.opening,13),/Tick 13/);
    assert.deepEqual(v.living.get(id).observation.opening,q);
  };
  assertReadout(w);
  assertReadout(view);
  assert.notEqual(view.living.get(id).observation.opening,q);
  unpackDisplay(packView(w,null).packet,view);
  assert.equal(view.living.get(id).observation.opening,undefined);
  assert.equal(observeLife(view,'dimSprout').count,1);
  applyViewDetail(view,inspectView(w,id));
  assertReadout(view);
  const movie = await openReview(new Blob([await readFile(file)]));
  const frame = await movie.frame(1);
  applyViewDetail(frame.view,await frame.detail(id));
  assertReadout(frame.view);
  const before = await movie.frame(0);
  assert.equal(await before.detail(id),null);
  assert.equal(livingSprouts(before.view),'');
  assert.equal(observeLife(before.view,'dimSprout').count,0);
});
