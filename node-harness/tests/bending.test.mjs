import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import {
  encodeBody,
  decodeBody,
  encodeGamete,
  decodeGamete,
} from '../../sim-server/public/observatory/specimens.mjs';
import {
  checkpointBlocks,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { applyBends, bindBends } from '../../sim-server/public/full-sim/js/engine/bending.mjs';
import { bodyFields, bodyPrefix } from '../../sim-server/public/full-sim/js/classes/bodySlots.mjs';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import config from '../../js/config.js';
import { fitBodyInsideWorld } from '../../sim-server/public/full-sim/js/engine/newbornStability.mjs';

const seeded = (seed, fn) => withRandomSource(mulberry32(seed), fn);
const near = (a, b = 0, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + ' != ' + b);
const force = (b) => {
  for (const p of b.massPoints) p.force.x = p.force.y = 0;
  applyBends(b, DT);
  return b.massPoints.reduce((s, p) => s + Math.hypot(p.force.x, p.force.y), 0);
};

async function basin(t, rules = 41) {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321, rules });
  t.after(() => w.dispose());
  return w;
}

// A triangulated face and an open arm, installed via the ordinary blueprint path.
function arm(w, id = 65, pivot = 0.625, tip = 0.75) {
  const g = structuredClone(w.population[0].exportBlueprint());
  g.blueprintPoints = [
    [0, 0],
    [6, 0],
    [0, 6],
    [12, 0],
    [18, 3],
  ].map(([relX, relY], i) => ({
    ...g.blueprintPoints[i],
    relX,
    relY,
    radius: 1,
    mass: 0.5,
    policyLocus: 'locus/' + id + '/' + i,
    bending: i === 3 ? pivot : i === 2 ? 1 : 0,
  }));
  g.blueprintSprings = [
    [0, 1],
    [1, 2],
    [2, 0],
    [1, 3],
    [3, 4],
  ].map(([i, j]) => {
    const a = g.blueprintPoints[i],
      b = g.blueprintPoints[j];
    return {
      p1Index: i,
      p2Index: j,
      restLength: Math.hypot(a.relX - b.relX, a.relY - b.relY),
      stiffness: 190,
      damping: 12,
      isRigid: false,
      activationIntervalGene: 1,
    };
  });
  g.growthGenome.growthPlan.bending = tip;
  return seeded(3, () => new SoftBody(id, 100, 100, g, true));
}

test('only an open pivot expresses bending, with a reversible private mutation and an inherited unloaded angle', async (t) => {
  const w = await basin(t);
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const p = arm(w);
  assert.equal(p.bends.length, 1);
  const j = p.bends[0];
  assert.equal(j.c, p.massPoints[3]);
  near(force(p));
  j.b.pos.y -= 7;
  assert.ok(force(p) > 0);
  const child = seeded(4, () => new SoftBody(66, 170, 130, p));
  assert.equal(child.bends.length, 1);
  assert.equal(child.bends[0].c, child.massPoints[3]);
  assert.notEqual(child.bends[0].c, j.c);
  near(child.bends[0].sin, j.sin);
  near(child.bends[0].k, j.k);
  assert.equal(child.growthGenome.growthPlan.bending, 0.75);
  near(force(child));
  const b = arm(w, 67, 0);
  assert.equal(b.bends, null);
  bindBends(b, 1, () => 0.99);
  assert.equal(b.bends.length, 2);
  assert.ok(b.blueprintPoints[3].bending > 0);
  bindBends(b, 1, () => 0);
  assert.equal(b.bends, null);
  assert.equal(b.blueprintPoints[3].bending, 0);
  assert.equal(p.blueprintPoints[3].bending, 0.625);
});

test('signed spring gradient, conservation, passive drag, near collapse and no load under rigid motion', async (t) => {
  const b = arm(await basin(t));
  const { a, c, b: p, cos, sin, k } = b.bends[0];
  const potential = () => {
    const ax = a.pos.x - c.pos.x,
      ay = a.pos.y - c.pos.y,
      bx = p.pos.x - c.pos.x,
      by = p.pos.y - c.pos.y;
    return (
      k *
      (1 -
        ((ax * bx + ay * by) * cos + (ax * by - ay * bx) * sin) / (Math.hypot(ax, ay) * Math.hypot(bx, by)))
    );
  };
  const balance = () => {
    let x = 0,
      y = 0,
      torque = 0;
    for (const q of b.massPoints) {
      x += q.force.x;
      y += q.force.y;
      torque += q.pos.x * q.force.y - q.pos.y * q.force.x;
    }
    near(x);
    near(y);
    near(torque);
  };
  for (const q of [a, c, p]) {
    q.prevPos.x = q.pos.x - DT * (1 - 2 * q.pos.y);
    q.prevPos.y = q.pos.y - DT * (3 + 2 * q.pos.x);
  }
  near(force(b));
  for (const q of [a, c, p]) q.prevPos.copyFrom(q.pos);
  p.prevPos.y -= 0.1;
  force(b);
  balance();
  assert.ok(p.force.y < 0);
  p.pos.y = p.prevPos.y = p.pos.y + 5;
  force(b);
  balance();
  const h = 1e-5;
  for (const q of [a, c, p])
    for (const key of ['x', 'y']) {
      const x = q.pos[key];
      q.pos[key] = x + h;
      const plus = potential();
      q.pos[key] = x - h;
      const minus = potential();
      q.pos[key] = x;
      near(q.force[key], (minus - plus) / (2 * h), 1e-6);
    }
  p.pos.copyFrom(c.pos);
  near(force(b));
  p.pos.x += 0.00001;
  p.invMass = 100;
  assert.ok(Number.isFinite(force(b)));
  balance();
});

function growThree(b) {
  const g = b.growthGenome;
  Object.assign(g, {
    growthStages: [],
    growthChancePerTick: 1,
    minEnergyRatioToGrow: 0,
    nodesPerGrowthWeights: [{ count: 3, weight: 1 }],
    distanceRangeWeights: [{ min: 4, max: 9, key: 'near', weight: 1 }],
  });
  Object.assign(g.growthPlan, {
    appendageBias: 1,
    branchDepthCap: 3,
    bend: 0.15,
    extension: 1.05,
    taper: 0.85,
    continuation: 1,
    symmetryMode: 'none',
    bending: 0.9,
  });
  b.creatureEnergy = b.currentMaxEnergy;
  assert.ok(seeded(14, () => b._attemptGrowthStep(DT)));
}

test('a new tip starts unloaded, matures on the chosen axis and replays with its real controller', async (t) => {
  const w = await basin(t),
    b = w.population[0],
    n = b.massPoints.length;
  growThree(b);
  assert.equal(b.bends.length, 1);
  const j = b.bends[0],
    tip = b.maturation.active.point;
  assert.equal(j.b, tip);
  near(j.cos, -Math.cos(0.15));
  near(j.sin, -Math.sin(0.15));
  tip.prevPos.x -= 0.1;
  near(force(b));
  assert.equal(b.maturation.pending.length, 2);
  b.growthGenome.growthChancePerTick = 0;
  for (let i = 0; i < 5; i++) w.step();
  assert.ok(force(decodeBody(encodeBody(b), {})) > 0);
  async function digest(world) {
    const h = createHash('sha256');
    for await (const block of checkpointBlocks(world)) h.update(block);
    return h.digest('hex');
  }
  const archive = await new Response(saveStream(w)).blob();
  const before = await digest(w);
  for (let i = 0; i < 175; i++) w.step();
  const after = await digest(w);
  const copy = await loadStream(archive.stream());
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), before);
  const next = copy.population[0];
  assert.equal(next.bends[0].b, next.massPoints[n]);
  assert.equal(next.bends[0].b, next.maturation.active.point);
  assert.equal(bodyPrefix(bodyFields(next)), 142);
  for (let i = 0; i < 175; i++) copy.step();
  assert.equal(await digest(copy), after);
  assert.ok(next.bends.length >= 2);
});

test('removal retires precisely the affected material and the codec rejects detached supports', async (t) => {
  const b = arm(await basin(t));
  const original = b.bends[0];
  b.massPoints[2].maxAgeTicks = 1;
  assert.equal(
    b._applyNodeAgingAndSenescence(() => {}),
    1,
  );
  assert.equal(b.bends[0], original);
  assert.equal(b.bends[0].c, b.massPoints[2]);
  const copy = decodeBody(encodeBody(b), {});
  copy.bends[0].a = copy.massPoints[0];
  assert.throws(() => decodeBody(encodeBody(copy), {}));
  original.c.maxAgeTicks = 1;
  assert.equal(
    b._applyNodeAgingAndSenescence(() => {}),
    2,
  );
  assert.equal(b.bends, null);
});

test('frame and developmental alleles segregate separately through released pollen, dormancy and germination', async (t) => {
  const w = await basin(t);
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  w.fluid.reefs = null;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.fluid.Vx.fill(0);
  w.fluid.Vy.fill(0);
  const seen = new Set();
  for (const seed of [97, 98, 99, 100]) {
    const dad = arm(w, 65, 0.25, 0.3),
      mom = arm(w, 66, 0.8, 0.9);
    w.population.splice(0, w.population.length, dad, mom);
    const system = createDispersal({ state: w.state, config, rng: mulberry32(seed) });
    for (const parent of w.population) {
      parent.creatureEnergy = parent.currentMaxEnergy;
      parent.effectiveReproductionCooldown = 120;
      parent.ticksSinceBirth = 72;
      parent.dispersalGenes = {
        allocation: parent === dad ? 1 : 0,
        affinity: 0.5,
        tolerance: 0.3,
        dormancy: 0.5,
      };
    }
    for (let i = 0; i < 600 && !system.motes.length; i++) system.step(DT, 1);
    const grain = system.motes[0];
    assert.equal(grain.kind, 'pollen');
    grain.donor = decodeGamete(encodeGamete(grain.donor));
    dad.blueprintPoints[3].bending = 0;
    w.population.shift();
    const p = mom.massPoints[0].pos;
    mom.translateBody(grain.x - p.x, grain.y - p.y);
    system.step(DT, 1);
    const mote = system.motes[0];
    assert.ok(dormantSeeds.has(mote));
    const sleeping = decodeBody(seedFrame(mote, encodeBody), {});
    assert.equal(sleeping.bends[0].c, sleeping.massPoints[3]);
    const frame = sleeping.blueprintPoints[3].bending;
    assert.ok(frame === 0.25 || frame === 0.8);
    assert.equal(sleeping.growthGenome.growthPlan.bending, frame === 0.25 ? 0.9 : 0.3);
    seen.add(frame);
    Object.assign(mote, { x: 300 + 30 * (seed - 97), y: 220, landed: true, readyAt: 0 });
    const [child] = system.step(DT, 1);
    assert.equal(child.bends[0].b, child.massPoints[4]);
    assert.equal(child.bends[0].k, sleeping.bends[0].k);
    near(force(child));
  }
  assert.equal(seen.size, 2);
});

test('scale changes elastic energy but leaves rest angles and the heritable plan intact', async (t) => {
  const w = await basin(t),
    b = arm(w),
    before = b.bends[0].k;
  const { scaled, scaleApplied: f } = fitBodyInsideWorld(b, { WORLD_WIDTH: 14, WORLD_HEIGHT: 15 });
  assert.ok(scaled);
  near(b.bends[0].k, before * f * f);
  near(force(b));
  assert.equal(b.blueprintPoints[3].bending, 0.625);
});

test('old bodies have no new fields and rules 41 copy dormant material at zero mutation', async (t) => {
  const old = await basin(t, 40);
  const a = old.population[0];
  assert.equal(bodyPrefix(bodyFields(a)), 141);
  assert.ok(!('bends' in a));
  assert.ok(!('bending' in a.growthGenome.growthPlan));
  const bytes = encodeBody(a);
  const w = await basin(t);
  assert.deepEqual(encodeBody(decodeBody(bytes, old.state)), bytes);
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  assert.ok(w.population.every((b) => !b.bends));
  assert.ok(w.population.some((b) => b.blueprintPoints.some((p) => p.bending > 0)));
  for (const parent of w.population) {
    const child = seeded(parent.id, () => new SoftBody(1000 + parent.id, 220, 280, parent));
    assert.deepEqual(child.exportBlueprint(), parent.exportBlueprint());
  }
});

test('loss of an active tip cancels its pending chain and its joint through restore', async (t) => {
  const w = await basin(t),
    b = w.population[0],
    n = b.massPoints.length;
  growThree(b);
  const tip = b.maturation.active.point;
  assert.equal(tip, b.bends[0].b);
  tip.maxAgeTicks = 1;
  assert.equal(
    b._applyNodeAgingAndSenescence(() => {}),
    1,
  );
  assert.equal(b.bends, null);
  const copy = decodeBody(encodeBody(b), w.state);
  assert.ok(copy.maturation.active.point.detached);
  assert.equal(copy._attemptGrowthStep(DT), false);
  assert.equal(copy.massPoints.length, n);
  assert.equal(copy.maturation, null);
  assert.equal(copy.bends, null);
});
