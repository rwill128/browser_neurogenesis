import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { NodeType as N } from '../../js/classes/constants.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import config from '../../js/config.js';

async function basin(t, rules) {
  const w = await createBasin({ gpu: false, rules, seed: 231 });
  w.state.nutrientField.fill(1);
  t.after(() => w.dispose());
  return w;
}

function singleTissue(b, role) {
  for (const p of b.blueprintPoints) p.nodeType = role;
  b.blueprintSprings = b.blueprintPoints.slice(1).map((_, i) => ({ p1Index: i, p2Index: i + 1 }));
}

test('inherited organs are not a condition of admission, but disconnected blueprints still fail', async t => {
  const w = await basin(t, 10);
  const b = w.population[0];
  for (const role of [N.PHOTOSYNTHETIC, N.EYE, N.NEURON]) {
    singleTissue(b, role);
    assert.ok(b._evaluateBlueprintViability().ok);
  }
  b.blueprintSprings.at(-1).p2Index = 0;
  assert.equal(b._evaluateBlueprintViability().reasons.structure, true);
});

test('old worlds keep the organ requirements even after opening a new world', async t => {
  await basin(t, 10);
  const w = await basin(t, 9);
  const b = w.population[0];
  for (const p of b.blueprintPoints) p.nodeType = N.PHOTOSYNTHETIC;
  const { reasons } = b._evaluateBlueprintViability();
  assert.ok(reasons.actuator && reasons.diversity);
  assert.ok(!reasons.harvest && !reasons.structure);
});

function attempt(w, siblings, reject, limit = siblings) {
  const b = w.population[0];
  const trials = [], admitted = [];
  b.canReproduce = true;
  b.failedReproductionCooldown = 0;
  b.creatureEnergy = b.currentMaxEnergy;
  b.numOffspring = siblings;
  const reproductionIndex = {
    population: w.population,
    countNearby: () => 0,
    isSpotClear: () => true,
  };
  const birthSpace = {
    clear(child) {
      const p = child.massPoints[0];
      trials.push({ child, pos: { ...p.pos }, dx: p.pos.x - p.prevPos.x, dy: p.pos.y - p.prevPos.y });
      return !reject(trials.length);
    },
    reserve(child) { admitted.push(child); },
  };
  const children = withRandomSource(mulberry32(6), () => b.reproduce({ maxOffspring: limit, reproductionIndex, birthSpace }));
  return { trials, admitted, children };
}

test('blocked sites move the same embryo, a new sibling gets its own body and network', async t => {
  const w = await basin(t, 10);
  const { trials, children, admitted } = attempt(w, 2, n => n < 3);
  assert.equal(children.length, 2);
  assert.equal(trials.length, 4);
  for (const trial of trials.slice(0, 3)) {
    assert.equal(trial.child, children[0]);
    assert.equal(trial.dx, trials[0].dx);
    assert.equal(trial.dy, trials[0].dy);
  }
  assert.notDeepEqual(trials[0].pos, trials[1].pos);
  assert.equal(trials[3].child, children[1]);
  assert.notEqual(children[0], children[1]);
  assert.notEqual(children[0].brain, children[1].brain);
  assert.deepEqual(admitted, children);
});

test('failure to find space incurs no birth transfer or landing debit', async t => {
  const w = await basin(t, 10);
  const { trials, children, admitted } = attempt(w, 1, () => true);
  assert.equal(trials.length, config.OFFSPRING_PLACEMENT_ATTEMPTS);
  assert.equal(new Set(trials.map(t => t.child)).size, 1);
  assert.equal(admitted.length + children.length, 0);
  const b = w.population[0];
  assert.equal(b.creatureEnergy, b.currentMaxEnergy);
  assert.equal(b.reproductionResourceDebitApplied, 0);
});

test('in historical rules each retry consumes a fresh constructor', async t => {
  const w = await basin(t, 9);
  const { trials } = attempt(w, 1, () => true);
  assert.equal(new Set(trials.map(t => t.child)).size, config.OFFSPRING_PLACEMENT_ATTEMPTS);
});

test('an unspecified slot limit differs from zero in direct calls', async t => {
  const w = await basin(t, 10);
  assert.equal(attempt(w, 1, () => false, 0).trials.length, 0);
  assert.equal(attempt(w, 1, () => false, null).children.length, 1);
});
