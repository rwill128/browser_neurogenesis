import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { EyeTargetType, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-10, value + ' vs ' + expected);

async function scene(t, rules) {
  const w = await createBasin({ seed: 1321, rules, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0], f = w.fluid;
  assert.equal(config.EVOLUTION_RULES, rules);
  assert.equal(config.EYE_NODE_ENERGY_COST, .35);
  assert.equal(config.BASE_NODE_EXISTENCE_COST, 1.05);
  assert.equal(config.globalNutrientMultiplier, 1);
  assert.equal(DT, 1 / 60);

  // Two eye cells at opposite ends of a quiet three-cell body. The
  // left eye is at its pressure optimum, the right in poorer, deeper water.
  const cell = (x, nodeType) => ({
    pos: { x, y: 220 }, radius: 2, nodeType, eyeTargetType: EyeTargetType.PARTICLE, senescenceScale: 1,
  });
  const left = cell(292, N.EYE), right = cell(308, N.EYE), core = cell(300, N.EATER);
  b.massPoints = [left, core, right];
  b.springs = [left, right].map(p => ({ p1: core, p2: p }));
  b.muscles = null;
  b.creatureEnergy = 100;
  b._recountNodeTypeCaches();
  Object.assign(b.surfaceGenes, { optimum: .125, breadth: 0, plasticity: 0, affinity: 0,
    directionality: 1, sensitivity: 0 });
  b.tunedDepth = .125;
  f.reefs = null;
  b.lightField.fill(.5);
  b.nutrientField.fill(1);
  f.depthField.fill(.125);
  const i = f.IX(Math.floor(right.pos.x / f.scaleX), Math.floor(right.pos.y / f.scaleY));
  b.nutrientField[i] = .25;
  f.depthField[i] = .875;

  const particles = [284, 316].map(x => ({ pos: { x, y: 220 }, life: 1 }));
  const spatialGrid = Array.from({ length: config.GRID_COLS * config.GRID_ROWS }, () => []);
  rebuildSpatialGrid({ spatialGrid, softBodyPopulation: [], particles }, config);
  b.setSpatialGrid(spatialGrid);
  const scan = () => b._updateEyeNodes(f, b.lightField, DT);
  function check(expectedEyes, expectedBase) {
    const energy = b.creatureEnergy, eyes = b.energyCostFromEyeNodes, base = b.energyCostFromBaseNodes;
    b._updateEnergyBudget(DT, f, b.nutrientField, b.lightField);
    near(b.energyCostFromEyeNodes - eyes, .35 * DT * expectedEyes);
    near(b.energyCostFromBaseNodes - base, 1.05 * DT * expectedBase);
    near(energy - b.creatureEnergy, (.35 * expectedEyes + 1.05 * expectedBase) * DT);
  }
  return { b, left, right, core, scan, check };
}

// With zero breadth and affinity the flux is N times local pressure conductance.
const deep = 1 / (.25 * (.35 + .65 / (1 + (.75 / .32) ** 2)));

for (const rules of [117, 118]) test('two independent eye scans and local upkeep in rules ' + rules, async t => {
  const { b, left, right, scan, check } = await scene(t, rules);
  assert.equal(b.primaryEyePoint, left);
  assert.equal(right.isDesignatedEye, false);
  scan();
  for (const eye of [left, right]) {
    assert.equal(eye.seesTarget, true);
    near(eye.nearestTargetMagnitude, 8 / config.EYE_DETECTION_RADIUS);
  }
  near(left.nearestTargetDirection, Math.PI);
  near(right.nearestTargetDirection, 0);
  check(rules === 117 ? 1 : 1 + deep, 2 + deep);

  // Changing only enumeration moves the legacy primary marker. Both eyes
  // still see the same objects and the new total must remain unchanged.
  b.massPoints.reverse();
  b._recountNodeTypeCaches();
  assert.equal(b.primaryEyePoint, right);
  assert.equal(left.isDesignatedEye, false);
  scan();
  assert.ok(left.seesTarget && right.seesTarget);
  check(rules === 117 ? deep : 1 + deep, 2 + deep);
});

test('eye maintenance follows living tissue through darkness, loss and replacement', async t => {
  const { b, left, right, core, scan, check } = await scene(t, 118);
  b.lightField.fill(0);
  scan();
  assert.ok(!left.seesTarget && !right.seesTarget);
  check(1 + deep, 2 + deep);

  b.massPoints.shift();
  b.springs.shift();
  b._recountNodeTypeCaches();
  assert.equal(b.primaryEyePoint, right);
  check(deep, 1 + deep);

  right.nodeType = N.EATER;
  b._recountNodeTypeCaches();
  assert.equal(b.primaryEyePoint, null);
  check(0, 1 + deep);
  core.nodeType = N.EYE;
  b._recountNodeTypeCaches();
  check(1, 1 + deep);
});
