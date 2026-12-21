import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { MassPoint, assignOrigin, pointFields, readPointFields } from '../../js/classes/MassPoint.js';
import { NodeType as N } from '../../js/classes/constants.js';
import { receiveMeal, startLateContact } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { WEAPON_RULES } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { CLASP_RULES, setClaspGenes } from '../../sim-server/public/full-sim/js/classes/claspGenes.mjs';
import { CHANGE_RULES } from '../../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

test('restored body points share the fresh layout and maintain exact wire order as they age', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const fresh = withRandomSource(() => 0.125, () => new MassPoint(31, 12));
  const original = () => Object.assign(MassPoint.forRestore(),
    Object.fromEntries(pointFields(fresh).map((k) => [k, fresh[k]])),
    { activationIntervalGene: 4, actuationCooldownByChannel: {}, swimmerActuation: {} });
  for (const phase of ['early', 'funded', 'late', 'later']) {
    const p = original();
    p.branchDepth = 2;
    if (phase === 'early') p.policyOrigin = 'early';
    p.tissueEnergy = 0.75;
    if (phase === 'funded') p.policyOrigin = 'funded';
    p.__actuationEvaluatedThisTick = false;
    p.eyeTransmission = 0;
    p.eyeDyeIndex = -1;
    p.linkCount = 2;
    p.rigidLinkCount = 1;
    if (phase === 'late') p.policyOrigin = 'late';
    if (phase === 'funded') p.materialProof = 'witness';
    p.actuationCooldownByChannel.self = p;
    body.example = p;
    const bytes = encodeBody(body);
    const copy = withRandomSource(() => assert.fail('RNG during restore'), () => decodeBody(bytes, w.state));
    assert.deepEqual(Reflect.ownKeys(copy.example), Reflect.ownKeys(fresh));
    assert.equal(copy.example.actuationCooldownByChannel.self, copy.example);
    assert.equal(pointFields(copy.example).includes('materialProof'), phase === 'funded');
    assert.deepEqual(encodeBody(copy), bytes);
    if (phase === 'later') {
      assignOrigin(copy.example, 'later');
      p.policyOrigin = 'later';
      assert.deepEqual(encodeBody(copy), encodeBody(body));
    }
  }
});

for (const rules of [WEAPON_RULES - 1, WEAPON_RULES, CLASP_RULES]) test(
  'odd order, unknown slots and explicit undefined retain the original sparse records, rules ' + rules, async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const prefix = { senescenceScale: 1, activationIntervalGene: 2 };
  for (const data of [
    { ...prefix, policyOrigin: undefined },
    { ...prefix, materialProof: undefined },
    { ...prefix, intakeLastTick: undefined },
    { ...prefix, eyeSeedCoat: undefined },
    { ...prefix, fedLastTick: true, feedingContact: true, materialProof: 'late' },
    { ...prefix, eyeSeedCoat: 0.5, materialProof: 'late' },
    { ...prefix, extension: false, linkCount: 1 },
    { ...prefix, eyeDyeIndex: -1, eyeTransmission: 0 },
    { policyOrigin: 'old', ...prefix },
    { nodeType: 2, ageTicks: 0 },
  ]) {
    // R154 requires the complete weapon recipe even on an inactive organ.
    // Keep the original sparse cases alongside their current equivalents.
    const record = rules >= WEAPON_RULES ? { fangAngle: -.2, thorn: true, venom: .4,
      ...(rules >= CLASP_RULES ? setClaspGenes({}) : {}), ...data } : data;
    body.example = Object.assign(MassPoint.forRestore(), record);
    const bytes = encodeBody(body);
    const copy = decodeBody(bytes, w.state);
    assert.deepEqual(Reflect.ownKeys(copy.example), Object.keys(record));
    assert.deepEqual(encodeBody(copy), bytes);
  }
});

test('a first meal or seed sight leaves cell layout stable and writes only the active fields', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 139, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0];
  const slots = ['fedLastTick', 'intakeLastTick', 'feedingContact', 'eyeSeedCoat'];
  const layout = Reflect.ownKeys(body.massPoints[0]);
  for (const type of [N.EATER, N.PREDATOR, N.EYE]) {
    const p = withRandomSource(() => 0.125, () => new MassPoint(31, 12));
    p.nodeType = type;
    p.activationIntervalGene = 1;
    const sparse = Object.assign(MassPoint.forRestore(), Object.fromEntries(pointFields(p).map(k => [k, p[k]])));
    assert.deepEqual(Reflect.ownKeys(p), layout);
    for (const key of slots) {
      assert.ok(Object.hasOwn(p, key));
      assert.ok(!Object.hasOwn(sparse, key));
    }
    for (const point of [p, sparse]) {
      if (type === N.EYE) point.eyeSeedCoat = 0.5;
      else {
        startLateContact(point, w.rules);
        point.feedingContact = true;
        receiveMeal(point, 2.5, 1, type === N.EATER ? 'plankton' : 'prey');
      }
    }
    assert.deepEqual(Reflect.ownKeys(p), layout);
    assert.deepEqual(pointFields(p), Object.keys(sparse));
    body.example = sparse;
    const bytes = encodeBody(body);
    body.example = p;
    assert.deepEqual(encodeBody(body), bytes);
    const restored = decodeBody(bytes, w.state, w.rules);
    assert.deepEqual(Reflect.ownKeys(restored.example), layout);
    for (const key of slots) assert.equal(restored.example[key], sparse[key]);
    assert.deepEqual(encodeBody(restored), bytes);
  }
});

test('a known earlier rules header leaves an unused meal and vision tail sparse', () => {
  const fields = ['senescenceScale', 'activationIntervalGene'];
  const point = MassPoint.forRestore();
  readPointFields(point, fields, () => 1, CHANGE_RULES - 1);
  for (const key of ['fedLastTick', 'intakeLastTick', 'feedingContact', 'eyeSeedCoat']) {
    assert.ok(!Object.hasOwn(point, key));
  }
  assert.deepEqual(pointFields(point), fields);
});

test('early R154 weapon fields in the optional tail keep their byte order after restore', async t => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: WEAPON_RULES, gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0], p = body.massPoints[0];
  const { fangAngle, thorn, venom } = p;
  for (const k of ['fangAngle', 'thorn', 'venom', 'venomLoad']) delete p[k];
  Object.assign(p, { fangAngle, thorn, venom, venomLoad: .2 });
  assert.deepEqual(pointFields(p).slice(-4), ['fangAngle', 'thorn', 'venom', 'venomLoad']);
  const bytes = encodeBody(body);
  for (const rules of [undefined, WEAPON_RULES]) {
    const restored = decodeBody(bytes, w.state, rules);
    assert.deepEqual(pointFields(restored.massPoints[0]), pointFields(p));
    assert.deepEqual(encodeBody(restored), bytes);
  }
});
