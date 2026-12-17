import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../js/config.js';
import { MovementType, NodeType } from '../../js/classes/constants.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import {
  budSite,
  carryBud,
  clearGrowthSite,
  growthFrame,
  reflectSite,
} from '../../sim-server/public/full-sim/js/engine/growthSites.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  saveStream,
  loadStream,
  checkpointBlocks,
} from '../../sim-server/public/observatory/checkpoints.mjs';
const point = (x, y) => ({ pos: { x, y }, prevPos: { x, y }, mass: 1, radius: 1 });
const near = (v, w) => assert.ok(Math.abs(v - w) < 1e-10, v + ' != ' + w);
const plan = {
  symmetryMode: 'none',
  appendageBias: 1,
  branchDepthCap: 3,
  bend: 0,
  extension: 1,
  taper: 0.94,
  continuation: 1,
};

test('a bud grows in the moving local frame with unloaded length, inherited taper and bounded depth', () => {
  const anchor = point(4, 3),
    shaft = point(4, -8);
  anchor.prevPos = { x: 3, y: 6 };
  const source = { p1: anchor, p2: shaft, restLength: 5 };
  const site = () =>
    budSite(anchor, source, { ...plan, bend: Math.PI / 2, extension: 1.2 }, { min: 4, max: 9 });
  const b = site();
  near(b.x, -2);
  near(b.y, 3);
  near(b.mass, 0.94 ** 2);
  near(b.radius, 0.94);
  const tip = point(b.x, b.y);
  carryBud(tip, anchor, b);
  near(tip.prevPos.x, -3);
  near(tip.prevPos.y, 6);
  assert.equal(tip.branchDepth, 1);
  anchor.branchDepth = 3;
  assert.equal(site(), null);
  anchor.branchDepth = 1;
  shaft.pos = anchor.pos;
  assert.equal(site(), null);
});

test('bilateral sites turn and translate with tissue and do not follow the screen axes', () => {
  const center = { x: 1, y: 2 },
    a = point(4, 6),
    b = point(-2, 7);
  const turn = ({ x, y }) => ({ x: 12 - y, y: 5 + x });
  const q = reflectSite(growthFrame([point(1, 2), a], center), b.pos);
  const real = reflectSite(growthFrame([{ pos: turn(a.pos) }], turn(center)), turn(b.pos));
  near(turn(q).x, real.x);
  near(turn(q).y, real.y);
  const twice = reflectSite(growthFrame([a], center), q);
  near(twice.x, b.pos.x);
  near(twice.y, b.pos.y);
});

test('development respects walls, rock silhouettes, tissue, rods and occupied water within the same tick', () => {
  const cfg = {
    WORLD_WIDTH: 48,
    WORLD_HEIGHT: 48,
    GRID_CELL_SIZE: 24,
    GRID_COLS: 2,
    GRID_ROWS: 2,
    BODY_REPULSION_RADIUS_FACTOR: 1.65,
  };
  const a = point(10, 10),
    p = point(14, 6),
    q = point(14, 14),
    grid = [[], [], [], []];
  const body = { massPoints: [a, p, q], springs: [], spatialGrid: grid };
  const free = (x = 18, rocks) => clearGrowthSite(body, [a], x, 10, 1, cfg, rocks);
  assert.ok(free());
  assert.ok(!free(0.6));
  assert.ok(!free(18, { visible: () => [{ x: 14, y: 10, radius: 1 }] }));
  assert.ok(!free(18, { visible: () => [{ x: 19.5, y: 10, radius: 1 }] }));
  body.springs.push({ p1: p, p2: q });
  assert.ok(!free());
  body.springs.length = 0;
  body.massPoints.push(point(13, 10));
  assert.ok(!free());
  body.massPoints.pop();
  const other = point(21, 10);
  grid[0].push({ pointRef: other, bodyRef: {} });
  assert.ok(!free());
  other.detached = true;
  assert.ok(free());
  grid[0].length = 0;
  grid.growthSpace = createBirthSpace(cfg);
  grid.growthSpace.reserve({ massPoints: [other, point(35, 35)] }, 1);
  assert.ok(free());
  grid.growthSpace.reserve({ massPoints: [point(17, 10)] });
  assert.ok(!free());
});

async function basin(t) {
  const w = await createBasin({ gpu: false, scale: 1, rules: 17, seed: 1321 });
  t.after(() => w.dispose());
  return w;
}
const seeded = (fn) => withRandomSource(mulberry32(14), fn);
function prepare(b) {
  Object.assign(b.growthGenome, {
    growthStages: [],
    growthProgram: [{ op: 'GROW' }],
    growthChancePerTick: 1,
    growthPlan: { ...plan },
    nodesPerGrowthWeights: [{ count: 3, weight: 1 }],
    distanceRangeWeights: [{ min: 6, max: 9, key: 'near', weight: 1 }],
    edgeTypeWeights: [{ weight: 1, type: 'soft' }],
    newNodeTypeWeights: [{ nodeType: NodeType.EMITTER, weight: 1 }],
  });
  b.growthCooldownRemaining = 0;
  b.creatureEnergy = b.currentMaxEnergy;
  for (const s of b.springs) {
    s.isRigid = false;
    s.contractility = 0.16;
  }
  seeded(() => b.initializeBrain());
}
async function digest(world) {
  const h = createHash('sha256');
  for await (const block of checkpointBlocks(world)) h.update(block);
  return h.digest('hex');
}

test('paid living branches have distinct control, preserve prior learning and continue exactly after a save', async (t) => {
  const w = await basin(t),
    b = w.population[0];
  prepare(b);
  const n = b.massPoints.length,
    m = b.springs.length,
    energy = b.creatureEnergy;
  const inherited = structuredClone(b.blueprintPoints);
  const nd = b.brain.brainNode.neuronData;
  const commands = () => nd.policyLayout.outputs.filter((k) => k.startsWith('muscle/'));
  const old = commands()[0];
  assert.equal(commands().length, 2 * m);
  nd.biasesO[nd.policyLayout.outputs.indexOf(old)] = 1.234;
  assert.ok(seeded(() => b._attemptGrowthStep(DT)));
  const fresh = b.massPoints.slice(n),
    edges = b.springs.slice(m);
  assert.deepEqual(
    fresh.map((p) => p.branchDepth),
    [1, 2, 3],
  );
  assert.equal(edges.length, 3);
  assert.equal(commands().length, 2 * (m + 3));
  assert.equal(new Set(commands()).size, 2 * (m + 3));
  assert.equal(nd.biasesO[nd.policyLayout.outputs.indexOf(old)], 1.234);
  assert.equal(b.growthNodesAdded, 3);
  assert.deepEqual(b.blueprintPoints, inherited);
  for (const [i, p] of fresh.entries()) {
    assert.equal(p.nodeType, NodeType.EMITTER);
    assert.notEqual(p.movementType, MovementType.FIXED);
    assert.equal(edges[i].p2, p);
    if (i) assert.equal(edges[i].p1, fresh[i - 1]);
    near(edges[i].contractility, 0.16);
    near(edges[i].excitation, 0);
    near(p.tissueEnergy, b.totalGrowthEnergySpent / 6);
  }
  near(energy - b.creatureEnergy, b.totalGrowthEnergySpent);
  const archive = await new Response(saveStream(w)).blob();
  for (let i = 0; i < 24; i++) w.step();
  const restored = await loadStream(archive.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.deepEqual(
    restored.population[0].massPoints.slice(n).map((p) => p.branchDepth),
    [1, 2, 3],
  );
  for (let i = 0; i < 24; i++) restored.step();
  assert.equal(await digest(restored), await digest(w));
});

test('unaffordable branches neither reserve space nor alter the living or inherited mesh and motor layout', async (t) => {
  const w = await basin(t),
    b = w.population[0];
  prepare(b);
  const n = b.massPoints.length,
    m = b.springs.length,
    outputs = b.brain.brainNode.neuronData.policyLayout.outputs.slice(),
    energy = b.creatureEnergy;
  const grid = [];
  let reservations = 0;
  grid.growthSpace = { clearReserved: () => true, reserve: () => reservations++ };
  b.setSpatialGrid(grid);
  const previous = config.GROWTH_ENERGY_COST_SCALAR;
  try {
    config.GROWTH_ENERGY_COST_SCALAR = 1e6;
    assert.equal(
      seeded(() => b._attemptGrowthStep(DT)),
      false,
    );
  } finally {
    config.GROWTH_ENERGY_COST_SCALAR = previous;
  }
  assert.equal(b.growthSuppressedByEnergy, 1);
  assert.equal(b.massPoints.length, n);
  assert.equal(b.springs.length, m);
  assert.equal(b.growthNodesAdded, 0);
  assert.equal(b.creatureEnergy, energy);
  assert.equal(reservations, 0);
  assert.deepEqual(b.brain.brainNode.neuronData.policyLayout.outputs, outputs);
  assert.ok(seeded(() => b._attemptGrowthStep(DT)));
  assert.equal(reservations, 1);
});

test('a compact plan still grows triangles without creating fixed cells in open water', async (t) => {
  const w = await basin(t);
  let grown = 0;
  for (const b of w.population) {
    prepare(b);
    const n = b.massPoints.length,
      m = b.springs.length;
    Object.assign(b.growthGenome.growthPlan, {
      appendageBias: -1,
      symmetryMode: 'bilateral',
      symmetryCoupling: 1,
    });
    b.growthGenome.distanceRangeWeights = [{ key: 'near', min: 4, max: 9, weight: 1 }];
    if (!seeded(() => b._attemptGrowthStep(DT))) continue;
    const added = b.massPoints.slice(n);
    assert.ok(added.length <= 3);
    assert.equal(b.springs.length - m, 2 * added.length);
    for (const p of added) assert.notEqual(p.movementType, MovementType.FIXED);
    for (const s of b.springs.slice(m))
      near(s.restLength, Math.hypot(s.p1.pos.x - s.p2.pos.x, s.p1.pos.y - s.p2.pos.y));
    grown += added.length;
  }
  assert.ok(grown > 0);
});
