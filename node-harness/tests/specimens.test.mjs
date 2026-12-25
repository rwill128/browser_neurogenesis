import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  encodeBody,
  decodeBody,
  encodeParticles,
  decodeParticles,
} from '../../sim-server/public/observatory/specimens.mjs';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { Brain } from '../../js/classes/Brain.js';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { Spring } from '../../js/classes/Spring.js';
import { Vec2 } from '../../js/utils.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import config from '../../js/config.js';

async function basin(t) {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, spawnEyes: true });
  t.after(() => w.dispose());
  for (let tick = 0; tick < 7; tick++) w.step();
  return w;
}

test('specimens retain the neural graph, spring endpoints and all local state without serializing the world or drawing RNG', async (t) => {
  const w = await basin(t);
  const source = w.population.find(
    (b) => b.brain.brainNode && b.primaryEyePoint && b.numPotentialGrabberNodes,
  );
  const state = { nutrientField: [], lightField: [], spatialGrid: [], particles: [], fluidField: {} };
  const first = source.massPoints[0];
  source.testQueue = new Map([[first, new Set([source, source.springs[0], undefined, 'α'])]]);
  source.testNumbers = [NaN, -0, Infinity, -Infinity, -1.23e-190, 0, 1, 2];
  const bytes = encodeBody(source);
  // Aliased world objects would make this fail if the serializer followed the links.
  source.particles.push({ invalid: () => {} });
  const restored = withRandomSource(
    () => assert.fail('unexpected random draw'),
    () => {
      assert.deepEqual(encodeBody(source), bytes);
      return decodeBody(bytes, state);
    },
  );
  assert.equal(Object.getPrototypeOf(restored), Object.getPrototypeOf(source));
  assert.ok(restored instanceof SoftBody && restored.brain instanceof Brain);
  assert.equal(restored.brain.softBody, restored);
  assert.equal(
    restored.brain.brainNode,
    restored.massPoints[source.massPoints.indexOf(source.brain.brainNode)],
  );
  assert.equal(
    restored.primaryEyePoint,
    restored.massPoints[source.massPoints.indexOf(source.primaryEyePoint)],
  );
  assert.ok(
    restored.massPoints.every(
      (p) => p instanceof MassPoint && p.pos instanceof Vec2 && p.force instanceof Vec2,
    ),
  );
  assert.ok(
    restored.springs.every(
      (s) => s instanceof Spring && restored.massPoints.includes(s.p1) && restored.massPoints.includes(s.p2),
    ),
  );
  assert.equal(restored.growthGenome.__growthGenomeSanitized, true);
  assert.equal(Object.keys(restored.growthGenome).includes('__growthGenomeSanitized'), false);
  for (const key of ['nutrientField', 'lightField', 'particles', 'spatialGrid'])
    assert.equal(restored[key], state[key]);
  assert.notEqual(restored.massPoints[0], first);
  assert.ok(restored.testQueue.get(restored.massPoints[0]).has(restored.springs[0]));
  assert.ok(restored.testQueue.get(restored.massPoints[0]).has(restored));
  assert.deepEqual(restored.testNumbers, source.testNumbers);
  const nd = restored.brain.brainNode.neuronData;
  assert.ok(nd.experienceBuffer.length && nd.pendingState);
  assert.equal(nd.experienceBuffer.at(-1).hidden, nd.previousHiddenState);
  assert.deepEqual(encodeBody(restored), bytes);
});

test('dormant embryos retain their unbound state, both parent records and viability', async (t) => {
  const w = await basin(t);
  const embryo = withRandomSource(mulberry32(34), () => new SoftBody(-1, 20, 30, w.population[0]));
  embryo.seedParents = w.population.slice(0, 2).map((b) => ({
    id: b.id,
    generation: b.generation,
    observation: structuredClone(b.observation),
  }));
  embryo.pollenParentId = embryo.seedParents[1].id;
  const b = decodeBody(encodeBody(embryo), w.state);
  assert.deepEqual(b.seedParents, embryo.seedParents);
  assert.deepEqual(b._evaluateBlueprintViability(), embryo._evaluateBlueprintViability());
  assert.equal(b.pollenParentId, embryo.pollenParentId);
  assert.equal(b.particles, null);
  assert.equal(b.spatialGrid, null);
  assert.equal(b.nutrientField, null);
  assert.equal(b.lightField, null);
});

test('food chunks preserve precision and aliases, use the target flow, and reject oversized or malformed frames', async (t) => {
  const w = await basin(t);
  const p = w.state.particles[0];
  const chunk = Array(2048).fill(p);
  const bytes = encodeParticles(chunk);
  const flow = {};
  const restored = withRandomSource(
    () => assert.fail('unexpected random draw'),
    () => decodeParticles(bytes, { fluidField: flow }),
  );
  assert.equal(restored.length, 2048);
  assert.equal(restored[2047], restored[0]);
  assert.equal(restored[0].fluidField, flow);
  assert.ok(restored[0].pos instanceof Vec2 && restored[0].vel instanceof Vec2);
  assert.deepEqual(encodeParticles(restored), bytes);
  assert.throws(() => encodeParticles([...chunk, p]));
  assert.throws(() => decodeBody(bytes, w.state));
  const encoded = encodeBody(w.population[0]);
  assert.throws(() => decodeBody(encoded.subarray(0, -1), w.state));
  assert.throws(() => decodeBody(Buffer.concat([encoded, Buffer.from([0])]), w.state));
  const malicious = Buffer.from(encoded);
  const start = malicious.indexOf('spatialGrid');
  assert.ok(start >= 0);
  malicious.write('constructor', start);
  assert.throws(() => decodeBody(malicious, w.state));
  const unknown = encoded.slice();
  unknown[3] = 250;
  assert.throws(() => decodeBody(unknown, w.state));
});

async function trajectory(replace) {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  try {
    for (let i = 0; i < 7; i++) w.step();
    if (replace) {
      const { state, population } = w;
      state.particles.splice(
        0,
        state.particles.length,
        ...decodeParticles(encodeParticles(state.particles), state),
      );
      for (let i = 0; i < population.length; i++) {
        const b = (population[i] = decodeBody(encodeBody(population[i]), state));
        w.living.set(b.id, b);
      }
      rebuildSpatialGrid(state, config);
    }
    for (let i = 0; i < 25; i++) w.step();
    const hash = createHash('sha256');
    for (const b of w.population) hash.update(encodeBody(b));
    hash.update(encodeParticles(w.state.particles));
    for (const plane of [w.fluid.Vx, w.fluid.Vy, w.fluid.densityR, w.fluid.densityG, w.fluid.densityB])
      hash.update(plane);
    return hash.digest('hex');
  } finally {
    w.dispose();
  }
}

test('replacing every living body and particle in mid-trajectory preserves subsequent recurrent decisions and physics exactly', async () => {
  assert.equal(await trajectory(true), await trajectory(false));
});
