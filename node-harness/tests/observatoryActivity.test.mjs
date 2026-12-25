import { appetiteKeys } from '../../sim-server/public/observatory/appetiteWatch.mjs';
import { habitatKeys } from '../../sim-server/public/observatory/habitatWatch.mjs';
import { forkKeys } from '../../sim-server/public/observatory/shaftForkView.mjs';
import { segmentKeys } from '../../sim-server/public/observatory/segmentView.mjs';
import { affinityKeys } from '../../sim-server/public/observatory/affinityView.mjs';
import { linkKeys } from '../../sim-server/public/observatory/linkView.mjs';
import { setMotorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { inspectMemory, memoryPanel, pinnedNeuron } from '../../sim-server/public/observatory/neuralView.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { observeLife, activityFlags, filters, rangeActivities, rangeActivity } from '../../sim-server/public/observatory/activity.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView, geometryBytes } from '../../sim-server/public/observatory/viewPacket.mjs';
import { formColor, palette, pigment } from '../../sim-server/public/observatory/pigment.mjs';
const make = (id, regionId = 0) => ({ id, generation: 1, observation: { regionId, lastMeal: -100 } });
const active = { point: { branchDepth: 1 } };
test('filtering uses independent observations, with meals expiring after a simulated second', () => {
  const b = make(0);
  const world = { tick: 60, population: [b] };
  const count = (name) => observeLife(world, name).count;
  for (const [key] of filters) assert.equal(count(key), key === 'all' ? 1 : 0);
  b.massPoints = [[6, 0, 5], [3, 0, 7], [0, 0, 2], [-2, 2, 2], [-2, -2, 2]]
    .map(([x, y, nodeType]) => ({ pos: { x, y }, radius: 1, nodeType }));
  b.springs = [[0, 1], [1, 2], [2, 3], [2, 4]]
    .map(([a, c]) => ({ p1: b.massPoints[a], p2: b.massPoints[c] }));
  for (const point of b.massPoints) setMotorFlow(point, 0, -0.1);
  b.pollenParentId = 2;
  b.parentBodyId = 1;
  world.living = new Map([[1, { ...make(1), parentBodyId: 2 }], [2, make(2)]]);
  b.hinged = true;
  b.importedRole = b.combinedRoles = true;
  assert.equal(count('elastic'), 0);
  b.elastic = true;
  b.changedCommand = true;
  b.imageChange = true;
  b.poseChange = true;
  world.rules = 113;
  assert.equal(count('imageChange'), 0);
  assert.equal(count('poseChange'), 0);
  world.rules = 114;
  assert.equal(count('imageChange'), 1);
  assert.equal(count('poseChange'), 1);
  b.slipChange = true;
  world.rules = 123;
  assert.equal(count('slipChange'), 0);
  world.rules = 124;
  assert.equal(count('slipChange'), 1);
  b.pressureShift = true;
  world.rules = 125;
  assert.equal(count('pressureShift'), 0);
  world.rules = 126;
  assert.equal(count('pressureShift'), 1);
  b.grainCaught = true;
  b.mealLesson = true;
  world.rules = 133;
  assert.equal(count('mealLesson'), 0);
  assert.equal(count('grainCaught'), 0);
  world.rules = 134;
  assert.equal(count('mealLesson'), 1);
  assert.equal(count('grainCaught'), 1);
  assert.equal(count('grainMissed'), 0);
  b.mouthForecast = true;
  assert.equal(count('mouthForecast'), 0);
  world.rules = 135;
  assert.equal(count('mouthForecast'), 1);
  b.mouthOutlook = true;
  assert.equal(count('mouthOutlook'), 0);
  world.rules = 136;
  assert.equal(count('mouthOutlook'), 1);
  assert.equal(count('received'), 0);
  b.inheritedCommand = true;
  b.growthGenome = { growthProgram: [{ op: 'GROW', site: { id: 'site-0-0' }, patternPeriod: 2 }] };
  b.growthProgramState = { growRemaining: 3, siteUses: new Map([['site-0-0', 3]]) };
  b.multiSite = true;
  b.largeBuild = true;
  b.unequalBrace = true;
  b.joinedBuilds = true;
  b.strokeActivity = 2;
  b.variedTurns = true;
  b.dispersed = true;
  b.restoredCore = true;
  b.planChange = {scale:1.04};
  assert.equal(count('reshaped'),1);
  assert.equal(count('reshapedLearned'),0);
  b.massPoints[0].impactLoad = 0;
  b.massPoints[1].shellHit = world.tick - 24;
  b.massPoints[1].shell = .01;
  assert.equal(count('shellHit'), 1);
  assert.equal(count('shellBreach'), 0);
  b.massPoints[1].shell = 0;
  b.reefGrips = 1;
  b.maturation = { active };
  b.observation.lastMeal = 1;
  b.observation.resistantCoat = 0.3;
  assert.equal(count('seedSight'), 0);
  b.seesSeed = true;
  assert.equal(count('seedMeal'), 0);
  b.observation.seedIntake = 0.02;
  assert.equal(count('survivedSeed'), 0);
  b.observation.seedBite = { tick: 1, eater: 0, provision: 20, remaining: 15 };
  b.brain = {
    brainNode: {
      neuronData: {
        inheritedLearning: 0.03,
        learningUpdates: 0,
        deferredChanges: 7,
        localMemory: { rows: [{}] },
      },
    },
  };
  b.muscles = [{ activation: 0.8, muscleTension: 4 }];
  // Growth strokes and a shell hit are present. There is no paired bite record, inherited frame or depth map.
  for (const [key] of filters)
    assert.equal(count(key), [...segmentKeys,'activeSpine',...forkKeys,...affinityKeys.keys(),...linkKeys,...habitatKeys.keys(),...appetiteKeys.keys(),'spacingNear','spacingFar','spacingLike','spacingUnlike','preyMeal','preyMajority','lodgedMeal','oppositeTouch','growthReturn','mountedStroke','sharedSupport','tipSupport','claspFamily','familyCleaning','childOfGrip','pulling','pushing','fieldBoth','fieldGrip','adaptiveBrain', 'adaptiveRhythm', 'adaptiveNoNeurons', 'adaptiveLearned', 'adaptiveInherited', 'mirroredArms', 'radialArms', 'matchingArms', 'thornArms', 'duplicatedArm', 'extraRay', 'armBuds', 'armCarrier', 'armRoles', 'pastLifespan', 'extraRenewal', 'advancedBud', 'inheritedSequence', 'livingStages', 'waitingPolicy', 'lateController', 'viaSeed', 'viaPollen', 'localChild', 'deepWater', 'hasFoot', 'footPush', 'mouthOnly', 'fangOnly', 'mouthAndFang', 'filterOpen', 'filterLoaded', 'filterFed', 'filterTorn', 'fouled', 'angledFang', 'facingFangs', 'thorn', 'surfaceThorn', 'dryThorn', 'chargedThorn', 'venomLoad', 'kinFang', 'sparedRelative', 'fangBrace', 'fangWithdrawn', 'fangWorn', 'fangStrain', 'fangPoison', 'toxinStored', 'selfHit', 'selfWound', 'clasped', 'claspTip', 'claspGiving', 'claspSeveral', 'claspLinked', 'claspDifferent', 'claspReceiving', 'claspMotorIn', 'claspBoth', 'birthTurn', 'claspOpposing', 'claspCleaning', 'claspWashDye', 'claspWashOut', 'claspWashIn', 'claspWashBoth', 'claspReturn', 'claspCleaned', 'hardened', 'gripNetSent', 'gripNetReceived', 'gripAboveMeals', 'gripCleanReturn', 'gripCleanedAttacker', 'gripMutualWash', 'gripFamilyWash', 'gripWounds', 'parentGrip', 'parentReversal', 'dimSight', 'dyeLoss', 'dyeSignal', 'mixedEyes', 'splitSight', 'seenMeal', 'bearingShift', 'uptakeShift', 'grainMissed', 'biteInputs', 'biteCommands', 'dimSprout', 'deepSprout', 'reserveSprout', 'familyMeals', 'offshoreMeals', 'multiSense', 'fringeMotor', 'traceMotor', 'fangMotor'].includes(key) ? 0 : 1, key);
  assert.equal(observeLife(world).learners, 0);
  b.energyGainedFromPredation=10;
  b.energyGainedFromPhotosynthesis=6;
  b.energyGainedFromEating=4;
  assert.equal(count('preyMeal'),1);
  assert.equal(count('preyMajority'),0);
  b.energyGainedFromPredation++;
  assert.equal(count('preyMajority'),1);
  assert.equal(count('lodgedMeal'),0);
  world.biteFlow={since:0,rows:[{a:b.id,b:1,embeddedGain:1}]};
  assert.equal(count('lodgedMeal'),1);
  world.biteFlow=undefined;
  world.tick++;
  assert.equal(count('seedMeal'), 1);
  assert.equal(count('meal'), 0);
  assert.equal(count('shellHit'), 0);
  assert.equal(count('shellBreach'), 0);
  b.maturation.active = { point: {} };
  assert.equal(count('growing'), 1);
  assert.equal(count('branch'), 0);
  b.maturation.active = null;
  assert.equal(count('growing'), 0);
  b.muscles[0].muscleTension = 0;
  assert.equal(count('muscle'), 0);
  b.muscles[0] = { activation: 0.001, muscleTension: 1 };
  assert.equal(count('muscle'), 0);
});

test('cycle across live matches in both directions of the ID wrap and handle an empty region', () => {
  const world = { tick: 10, population: [make(35, 1), make(13), make(20), make(0)] };
  const match = (id, next = false, r = 0) => observeLife(world, 'all', r, id, next).body?.id;
  assert.equal(match(0), 0);
  assert.equal(match(0, true), 13);
  assert.equal(match(13, true), 20);
  assert.equal(match(20, true), 0);
  assert.equal(match(13, true, null), 20);
  assert.equal(match(20, true, null), 35);
  assert.equal(match(35, true, 1), 35);
  assert.equal(match(null, false, 2), undefined);
  world.population.splice(1, 1);
  assert.equal(match(13), 20);
  world.population.reverse();
  assert.equal(match(0, true), 20);
});

test('observation bits follow live frames through transfer, reuse, load and loss without sending a body plan', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 19, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0],
    p = b.massPoints.at(-1);
  const send = (old, legacy = false) => {
    const { packet, transfer } = packView(w, null, old?.buffers, { exactGeometry: true });
    if (legacy) {
      delete packet.counts.ranges;
      const before = geometryBytes(packet.counts);
      delete packet.counts.activities;
      assert.equal(before - geometryBytes(packet.counts), w.population.length);
    }
    return unpackView(structuredClone(packet, { transfer }), old);
  };
  p.branchDepth = 1;
  b.maturation = { active: { point: p } };
  b.muscles = [{ activation: 0.3, muscleTension: 0.1 }];
  let v = send();
  const seen = v.living.get(b.id);
  assert.equal(v.development, null);
  assert.ok(!('maturation' in seen));
  assert.ok(!('muscles' in seen));
  assert.equal(seen.activityFlags, activityFlags(b));
  for (const [key] of filters) assert.equal(observeLife(v, key).count, observeLife(w, key).count, key);
  v = send(v, true);
  assert.equal(v.living.get(b.id).activityFlags, 0);
  v = send(v);
  assert.equal(observeLife(v, 'branch').body.id, b.id);
  b.maturation = null;
  b.muscles = null;
  v = send(v);
  assert.equal(v.living.get(b.id), seen);
  assert.equal(seen.activityFlags, 0);
  assert.equal(observeLife(v, 'branch').count, 0);
});

test('color and growth inheritance share one byte and survive reusable views independently', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 24, gpu: false });
  t.after(() => w.dispose());
  const b = w.population.find((b) => b.brain?.brainNode?.neuronData);
  const nd = b.brain.brainNode.neuronData;
  // A re-expressed innate channel alone is not a learned transfer.
  Object.assign(nd, { deferredTransfers: 11, deferredChanges: 0, inheritedLearning: 0 });
  assert.equal(observeLife(w, 'developed').count, 0);
  assert.equal(observeLife(w, 'transfer').count, 0);
  nd.deferredChanges = 7;
  nd.deferredMotorChanges = 4;
  assert.ok(palette.length <= 15, 'reserve upper nibble zero for legacy packets');
  const send = (old, legacy = false) => {
    const { packet } = packView(w, b.id, old?.buffers, { exactGeometry: true });
    if (legacy) {
      // Legacy displays had no ID plane after the activity bytes.
      delete packet.counts.ranges;
      const { activities } = packet.counts;
      const tail = new Uint8Array(packet.buffers[1], geometryBytes(packet.counts) - activities, activities);
      for (let i = 0; i < tail.length; i++) tail[i] &= 7;
    }
    return unpackView(packet, old);
  };
  let v;
  for (let i = 0; i < palette.length; i++) {
    b.observation.descent = { ...b.observation.descent, form: palette.length + i };
    v = send(v);
    const seen = v.living.get(b.id);
    assert.equal(seen.lineageRootId, b.lineageRootId);
    assert.equal(formColor(b), palette[i]);
    assert.equal(formColor(seen), palette[i]);
    assert.equal(observeLife(v, 'developed').body, seen);
    assert.equal(observeLife(v, 'transfer').body, seen);
    assert.equal(observeLife(v).transmitted, 1);
    const detail = seen.brain.brainNode.neuronData;
    assert.equal(detail.deferredChanges, 7);
    assert.equal(detail.deferredMotorChanges, 4);
    assert.equal(detail.deferredTransfers, 11);
    assert.ok(!('pendingGrowth' in detail));
  }
  nd.inheritedLearning = 0.2;
  assert.equal(observeLife(w).transmitted, 1);
  v = send(v, true);
  assert.equal(formColor(v.living.get(b.id)), pigment(b.lineageRootId));
  assert.equal(observeLife(v, 'developed').count, 0);
  assert.equal(observeLife(v, 'transfer').count, 1);
});

test('local memory finder and cell pins follow selected archived geometry without sending weights', async (t) => {
  const w = await createBasin({ seed: 42, scale: 1, rules: 25, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 217; i++) w.step();
  const match = observeLife(w, 'distributed');
  assert.ok(match.count > 0);
  const b = match.body,
    nd = b.brain.brainNode.neuronData;
  const local = nd.localMemory;
  const raw = inspectMemory(b);
  assert.ok(raw.length > 1);
  assert.deepEqual(raw[0].values, nd.hiddenState);
  assert.notEqual(raw[0].values, nd.hiddenState);
  assert.deepEqual(
    raw.slice(1).flatMap((c) => c.values),
    local.now,
  );
  const send = (selected, previous) => {
    const { packet } = packView(w, selected, previous?.buffers);
    return unpackView(packet, previous);
  };
  let v = send(null);
  assert.equal(v.development, null);
  assert.equal(observeLife(v, 'distributed').count, match.count);
  const seen = v.living.get(b.id);
  assert.equal(pinnedNeuron(v, seen, raw[0].key), null);
  v = send(b.id, v);
  assert.deepEqual(v.development.memory, raw);
  const data = seen.brain.brainNode.neuronData;
  assert.equal(data.localUnitCount, local.rows.length);
  assert.ok(!('localMemory' in data || 'hiddenState' in data));
  for (const cell of raw) {
    assert.deepEqual(Object.keys(cell).sort(), ['index', 'key', 'values']);
    assert.equal(pinnedNeuron(w, b, cell.key), b.massPoints[cell.index]);
    assert.equal(pinnedNeuron(v, seen, cell.key), seen.massPoints[cell.index]);
  }
  const html = memoryPanel(raw, raw[1].key);
  assert.equal(html.match(/aria-pressed="true"/g).length, 1);
  assert.doesNotMatch(html, /NaN|Infinity/);
  assert.equal(pinnedNeuron(v, seen, 'neuron-missing'), null);
  // Deselect before the next frame. Old pins cannot target a different organism.
  v = send(null, v);
  assert.equal(pinnedNeuron(v, seen, raw[1].key), null);
  delete nd.localMemory;
  v = send(b.id, v);
  assert.equal(observeLife(v, 'distributed').count, match.count - 1);
  assert.equal(v.development.memory.length, 1);
  assert.equal(data.localUnitCount, 0);
});

test('two forms can compare overlapping observations with stable examples in a restricted neighborhood', () => {
  const zero = make(0), large = make(2 ** 42 + 111), other = make(42);
  zero.changedCommand = large.changedCommand = true;
  large.reefGrips = 1;
  other.observation.lastMeal = 111;
  large.observation.lastMeal = 110;
  const population = [large, other, zero];
  const world = { tick: 170, population, living: new Map(population.map(b => [b.id, b])) };
  function lookup(group, kind) {
    const i = rangeActivities.findIndex(([key]) => key === kind);
    const { counts, examples, n } = rangeActivity(world, group);
    return [n, counts[i], examples[i]];
  }
  const group = [large, { id: 999 }, zero];
  assert.deepEqual(lookup(group, 'response'), [2, 2, 0]);
  assert.deepEqual(lookup(group, 'grip'), [2, 1, large.id]);
  assert.deepEqual(lookup(group, 'meal'), [2, 0, null]);
  assert.deepEqual(lookup([other], 'meal'), [1, 1, 42]);
  assert.deepEqual(lookup([], 'meal'), [0, 0, null]);
  world.living.delete(0);
  assert.deepEqual(lookup(group, 'response'), [1, 1, large.id]);
});

test('the displayed activity comparison agrees with the live finder, without inventing flow after loading', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 43 });
  t.after(() => w.dispose());
  const initial = unpackView(packView(w).packet);
  assert.equal(initial.motorStep, false);
  for (let i = 0; i < 27; i++) w.step();
  const v = unpackView(packView(w).packet, initial);
  assert.equal(v.motorStep, true);
  const expected = rangeActivity(w, w.population);
  assert.deepEqual(rangeActivity(v, v.population), expected);
  for (let i = 0; i < rangeActivities.length; i++) {
    const [kind] = rangeActivities[i];
    assert.equal(expected.counts[i], observeLife(w, kind).count, kind);
  }
});
