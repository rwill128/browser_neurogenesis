import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { NodeType } from '../../js/classes/constants.js';
import config from '../../js/config.js';
import { createBasin, DT, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { bodyComparison, developmentPanel } from '../../sim-server/public/observatory/development.mjs';

const seed = (fn) => withRandomSource(mulberry32(14), fn);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, x + ' != ' + y);
async function digest(world) {
  const hash = createHash('sha256');
  for await (const frame of checkpointBlocks(world)) hash.update(frame);
  return hash.digest('hex');
}

async function prepare(t, index = 0, start = true) {
  const w = await createBasin({ gpu: false, scale: 1, rules: 19, seed: 1321 });
  t.after(() => w.dispose());
  const b = w.population[index];
  const n = b.massPoints.length,
    m = b.springs.length;
  Object.assign(b.growthGenome, {
    growthStages: [],
    growthProgram: [{ op: 'GROW' }],
    growthChancePerTick: 1,
    growthPlan: {
      symmetryMode: 'none',
      appendageBias: 1,
      branchDepthCap: 3,
      bend: 0,
      extension: 1,
      taper: 0.94,
      continuation: 1,
    },
    nodesPerGrowthWeights: [{ count: 3, weight: 1 }],
    distanceRangeWeights: [{ min: 6, max: 9, key: 'near', weight: 1 }],
    edgeTypeWeights: [{ weight: 1, type: 'soft' }],
    newNodeTypeWeights: [{ nodeType: NodeType.SWIMMER, weight: 1 }],
  });
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  for (const s of b.springs) {
    s.isRigid = false;
    s.contractility = 0.16;
  }
  seed(() => b.initializeBrain());
  const energy = b.creatureEnergy;
  if (start) assert.ok(seed(() => b._attemptGrowthStep(DT)));
  return { w, b, n, m, energy };
}

test('growing tissue adds mass and unloaded length, without teleporting endpoints or rerolling control', async (t) => {
  const { b, n, m, energy } = await prepare(t);
  const program = b.maturation;
  const { point, rods, seconds, grownRadius, grownMass } = program.active;
  assert.equal(b.massPoints.length, n + 1);
  assert.equal(b.springs.length, m + 1);
  assert.equal(b.growthNodesAdded, 1);
  assert.equal(program.pending.length, 2);
  assert.equal(b.muscles.length, m + 1);
  assert.equal(b.muscles.at(-1), rods[0].s);
  const next = program.pending[0];
  assert.equal(next.links[0].p1, point);
  assert.ok(!b.massPoints.includes(next.point));
  assert.ok(!b.springs.includes(next.links[0]));
  near(energy - b.creatureEnergy, b.totalGrowthEnergySpent);
  near(point.tissueEnergy, b.totalGrowthEnergySpent / 6);
  const nd = b.brain.brainNode.neuronData;
  const before = nd.weightsIH;
  const p = { ...point.pos },
    mass = point.mass,
    r = point.radius;
  assert.ok(mass < grownMass && r < grownRadius);
  assert.equal(
    seed(() => b._attemptGrowthStep(seconds / 2)),
    false,
  );
  near(point.radius, (r + grownRadius) / 2);
  near(point.mass, (mass + grownMass) / 2);
  near(point.invMass, 1 / point.mass);
  near(rods[0].s.restLength, (rods[0].start + rods[0].end) / 2);
  near(point.pos.x, p.x);
  near(point.pos.y, p.y);
  assert.equal(nd.weightsIH, before);
  assert.equal(energy - b.creatureEnergy, b.totalGrowthEnergySpent);
  assert.equal(b.growthEventsCompleted, 1);
});

test('a mid-growth save resumes live springs, paid but absent buds and learning byte for byte', async (t) => {
  const { w, b, n, m } = await prepare(t, 1);
  b.growthGenome.growthChancePerTick = 0;
  for (let i = 0; i < 18; i++) w.step();
  assert.ok(b.maturation.active.elapsed > 0);
  assert.equal(b.massPoints.length, n + 1);
  const snapshot = await new Response(saveStream(w)).blob();
  const before = await digest(w);
  for (let i = 0; i < 170; i++) w.step();
  const after = await digest(w);
  const copy = await loadStream(snapshot.stream(), undefined, { gpu: false });
  t.after(() => copy.dispose());
  const other = copy.living.get(b.id);
  assert.equal(await digest(copy), before);
  assert.equal(other.maturation.active.point, other.massPoints[n]);
  assert.equal(other.maturation.active.rods[0].s, other.springs[m]);
  assert.equal(other.maturation.pending[0].links[0].p1, other.massPoints[n]);
  for (let i = 0; i < 170; i++) copy.step();
  assert.equal(await digest(copy), after);
  assert.deepEqual(
    other.massPoints.slice(n).map((p) => p.branchDepth),
    [1, 2, 3],
  );
  assert.equal(other.growthEventsCompleted, 1);
  assert.equal(other.maturation, null);
  assert.equal(other.muscles.length, m + 3);
  near(
    other.massPoints.slice(n).reduce((s, p) => s + p.tissueEnergy, 0),
    other.totalGrowthEnergySpent / 2,
  );
});

test('a passing rock delays a paid next segment and permanent blockage dissipates unused material', async (t) => {
  const { b, n, energy } = await prepare(t);
  const { active, pending } = b.maturation;
  const a = active.rods[0].s.p1,
    tip = active.point;
  const scale = active.rods[0].end / active.rods[0].start;
  tip.pos.x = a.pos.x + (tip.pos.x - a.pos.x) * scale;
  tip.pos.y = a.pos.y + (tip.pos.y - a.pos.y) * scale;
  const rock = { reefs: { visible: () => [{ x: tip.pos.x, y: tip.pos.y, radius: 12 }] } };
  assert.equal(
    seed(() => b._attemptGrowthStep(active.seconds, rock)),
    false,
  );
  assert.equal(b.maturation.active, null);
  assert.equal(pending.length, 2);
  assert.equal(b.massPoints.length, n + 1);
  const next = pending[0].point;
  assert.ok(seed(() => b._attemptGrowthStep(DT, {})));
  assert.equal(b.massPoints.at(-1), next);
  assert.equal(b.growthNodesAdded, 2);
  for (let i = 0; i < 180 && b.maturation; i++) seed(() => b._attemptGrowthStep(DT, rock));
  assert.equal(b.maturation, null);
  assert.equal(b.massPoints.length, n + 2);
  near(b.creatureEnergy, energy - b.totalGrowthEnergySpent);
  near(tip.tissueEnergy + next.tissueEnergy, b.totalGrowthEnergySpent / 3);
});

test('losing the growing tip cancels downstream buds without restoring the spent energy or leaving ghost muscles', async (t) => {
  const { b, n, m } = await prepare(t);
  const p = b.maturation.active.point;
  const energy = b.creatureEnergy;
  p.maxAgeTicks = 1;
  assert.equal(b._applyNodeAgingAndSenescence(), 1);
  seed(() => b.initializeBrain());
  assert.equal(
    seed(() => b._attemptGrowthStep(DT)),
    false,
  );
  assert.equal(b.maturation, null);
  assert.equal(b.massPoints.length, n);
  assert.equal(b.springs.length, m);
  assert.equal(b.muscles.length, m);
  assert.ok(!b.muscles.some((s) => s.p1 === p || s.p2 === p));
  assert.equal(b.creatureEnergy, energy);
});

test('only the selected living cell displays progress and the number of buds yet to emerge', async (t) => {
  const { b, w, n } = await prepare(t);
  const send = (id) => {
    const { packet, transfer } = packView(w, id);
    return unpackView(structuredClone(packet, { transfer }));
  };
  seed(() => b._attemptGrowthStep(b.maturation.active.seconds / 2));
  const view = send(b.id),
    d = view.development,
    body = view.living.get(b.id);
  assert.deepEqual(d.growth, { index: n, pending: 2, fraction: 0.5 });
  assert.ok(!view.population.some((a) => a.maturation));
  assert.match(bodyComparison(body, d, nodeNames, true), /growing · 50%/);
  assert.doesNotMatch(bodyComparison(body, d, nodeNames, false), /growing · 50%/);
  assert.match(
    developmentPanel(body, d, (a, v) => a + ' ' + v),
    /Buds yet to emerge 2/,
  );
  assert.equal(send(w.population[1].id).development.growth, null);
});

test('an unaffordable proposal leaves no scheduled growth or attached tissue', async (t) => {
  const { b, n, m } = await prepare(t, 0, false);
  const cost = config.GROWTH_ENERGY_COST_SCALAR;
  try {
    config.GROWTH_ENERGY_COST_SCALAR = 1e6;
    assert.equal(
      seed(() => b._attemptGrowthStep(DT)),
      false,
    );
    assert.equal(b.growthSuppressedByEnergy, 1);
  } finally {
    config.GROWTH_ENERGY_COST_SCALAR = cost;
  }
  assert.ok(!b.maturation);
  assert.equal(b.massPoints.length, n);
  assert.equal(b.springs.length, m);
  assert.equal(b.totalGrowthEnergySpent, 0);
});
