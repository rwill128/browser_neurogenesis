import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';

// Move only the fixture. Both creatures keep their real contact and impact
// code, including the old mixed-time grid in the comparison world.
async function translate(rules, gap, dx, first, seam, bounded) {
  const w = await createBasin({ rules, scale: 1, seed: 17, gpu: false });
  try {
    const [a,b] = w.population;
    w.population.length = 2;
    w.state.particles.length = 0;
    w.fluid.reefs.visible = () => [];
    const x = seam ? w.width - 1 : 60;
    const [p, q] = a.massPoints, target = b.massPoints[0];
    for (const [cell, px, radius, nodeType] of [
      [p, x, 2, N.PREDATOR], [q, x - 5, 2, N.PHOTOSYNTHETIC],
      [target, seam ? gap - 1 : x + gap, 1.5, N.PHOTOSYNTHETIC],
    ]) {
      Object.assign(cell, { nodeType, radius, shell: 0, predatorRadiusGene: 7 });
      cell.pos.x = cell.prevPos.x = px;
      cell.pos.y = cell.prevPos.y = 60;
    }
    a.massPoints = [p, q];
    b.massPoints = [target];
    a.springs = [{ p1: p, p2: q, restLength: 5 }];
    b.springs = [];
    const turns = [], payments = [];
    for (const body of w.population) {
      body.__newbornStabilityApplied = true;
      body.creatureEnergy = 50;
      body.currentMaxEnergy = 100;
      body.updateSelf = dt => {
        turns.push(body);
        for (const point of body.massPoints) point.pos.x += dx;
        body._finalizeUpdateAndCheckStability(dt);
      };
    }
    w.state.spatialGrid.observeExchange = (attacker, victim, paid, fang, tissue, d2) => {
      assert.equal(attacker, a);
      assert.equal(victim, b);
      assert.equal(tissue, target);
      assert.equal(fang, p);
      payments.push({ paid, separation: Math.sqrt(d2) });
    };
    if (first) w.population.reverse();
    stepWorld(w.state, DT, { config, rng: w.checkpoint.rng, useContactBounds: bounded,
      creatureExecutionMode: 'legacy_reverse', maintainCreatureFloor: false, maintainParticleFloor: false,
      applySelectedPointPush: false, applyEmitters: false, captureStepTiming: false, allowReproduction: false });
    assert.equal(turns[0] === a, first);
    assert.equal(a.creatureEnergy + b.creatureEnergy, 100);
    assert.equal(!!p.fedLastTick, payments.length === 1);
    return payments;
  } finally { w.dispose(); }
}

test('moving together cannot create a bite, hide one, or change its value as the turns reverse', async () => {
  for (const [gap, dx, expected] of [[5.85,-.2,1], [5.95,.2,0]]) {
    assert.equal((await translate(104, gap, dx, true, false, true)).length, 1 - expected);
    assert.equal((await translate(104, gap, dx, false, false, true)).length, expected);
    let amount;
    for (const first of [true, false]) for (const seam of [true, false]) {
      const rows = await translate(105, gap, dx, first, seam, first === seam);
      assert.equal(rows.length, expected);
      if (!expected) continue;
      assert.ok(Math.abs(rows[0].separation - gap) < 1e-10);
      amount ??= rows[0].paid;
      assert.ok(amount > 0);
      assert.equal(rows[0].paid, amount);
    }
  }
});

const settings = {
  WORLD_WIDTH: 600, WORLD_HEIGHT: 440, GRID_CELL_SIZE: 24, PREDATOR_RADIUS_GENE_MAX: 10,
  ENERGY_SAPPED_PER_PREDATION_BASE: 2, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 0,
};
const point = (x, y, radius = 2, nodeType = N.EYE) => ({
  pos: { x, y }, prevPos: { x, y }, radius, nodeType, predatorRadiusGene: 5,
});
function animal(id, ...massPoints) {
  return { id, massPoints, springs: [], surfaceGenes: { hardness: .5 },
    currentMaxEnergy: 100, creatureEnergy: 40, energyGainedFromPredation: 0,
    _sanitizePredatorRadiusGene: n => n, _resolveDyeEffectScale: () => 1 };
}
function jaw(id, x, dir = 1) {
  const p = point(x, 40, 2, N.PREDATOR), s = point(x - 5 * dir, 40);
  const b = animal(id, p, s);
  b.springs.push({ p1: p, p2: s });
  return b;
}

test('a third body can screen a fang with only a strut across a seam and expose it when the link is lost', () => {
  const pass = new FangPass();
  const attacker = jaw(1, 599), target = animal(2, point(4, 40, 1.5));
  const p1 = point(1.75, 35, 1), p2 = point(1.75, 45, 1), screen = animal(3, p1, p2);
  screen.springs.push({ p1, p2 });
  for (const group of [[screen, attacker, target], [target, screen, attacker]]) {
    pass.finish(group, settings, {});
    assert.equal(attacker.energyGainedFromPredation, 0);
    assert.ok(!attacker.massPoints[0].feedingContact);
  }
  screen.springs.length = 0;
  pass.finish([attacker, target, screen], settings, {});
  assert.equal(attacker.energyGainedFromPredation, 2);
  assert.equal(target.creatureEnergy, 38);
  pass.finish([attacker], settings, {});
  assert.equal(attacker.energyGainedFromPredation, 2);
});

test('one shared pose cannot spend the same initial headroom or prey stock twice', () => {
  for (const reverse of [true, false]) {
    const a = jaw(1, 100), b = jaw(2, 105, -1);
    a.creatureEnergy = 100;
    b.creatureEnergy = 99.5;
    new FangPass().finish(reverse ? [a,b] : [b,a], settings, {});
    assert.equal(a.creatureEnergy, 99.5);
    assert.equal(b.creatureEnergy, 100);
    assert.equal(a.energyGainedFromPredation, 0);
    assert.equal(b.energyGainedFromPredation, .5);
    assert.ok(a.massPoints[0].feedingContact && b.massPoints[0].feedingContact);
    const c = jaw(4, 200), d = jaw(5, 210, -1);
    const meal = animal(8, point(205, 40, 1.5));
    meal.creatureEnergy = 2.75;
    new FangPass().finish(reverse ? [c,d,meal] : [meal,d,c], settings, {});
    assert.equal(meal.creatureEnergy, 0);
    assert.equal(c.energyGainedFromPredation, 2);
    assert.equal(d.energyGainedFromPredation, .75);
  }
});

test('one tooth reaches just the front surface and samples armor after both animals have moved', () => {
  const a = jaw(1, 10), b = animal(2, point(15, 40, 1.5)), c = animal(3, point(15.1, 40, 1.5));
  const p = b.massPoints[0];
  p.shell = .8;
  const hits = [];
  new FangPass().finish([a,c,b], settings, { surfaceTick: 12, observeStrike: (a,b,fang,tissue,paid) =>
    hits.push([a.id,b.id,paid]) });
  assert.deepEqual(hits, [[1,2,0]]);
  assert.ok(p.shell < .8);
  assert.equal(p.shellHit, 12);
  assert.equal(c.creatureEnergy, 40);
});

test('new and historical contact rules both preserve a world exactly through save and continuation', async () => {
  for (const rules of [104, 105]) {
    const w = await createBasin({ rules, scale: 1, seed: 1321, gpu: false });
    let save, expected;
    try {
      for (let i = 0; i < 54; i++) w.step();
      save = await new Response(saveStream(w)).blob();
      for (let i = 0; i < 36; i++) w.step();
      expected = await digest(w);
    } finally { w.dispose(); }
    const restored = await loadStream(save.stream(), undefined, { gpu: false });
    try {
      assert.equal(restored.rules, rules);
      for (let i = 0; i < 36; i++) restored.step();
      assert.equal(await digest(restored), expected);
    } finally { restored.dispose(); }
  }
});
