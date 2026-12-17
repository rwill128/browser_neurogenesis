import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../js/config.js';
import { NodeType as N, EyeTargetType as Eye, MovementType } from '../../js/classes/constants.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointBlocks, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

async function basin(t, rules = 9) {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules });
  t.after(() => w.dispose());
  return w;
}

const chain = [N.EYE, N.EATER, N.SWIMMER, N.NEURON, N.EYE, N.SWIMMER];
function configure(body, roles = chain, cuts = [2]) {
  return withRandomSource(mulberry32(37), () => {
    body.blueprintPoints = roles.map((nodeType, i) => ({
      nodeType, relX: 5 * i, relY: 0, mass: 1, radius: 1, movementType: MovementType.NEUTRAL,
      neuronDataBlueprint: nodeType === N.NEURON ? { hiddenLayerSize: 6 } : null,
      dyeColor: [0, 0, 0], canBeGrabber: false, eyeTargetType: Eye.FOREIGN_BODY_POINT,
      activationIntervalGene: 1, predatorRadiusGene: 2,
    }));
    body.blueprintSprings = roles.slice(1).map((_, i) => ({
      p1Index: i, p2Index: i + 1, restLength: 5, isRigid: false, activationIntervalGene: 1,
    }));
    body._instantiatePhenotypeFromBlueprint(100, 100);
    body._calculateBlueprintRadius();
    body.initializeBrain();
    body.creatureEnergy = Math.min(100, body.currentMaxEnergy);
    body.ticksSinceBirth = 0;
    body.growthCooldownRemaining = 100;
    body.canReproduce = false;
    for (const i of cuts) body.massPoints[i].maxAgeTicks = 1;
    return body;
  });
}

function age(body) {
  const shed = [];
  withRandomSource(mulberry32(98), () => body._finalizeUpdateAndCheckStability(DT,
    (point, energy) => shed.push({ point, energy })));
  return shed;
}

test('loss of a bridge keeps one live mesh and remaps surviving neural and organ links', async t => {
  const w = await basin(t);
  const b = configure(w.population[0]);
  const points = b.massPoints, springs = b.springs, blueprint = structuredClone(b.blueprintPoints);
  const nd = b.brain.brainNode.neuronData;
  const input = nd.policyLayout.inputs.find(s => s.startsWith('seen/' + points[4].policyOrigin + '/'));
  const output = nd.policyLayout.outputs.find(s => s.startsWith(points[5].policyOrigin + '/'));
  nd.weightsIH[0][nd.policyLayout.inputs.indexOf(input)] = 0.31;
  nd.weightsHO[nd.policyLayout.outputs.indexOf(output)][0] = -0.41;
  nd.pendingState = [1];
  nd.sensorPointIndex = 4;
  nd.effectorPointIndex = 1;
  const shed = age(b);
  assert.deepEqual(b.massPoints, points.slice(3));
  assert.deepEqual(b.springs, springs.slice(3));
  assert.equal(b.primaryEyePoint, points[4]);
  assert.equal(b.numEyeNodes, 1);
  assert.equal(b.numEaterNodes, 0);
  assert.equal(b.brain.brainNode, points[3]);
  assert.equal(nd.sensorPointIndex, 1);
  assert.equal(nd.effectorPointIndex, -1);
  assert.equal(nd.pendingState, null);
  assert.equal(nd.weightsIH[0][nd.policyLayout.inputs.indexOf(input)], 0.31);
  assert.equal(nd.weightsHO[nd.policyLayout.outputs.indexOf(output)][0], -0.41);
  assert.deepEqual(b.blueprintPoints, blueprint);
  assert.deepEqual(shed, [{ point: points[0], energy: 20 }, { point: points[1], energy: 20 }]);
  assert.equal(b.creatureEnergy, 60);
  assert.equal(b.currentMaxEnergy, 75);
  assert.equal(b.energyLostToShedding, 40);
});

test('simultaneous cuts break ties by point order even when the brain is lost, and never mint energy', async t => {
  const w = await basin(t);
  const b = configure(w.population[0], [N.EYE, N.SWIMMER, N.EYE, N.NEURON, N.EATER, N.EYE, N.EATER], [2, 5]);
  const points = b.massPoints;
  b.springs.reverse();
  b.creatureEnergy = b.currentMaxEnergy;
  const shed = age(b);
  assert.deepEqual(b.massPoints, points.slice(0, 2));
  assert.equal(b.brain.brainNode, null);
  assert.equal(b.creatureEnergy, 50);
  assert.equal(b.energyLostToShedding, 125);
  assert.deepEqual(shed.map(s => s.energy), [25, 25, 25]);
  assert.ok(points.slice(2).every(p => p.detached));
  for (const p of b.massPoints) p.maxAgeTicks = 2;
  assert.deepEqual(age(b), []);
  assert.equal(b.isUnstable, true);
});

test('ordinary leaf loss produces no fragments, and legacy worlds retain their original split metabolism', async t => {
  const w = await basin(t, 8);
  const b = configure(w.population[0]);
  assert.deepEqual(age(b), []);
  assert.equal(b.massPoints.length, 5);
  assert.equal(b.springs.length, 3);
  assert.equal(b.creatureEnergy, 100);
  const w8 = await basin(t);
  const intact = configure(w8.population[0], chain, [0]);
  assert.deepEqual(age(intact), []);
  assert.equal(intact.massPoints.length, 5);
  assert.equal(intact.springs.length, 4);
  assert.equal(intact.creatureEnergy, 100);
});

function place(body, item) {
  const grid = Array.from({ length: config.GRID_COLS * config.GRID_ROWS }, () => []);
  const cell = Math.floor(100 / config.GRID_CELL_SIZE);
  grid[cell + config.GRID_COLS * cell].push(item);
  body.setSpatialGrid(grid);
}

test('later predators and eyes cannot contact the survivor via a stale tick-start bucket', async t => {
  const w = await basin(t);
  const b = configure(w.population[0]);
  const [old] = b.massPoints;
  const predator = configure(w.population[1], [N.PREDATOR, N.EYE], []);
  predator.lightField.fill(1);
  predator.massPoints[0].currentExertionLevel = 1;
  place(predator, { type: 'softbody_point', pointRef: old, bodyRef: b });
  predator._updateEyeNodes(w.fluid, predator.lightField);
  assert.ok(predator.primaryEyePoint.seesTarget);
  age(b);
  predator._updateEyeNodes(w.fluid, predator.lightField);
  assert.equal(predator.primaryEyePoint.seesTarget, false);
  age(predator);
  assert.equal(b.creatureEnergy, 60);
  assert.equal(predator.energyGainedFromPredation, 0);
});

async function digest(w) {
  const hash = createHash('sha256');
  for await (const block of checkpointBlocks(w)) hash.update(block);
  return hash.digest('hex');
}

test('real drifting tissue survives a checkpoint, replays identically, and pays at most its debit once', async t => {
  const w = await basin(t);
  const b = configure(w.population[0]);
  w.step();
  const debris = w.state.particles.filter(p => p.detritusEnergy !== undefined);
  assert.equal(debris.length, 2);
  assert.equal(debris[0].detritusEnergy + debris[1].detritusEnergy, b.energyLostToShedding);
  const snapshot = await new Response(saveStream(w)).blob();
  for (let i = 0; i < 4; i++) w.step();
  const expected = await digest(w);
  const restored = await loadStream(snapshot.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  for (let i = 0; i < 4; i++) restored.step();
  assert.equal(await digest(restored), expected);
  const food = restored.state.particles.find(p => p.detritusEnergy > 0 && !p.isEaten);
  const eater = configure(restored.population[1], [N.EATER], []);
  food.pos.copyFrom(eater.massPoints[0].pos);
  place(eater, { type: 'particle', particleRef: food });
  eater.nutrientField.fill(4);
  eater.creatureEnergy = 0;
  const prior = eater.energyGainedFromEating;
  age(eater);
  age(eater);
  assert.ok(food.isEaten);
  assert.equal(eater.creatureEnergy, food.detritusEnergy);
  assert.equal(eater.energyGainedFromEating, prior + food.detritusEnergy);
});

test('a full particle pool dissipates the lost store instead of refunding it to the survivor', async t => {
  const w = await basin(t);
  const b = configure(w.population[0]);
  const ceiling = config.PARTICLE_POPULATION_CEILING;
  config.PARTICLE_POPULATION_CEILING = 0;
  try { w.step(); } finally { config.PARTICLE_POPULATION_CEILING = ceiling; }
  assert.equal(b.massPoints.length, 3);
  assert.ok(b.energyLostToShedding > 0);
  assert.equal(w.state.particles.some(p => p.detritusEnergy !== undefined), false);
});
