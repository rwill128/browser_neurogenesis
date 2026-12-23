import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { bodyFields, bodyPrefix, forgetRegeneration, reserveBody } from '../../sim-server/public/full-sim/js/classes/bodySlots.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import config from '../../js/config.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { saveWorldStateSnapshot } from '../../js/engine/worldPersistence.mjs';
import { Brain } from '../../js/classes/Brain.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

// Build an ordinary sparse instance of the original wire layout. Giving the
// brain a back-reference checks that a reader registers an instance before
// visiting its fields. No generated layouts or setters are used by this oracle.
function sparse(type, fields) {
  const b = Object.create(type);
  for (const name of fields)
    Object.defineProperty(b, name, {
      value: undefined,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  b.massPoints = [];
  b.springs = [];
  b.brain = Object.assign(Object.create(Brain.prototype), { softBody: b, brainNode: null });
  return b;
}

test('family history and birth notes use the layout of the actual specimen', async (t) => {
  const records = [];
  for (const rules of [1, 13, 14, 27, 28, 32, 33]) {
    const w = await createBasin({ seed: 1321, rules, gpu: false });
    try {
      const b = w.population[0];
      const fields = bodyFields(b);
      const end = rules < 14 ? -1 : rules < 28 ? 139 : rules < 33 ? 140 : 141;
      assert.equal(fields.includes('temporalGene'), rules >= 33);
      assert.equal(bodyPrefix(fields), end);
      assert.equal(fields.includes('planChange'), rules >= 28);
      records.push({ fields, end, bytes: encodeBody(b) });
    } finally {
      w.dispose();
    }
  }
  const w = await createBasin({ seed: 1321, rules: 28, gpu: false });
  t.after(() => w.dispose());
  for (const { fields, end, bytes } of records) {
    const b = decodeBody(bytes, w.state);
    assert.equal(bodyPrefix(bodyFields(b)), end);
    assert.deepEqual(bodyFields(b), fields);
    assert.equal(Object.hasOwn(b, 'energyLostToShedding'), end > 0);
    assert.deepEqual(encodeBody(b), bytes);
  }
  let seed;
  for (let i = 0; i < 300 && !seed; i++) {
    w.step();
    seed = w.dispersal.motes.find((m) => m.kind === 'seed' && m.embryo.planChange?.joint);
  }
  assert.ok(seed);
  const b = seed.embryo;
  const bytes = encodeBody(b);
  const copy = decodeBody(bytes, w.state);
  assert.equal(bodyPrefix(bodyFields(copy)), 140);
  assert.deepEqual(copy.planChange, b.planChange);
  assert.deepEqual(copy.seedParents, b.seedParents);
  assert.deepEqual(bodyFields(copy), bodyFields(b));
  assert.deepEqual(encodeBody(copy), bytes);
});

test('different ages, dormant seeds and later events retain exact sparse body bytes', async (t) => {
  const world = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => world.dispose());
  const founder = world.population[0];
  const fields = bodyFields(founder),
    end = bodyPrefix(fields);
  assert.ok(end > 0);
  const keys = fields.slice(0, end);
  const unassigned = 'energyLostToShedding';
  assert.ok(Object.hasOwn(founder, unassigned));
  assert.ok(!fields.includes(unassigned));
  for (const type of [Object.getPrototypeOf(founder), SoftBody.prototype]) {
    for (const events of [
      [],
      ['preyPredatedThisTick', 'energyTransferredToOffspring', 'observation'],
      ['rlBufferRemapsDueToTopology', 'energyLostToShedding', 'observation', 'reefGrips'],
      ['policyParentId', 'dispersalGenes', 'pollenParentId', 'pollenRootId', 'seedParents'],
    ]) {
      const original = sparse(type, keys);
      for (const name of events) original[name] = name === 'seedParents' ? [original] : -0;
      const bytes = encodeBody(original);
      const copy = withRandomSource(
        () => assert.fail('restore drew RNG'),
        () => decodeBody(bytes, world.state),
      );
      assert.equal(Object.getPrototypeOf(copy), type);
      assert.deepEqual(bodyFields(copy), Object.keys(original));
      assert.equal(copy.brain.softBody, copy);
      if (events.includes('seedParents')) assert.equal(copy.seedParents[0], copy);
      assert.deepEqual(encodeBody(copy), bytes);
      for (const body of [original, copy]) {
        body.observation = undefined;
        body.extra = body;
        body.reefContacts = [];
        body.secondExtension = null;
        body.energyCostFromMuscleWork = 0.09;
        body.reefContacts.push(body.observation);
        body.energyLostToShedding = 8;
      }
      assert.deepEqual(bodyFields(copy), Object.keys(original));
      assert.deepEqual(encodeBody(copy), encodeBody(original));
      const next = decodeBody(encodeBody(copy), world.state);
      assert.deepEqual(Object.keys(next), Object.keys(original));
      assert.deepEqual(encodeBody(next), encodeBody(original));
    }
  }
});

test('repeat injuries retain the archive order from before repair plans had reserved slots', () => {
  function specimen(fields = []) {
    const b = { _tempVec3: null };
    reserveBody(b, ['_tempVec3', ...fields], 1);
    return b;
  }
  // Seed 1321, Archipelago 8×. The first repair charges a new budget,
  // remembering the position of the plan even while the wound is closed.
  const b = specimen();
  const layout = Reflect.ownKeys(b);
  b.regeneration = {};
  b.autonomousInvestment = 2;
  forgetRegeneration(b);
  assert.deepEqual(bodyFields(b), ['_tempVec3', 'autonomousInvestment']);
  assert.equal(b.regeneration, undefined);
  b.regeneration = {};
  assert.deepEqual(bodyFields(b), ['_tempVec3', 'regeneration', 'autonomousInvestment']);
  assert.deepEqual(Reflect.ownKeys(b), layout);
  // A meal was also an ordinary extension. By itself it did not record
  // the position of a plan. Encoding the body must not change that.
  const grazer = specimen();
  grazer.regeneration = {};
  grazer.nectarEaten = 1;
  assert.deepEqual(bodyFields(grazer), ['_tempVec3', 'regeneration', 'nectarEaten']);
  forgetRegeneration(grazer);
  grazer.regeneration = {};
  assert.deepEqual(bodyFields(grazer), ['_tempVec3', 'nectarEaten', 'regeneration']);
  // Either extension in a restored header previously forced sparse storage.
  for (const field of ['regeneration', 'nectarEaten']) {
    const copy = specimen([field]);
    if (field === 'nectarEaten') copy.nectarEaten = 1;
    copy.regeneration = {};
    copy.autonomousInvestment = 2;
    forgetRegeneration(copy);
    copy.regeneration = {};
    assert.deepEqual(bodyFields(copy).slice(-2), ['autonomousInvestment', 'regeneration']);
  }
});

test('a healed wound leaves no invisible slot for another injury after a save on rules 195', () => {
  const body = { _tempVec3: null };
  reserveBody(body, ['_tempVec3'], 1);
  body.regeneration = {};
  body.maturation = null;
  forgetRegeneration(body, 195);
  const restored = { _tempVec3: null };
  reserveBody(restored, bodyFields(body), 1);
  restored.maturation = null;
  for (const b of [body, restored]) b.regeneration = {};
  assert.deepEqual(bodyFields(body), ['_tempVec3', 'maturation', 'regeneration']);
  assert.deepEqual(bodyFields(body), bodyFields(restored));
});

test('unknown tail fields or early optional fields retain ordinary sparse keys and descriptors', async (t) => {
  const world = await createBasin({ seed: 19, scale: 1, gpu: false });
  t.after(() => world.dispose());
  const fields = bodyFields(world.population[0]);
  const keys = fields.slice(0, bodyPrefix(fields));
  for (const record of [
    [...keys, 'furtherTrait', 'maturation'],
    [...keys.filter((k) => k !== 'muscles'), 'maturation'],
    ['maturation', ...keys],
    ['id', 'massPoints', 'springs', 'brain', '_tempVec1', '_tempVec2', '_tempVec3'],
  ]) {
    const b = sparse(SoftBody.prototype, record);
    const bytes = encodeBody(b);
    const copy = decodeBody(bytes, world.state);
    assert.deepEqual(Reflect.ownKeys(copy), record);
    for (const key of record) assert.ok(Object.getOwnPropertyDescriptor(copy, key).writable);
    assert.deepEqual(encodeBody(copy), bytes);
  }
});

test('a reserved slot is absent from spreads until explicitly copied with the sparse field list', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0];
  const key = 'energyLostToShedding';
  assert.equal(b[key], undefined);
  // Reflection sees the internal accessor. Its presence conveys no biological state.
  assert.ok(key in b && Object.hasOwn(b, key));
  assert.ok(!Object.keys(b).includes(key));
  const dest = { [key]: 17 };
  Object.assign(dest, b);
  assert.equal(dest[key], 17);
  assert.ok(!(key in { ...b }));
  Object.assign(b, { [key]: undefined });
  assert.ok(bodyFields(b).includes(key));
  b[key] = 13;
  const copy = Object.fromEntries(bodyFields(b).map((k) => [k, b[k]]));
  assert.equal(copy[key], 13);
  assert.equal(copy.observation, b.observation);
  const snapshot = saveWorldStateSnapshot({
    worldState: { ...w.state, softBodyPopulation: [b], particles: [] },
    configOrViews: config,
  });
  const saved = snapshot.world.softBodies[0].state;
  assert.equal(saved[key], 13);
  assert.equal(saved.observation.change, b.observation.change);
  assert.ok(!Object.hasOwn(saved, 'pollenParentId'));
});

test('an edited optional slot can be deleted, redefined or copied without stale wire values', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0];
  b.energyLostToShedding = 1;
  Object.defineProperty(b, 'energyLostToShedding', { enumerable: true });
  assert.equal(decodeBody(encodeBody(b), w.state).energyLostToShedding, 1);
  assert.equal(b.energyLostToShedding, 1);
  delete b.energyLostToShedding;
  assert.ok(!bodyFields(b).includes('energyLostToShedding'));
  b.editorExtension = true;
  b.energyLostToShedding = 2;
  b.energyTransferredToOffspring = 3;
  assert.deepEqual(bodyFields(b).slice(-3), [
    'editorExtension',
    'energyLostToShedding',
    'energyTransferredToOffspring',
  ]);
  const bytes = encodeBody(b);
  const copy = decodeBody(bytes, w.state);
  assert.equal(copy.energyLostToShedding, 2);
  assert.deepEqual(encodeBody(copy), bytes);
});

test('a restored parent produces the same mutated structure and inherited controller as its live peer', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  for (let tick = 0; tick < 16; tick++) w.step();
  const parent = w.population.find((b) => b.brain.brainNode?.neuronData);
  parent.pointAddChance = 0.5;
  Object.assign(parent.growthGenome.growthPlan, { appendageBias: 1, branchDepthCap: 5 });
  const original = encodeBody(parent);
  const restored = decodeBody(original, w.state);
  const child = (p, i) => withRandomSource(mulberry32(781 + i), () => new SoftBody(2000 + i, 100, 100, p));
  let added = 0;
  for (let i = 0; i < 24; i++) {
    const a = child(parent, i),
      b = child(restored, i);
    added += a.blueprintPoints.length > parent.blueprintPoints.length;
    assert.deepEqual(b.exportBlueprint(), a.exportBlueprint());
    assert.deepEqual(encodeBody(b), encodeBody(a));
    assert.ok(!bodyFields(b).includes('observation'));
    assert.ok(!bodyFields(b).includes('pollenParentId'));
  }
  assert.ok(added > 0);
  assert.deepEqual(encodeBody(parent), original);
});

test('only complete non-founder bodies use the shared blank offspring allocation', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const founder = w.population[0];
  const child = withRandomSource(mulberry32(501), () => new SoftBody(2001, 100, 100, founder));
  const legacy = sparse(SoftBody.prototype, ['id', 'massPoints', 'springs', 'brain']);
  const blank = t.mock.method(SoftBody, 'forRestore');
  for (const source of [legacy, founder, child]) {
    const bytes = encodeBody(source);
    const copy = withRandomSource(
      () => assert.fail('blank body construction drew RNG'),
      () => decodeBody(bytes, w.state),
    );
    assert.equal(blank.mock.callCount(), source === child ? 1 : 0);
    assert.equal(Object.getPrototypeOf(copy), Object.getPrototypeOf(source));
    assert.equal(copy.brain.softBody, copy);
    assert.deepEqual(bodyFields(copy), bodyFields(source));
    assert.deepEqual(encodeBody(copy), bytes);
  }
});

test('preparing fresh body slots leaves subclass constructors, inherited fields and random draws alone', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const parent = w.population[0];
  let calls = 0;
  class Descendant extends SoftBody {
    constructor(...args) {
      super(...args);
      calls++;
    }
  }
  for (let i = 0; i < 2; i++) {
    const make = (Type) => {
      const rng = mulberry32(675 + i);
      const child = withRandomSource(rng, () => new Type(i + 2000, 100, 100, parent));
      return { child, next: rng() };
    };
    const expected = make(SoftBody);
    const actual = make(Descendant);
    assert.equal(calls, i + 1);
    assert.equal(actual.next, expected.next);
    assert.equal(Object.getPrototypeOf(actual.child), Descendant.prototype);
    assert.equal(actual.child.brain.softBody, actual.child);
    assert.deepEqual(bodyFields(actual.child), bodyFields(expected.child));
    assert.deepEqual(actual.child.exportBlueprint(), expected.child.exportBlueprint());
  }
});
