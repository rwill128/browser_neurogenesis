import test from 'node:test';
import { OPENING_RULES, openingQuote, validOpening } from '../../sim-server/public/observatory/seedOpening.mjs';
import { EXPOSURE_LIMIT } from '../../sim-server/public/observatory/seaExposure.mjs';
import { reproductionWait } from '../../sim-server/public/full-sim/js/engine/germline.mjs';
import { createHash } from 'node:crypto';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { checkpointFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { rebuildSpatialGrid } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { compatibility, createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { donorState, dormantDonors } from '../../sim-server/public/observatory/donor-state.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { modulate, neuronCount } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';

function position(body, x, y) {
  const p = body.massPoints[0].pos;
  body.translateBody(x - p.x, y - p.y);
}

// Two actual spring bodies with a controlled affinity and reproductive clock.
// Hold body positions fixed to isolate water transport and substrate effects.
async function pair(t, streamSeed = 97, beforeRelease, rules, archipelago = false, controller = 'neural') {
  const world = await createBasin({ seed: 1321, gpu: false, rules, controller });
  t.after(() => world.dispose());
  const { population, state, fluid } = world;
  // Choose a pair with no passive solar uptake, independent of generated order.
  // Exercise all four recurrent units in the adaptive inheritance trial.
  const adaptive = controller === 'adaptive';
  const pair = population.filter(b => b.massPoints.every(p => p.nodeType !== NodeType.PHOTOSYNTHETIC)
    && (!adaptive || neuronCount(b) >= 2)).slice(0, 2);
  population.splice(0,population.length,...pair);
  for(let i=0;i<2;i++) population[i].id=population[i].lineageRootId=i;
  fluid.reefs = null; // isolate the reproductive gate from rock occupancy

  const [father, mother] = population;
  const rng = mulberry32(streamSeed);
  // The reserve allele has its own birth stream, separate from release timing.
  rng.mobilization = mulberry32(streamSeed ^ 0x524f4f54);
  const system = createDispersal({ state, config, archipelago, rng, genetic: controller === 'genetic', adaptive });
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  father.reproductionCooldownGene = 220;
  mother.reproductionCooldownGene = 100;
  for (const body of population) {
    // The release rate uses both the gene and the wait of the actual body.
    body.effectiveReproductionCooldown = reproductionWait(body.reproductionCooldownGene, body.massPoints, world.rules);
    assert.ok(body.massPoints.every(p => p.nodeType !== NodeType.PHOTOSYNTHETIC));
    body.creatureEnergy = body.currentMaxEnergy;
    body.ticksSinceBirth = Math.ceil(0.6 * body.effectiveReproductionCooldown);
    body.dispersalGenes = { ...(world.rules >= OPENING_RULES ? {mobilization: 1} : {}), allocation: 0, affinity: 0.02, tolerance: 0.25, dormancy: 0.2 };
  }
  father.dispersalGenes.allocation = 1;
  father.dispersalGenes.dormancy = 0.8;
  father.generation = 4;
  mother.generation = 2;
  position(father, 300, 220);
  position(mother, 80, 110);
  rebuildSpatialGrid(state, config);
  state.nutrientField.fill(1);
  state.lightField.fill(1);
  fluid.Vx.fill(0);
  fluid.Vy.fill(0);
  beforeRelease?.(father, mother);
  const initial = father.creatureEnergy;
  for (let t = 0; t < 600 && !system.motes.length; t++) system.step(DT, 1);
  assert.equal(system.stats.released, 1);
  const pollen = system.motes[0];
  assert.equal(pollen.kind, 'pollen');
  assert.ok(pollen.energy > 0 && pollen.energy < initial - father.creatureEnergy);
  assert.equal(donorState(pollen.donor).record.id, 0);
  father.ticksSinceBirth = 0;
  return { system, state, fluid, population, father, mother, pollen, initial };
}

function pollinate({ system, population, state, mother, pollen }, dormant = false) {
  population.shift(); // donor has died before contact
  position(mother, pollen.x, pollen.y);
  rebuildSpatialGrid(state, config);
  assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.stats.pollinated, 1);
  assert.equal(system.motes.length, 1);
  const seed = system.motes[0];
  assert.equal(seed.kind, 'seed');
  if (dormant) assert.ok(dormantSeeds.has(seed));
  else assert.ok(seed.embryo instanceof SoftBody);
  assert.equal(mother.ticksSinceBirth, 0);
  assert.equal(mother.canReproduce, false);
  assert.equal(mother.reproductionEventsCompleted, 1);
  return seed;
}

test('matching is continuous through the hue seam and unrelated to species names', () => {
  const receiver = { affinity: 0.98, tolerance: 0.2 };
  const match = affinity => compatibility(receiver, { affinity, tolerance: 0.2 });
  assert.equal(match(0.98), 1);
  assert.ok(match(0.02) > match(0.12) && match(0.12) > 0);
  assert.equal(match(0.48), 0);
});

test('a paid pollen genome is detached from its donor and entrains in sampled water', async t => {
  const { system, fluid, pollen, father, mother, state } = await pair(t);
  const original = pollen.donor.genome.blueprintPoints[0].radius;
  father.blueprintPoints[0].radius += 2;
  assert.equal(pollen.donor.genome.blueprintPoints[0].radius, original);
  father.dispersalGenes.allocation = 0;
  father.ticksSinceBirth = father.effectiveReproductionCooldown;
  mother.dispersalGenes.affinity = 0.52;
  position(mother, pollen.x, pollen.y);
  rebuildSpatialGrid(state, config);
  pollen.vx = pollen.vy = 0;
  const { x, y } = pollen;
  system.step(DT, 1);
  assert.equal(system.stats.pollinated, 0, 'selfing and incompatible receivers are excluded');
  assert.equal(pollen.x, x);
  fluid.Vx.fill(0.35);
  for (let i = 0; i < 60; i++) system.step(DT, 1);
  assert.ok(pollen.x > x + 10);
  assert.equal(pollen.y, y);
  while (pollen.life > 0) system.step(DT, 1);
  assert.equal(system.stats.expiredPollen, 1);
  assert.equal(system.motes.length, 0);
});

test('rules 82 — a fixed biparental embryo survives both parents, settles and spends local resources exactly once', async t => {
  const fixture = await pair(t, 97, undefined, 82);
  const { system, population, state, mother, pollen, fluid } = fixture;
  const initial = mother.creatureEnergy;
  const seed = pollinate(fixture);
  const child = seed.embryo;
  assert.ok(child.creatureEnergy < initial - mother.creatureEnergy + pollen.energy);
  assert.equal(child.parentBodyId, mother.id);
  assert.equal(child.pollenParentId, 0);
  assert.deepEqual(child.seedParents.map(p => p.id), [1, 0]);
  assert.equal(child.pollenRootId, 0);
  assert.equal(child.lineageRootId, 1);
  assert.equal(child.generation, 5);
  assert.ok(child.dispersalGenes.dormancy > 0.2 && child.dispersalGenes.dormancy < 0.8);
  assert.ok(child.reproductionCooldownGene > 100 && child.reproductionCooldownGene < 220);
  assert.ok(child._evaluateBlueprintViability().ok);
  const reserve = child.creatureEnergy;
  population.length = 0;
  rebuildSpatialGrid(state, config);
  while (!seed.landed) assert.deepEqual(system.step(DT, 1), []);
  const { x, y } = seed;
  const i = fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
  state.lightField[i] = 0;
  fluid.Vx.fill(1);
  for (let j = 0; j < 400; j++) assert.deepEqual(system.step(DT, 1), []);
  assert.equal(seed.x, x);
  assert.equal(seed.y, y);
  assert.equal(seed.embryo, child);
  state.lightField[i] = 1;
  state.nutrientField[i] = 0;
  for (let j = 0; j < 30; j++) assert.deepEqual(system.step(DT, 1), []);
  state.nutrientField[i] = 1;
  const admissions = { seedTicks: 0 };
  seed.readyAt = seed.age + 0.5 * DT;
  state.nutrientField[i] = 0;
  assert.deepEqual(system.step(DT, 0, null, admissions), []);
  assert.equal(admissions.seedTicks, 0);
  state.nutrientField[i] = 1;
  for (let j = 0; j < 30; j++) assert.deepEqual(system.step(DT, 0, null, admissions), []);
  assert.equal(admissions.seedTicks, 30);
  assert.equal(state.nutrientField[i], 1);
  const queue = system.step(DT, 1);
  assert.equal(queue.length, 1);
  assert.equal(queue[0], child);
  assert.equal(child.id, -1, 'the shared admission queue assigns the final ID');
  assert.ok(child.creatureEnergy < reserve);
  assert.ok(Math.abs(child.getAveragePosition().x - x) < 1e-6);
  assert.ok(Math.abs(child.getAveragePosition().y - y) < 1e-6);
  assert.ok(state.nutrientField[i] < 1 && state.lightField[i] < 1);
  assert.equal(child.spatialGrid, state.spatialGrid);
  assert.equal(child.particles, state.particles);
  assert.equal(system.stats.germinated, 1);
  assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.motes.length, 0);
});

test('rules 82 — a crowded landing expires without resource debit or artificial restocking', async t => {
  const fixture = await pair(t, 97, undefined, 82);
  const { system, mother, state, population } = fixture;
  const seed = pollinate(fixture);
  while (!seed.landed) system.step(DT, 1);
  position(mother, seed.x, seed.y);
  rebuildSpatialGrid(state, config);
  while (seed.life > 0) assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.stats.expiredSeeds, 1);
  assert.equal(system.stats.germinated, 0);
  assert.ok(state.nutrientField.every(x => x === 1));
  population.length = 0;
  rebuildSpatialGrid(state, config);
  for (let i = 0; i < 120; i++) assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.motes.length, 0);
});

test('seeded fertilization replays and direct offspring inherit the dispersal traits', async t => {
  async function run() {
    const fixture = await pair(t);
    const child = pollinate(fixture).embryo;
    const direct = {};
    fixture.system.inherit(direct, child);
    assert.deepEqual(direct.dispersalGenes, child.dispersalGenes);
    assert.notEqual(direct.dispersalGenes, child.dispersalGenes);
    return { blueprint: child.exportBlueprint(), genes: child.dispersalGenes };
  }
  assert.deepEqual(await run(), await run());
});

test('genetic motion crosses by locus after donor death and survives dormancy and germination', async t => {
  const f = await pair(t, 97, undefined, 147, false, 'genetic');
  const { pollen, father, mother, population, state, system } = f;
  const donor = { ...father.motionGene }, recipient = { ...mother.motionGene };
  assert.ok(dormantDonors.has(pollen.donor));
  assert.equal(pollen.policy, undefined);
  assert.equal(config.GLOBAL_MUTATION_RATE_MODIFIER, 0);
  for (const key of Object.keys(donor)) father.motionGene[key] = 0;
  const seed = pollinate(f, true);
  assert.deepEqual(pollen.donor.genome.motionGene, donor);
  assert.notEqual(pollen.donor.genome.motionGene, father.motionGene);

  // Inspect a separate frame. Keep the actual embryo folded until it opens.
  const snapshot = decodeBody(seedFrame(seed, encodeBody), {}, 147);
  const crossed = snapshot.motionGene, sources = new Set();
  assert.deepEqual(Object.keys(crossed), Object.keys(donor));
  for (const key of Object.keys(crossed)) {
    assert.notEqual(donor[key], recipient[key]);
    assert.ok(crossed[key] === donor[key] || crossed[key] === recipient[key]);
    sources.add(crossed[key] === donor[key]);
  }
  assert.equal(sources.size, 2);
  assert.equal(snapshot.brain.brainNode, null);
  assert.equal(snapshot.latePolicy, undefined);
  for (const key of Object.keys(recipient)) mother.motionGene[key] = 1;
  population.length = 0;
  rebuildSpatialGrid(state, config);
  state.nutrientField.fill(0);
  const firstAttempt = seed.readyAt;
  const step = () => { state.simulationStep++; return system.step(DT, 1); };
  for (let i = 0; i < 600; i++) assert.equal(step().length, 0);
  assert.ok(seed.age > firstAttempt && dormantSeeds.has(seed));
  state.nutrientField.fill(1);
  let child;
  for (let i = 0; i < 30 && !child; i++) [child] = step();
  assert.equal(system.stats.germinated, 1);
  assert.equal(dormantSeeds.has(seed), false);
  assert.equal(child, seed.embryo);
  assert.deepEqual(child.motionGene, crossed);
  assert.notEqual(child.motionGene, mother.motionGene);
  assert.notEqual(child.motionGene, pollen.donor.genome.motionGene);
  assert.ok(child.massPoints.some(p => p.nodeType === NodeType.NEURON));
  assert.equal(child.brain.brainNode, null);
  assert.ok(child.massPoints.every(p => !p.neuronData?.isBrain));
  const direct = {};
  system.inherit(direct, child);
  assert.deepEqual(direct.motionGene, crossed);
  assert.notEqual(direct.motionGene, child.motionGene);
});

test('pollen carries a share of acquired changes with each donated circuit, without live memory', async t => {
  function learn(father, mother) {
    for (const b of [father, mother]) {
      Object.assign(b.modulation.gene, { enabled: true, reliance: .7, plasticity: 1, retention: .5 });
    }
    // One fresh sample at each age. The next reading settles a measured
    // energy difference and updates the donor's readouts before release.
    modulate(father, 0, .6, .2, 0, .8, true);
    father.absoluteAgeTicks++;
    father.creatureEnergy -= .5;
    modulate(father, .1, .7, .3, 0, .8, true);
    assert.equal(father.modulation.updates, 1);
    assert.equal(mother.modulation.state, null);
  }
  const f = await pair(t, 97, learn, 147, false, 'adaptive');
  const { pollen, father, mother } = f;
  const atRelease = father.modulation.state.weights.map(v => v * .5);
  assert.ok(atRelease.some(v => v !== 0));
  assert.deepEqual(pollen.modulationChanges, atRelease);
  assert.ok(dormantDonors.has(pollen.donor));
  // Later learning cannot reach an already detached grain.
  father.absoluteAgeTicks++;
  modulate(father, .2, .7, .4, 0, .8, true);
  assert.equal(father.modulation.updates, 2);
  assert.notDeepEqual(father.modulation.state.weights.map(v => v * .5), atRelease);
  assert.deepEqual(pollen.modulationChanges, atRelease);
  const seed = pollinate(f, true);
  const { modulation: m } = decodeBody(seedFrame(seed, encodeBody), {}, 147);
  assert.equal(m.inherited, true);
  assert.ok(m.received.some(v => v !== 0));
  assert.equal(m.state, null);
  assert.equal(m.samples, 0);
  assert.equal(m.updates, 0);
  assert.equal(m.total, 0);
  const sources = new Set(), units = atRelease.length / 2;
  const stride = m.gene.network.length / units;
  for (let u = 0; u < units; u++) {
    const start = stride * u;
    const donated = m.gene.network[start] === father.modulation.gene.network[start];
    const parent = donated ? father : mother;
    sources.add(parent.id);
    assert.deepEqual(m.gene.network.slice(start, start + stride), parent.modulation.gene.network.slice(start, start + stride));
    assert.deepEqual(m.received.slice(2 * u, 2 * u + 2), donated ? atRelease.slice(2 * u, 2 * u + 2) : [0, 0]);
  }
  assert.equal(sources.size, 2);
  assert.ok(dormantSeeds.has(seed));
  f.population.length = 0;
  rebuildSpatialGrid(f.state, config);
  let child;
  for (let i = 0; i < 600 && !child; i++) {
    f.state.simulationStep++;
    [child] = f.system.step(DT, 1);
  }
  assert.equal(f.system.stats.germinated, 1);
  assert.deepEqual(child.modulation, m);
  const first = modulate(child, 0, .6, .2, 0, .8, true);
  assert.deepEqual(first.weights, m.received);
  assert.notEqual(first.weights, child.modulation.received);
  assert.equal(child.modulation.updates, 0);
});

test('simultaneous compatible contacts can spend a receiver’s reproductive budget only once', async t => {
  const { system, father, mother } = await pair(t);
  father.ticksSinceBirth = Math.floor(0.6 * father.effectiveReproductionCooldown);
  for (let i = 0; i < 240 && system.motes.length < 2; i++) system.step(DT, 1);
  father.ticksSinceBirth = 0;
  assert.equal(system.motes.length, 2);
  const { x, y } = mother.massPoints[0].pos;
  for (const m of system.motes) Object.assign(m, { x, y, vx: 0, vy: 0 });
  assert.deepEqual(system.step(DT, 1), []);
  assert.equal(system.stats.pollinated, 1);
  assert.equal(system.motes.filter(m => m.kind === 'seed').length, 1);
  assert.equal(system.motes.filter(m => m.kind === 'pollen').length, 1);
  assert.equal(mother.reproductionEventsCompleted, 1);
  assert.deepEqual(mother.reproduce({ maxOffspring: 1 }), []);
});

test('a seed index excludes clipped-out circles exactly like the original placement bins', async (t) => {
  // The old rule clips by whole-plan circle. Later worlds check actual live disks.
  const fixture = await pair(t, 97, undefined, 28);
  const { system, mother, population } = fixture;
  const seed = pollinate(fixture);
  assert.equal(system.hasReadySeed(DT), false);
  Object.assign(seed, { x: seed.embryo.blueprintRadius, y: 200, landed: true, readyAt: seed.age + DT });
  assert.equal(system.hasReadySeed(DT), true);
  function stepAt(centerX) {
    const center = mother.getAveragePosition();
    mother.translateBody(centerX - center.x, seed.y - center.y);
    const index = buildReproductionIndex(population, population, config);
    return system.step(DT, 1, index);
  }
  assert.deepEqual(stepAt(1 - mother.blueprintRadius), [], 'the body still overlaps the first column');
  assert.equal(system.hasReadySeed(DT), false, 'a failed landing waits before retrying');
  seed.readyAt = seed.age;
  const [admitted] = stepAt(-1 - mother.blueprintRadius);
  assert.equal(admitted, seed.embryo, 'a body wholly outside the indexed columns is absent');
});

test('seeds and direct births share live centers without changing a seeded checkpoint', async (t) => {
  // Keep a real pair of independently fertilized embryos for matched trials.
  // This R95 history supplies two fertilized embryos within 600 ticks.
  const start = await createBasin({ seed: 1321, scale: 2, gpu: false, rules: 95 });
  t.after(() => start.dispose());
  // A first embryo can already have sprouted when a second is fertilized.
  // Hold the actual embryos dormant until both can enter the same pass.
  for (let i = 0; i < 600 && start.dispersal.stats.pollinated < 2; i++) {
    start.step();
    for (const m of start.dispersal.motes) if (m.kind === 'seed') m.readyAt = m.age + 1;
  }
  const embryos = start.dispersal.motes.filter((m) => m.kind === 'seed').slice(0, 2);
  assert.equal(embryos.length, 2);
  const radius = Math.max(...embryos.map((m) => m.embryo.blueprintRadius)) + 8;
  const circles = start.population.map((b) => ({ ...b.getAveragePosition(), radius: b.blueprintRadius }));
  circles.push(...start.rocks);
  let site;
  for (let y = 50; !site && y < start.height - 50; y += 50)
    for (let x = 50; !site && x < start.width - 50; x += 50)
      if (circles.every((c) => Math.hypot(x - c.x, y - c.y) > radius + c.radius)) site = { x, y };
  assert.ok(site);
  for (const m of embryos) Object.assign(m, site, { landed: true, readyAt: m.age + 1.5 * DT });
  start.state.lightField.fill(1);
  start.state.nutrientField.fill(1);
  const file = await new Response(saveStream(start)).blob();
  async function replay(shared) {
    const w = await loadStream(file.stream(), undefined, { gpu: false });
    const previousMode = config.CREATURE_EXECUTION_MODE;
    try {
      const lifecycle = w.dispersal.step;
      const indexes = [], hashes = [];
      if (!shared) delete w.dispersal.hasReadySeed;
      w.dispersal.step = (dt, slots, centers) => {
        indexes.push(Boolean(centers));
        return lifecycle(dt, slots, centers);
      };
      for (let i = 0; i < 6; i++) {
        if (i === 1) {
          // Ensure a direct birth attempt in the same pass as the two seeds.
          for (const b of w.population) {
            b.creatureEnergy = b.currentMaxEnergy;
            b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
            b.failedReproductionCooldown = 0;
          }
        }
        if (i === 4) {
          // A shuffled island plan cannot reuse the pre-integration slots.
          config.CREATURE_EXECUTION_MODE = 'islands_shuffled';
          const retry = w.dispersal.motes.find((m) => m.kind === 'seed' && m.landed);
          retry.readyAt = retry.age;
          assert.ok(!shared || w.dispersal.hasReadySeed(DT));
        }
        const before = w.births;
        w.step();
        if (i === 1) assert.ok(w.births > before + 1, 'the shared pass includes direct births');
        if ([0, 1, 5].includes(i)) {
          const h = createHash('sha256');
          for await (const frame of checkpointFrames(w)) h.update(frame);
          hashes.push(h.digest('hex'));
        }
      }
      assert.equal(w.dispersal.stats.germinated, 1, 'a reserved site admits only the first seed');
      assert.deepEqual(indexes, [false, shared, false, false, false, false]);
      return hashes;
    } finally {
      config.CREATURE_EXECUTION_MODE = previousMode;
      w.dispose();
    }
  }
  assert.deepEqual(await replay(true), await replay(false));
});

for (const rules of [42, 43]) test('pollen and recipient can each transmit learned weights after donor death, rules ' + rules, async t => {
  const sources = new Set();
  for (let stream = 1; stream <= 12 && sources.size < 2; stream++) {
    const fixture = await pair(t, stream, (father, mother) => {
      const d = father.brain.brainNode.neuronData;
      // Controlled displacements test the exact amount of transfer, separately
      // from the question whether a trained policy is useful.
      d.biasesH[0] += 0.5;
      d.weightsIH[0][0] -= 0.25;
      d.weightsHH[0][0] += 0.125;
      d.hiddenState[0] = 0.75;
      mother.brain.brainNode.neuronData.biasesH[0] -= 1;
    }, rules);
    const { father, mother, pollen } = fixture;
    const donor = father.brain.brainNode.neuronData;
    const receiver = mother.brain.brainNode.neuronData;
    const expected = pollen.passesPolicy ? donor.innatePolicy : receiver.innatePolicy;
    sources.add(pollen.passesPolicy);
    // The release snapshot cannot change while the grain drifts, and the
    // recipient's contribution must reflect learning up to fertilization.
    donor.biasesH[0] += 8;
    donor.weightsIH[0][0] = 42;
    donor.weightsHH[0][0] = 14;
    receiver.biasesH[0] -= 1;
    const child = pollinate(fixture).embryo;
    const nd = child.brain.brainNode.neuronData;
    assert.equal(child.policyParentId, pollen.passesPolicy ? father.id : mother.id);
    assert.ok(nd.inheritedLearning > 0);
    assert.ok(nd.inheritedParameters > 0);
    assert.equal(nd.innatePolicy.biasesH[0], expected.biasesH[0]);
    const difference = (value, base, change) => assert.ok(Math.abs(value - base - change) < 1e-12);
    const gene = (pollen.passesPolicy ? father : mother).temporalGene;
    assert.deepEqual(child.temporalGene, gene);
    assert.deepEqual(nd.temporal.gene, gene);
    const rate = rules >= 43 ? gene.keepCore : 0.25;
    difference(nd.biasesH[0], expected.biasesH[0], rate * (pollen.passesPolicy ? 0.5 : -2));
    difference(nd.weightsIH[0][0], expected.weightsIH[0][0], rate * (pollen.passesPolicy ? -0.25 : 0));
    difference(nd.weightsHH[0][0], expected.weightsHH[0][0], rate * (pollen.passesPolicy ? 0.125 : 0));
    assert.ok(nd.hiddenState.every(v => v === 0));
    assert.equal(nd.learningUpdates, 0);
    assert.equal(nd.pendingState, null);
    assert.deepEqual(nd.experienceBuffer, []);
  }
  assert.equal(sources.size, 2);
});

test('one fertilized seed can use a real opening inside an adult plan circle only under rules 29', async t => {
  let reference;
  for (const rules of [28, 29]) {
    const fixture = await pair(t, 97, undefined, rules);
    const { system, mother, population, state, fluid } = fixture;
    const seed = pollinate(fixture);
    const child = seed.embryo, c = child.getAveragePosition(), adult = mother.getAveragePosition();
    // Find an angle for the actual unmodified mother and embryo, using an
    // independent surface-distance test. The whole-plan circles must overlap.
    const gap = config.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS;
    const distance = child.blueprintRadius + mother.blueprintRadius + gap - 0.5;
    let site;
    for (let i = 0; i < 64 && !site; i++) {
      const x = adult.x + distance * Math.cos(i * Math.PI / 32);
      const y = adult.y + distance * Math.sin(i * Math.PI / 32);
      const fits = child.massPoints.every(p => mother.massPoints.every(q => {
        const d = Math.hypot(x + p.pos.x - c.x - q.pos.x, y + p.pos.y - c.y - q.pos.y);
        const sum = p.radius + q.radius;
        return d - sum > gap && d > sum * config.BODY_REPULSION_RADIUS_FACTOR;
      }));
      if (fits) site = {x, y};
    }
    assert.ok(site);
    reference ??= site;
    assert.deepEqual(site, reference);
    Object.assign(seed, site, {landed:true, readyAt:seed.age});
    const idx = fluid.IX(Math.floor(site.x / fluid.scaleX), Math.floor(site.y / fluid.scaleY));
    const cells = child.massPoints.map(p => [p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y]);
    const index = buildReproductionIndex(population, population, config);
    const queue = system.step(DT,1,index);
    if (rules === 28) {
      assert.equal(queue.length,0);
      assert.equal(state.nutrientField[idx],1);
      assert.equal(system.motes[0],seed);
      assert.deepEqual(child.massPoints.map(p => [p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y]),cells);
    } else {
      assert.equal(queue.length,1);
      assert.equal(queue[0],child);
      assert.equal(system.motes.length,0);
      assert.ok(Math.abs(1-state.nutrientField[idx]-config.REPRO_RESOURCE_NUTRIENT_DEBIT_PER_OFFSPRING)<1e-6);
      const final = child.getAveragePosition();
      assert.ok(Math.hypot(final.x-site.x,final.y-site.y)<1e-8);
      assert.equal(child.pollenParentId,0);
      assert.equal(child.parentBodyId,1);
    }
  }
});

test('a missing neural core can pass its sensory allele through pollen without sending a learned policy', async t => {
  const sources = new Set();
  for (let stream = 1; stream <= 12 && sources.size < 2; stream++) {
    const fixture = await pair(t, stream, (father, mother) => {
      // Both live controllers have disappeared. The germline still encodes
      // their original tissue, including two distinct learning time scales.
      father.brain.brainNode = mother.brain.brainNode = null;
      father.temporalGene = { mask: 8, rate: 0.13, halfLife: 1 };
      mother.temporalGene = { mask: 4, rate: 0.11, halfLife: 11 };
    }, 33);
    const { pollen, mother, father } = fixture;
    assert.equal(pollen.policy, undefined);
    sources.add(pollen.passesPolicy);
    const expected = { ...(pollen.passesPolicy ? father : mother).temporalGene };
    father.temporalGene.halfLife = 30;
    const child = pollinate(fixture).embryo;
    assert.deepEqual(child.temporalGene, expected);
    const nd = child.brain.brainNode.neuronData;
    assert.deepEqual(nd.temporal.gene, expected);
    assert.ok(nd.temporal.weights.every(x => x === 0));
    assert.equal(nd.inheritedParameters, 0);
  }
  assert.equal(sources.size, 2);
});

test('receiver bins forget a departed parent and accept a new contact across a cell boundary', async t => {
  const { system, population, mother, pollen } = await pair(t);
  pollen.x = 12 * config.GRID_CELL_SIZE + 0.04;
  pollen.vx = pollen.vy = 0;
  position(mother, pollen.x - 0.08, pollen.y);
  pollen.threshold = 1;
  system.step(DT, 1);
  assert.equal(system.stats.pollinated, 0);
  assert.equal(population.pop(), mother);
  pollen.threshold = 0;
  system.step(DT, 1);
  assert.equal(system.stats.pollinated, 0, 'a stale bin must not retain the parent');
  population.push(mother);
  system.step(DT, 1);
  assert.equal(system.stats.pollinated, 1);
  assert.equal(system.motes[0].embryo.parentBodyId, mother.id);
});

test('two grains across a bin corner break equal gaps in population order and respect immediate cooldown', async t => {
  const { population, system, mother, pollen } = await pair(t);
  const edge = 5 * config.GRID_CELL_SIZE;
  position(mother, edge + 0.1, edge + 0.1);
  const twin = decodeBody(encodeBody(mother), {});
  twin.id = 45;
  population.splice(0, population.length, twin, mother);
  Object.assign(pollen, { x: edge - 0.1, y: edge - 0.1, vx: 0, vy: 0 });
  system.motes.push({ ...pollen }, { ...pollen });
  const index = system.prepareReceivers();
  for (const b of population) index(b);
  system.step(DT, 1, null, null, index);
  assert.deepEqual(system.motes.map(m => m.kind), ['seed', 'seed', 'pollen']);
  assert.deepEqual(system.motes.slice(0, 2).map(m => m.embryo.parentBodyId), [twin.id, mother.id]);
  assert.equal(system.stats.pollinated, 2);
  // Clear the bin and rearm both animals elsewhere. No old references can match.
  for (const body of population) {
    body.ticksSinceBirth = body.effectiveReproductionCooldown;
    body.creatureEnergy = body.currentMaxEnergy;
    position(body, edge + 90, edge + 90);
  }
  system.step(DT, 1);
  assert.equal(system.stats.pollinated, 2);
});

test('receptive tissue collected with the grid matches a separate pass through births and release', async () => {
  async function replay(shared) {
    const world = await createBasin({ seed: 7319, rules: 58, gpu: false, scale: 1 });
    try {
      if (!shared) delete world.dispersal.prepareReceivers;
      const hash = createHash('sha256');
      for (let i = 1; i <= 480; i++) {
        world.step();
        if (i % 120 === 0) for await (const block of checkpointFrames(world)) hash.update(block);
      }
      assert.ok(world.dispersal.stats.released > 0);
      assert.ok(world.dispersal.stats.pollinated > 0);
      return hash.digest('hex');
    } finally {
      world.dispose();
    }
  }
  assert.equal(await replay(true), await replay(false));
});

test('surface coupling crosses through dormant pollen and survives a dead donor', async t => {
  const parents = await pair(t, 97, (father, mother) => {
    father.waterCoupling = 0.04;
    mother.waterCoupling = 0.64;
  }, 62);
  // No mutation. The grain took its copy before either parent moved.
  parents.father.waterCoupling = 1;
  const { embryo } = pollinate(parents);
  assert.ok(embryo.waterCoupling >= 0.08 - 1e-12 && embryo.waterCoupling <= 0.32 + 1e-12);
  assert.equal(decodeBody(encodeBody(embryo), {}).waterCoupling, embryo.waterCoupling);
  assert.equal(embryo.exportBlueprint().waterCoupling, embryo.waterCoupling);
});

test('R136 a provisioned embryo can drift through poor water, then root before sinking', async (t) => {
  const fixture = await pair(t, 97, (a, b) => {
    for (const parent of [a, b]) Object.assign(parent.dispersalGenes, { buoyancy: 1, inertia: 0 });
  }, 136);
  const { system, population, fluid, state, mother, pollen } = fixture;
  const before = mother.creatureEnergy;
  const seed = pollinate(fixture);
  const child = seed.embryo, energy = child.creatureEnergy;
  assert.equal(seed.life, null);
  assert.ok(energy > 0 && before - mother.creatureEnergy + pollen.energy > energy);
  assert.equal(seed.settleAt, 256);
  assert.equal(seed.response, 0.08);
  assert.ok(seed.readyAt < 7);
  population.length = 0;
  rebuildSpatialGrid(state, config);
  // Start with no launch impulse. A constant current alone carries it.
  Object.assign(seed, { x: 100, y: 220, vx: 0, vy: 0 });
  state.nutrientField.fill(0);
  fluid.Vx.fill(0.01);
  for (let i = 0; i < 60 * 40; i++) {
    state.simulationStep++;
    assert.equal(system.step(DT, 1).length, 0);
  }
  assert.equal(seed.landed, false);
  assert.ok(seed.x > 339 && seed.x < 340);
  assert.equal(seed.y, 220);
  assert.equal(child.creatureEnergy, energy);
  assert.equal(system.stats.expiredSeeds, 0);
  assert.equal(seed.journey.length, 8);
  state.nutrientField.fill(1);
  let next;
  for (let i = 0; i < 17 && !next; i++) {
    state.simulationStep++;
    const due = system.hasReadySeed(DT);
    [next] = system.step(DT, 1);
    assert.equal(!!next, due);
  }
  assert.equal(next, child);
  assert.equal(next.creatureEnergy, energy);
  assert.ok(seed.landed && seed.age < seed.settleAt);
  const j = system.takeJourney(child);
  assert.equal(j[8], j[12]);
  assert.equal(j[11], 1);
  assert.equal(system.stats.oldestAtSprout, seed.age);
  assert.equal(system.motes.length, 0);
});

test('R136 a landed seed keeps every unit of reserved energy through long shade and crowding', async (t) => {
  const fixture = await pair(t, 97, (a, b) => {
    for (const parent of [a, b]) Object.assign(parent.dispersalGenes, { buoyancy: 0, inertia: 1 });
  }, 136);
  const { system, population, state, mother, fluid } = fixture;
  const seed = pollinate(fixture);
  const energy = seed.embryo.creatureEnergy;
  const ready = seed.readyAt;
  state.lightField.fill(0);
  seed.vx = seed.vy = 0;
  const step = () => { state.simulationStep++; return system.step(DT, 1); };
  for (let i = 0; i < 32; i++) assert.equal(step().length, 0);
  assert.ok(seed.landed && seed.age < ready);
  assert.equal(seed.response, 2.56);
  const { x, y } = seed;
  fluid.Vx.fill(0.4);
  for (let i = 0; i < 60 * 300; i++) assert.equal(step().length, 0);
  assert.equal(seed.x, x);
  assert.equal(seed.y, y);
  assert.equal(seed.embryo.creatureEnergy, energy);
  assert.equal(system.stats.expiredSeeds, 0);
  assert.ok(state.nutrientField.every(x => x === 1));
  state.lightField.fill(1);
  position(mother, x, y);
  rebuildSpatialGrid(state, config);
  for (let i = 0; i < 600; i++) assert.equal(step().length, 0);
  assert.equal(seed.embryo.creatureEnergy, energy);
  assert.ok(state.nutrientField.every(x => x === 1));
  population.length = 0;
  rebuildSpatialGrid(state, config);
  let next;
  for (let i = 0; i < 17 && !next; i++) [next] = step();
  assert.equal(next, seed.embryo);
  assert.equal(next.creatureEnergy, energy);
  assert.equal(system.stats.germinated, 1);
  assert.equal(system.stats.expiredSeeds, 0);
  assert.ok(system.takeJourney(next)[11] > 1000);
  assert.ok(state.nutrientField.some(x => x < 1));
});

test('a dead donor and the recipient independently pass flotation, inertia and reserve access to the seed', async (t) => {
  const outcomes = new Set(), shares = new Set();
  // Release timing also consumes this stream. Exercise a broader fixed
  // sample of crosses while requiring all four independent combinations.
  for (let seed = 97; seed < 129; seed++) {
    const f = await pair(t, seed, (a, b) => {
      Object.assign(a.dispersalGenes, { buoyancy: 0.9, inertia: 0.1, mobilization: .85 });
      Object.assign(b.dispersalGenes, { buoyancy: 0.2, inertia: 0.8, mobilization: .15 });
    });
    f.father.dispersalGenes.buoyancy = 0;
    f.father.dispersalGenes.mobilization = 0;
    const m = pollinate(f);
    const { buoyancy, inertia } = m.embryo.dispersalGenes;
    assert.ok(buoyancy === 0.9 || buoyancy === 0.2);
    assert.ok(inertia === 0.1 || inertia === 0.8);
    shares.add(m.embryo.dispersalGenes.mobilization);
    outcomes.add([buoyancy, inertia].join('/'));
    const direct = {};
    f.system.inherit(direct, m.embryo);
    assert.deepEqual(direct.dispersalGenes, m.embryo.dispersalGenes);
  }
  assert.deepEqual(shares, new Set([.85,.15]));
  assert.equal(outcomes.size, 4);
});

async function openingSite(t, mobilization, sea = false) {
  const f = await pair(t, 97, (a,b) => {
    for (const body of [a,b]) Object.assign(body.dispersalGenes, {buoyancy:1, inertia:0, mobilization});
  }, OPENING_RULES, sea);
  const seed = pollinate(f);
  const {state, system, population} = f;
  population.length = 0;
  rebuildSpatialGrid(state,config);
  Object.assign(seed,{x:100,y:220,vx:0,vy:0,age:seed.readyAt});
  state.lightField.fill(0);
  state.depthField.fill(.96);
  const step = (slots=1) => { state.simulationStep++; return system.step(DT,slots); };
  return {...f,seed,child:seed.embryo,step};
}

test('R137 dark opening debits the folded body once, only after water, space and a slot are available', async t => {
  const {seed,child,step,state,system,population,mother} = await openingSite(t,1);
  const energy = child.creatureEnergy;
  assert.equal(child.dispersalGenes.mobilization,1);
  state.nutrientField.fill(.27);
  for (let i=0;i<18000;i++) assert.equal(step().length,0);
  assert.ok(seed.landed);
  assert.equal(child.creatureEnergy,energy);
  assert.equal(seed.solarWork,0);
  assert.equal(system.stats.expiredSeeds,0);
  position(mother,seed.x,seed.y);
  population.push(mother);
  rebuildSpatialGrid(state,config);
  state.nutrientField.fill(1);
  for (let i=0;i<60;i++) assert.equal(step().length,0);
  population.length=0;
  rebuildSpatialGrid(state,config);
  for (let i=0;i<60;i++) assert.equal(step(0).length,0);
  assert.equal(child.creatureEnergy,energy);
  assert.ok(state.nutrientField.every(n=>n===1));
  const expected=openingQuote(seed,state,config);
  assert.ok(validOpening(expected,child.dispersalGenes,child,config));
  assert.equal(expected.collectors,0);
  assert.equal(expected.paid,expected.work);
  assert.equal(step()[0]?.id,child.id);
  const observation={};
  assert.ok(system.takeJourney(child,observation));
  assert.deepEqual(observation.opening,expected);
  assert.equal(child.creatureEnergy,energy-expected.work);
  assert.deepEqual([...state.nutrientField].filter(n=>n!==1),[Math.fround(1-.28)]);
  assert.equal(step().length,0);
  assert.equal(system.stats.germinated,1);
});

test('R137 collectors prepay an opening without adding edible reserve or consuming light twice', async t => {
  const {seed,child,step,state,system} = await openingSite(t,0);
  const energy = child.creatureEnergy;
  state.lightField.fill(1);
  state.nutrientField.fill(2);
  Object.assign(child.surfaceGenes,{affinity:0,optimum:state.depthField[0]});
  for (let i=0;i<120;i++) assert.equal(step().length,0);
  assert.equal(seed.solarWork,0);
  child.massPoints[0].nodeType = NodeType.PHOTOSYNTHETIC;
  for (let i=0;i<600;i++) assert.equal(step(0).length,0);
  assert.equal(seed.solarWork,child.massPoints.length*config.BASE_NODE_EXISTENCE_COST);
  assert.equal(child.creatureEnergy,energy);
  const q = openingQuote(seed,state,config);
  assert.equal(q.solar,q.work);
  assert.equal(q.limit,0);
  assert.equal(step()[0]?.id,child.id);
  const observation={};
  assert.ok(system.takeJourney(child,observation));
  assert.deepEqual(observation.opening,q);
  assert.equal(child.creatureEnergy,energy);
  assert.ok(state.lightField.every(n=>n===1));
});

test('R137 a wet casing keeps drifting over an unsafe bed but still ruptures on forced descent', async t => {
  const {seed,child,step,state,system} = await openingSite(t,1,true);
  seed.exposure=.9*EXPOSURE_LIMIT;
  assert.ok(validOpening(openingQuote(seed,state,config)));
  const before=child.creatureEnergy;
  assert.equal(step().length,0);
  assert.equal(seed.landed,false);
  assert.equal(child.creatureEnergy,before);
  seed.settleAt=seed.age;
  assert.equal(step().length,0);
  assert.equal(system.stats.ruptured,1);
  assert.equal(system.stats.ruptureEnergy,before);
  assert.equal(system.motes.length,0);
  assert.ok(state.nutrientField.every(n=>n===1));
});
