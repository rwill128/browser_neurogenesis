import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a + ' vs ' + b);
const settings = {
  WORLD_WIDTH:240, WORLD_HEIGHT:240, GRID_COLS:10, GRID_ROWS:10, GRID_CELL_SIZE:24,
  ENERGY_PER_PARTICLE:62, PREDATOR_RADIUS_GENE_MAX:10,
  ENERGY_SAPPED_PER_PREDATION_BASE:2, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0,
};
function cell(x, y, nodeType = N.EYE) {
  return { pos:{ x,y }, prevPos:{ x,y }, nodeType, radius:2, mass:1, invMass:1,
    predatorRadiusGene:5, senescenceScale:1, linkCount:1 };
}
function animal(id, p1, p2) {
  return { id, massPoints:[p1,p2], springs:[{ p1,p2,restLength:5 }], creatureEnergy:40,
    currentMaxEnergy:100, provisions:emptyProvisions(), energyGainedFromPredation:0,
    energyGainedFromEating:0, surfaceGenes:{ hardness:.5, packing:1 }, observation:{},
    dispersalGenes:{ coat:.5, digestion:.5, breadth:0 }, _getDyeEcologyStateAtBodyCenter() {},
    _resolveDyeEffectScale:()=>1, _sanitizePredatorRadiusGene:n=>n };
}

test('loose meals deposit only the liquid share at the mouth that ate', async () => {
  for (const rules of [150,151]) {
    const w = await createBasin({ seed:7319, rules, gpu:false });
    try {
      const body = w.population.find(b => b.massPoints.length >= 2);
      const [p,q] = body.massPoints;
      body.massPoints = [p,q];
      body.springs = [];
      body.surfaceGenes.packing = 1;
      body.currentMaxEnergy = 20;
      for (const point of [p,q]) {
        point.nodeType = N.EATER;
        point.radius = 2;
        point.shell = 0;
        Object.assign(point.pos, { x:point === p ? 20 : 40, y:20 });
      }
      for (const stock of [{ planktonEnergy:62 }, { detritusEnergy:4 }]) {
        body.creatureEnergy = 12;
        p.localReserve = 4;
        q.localReserve = 8;
        body.provisions = emptyProvisions();
        const food = { pos:{ x:20, y:20 }, radius:1.5, life:1, isEaten:false, ...stock };
        const grid = Array.from({ length:config.GRID_COLS * config.GRID_ROWS }, () => []);
        const i = Math.floor(20/config.GRID_CELL_SIZE);
        grid[i+i*config.GRID_COLS].push({ type:'particle', particleRef:food });
        body.setSpatialGrid(grid);
        const before = body.energyGainedFromEating;
        body._finalizeUpdateAndCheckStability(DT);
        const amount = stock.detritusEnergy ?? 8;
        close(body.energyGainedFromEating-before, amount);
        close(body.provisions.particles, amount/4);
        close(body.creatureEnergy, 12+.75*amount);
        close(p.localReserve, 4+(rules === 151 ? .75*amount : 0));
        assert.equal(q.localReserve,8);
        assert.equal(food.isEaten,!!stock.detritusEnergy);
      }
    } finally { w.dispose(); }
  }
});

test('either seed feeder retains its own liquid share after a resistant seed and a partial meal', () => {
  for (const type of [N.PREDATOR,N.EATER]) for (const rules of [150,151]) {
    const p = cell(40,40,type), q = cell(45,40), body = animal(7,p,q);
    body.currentMaxEnergy = 44;
    p.localReserve = 18;
    q.localReserve = 22;
    const seeds = [0,.5].map(coat => ({ kind:'seed', x:40, y:40, landed:true, coat, embryo:{ creatureEnergy:12 } }));
    const stats = {}, meals = seedMeals(seeds, stats, { ...settings, EVOLUTION_RULES:rules });
    meals.reset(DT,seeds.length,1);
    seeds.forEach((s,i)=>meals.index(i,s,s.x,s.y));
    meals.touch(body,p,40,40);
    assert.deepEqual(seeds.map(s=>s.embryo.creatureEnergy),[12,8]);
    assert.equal(body.provisions.seeds,1);
    assert.equal(body.creatureEnergy,43);
    assert.equal(stats.seedIntake,4);
    assert.equal(p.localReserve,rules === 151 ? 21 : 18);
    assert.equal(q.localReserve,22);
  }
});

test('striking a fang that just fed cannot steal its incoming meal in the same pass', () => {
  function encounter(reverse, rules) {
    const a = animal(1,cell(100,40,N.PREDATOR),cell(95,40));
    const b = animal(2,cell(105,40),cell(110,40));
    const c = animal(3,cell(100,35,N.PREDATOR),cell(100,30));
    a.massPoints[0].prevPos.x -= .35;
    c.massPoints[0].prevPos.y -= .35;
    const transfers = [];
    new FangPass().finish(reverse ? [c,b,a] : [a,b,c], { ...settings, EVOLUTION_RULES:rules }, {
      surfaceTick:12, observeExchange:(attacker, victim, amount)=>transfers.push([attacker.id,victim.id,amount]),
    });
    assert.deepEqual(transfers,[[1,2,20],[3,1,20]]);
    assert.equal(a.creatureEnergy+c.creatureEnergy+b.creatureEnergy+a.provisions.held+c.provisions.held,120);
    if (rules === 151) {
      assert.deepEqual(a.massPoints.map(p=>p.localReserve),[15,20]);
      assert.deepEqual(b.massPoints.map(p=>p.localReserve),[0,20]);
      assert.deepEqual(c.massPoints.map(p=>p.localReserve),[35,20]);
    } else {
      assert.deepEqual(a.massPoints.map(p=>p.localReserve),[0,20]);
      assert.equal(c.massPoints[0].localReserve,undefined);
    }
  }
  for (const reverse of [false,true]) for (const rules of [150,151]) encounter(reverse,rules);
});

test('two fangs share opening headroom, each collecting only its own net intake', () => {
  const upper = cell(100,40,N.PREDATOR), lower = cell(100,53,N.PREDATOR);
  const a = animal(1,upper,cell(95,40)), support = cell(95,53);
  a.massPoints.push(lower,support);
  a.springs.push({ p1:lower, p2:support }, { p1:a.massPoints[1], p2:support });
  upper.prevPos.x -= .35;
  lower.prevPos.x -= .35;
  const b = animal(2,cell(105,40),cell(110,40));
  const c = animal(3,cell(105,53),cell(110,53));
  // The first fang takes 20. Only 4 of the original 24 spaces remain
  // available to the second, even though packing freed another 5.
  a.currentMaxEnergy = 64;
  new FangPass().finish([a,b,c],{ ...settings, EVOLUTION_RULES:151 },{ surfaceTick:12 });
  assert.equal(a.energyGainedFromPredation,24);
  assert.equal(a.provisions.prey,6);
  assert.equal(a.creatureEnergy,58);
  // 15 liquid enters the upper fang. It can hold 6 more, its support
  // holds the next 6, and the last 3 reach the second support.
  assert.deepEqual(a.massPoints.map(p=>p.localReserve),[16,16,13,13]);
  assert.deepEqual([b.creatureEnergy,c.creatureEnergy],[20,36]);
});
