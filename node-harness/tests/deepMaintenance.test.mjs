import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { conductance, inspectMembrane, maintenancePrice, membraneUpkeep, transport } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { motorCapacity } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { DEEP_WATER, DEEP_PASSAGE_RULES, OFFSHORE_RULES } from '../../sim-server/public/full-sim/js/engine/deepPassage.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' vs ' + b);

test('only living tissue in nutrient-poor deep water gets relief, with the full pressure penalty', () => {
  const g = { breadth: 0, affinity: 0 };
  const price = (z, n, tuned = z) => maintenancePrice(g, tuned, z, n, DEEP_PASSAGE_RULES);
  assert.equal(price(.47, .1), 10);
  close(price((.47 + Math.fround(DEEP_WATER)) / 2, .1), (10 + 1.45) / 2);
  assert.equal(price(DEEP_WATER, .1), 1.45);
  assert.equal(price(1, .1), 1.45);
  assert.ok(price(1, .1, 0) > price(1, .1));
  close(price(1, .1, 0), 1.45 / conductance(g, 0, 1));
  for (const affinity of [0, .75, 1]) {
    g.affinity = affinity;
    for (const z of [0, .47, .6, .82, 1]) for (const n of [.1, .79, 1, 3]) {
      const supply = n + affinity * (1.12 * n / (.33 + n) - n);
      const flux = supply * conductance(g, .25, z);
      assert.equal(transport(g, .25, z, n), flux);
      assert.equal(maintenancePrice(g, .25, z, n, 193), 1 / flux);
      if (z <= .47 || supply >= 1) assert.equal(price(z, n, .25), 1 / flux);
      if (z >= .82 && supply < 1) close(price(z, n), 1 + .5 * (1 - supply));
    }
  }
});

for (const rules of [193, DEEP_PASSAGE_RULES, OFFSHORE_RULES]) test('a fully driven jet pays for work and recycles only basal material under rules ' + rules, async t => {
  const w = await createBasin({ rules, scale: 1, seed: 4093, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.population.find(body => body.massPoints.some(p => p.nodeType === NodeType.JET));
  const jet = b.massPoints.find(p => p.nodeType === NodeType.JET);
  const f = w.fluid, config = f.config;
  f.depthField.fill(1);
  b.lightField.fill(0);
  b.nutrientField.fill(0);
  const g = Object.assign(b.surfaceGenes, { optimum: .5, breadth: 0, affinity: 1, plasticity: 0, recycling: 1 });
  b.tunedDepth = g.optimum;
  const stock = .4;
  for (const p of b.massPoints) {
    p.reclaim = stock;
    p.currentExertionLevel = p === jet ? 1 : 0;
    p.__actuationEvaluatedThisTick = p === jet ? 1 : 0;
  }
  const quote = inspectMembrane(b, rules, f).basal;
  const count = b.massPoints.length;
  const raw = n => {
    const supply = 1.12 * n / (.33 + n);
    return rules === 193 ? 1 / supply : 1 + .5 * (1 - supply);
  };
  const fit = conductance(g, b.tunedDepth, 1);
  const expected = (n, pressureFit) => {
    if (rules < OFFSHORE_RULES) return raw(n) / pressureFit;
    const supply = 1.12 * n / (.33 + n);
    return 1 + .25 * (1 - supply) + .75 * (1 - pressureFit);
  };
  const price = expected(config.MIN_NUTRIENT_VALUE, fit);
  const rate = count * config.BASE_NODE_EXISTENCE_COST * (1 + membraneUpkeep(g));
  const reused = cost => stock * cost / (1 + stock * cost);
  const basal = cost => rate * ((1 - reused(cost)) * cost + reused(cost) + .18);
  close(quote.recycling.reused, count * reused(price));
  close(quote.recycling.without, rate * price);
  close(quote.current, basal(price));
  close(quote.matched, basal(expected(config.MIN_NUTRIENT_VALUE, 1)));
  close(quote.reference, basal(expected(1, fit)));
  const start = b.creatureEnergy;
  const before = b.energyCostFromJetNodes;
  // The aggregate base counter also includes maintenance of links and dye resistance.
  let billed = 0;
  b.spatialGrid.observeRecycling = (body, point, trait, old, next, dt, reuse, cost, charge) => {
    close(cost, price);
    close(reuse, reused(price));
    billed += charge * dt;
  };
  b._updateEnergyBudget(DT, f, b.nutrientField, b.lightField);
  close(motorCapacity(b, jet), 1);
  close(billed, DT * quote.current);
  const activation = config.ACTUATION_UPKEEP_COST_FRACTION + config.ACTUATION_ACTIVATION_COST_MULTIPLIER;
  close(b.energyCostFromJetNodes - before, DT * price * config.JET_NODE_ENERGY_COST * activation);
  assert.ok(b.creatureEnergy < start);
});

test('a depleted shelf no longer multiplies every pressure cost during passage',()=>{
  const g={breadth:0,affinity:0};
  const cost=(depth,n,fitDepth=.1,rules=OFFSHORE_RULES)=>maintenancePrice(g,fitDepth,depth,n,rules);
  for(const n of [.1,.5,1,1.8]){
    for(const z of [0,.1,.15])assert.equal(cost(z,n),cost(z,n,.1,198));
    for(const z of [.15,.47,.6,.82])assert.ok(Math.abs(cost(z-1e-9,n)-cost(z+1e-9,n))<1e-6);
    for(const z of [.2,.35,.48,.6,.8,1]){
      assert.ok(cost(z,n)<cost(z,n,.1,198));
      assert.ok(cost(z,n)>cost(z,n,z));
      assert.ok(cost(z,n)>cost(z,n+.01));
    }
  }
  assert.ok(cost(.57,.1)<2 && cost(.57,.1,.1,198)>8);
  close(cost(1,.1,1),1.225);
  close(cost(1,.1)-cost(1,1),.225);
  close(cost(1,1,1),1);
  close(cost(1,2,1),.5);
  g.affinity=1;
  assert.ok(cost(1,.1,1)<1.225);
  assert.ok(cost(1,2,1)>.5);
  assert.equal(transport(g,1,1,.1),1.12*.1/(.33+.1));
});
