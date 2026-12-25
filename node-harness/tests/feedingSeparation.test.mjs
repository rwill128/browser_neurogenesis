import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { lastCellMeal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { sampleChemistry } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { feedingProfile, lifetimeSources } from '../../sim-server/public/observatory/feedingWatch.mjs';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

// Prescribe the closing motion only. The regular world pass builds the
// contact grid, resolves loose food, then checks fangs at the shared pose.
async function contact(t, swapped, withSeeds = false, { mouthLoad, fangLoad, baths, seedEnergy = 2, gap = 3.5, angle = 0 } = {}) {
  const w = await createBasin({ seed: 11, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const [body, prey] = w.population;
  w.population.length = 2;
  w.fluid.reefs.visible = () => [];
  const [mouth, fang] = body.massPoints, target = prey.massPoints[0];
  // At left a prey cell reaches the bare mouth. At right it reaches
  // the projecting tooth before a core collision can arrest approach.
  // Give the closing prey enough speed to fully open the wound even
  // at half socket power, isolating the dye's effect on uptake.
  // A loose disk of radius 1.5 touches either organ at its respective end.
  const left = 77, right = 90 + gap;
  for (const [p, x, radius, nodeType] of [
    [mouth, 80, 2, N.EATER], [fang, 90, 2, N.PREDATOR],
    [target, swapped ? left - .25 : right + .5, 1, N.PHOTOSYNTHETIC],
  ]) {
    Object.assign(p, { nodeType, radius, shell: 0, currentExertionLevel: 0, neuronData: null });
    p.pos.x = p.prevPos.x = x;
    p.pos.y = p.prevPos.y = 80;
  }
  // The meal is on the extension of the one horizontal support.
  // Override the random founder's insertion and specialization too.
  Object.assign(fang,{predatorRadiusGene:7,fangAngle:angle,thorn:false});
  body.massPoints = [mouth, fang];
  body.springs = [{ p1: mouth, p2: fang, restLength: 10 }];
  body.numEaterNodes = body.numPredatorNodes = 1;
  // Immerse both tissues together, then present the meal in clean water.
  // This isolates chemical binding from any generic affinity for dyed water.
  if (baths) {
    body.chemistry = { Amber: 0, Cyan: 0, Red: 0, Violet: 0 };
    for (const [r, g, b] of baths) {
      const bath = { densityR: [r], densityG: [g], densityB: [b], scaleX: 1, scaleY: 1, IX: () => 0 };
      for (let i = 0; i < 120; i++) sampleChemistry(body, bath, DT);
    }
  }
  prey.massPoints = [target];
  prey.springs = [];
  for (const b of w.population) {
    b.brain.brainNode = null;
    b.__newbornStabilityApplied = true;
    b.surfaceGenes.packing = 0;
    // Isolate dye at full tissue power. Leave room for both kinds
    // of meal even when the chamber contains very large seeds.
    b.creatureEnergy = b === body ? 200 : 50;
    b.currentMaxEnergy = 500;
    b.updateSelf = dt => {
      if (b === prey) target.pos.x = swapped ? left : right;
      // Prescribe exact loads at contact after this tick's clearance.
      if (b === body && fangLoad !== undefined) fang.dyeLoad = fangLoad;
      if (b === body && mouthLoad !== undefined) mouth.dyeLoad = mouthLoad;
      b._finalizeUpdateAndCheckStability(dt);
    };
  }
  const [grain] = w.state.particles;
  w.state.particles.length = 1;
  grain.radius = 1.5;
  Object.assign(grain.pos, { x: swapped ? right : left, y: 80 });

  const stats = {}, motes = [];
  if (withSeeds) {
    for (const p of [mouth, fang]) motes.push({ kind: 'seed', x: p.pos.x, y: 83, landed: true,
      coat: body.dispersalGenes.digestion, embryo: { creatureEnergy: seedEnergy } });
  }
  const meals = seedMeals(motes, stats, config);
  meals.reset(DT, motes.length, 1);
  motes.forEach((m, i) => meals.index(i, m, m.x, m.y));
  stepWorld(w.state, DT, { config, rng: w.checkpoint.rng, useContactBounds: true,
    creatureExecutionMode: 'legacy_reverse', maintainCreatureFloor: false, maintainParticleFloor: false,
    applySelectedPointPush: false, applyEmitters: false, dispersal: { meals, step: () => [] } });
  return { body, mouth, fang, prey, grain, stats, motes };
}

test('one animal without a motor command takes a loose grain through its mouth and live reserve through its fang in the same tick', async t => {
  const { body, mouth, fang, prey, grain } = await contact(t, false);
  assert.ok(grain.isEaten && mouth.intakeLastTick > 0);
  assert.ok(fang.intakeLastTick > 0 && prey.creatureEnergy > 0);
  for (const p of [mouth, fang]) {
    assert.equal(p.currentExertionLevel, 0);
    assert.ok(p.fedLastTick && p.feedingContact);
  }
  assert.equal(mouth.intakeLastTick, body.energyGainedFromEating);
  assert.equal(fang.intakeLastTick, body.energyGainedFromPredation);
  assert.deepEqual(lastCellMeal(mouth), {tick:1, plankton:mouth.intakeLastTick, prey:0, remains:0, seeds:0});
  assert.deepEqual(lastCellMeal(fang), {tick:1, plankton:0, prey:fang.intakeLastTick, remains:0, seeds:0});
  assert.equal(prey.creatureEnergy, 50 - fang.intakeLastTick);
  // The extended socket now pushes against resistance even with no
  // change of extension. This fixture has no other actuation costs.
  assert.ok(body.energyCostFromPredatorNodes > 0);
  assert.equal(body.creatureEnergy, 200 + mouth.intakeLastTick - body.energyCostFromPredatorNodes + fang.intakeLastTick);
});

test('amber leaves loose food and the mouth’s seed untouched while the fang still takes both kinds of meal', async t => {
  const { mouth, fang, prey, grain, stats, motes } = await contact(t, false, true, { baths: [[100, 100, 0]] });
  assert.equal(grain.isEaten, false);
  assert.ok(grain.life > 0 && grain.foodFraction === undefined);
  assert.equal(mouth.feedingContact, false);
  assert.equal(mouth.fedLastTick, false);
  assert.equal(mouth.intakeLastTick, 0);
  assert.equal(lastCellMeal(mouth), undefined);
  assert.equal(motes.length, 1);
  assert.equal(motes[0].x, mouth.pos.x);
  assert.equal(motes[0].embryo.creatureEnergy, 2);
  assert.equal(motes[0].bitten, undefined);
  assert.equal(stats.seedContacts, 1);
  assert.equal(lastCellMeal(fang).seeds, 2);
  assert.ok(lastCellMeal(fang).prey > 0 && prey.creatureEnergy < 50);
});

test('cyan disables the fang for prey and seeds while the mouth still filters and the tooth core still collides', async t => {
  const { mouth, fang, prey, grain, stats, motes } = await contact(t, false, true, { baths: [[0, 100, 100]] });
  assert.ok(grain.isEaten && lastCellMeal(mouth).plankton > 0);
  assert.equal(lastCellMeal(mouth).seeds, 2);
  assert.equal(fang.feedingContact, false);
  assert.equal(fang.fedLastTick, false);
  assert.equal(fang.intakeLastTick, 0);
  assert.equal(lastCellMeal(fang), undefined);
  assert.equal(prey.creatureEnergy, 50);
  assert.equal(motes[0].x, fang.pos.x);
  assert.equal(motes[0].bitten, undefined);
  assert.equal(stats.seedContacts, 1);
  assert.equal(stats.fangSeedIntake, 0);
  const overlap = await contact(t, false, false, { fangLoad: 1, gap: 2.9 });
  assert.ok(overlap.fang.impactLoad > 0);
  assert.equal(overlap.prey.creatureEnergy, 50);
  assert.equal(overlap.fang.feedingContact, false);
});

test('after cyan exposure, a blue rinse restores prey intake faster than clear water', async t => {
  const cyan = [0, 100, 100];
  const clear = await contact(t, false, false, { baths: [cyan, [0, 0, 0]] });
  const blue = await contact(t, false, false, { baths: [cyan, [0, 0, 100]] });
  assert.ok(clear.fang.intakeLastTick > 0 && clear.fang.intakeLastTick < blue.fang.intakeLastTick);
  assert.equal(blue.mouth.intakeLastTick, clear.mouth.intakeLastTick);
});

test('partial inhibition scales prey, seed and grain processing locally and conserves the remaining material', async t => {
  const seedEnergy = 1000;
  const full = await contact(t, false, true, { seedEnergy });
  const half = await contact(t, false, true, { seedEnergy, mouthLoad: .4, fangLoad: .4 });
  for (const [organ, food] of [['mouth', 'plankton'], ['mouth', 'seeds'], ['fang', 'prey'], ['fang', 'seeds']]) {
    const control = lastCellMeal(full[organ])[food];
    assert.ok(control > 0);
    assert.equal(lastCellMeal(half[organ])[food], control / 2);
  }
  assert.equal(half.grain.foodFraction, .5);
  assert.equal(half.grain.isEaten, false);
  assert.equal(half.motes[0].embryo.creatureEnergy, seedEnergy - lastCellMeal(half.mouth).seeds);
  assert.equal(half.motes[1].embryo.creatureEnergy, seedEnergy - lastCellMeal(half.fang).seeds);
  assert.equal(half.prey.creatureEnergy, 50 - lastCellMeal(half.fang).prey);
});

test('partial filtering can finish a scrap without an endless tail or minting energy', () => {
  const p = { detritusEnergy: 7, radius: 1, life: 1 };
  assert.equal(takeFood(p, 62, 0, 100, 0), 0);
  assert.deepEqual(p, { detritusEnergy: 7, radius: 1, life: 1 });
  assert.equal(takeFood(p, 62, 0, 100, .5), 3.5);
  assert.equal(p.detritusEnergy, 3.5);
  assert.equal(p.foodFraction, .5);
  assert.equal(takeFood(p, 62, 0, 100, .5), 3.5);
  assert.equal(p.isEaten, true);
  assert.equal(takeFood(p, 62, 0, 100, .5), 0);
});

test('swap the two sources and neither organ can take the other’s meal', async t => {
  const { body, mouth, fang, prey, grain } = await contact(t, true);
  assert.ok(grain.life > 0 && !grain.isEaten && grain.foodFraction === undefined);
  assert.equal(body.creatureEnergy, 200);
  assert.equal(prey.creatureEnergy, 50);
  assert.equal(body.energyGainedFromEating, 0);
  assert.equal(body.energyGainedFromPredation, 0);
  for (const p of [mouth, fang]) {
    assert.equal(p.intakeLastTick, 0);
    assert.equal(lastCellMeal(p), undefined);
    assert.equal(p.fedLastTick, false);
    assert.equal(p.feedingContact, false);
  }
});

test('both organs can still digest compatible seeds, counted as eating even at the fang', async t => {
  const { body, mouth, fang, prey, grain, stats } = await contact(t, true, true);
  assert.equal(stats.eatenSeeds, 2);
  assert.equal(mouth.intakeLastTick, 2);
  assert.equal(fang.intakeLastTick, 2);
  assert.equal(body.observation.fangSeedIntake, 2);
  assert.equal(body.observation.seedIntake, 4);
  assert.equal(body.energyGainedFromEating, 4);
  assert.equal(body.energyGainedFromPredation, 0);
  assert.equal(body.creatureEnergy, 204);
  assert.equal(prey.creatureEnergy, 50);
  assert.ok(!grain.isEaten);
  assert.equal(lastCellMeal(fang).seeds, 2);
  assert.equal(lastCellMeal(fang).prey, 0);
  const sources = lifetimeSources(body, {intake:body.observation.seedIntake}, 138);
  assert.deepEqual(sources.slice(1).map(([name, value]) => [name,value]),
    [['Loose food',0], ['Seeds',4], ['Live prey',0]]);
  assert.equal(lifetimeSources(body, null, 138)[1][0], 'Food including seeds');
});

test('a grain, live prey and two seeds can pay different parts of the same animal in one tick', async t => {
  const {body, mouth, fang} = await contact(t, false, true);
  assert.equal(lastCellMeal(mouth).seeds, 2);
  assert.equal(lastCellMeal(fang).seeds, 2);
  assert.equal(lastCellMeal(mouth).plankton + 2, mouth.intakeLastTick);
  assert.equal(lastCellMeal(fang).prey + 2, fang.intakeLastTick);
  const w = {rules:138, tick:1};
  const ages = body.massPoints.map(p=>p.ageTicks);
  const view = feedingProfile(w, body, ages, null);
  assert.match(view.map, /Mouth<[^]*?Loose food[^]*?Fang<[^]*?Live prey/);
  assert.match(view.detail, /Plankton \+[^<]*Seeds \+2 energy/);
  assert.match(view.detail, /Prey \+[^<]*Seeds \+2 energy/);
  const key = Array.from(view.map.matchAll(/data-feed="([^"]+)"/g))[1][1];
  const next = feedingProfile({...w,tick:5},body,ages,key);
  assert.equal(next.number,2);
  assert.match(next.map,/Cell 2 · Tick 1 · Prey/);
});

test('a sideways fang misses axial prey while the same mouth still receives its grain', async t => {
  const { body, mouth, fang, prey } = await contact(t,false,false,{angle:Math.PI/2});
  assert.equal(prey.creatureEnergy,50);
  assert.equal(body.energyGainedFromPredation,0);
  assert.ok(mouth.intakeLastTick > 0 && !fang.fedLastTick);
});
