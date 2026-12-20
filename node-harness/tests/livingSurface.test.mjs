import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import {
  considerSurface, coverageGoal, depositShell, exposed, REPAIR_DELAY, strike, toothAxis,
} from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, x + ' != ' + y);
function point(x, y, radius = 2) {
  return { pos: { x, y }, prevPos: { x, y }, radius, linkCount: 1 };
}

function jaw(s = .5) {
  const fang = point(0, 0), base = point(-5, 0);
  const body = { creatureEnergy: 10, currentMaxEnergy: 100, energyGainedFromPredation: 0,
    springs: [{ p1: base, p2: fang }], massPoints: [base, fang] };
  const prey = { id: 8, creatureEnergy: 50, surfaceGenes: { hardness: .5 } };
  const tooth = toothAxis(body, fang, s);
  return { body, fang, base, tooth, prey };
}

function offer(tooth, bodyRef, p, index = 0) {
  const { x, y } = p.pos;
  considerSurface(tooth, { pointRef: p, bodyRef, originalIndex: index }, x, y, x*x + y*y, p.radius);
}

test('the first surface wins over the nearest center or the first item, including reflected poses', () => {
  for (const sign of [-1, 1]) for (const reversed of [true, false]) {
    const { body, fang, base, prey } = jaw();
    base.pos.x *= sign;
    const tooth = toothAxis(body, fang, .4);
    const front = point(5 * sign, 0, 2.1), soft = point(4 * sign, 0, .7);
    front.shell = .8;
    for (const p of reversed ? [soft, front] : [front, soft]) offer(tooth, prey, p);
    offer(tooth, prey, point(-3 * sign, 0, 2));
    assert.equal(tooth.item.pointRef, front);
    assert.ok(exposed(tooth, body, fang));
    strike(tooth, body, fang, { surfaceTick: 15 }, 2);
    assert.equal(body.creatureEnergy, 10);
    assert.equal(prey.creatureEnergy, 50);
    assert.ok(front.shell < .8 && front.shell > 0);
    assert.equal(soft.shellHit, undefined);
    assert.ok(fang.feedingContact && !fang.fedLastTick);
  }
});

test('a folded arm and a rock occlude a tooth, a missing joint removes its extension', () => {
  const { body, fang, base, prey, tooth } = jaw();
  const q = point(5.2, 0, 1);
  offer(tooth, prey, q);
  assert.ok(exposed(tooth, body, fang));
  assert.equal(exposed(tooth, body, fang, { rocks: [{ x: 3.8, y: 0, radius: 1.2 }] }), false);
  body.massPoints.push(point(3, 0, 1));
  assert.equal(exposed(tooth, body, fang), false);
  body.massPoints.at(-1).detached = true;
  assert.ok(exposed(tooth, body, fang));
  base.detached = true;
  const single = toothAxis(body, fang, .5);
  offer(single, prey, q);
  assert.equal(single.item, null);
  offer(single, prey, point(0, -3, 1));
  assert.ok(single.item);
});

test('legacy wear favors narrow tips on hard coating and broad sliding tips on soft coating', () => {
  function wear(strength, hardness, slide) {
    const { body, fang, tooth, prey } = jaw(strength);
    const target = point(4, 0);
    target.shell = 1;
    prey.surfaceGenes.hardness = hardness;
    fang.prevPos.y -= slide;
    offer(tooth, prey, target);
    strike(tooth, body, fang, { surfaceTick: 50 }, 2);
    return 1 - target.shell;
  }
  assert.ok(wear(.1, .95, 0) > wear(.1, .05, 0));
  assert.ok(wear(.9, .05, 1) > wear(.9, .95, 1));
  assert.ok(wear(.9, .05, 1) > wear(.9, .05, 0));
});

test('a chip persists across attackers, only remaining work pays, and a full fang leaves no wound', () => {
  const a = jaw(), b = jaw(), q = point(4, 0);
  q.shell = .03;
  const grid = { surfaceTick: 4 }, paid = [];
  grid.observeStrike = (attacker, prey, fang, target, energy) => paid.push(energy);
  for (const j of [a, b]) offer(j.tooth, a.prey, q);
  a.body.currentMaxEnergy = 10;
  strike(a.tooth, a.body, a.fang, grid, 2);
  assert.equal(q.shell, .03);
  assert.deepEqual(paid, []);
  a.body.currentMaxEnergy = 100;
  for (const j of [a, b, b]) {
    grid.surfaceTick++;
    strike(j.tooth, j.body, j.fang, grid, 2);
  }
  assert.equal(paid[0], 0);
  assert.ok(paid[1] > 0 && paid[1] < 2);
  assert.equal(paid[2], 2);
  assert.equal(q.shell, 0);
  assert.equal(q.shellHit, 6);
  near(a.body.creatureEnergy + b.body.creatureEnergy + a.prey.creatureEnergy, 70);
});

test('R107 stores only the payment left after shell wear in the shared fang pass', () => {
  const { body, fang, prey } = jaw(), target = point(5, 0);
  Object.assign(fang, { nodeType: N.PREDATOR, predatorRadiusGene: 7 });
  Object.assign(body, { id: 1, surfaceGenes: { packing: 1 }, provisions: emptyProvisions(),
    _sanitizePredatorRadiusGene: n => n, _resolveDyeEffectScale: () => 1 });
  Object.assign(prey, { massPoints: [target], springs: [], currentMaxEnergy: 100 });
  target.shell = .03;
  const pass = new FangPass(), paid = [];
  const grid = { surfaceTick: 1, observeExchange: (a, b, energy) => paid.push(energy) };
  const settings = { ...config, EVOLUTION_RULES: 107, WORLD_WIDTH: 600, WORLD_HEIGHT: 440,
    ENERGY_SAPPED_PER_PREDATION_BASE: 2, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 0 };
  pass.finish([body, prey], settings, grid);
  assert.ok(fang.feedingContact && target.shell > 0 && target.shell < .03);
  assert.deepEqual(paid, []);
  assert.deepEqual(body.provisions, emptyProvisions());

  grid.surfaceTick++;
  pass.finish([body, prey], settings, grid);
  assert.equal(target.shell, 0);
  assert.ok(paid.length === 1 && paid[0] > 0 && paid[0] < 2);
  const stored = paid[0] / 4;
  near(50 - prey.creatureEnergy, paid[0]);
  near(body.creatureEnergy - 10, paid[0] - stored);
  assert.equal(body.energyGainedFromPredation, paid[0]);
  assert.deepEqual(body.provisions, { ...emptyProvisions(), held: stored, prey: stored });
  assert.equal(body.autonomousInvestment, stored);
});

test('deposition follows the mesh, costs reserve, waits after injury and dilutes with bud growth', () => {
  const p = point(0, 0), g = { bias: 1, hardness: .5, coat: .9 };
  assert.ok(coverageGoal(g, 1) > coverageGoal(g, 4));
  const body = { creatureEnergy: 100, energyCostFromBaseNodes: 0, surfaceGenes: g, massPoints: [p] };
  p.shellHit = 12;
  depositShell(body, DT, 12 + REPAIR_DELAY);
  assert.equal(p.shell, undefined);
  depositShell(body, DT, 13 + REPAIR_DELAY);
  assert.ok(p.shell > 0);
  near(body.creatureEnergy + body.energyCostFromBaseNodes, 100);
  near(body.energyCostFromBaseNodes, p.shell * 7);
  const material = p.shell * p.radius ** 2;
  body._updateBlueprintRadiusFromCurrentPhenotype = () => {};
  body.maturation = { pending: [], active: { point: p, elapsed: 0, seconds: 1, radius: 2, grownRadius: 4,
    startMass: 1, grownMass: 4, rods: [] } };
  advanceMaturation(body, .5, { EVOLUTION_RULES: 104 });
  near(p.shell * p.radius ** 2, material);
  advanceMaturation(body, .5, { EVOLUTION_RULES: 104 });
  near(p.shell * p.radius ** 2, material);
  body.creatureEnergy = 0;
  depositShell(body, 2, 500);
  near(p.shell * p.radius ** 2, material);
});

// Use the real contact loop with a small hand-built spatial index. The tooth
// crosses the periodic seam. The first slot is a different, softer organism.
test('the production scan stops at the outer animal across the wrap and registers local touch', async t => {
  const w = await createBasin({ rules: 104, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const [body, shield, rear] = w.population;
  const [fang, base] = body.massPoints;
  const x = config.WORLD_WIDTH - 1;
  Object.assign(fang, point(x, 23), { nodeType: N.PREDATOR, predatorRadiusGene: 7 });
  Object.assign(base, point(x - 5, 23), { nodeType: N.PHOTOSYNTHETIC });
  body.massPoints = [base, fang];
  body.springs = [{ p1: base, p2: fang, restLength: 5 }];
  body.brain.brainNode = null;
  body.creatureEnergy = shield.creatureEnergy = rear.creatureEnergy = 50;
  const grid = Array.from({ length: config.GRID_ROWS * config.GRID_COLS }, () => []);
  grid.surfaceTick = 20;
  body.setSpatialGrid(grid);
  shield.setSpatialGrid(grid);
  w.fluid.reefs.visible = () => [];
  const outer = { ...point(3.5, 23, 1), shell: .6 }, inner = point(4.25, 23, 1);
  for (const [bodyRef, pointRef] of [[rear, inner], [shield, outer]])
    grid[Math.floor(23 / config.GRID_CELL_SIZE) * config.GRID_COLS].push({ type: 'softbody_point', bodyRef, pointRef });
  let n = 0;
  grid.observeStrike = () => n++;
  body._finalizeUpdateAndCheckStability(DT);
  assert.equal(n, 1);
  assert.equal(outer.shellHit, 20);
  assert.equal(rear.creatureEnergy, 50);
  assert.equal(shield.creatureEnergy, 50);
  assert.equal(sampleOrganSenses(shield, outer)[6], 1);
  grid.surfaceTick++;
  assert.equal(sampleOrganSenses(shield, outer)[6], 1);
  grid.surfaceTick++;
  assert.equal(sampleOrganSenses(shield, outer)[6], 0);
  outer.detached = true;
  body._finalizeUpdateAndCheckStability(DT);
  assert.ok(rear.creatureEnergy < 50);
  assert.equal(n, 2);
});
