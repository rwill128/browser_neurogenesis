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
  'linkCount', 'rigidLinkCount',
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
      assign('custom', undefined);
      check();
    }
  }
});
