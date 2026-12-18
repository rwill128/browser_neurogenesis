import test from 'node:test';
import assert from 'node:assert/strict';
import { MassPoint, assignOrigin } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { Particle } from '../../js/classes/Particle.js';
import { encodeParticles, decodeParticles } from '../../sim-server/public/observatory/specimens.mjs';

// The reference has the sparse, historical property order. A shared
// particle frame lets the graph codec exercise individual live points.
const extra = [
  'activationIntervalGene', 'actuationCooldownByChannel', 'swimmerActuation', 'branchDepth', 'policyOrigin',
  'tissueEnergy', '__actuationEvaluatedThisTick', 'eyeTransmission', 'eyeDyeIndex',
  'linkCount', 'rigidLinkCount', 'impactLoad', 'materialProof',
];

test('new point storage preserves archive keys across activation, late naming and tissue funding', () => {
  for (const funded of [false, true]) for (const hasEye of [false, true]) for (const branched of [false, true]) {
    for (const named of ['before', 'admitted', 'aged', 'never']) {
      const actual = withRandomSource(() => 0.125, () => new MassPoint(41, 12));
      const old = Object.create(MassPoint.prototype);
      for (const name of Object.keys(actual)) if (!extra.includes(name)) old[name] = actual[name];
      function assign(name, value) {
        old[name] = value;
        if (name === 'policyOrigin') assignOrigin(actual, value);
        else actual[name] = value;
      }
      const carrier = withRandomSource(() => 0.25, () => new Particle(1, 1, null));
      function check() {
        carrier.endpoint = old;
        const bytes = encodeParticles([carrier]);
        carrier.endpoint = actual;
        assert.deepEqual(encodeParticles([carrier]), bytes);
        const [copy] = decodeParticles(bytes, {});
        assert.deepEqual(Reflect.ownKeys(copy.endpoint), Object.keys(old));
        assert.deepEqual(encodeParticles([copy]), bytes);
      }
      check();
      assign('activationIntervalGene', 3);
      assign('actuationCooldownByChannel', { node: 0 });
      assign('swimmerActuation', { magnitude: 0, angle: 0 });
      if (branched) assign('branchDepth', 2);
      if (named === 'before') assign('policyOrigin', 'locus/35/2');
      if (funded) assign('tissueEnergy', 1.25);
      if (named === 'admitted') assign('policyOrigin', 'locus/312/2');
      check();
      assign('__actuationEvaluatedThisTick', false);
      if (hasEye) {
        assign('eyeTransmission', 0.72);
        assign('eyeDyeIndex', 57);
      }
      assign('linkCount', 2);
      assign('rigidLinkCount', 1);
      if (named === 'aged') assign('policyOrigin', 'grown/250/1');
      check();
      assign('impactLoad', 0);
      check();
      assign('impactLoad', 0.17);
      check();
      actual.impactLoad = undefined;
      delete old.impactLoad;
      if (branched) assign('materialProof', 'witness');
      check();
      if (hasEye) assign('eyeSeedCoat', -1);
      else {
        assign('fedLastTick', false);
        assign('feedingContact', true);
      }
      check();
      assign('custom', undefined);
      check();
    }
  }
});

test('a cell clears its own force after each free or immobilized update', () => {
  const free = new MassPoint(5, 8, 2);
  const immobile = new MassPoint(0, 10, 0);
  const original = free.force;
  const held = immobile.force;
  assert.notEqual(held, original);
  free.applyForce({ x: 4, y: -2 });
  immobile.applyForce({ x: 5, y: 2 });
  free.update(0.5);
  assert.equal(free.force, original);
  assert.deepEqual([original.x, original.y, held.x, held.y], [0, 0, 5, 2]);
  immobile.update(0.5);
  assert.equal(immobile.force, held);
  assert.deepEqual([held.x, held.y, immobile.pos.x, immobile.pos.y], [0, 0, 0, 10]);
  assert.deepEqual([free.pos.x, free.pos.y], [5.5, 7.75]);
  free.update(0.5);
  assert.deepEqual([free.pos.x, free.pos.y], [6, 7.5]);
});
