import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N, MovementType as M } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { acclimate, conductance, inspectMembrane, transport } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a + ' differs from ' + b);
const reference = { optimum: .125, breadth: 0, plasticity: 0, affinity: 0 };

async function bath(t) {
  const w = await createBasin({ seed: 1321, rules: 106, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0], f = w.fluid;
  w.state.lightField.fill(.5);
  // Keep an intact metabolism and the actual cell locations. Do not move,
  // develop or allow a different encounter between pressure readings.
  function base(z, n, g = reference) {
    Object.assign(b.surfaceGenes, g);
    b.tunedDepth = g.optimum;
    w.state.nutrientField.fill(n);
    f.depthField.fill(z);
    const start = b.energyCostFromBaseNodes;
    b._updateEnergyBudget(DT, f, b.nutrientField, b.lightField);
    return (b.energyCostFromBaseNodes - start) / (config.BASE_NODE_EXISTENCE_COST * b.massPoints.length * DT);
  }
  return { w, b, f, base };
}

test('at fixed nutrients, depth reverses the upkeep ranking. Breadth and plasticity have a cost at home', async t => {
  const { base } = await bath(t);
  const deep = { ...reference, optimum: .875 };
  const home = base(.125, 1), away = base(.875, 1);
  near(home, 1);
  assert.ok(away > home);
  near(base(.875, 1, deep), home);
  near(base(.125, 1, deep), away);
  const broad = { ...reference, breadth: 1 };
  near(base(.125, 1, broad), 1.16);
  assert.ok(base(.875, 1, broad) < away);
  near(base(.125, 1, { ...reference, plasticity: 1 }), 1.12);
});

test('affinity helps in poor water and hurts in rich water with no change in pressure or birth gate', async t => {
  const { b, base, w } = await bath(t);
  const high = { ...reference, affinity: 1 };
  assert.ok(base(.125, .25, high) < base(.125, .25));
  assert.ok(base(.125, 1.5, high) > base(.125, 1.5));
  near(transport(high, .125, .125, .79), .79);
  near(transport(high, .125, .125, 0), 0);
  base(.125, .25, high);
  assert.equal(b._reproductionResourceScale(b.getAveragePosition()), 0);
  assert.ok(w.state.nutrientField.every(n => n === .25));
});

test('a partly submerged body pays for both pressures across the seam. Acclimation is gradual and reversible', async t => {
  const { b, f, w } = await bath(t);
  const g = Object.assign(b.surfaceGenes, reference, { plasticity: 1 });
  b.tunedDepth = .125;
  const split = b.massPoints.length >> 1;
  assert.ok(split > 0);
  for (const [i,p] of b.massPoints.entries()) Object.assign(p.pos, {x: i < split ? -.01 : .01, y: 1});
  w.state.nutrientField.fill(1);
  f.depthField.fill(.125);
  f.depthField[f.IX(f.size - 1, 0)] = .875;
  const n = b.massPoints.length, mean = .125 + .75 * split / n;
  const flow = conductance(g,.125,.875);
  const measured = inspectMembrane(b, 106, f);
  near(measured.depth, mean);
  near(measured.conductance, (n-split + split*flow) / n);
  const start = b.energyCostFromBaseNodes;
  b._updateEnergyBudget(DT, f, b.nutrientField, b.lightField);
  near(b.energyCostFromBaseNodes - start, DT * config.BASE_NODE_EXISTENCE_COST * 1.12 * (n-split + split/flow));
  near(b.tunedDepth, .125 + .65*(mean-.125)/361);
  let tuned = .125;
  for (let i = 0; i < 720; i++) tuned = acclimate(g,tuned,.875,DT);
  assert.ok(tuned > .5 && tuned < .6125);
  assert.ok(conductance(g,tuned,.875) > flow && conductance(g,tuned,.125) < 1);
  for (let i = 0; i < 720; i++) tuned = acclimate(g,tuned,.125,DT);
  assert.ok(tuned < .2 && tuned > .125);
  near(g.optimum, .125);
});

test('a mouth uses its own pressure and the grain’s nutrients, retaining capacity and detritus limits', async t => {
  const { w, b, f } = await bath(t);
  const p = b.massPoints[0];
  b.massPoints = [p];
  b.springs = [];
  b.brain.brainNode = null;
  Object.assign(p, { nodeType: N.EATER, movementType: M.FLOATING, radius: 2, shell: 0, neuronData: null });
  Object.assign(p.pos, { x: 2*f.scaleX-.1, y: 5 });
  const mouth = f.IX(1,1), grain = f.IX(2,1);
  w.state.nutrientField.fill(1);
  w.state.nutrientField[grain] = .25;
  f.depthField.fill(.125);
  f.depthField[grain] = .875;
  Object.assign(b.surfaceGenes, reference);
  b.tunedDepth = .125;
  const grid = Array.from({ length: config.GRID_ROWS * config.GRID_COLS }, () => []);
  b.setSpatialGrid(grid);
  function meal(z, affinity, ceiling, room = 100) {
    f.depthField[mouth] = z;
    b.surfaceGenes.affinity = affinity;
    b.creatureEnergy = b.currentMaxEnergy - room;
    const particleRef = { pos: {x: 2*f.scaleX+.1, y: 5}, life: 1, radius: 1, detritusEnergy: ceiling };
    grid[0] = [{type: 'particle', particleRef}];
    const before = b.energyGainedFromEating;
    b._finalizeUpdateAndCheckStability(DT);
    return { taken: b.energyGainedFromEating-before, particleRef };
  }
  const full = meal(.125, 0).taken;
  near(full, .25 * config.ENERGY_PER_PARTICLE);
  near(meal(.875, 0).taken, full * conductance(reference,.125,.875));
  near(meal(.125, 1).taken, full * 1.12/.58);
  near(meal(.125, 1, 2).taken, 2);
  const part = meal(.125, 1, 2, 1);
  near(part.taken, 1);
  near(part.particleRef.detritusEnergy, 1);
  near(part.particleRef.foodFraction, .5);
});
