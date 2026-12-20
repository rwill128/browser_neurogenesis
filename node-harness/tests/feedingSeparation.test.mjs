import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { lastCellMeal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { feedingProfile, lifetimeSources } from '../../sim-server/public/observatory/feedingWatch.mjs';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

// Prescribe the closing motion only. The regular world pass builds the
// contact grid, resolves loose food, then checks fangs at the shared pose.
async function contact(t, swapped, withSeeds = false) {
  const w = await createBasin({ seed: 11, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const [body, prey] = w.population;
  w.population.length = 2;
  w.fluid.reefs.visible = () => [];
  const [mouth, fang] = body.massPoints, target = prey.massPoints[0];
  // At left a prey cell reaches the bare mouth. At right it reaches
  // the projecting tooth before a core collision can arrest approach.
  // A loose disk of radius 1.5 touches either organ at its respective end.
  const left = 77, right = 93.5;
  for (const [p, x, radius, nodeType] of [
    [mouth, 80, 2, N.EATER], [fang, 90, 2, N.PREDATOR],
    [target, swapped ? left - .25 : right + .25, 1, N.PHOTOSYNTHETIC],
  ]) {
    Object.assign(p, { nodeType, radius, shell: 0, currentExertionLevel: 0, neuronData: null });
    p.pos.x = p.prevPos.x = x;
    p.pos.y = p.prevPos.y = 80;
  }
  fang.predatorRadiusGene = 7;
  body.massPoints = [mouth, fang];
  body.springs = [{ p1: mouth, p2: fang, restLength: 10 }];
  body.numEaterNodes = body.numPredatorNodes = 1;
  prey.massPoints = [target];
  prey.springs = [];
  for (const b of w.population) {
    b.brain.brainNode = null;
    b.__newbornStabilityApplied = true;
    b.surfaceGenes.packing = 0;
    b.creatureEnergy = 50;
    b.currentMaxEnergy = 500;
    b.updateSelf = dt => {
      if (b === prey) target.pos.x = swapped ? left : right;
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
      coat: body.dispersalGenes.digestion, embryo: { creatureEnergy: 2 } });
  }
  const meals = seedMeals(motes, stats, config);
  meals.reset(DT, motes.length, 1);
  motes.forEach((m, i) => meals.index(i, m, m.x, m.y));
  stepWorld(w.state, DT, { config, rng: w.checkpoint.rng, useContactBounds: true,
    creatureExecutionMode: 'legacy_reverse', maintainCreatureFloor: false, maintainParticleFloor: false,
    applySelectedPointPush: false, applyEmitters: false, dispersal: { meals, step: () => [] } });
  return { body, mouth, fang, prey, grain, stats };
}

test('one passive animal takes a loose grain through its mouth and live reserve through its fang in the same tick', async t => {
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
  assert.equal(body.creatureEnergy, 50 + mouth.intakeLastTick + fang.intakeLastTick);
});

test('swap the two sources and neither organ can take the other’s meal', async t => {
  const { body, mouth, fang, prey, grain } = await contact(t, true);
  assert.ok(grain.life > 0 && !grain.isEaten && grain.foodFraction === undefined);
  assert.equal(body.creatureEnergy, 50);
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
  assert.equal(body.creatureEnergy, 54);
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
