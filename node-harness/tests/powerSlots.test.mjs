import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { MassPoint, assignOrigin, pointFields, readPointFields } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { localPower, setLocalPower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

function read(fields, data, rules) {
  const p = MassPoint.forRestore();
  let i = 0;
  readPointFields(p, fields, () => data[fields[i++]], rules);
  assert.equal(i, fields.length);
  return p;
}

test('transient power and an advanced bud share their point layout without adding archive fields', t => {
  const rules = config.EVOLUTION_RULES;
  t.after(() => { config.EVOLUTION_RULES = rules; });
  for (const version of [155, 162, 168]) {
    config.EVOLUTION_RULES = version;
    const point = withRandomSource(() => .5, () => new MassPoint(1, 2));
    point.activationIntervalGene = 3;
    point.tissueEnergy = 20;
    assignOrigin(point, 'dev/1/2');
    point.localReserve = 10;
    point.reactionArmor = .5;
    const keys = pointFields(point);
    assert.deepEqual(keys.slice(-5), ['activationIntervalGene', 'tissueEnergy', 'policyOrigin', 'localReserve', 'reactionArmor']);
    for (const p of [point, read(keys, point, version)]) {
      const layout = Reflect.ownKeys(p);
      assert.equal(p.localPower, undefined);
      assert.equal(localPower(p), 1);
      for (const power of [1, .44, 0, 1]) {
        setLocalPower(p, power);
        assert.equal(localPower(p), power);
        assert.deepEqual(Reflect.ownKeys(p), layout);
        assert.deepEqual(pointFields(p), keys);
        assert.equal(Object.hasOwn({ ...p }, 'localPower'), false);
      }
      p.deferredRole = 0;
      assert.deepEqual(Reflect.ownKeys(p), layout);
      const marked = [...keys, 'deferredRole'];
      assert.deepEqual(pointFields(p), marked);
      const copy = read(marked, p, version);
      assert.deepEqual(pointFields(copy), marked);
      assert.equal(copy.deferredRole, 0);
      assert.equal(copy.localPower, undefined);
    }
  }
});

test('legacy and explicitly undefined point fields still round trip in their original order', () => {
  const row = { senescenceScale: 1, activationIntervalGene: 2 };
  const p = read(Object.keys(row), row, 154);
  assert.equal(Object.hasOwn(p, 'localPower'), false);
  setLocalPower(p, 0);
  assert.deepEqual(pointFields(p), Object.keys(row));
  for (const extra of [{ deferredRole: undefined }, { unknownSlot: 1 }]) {
    const data = { ...row, ...extra };
    const q = read(Object.keys(data), data, 168);
    assert.deepEqual(Reflect.ownKeys(q), Object.keys(data));
    assert.deepEqual(pointFields(q), Object.keys(data));
  }
});

test('an explicit header extension keeps its value and previous archive order', () => {
  const row = { localPower: .47, senescenceScale: 1, activationIntervalGene: 3 };
  const p = read(Object.keys(row), row, 168);
  assert.equal(p.localPower, .47);
  assert.deepEqual(pointFields(p), Object.keys(row));
});
