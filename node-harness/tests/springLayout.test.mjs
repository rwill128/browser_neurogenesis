import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { Spring, assignBudMuscle, springFields } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

test('growing and founding muscles share storage order but keep their original wire order', async (t) => {
  const world = await createBasin({ seed: 1321, scale: 1, rules: 39, gpu: false });
  t.after(() => world.dispose());
  const body = world.population.find((b) => b.massPoints.length > 1);
  const [a, b] = body.massPoints;
  const edge = () => new Spring(a, b, 153.5, 21, 4, false);
  const founding = edge(), growing = edge(), original = edge();
  assignBudMuscle(growing, 0.25);
  original.contractility = 0.25;
  for (const s of [founding, growing, original]) {
    s.activationIntervalGene = 8;
    s.actuationCooldownByChannel = { edge: 3 };
    s.contractility = 0.25;
    s.excitation = 0.4;
    s.activation = 0.1;
    s.muscleTension = 1;
  }
  assert.deepEqual(Object.keys(founding), Object.keys(growing));
  assert.deepEqual(springFields(founding), Object.keys(founding));
  assert.deepEqual(springFields(growing), Object.keys(original));
  body.springs.push(original);
  body.muscles = [original];
  const bytes = encodeBody(body);
  body.springs[body.springs.length - 1] = body.muscles[0] = growing;
  assert.deepEqual(encodeBody(body), bytes);
  const copy = withRandomSource(() => assert.fail('unexpected RNG'), () => decodeBody(bytes, world.state));
  const restored = copy.springs.at(-1);
  assert.equal(restored, copy.muscles[0]);
  assert.equal(restored.p1, copy.massPoints[0]);
  assert.equal(restored.p2, copy.massPoints[1]);
  assert.deepEqual(Object.keys(restored), Object.keys(founding));
  assert.deepEqual(springFields(restored), Object.keys(original));
  assert.deepEqual(encodeBody(copy), bytes);
  // Acquisition of later optional fields must preserve the old order too.
  for (const s of [growing, restored]) {
    s.__actuationEvaluatedThisTick = true;
    s.applyForce();
    s.note = { owner: s };
  }
  assert.deepEqual(encodeBody(copy), encodeBody(body));
  assert.deepEqual(encodeBody(decodeBody(encodeBody(copy), world.state)), encodeBody(body));
});

test('a custom spring tail stays sparse, ordered and aliased', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 14, gpu: false });
  t.after(() => w.dispose());
  const body = w.population.find((b) => b.massPoints.length > 1);
  const edge = new Spring(...body.massPoints.slice(0, 2), 100, 12, 4);
  edge.contractility = 0.2;
  edge.custom = { owner: edge };
  edge.activationIntervalGene = undefined;
  body.springs.push(edge);
  const bytes = encodeBody(body);
  const copy = decodeBody(bytes, w.state), loaded = copy.springs.at(-1);
  assert.equal(loaded.custom.owner, loaded);
  assert.deepEqual(Object.keys(loaded), Object.keys(edge));
  assert.equal(Object.hasOwn(loaded, 'actuationCooldownByChannel'), false);
  assert.deepEqual(encodeBody(copy), bytes);
});
