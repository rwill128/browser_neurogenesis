import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import {
  checkpointBlocks,
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';

const cold = (m) => typeof Object.getOwnPropertyDescriptor(m, 'embryo').get === 'function';
async function hash(chunks) {
  const digest = createHash('sha256');
  for await (const chunk of chunks) digest.update(chunk);
  return digest.digest('hex');
}

test('sleeping reserves preserve independent body frames across all numeric tag boundaries', async (t) => {
  const w = await createBasin({ scale: 1, seed: 1321, rules: 33, gpu: false });
  t.after(() => w.dispose());
  const specimen = w.population.find((b) => b.brain.brainNode?.neuronData?.temporal);
  const raw = encodeBody(specimen);
  const disk = (p) => [p.pos.x, p.pos.y, p.radius];
  // A linked living body must keep its world references.
  const linked = restSeed({ embryo: specimen });
  assert.equal(linked.embryo, specimen);
  for (const energy of [28, 0, -0, 239, 240, 29.125, Number.MIN_VALUE]) {
    const original = decodeBody(raw, {});
    original.seedParents = [{ id: 451 }, { id: 786 }];
    original.creatureEnergy = energy;
    const m = restSeed({ kind: 'seed', embryo: original });
    const footprint = seedState(m);
    assert.ok(cold(m));
    assert.equal(footprint.seedParents, original.seedParents);
    assert.deepEqual(footprint.massPoints.map(disk), original.massPoints.map(disk));
    for (const key of ['getAveragePosition', 'getMinX', 'getMaxX', 'getMinY', 'getMaxY'])
      assert.deepEqual(footprint[key](), original[key]());
    const first = seedFrame(m, encodeBody);
    assert.deepEqual(first, encodeBody(original));
    first.fill(0);
    for (const next of [energy, energy * Math.exp(-0.018 / 60), 27, -0, 236.75]) {
      footprint.creatureEnergy = original.creatureEnergy = next;
      assert.deepEqual(seedFrame(m, encodeBody), encodeBody(original));
      assert.ok(cold(m));
    }
    const live = m.embryo;
    assert.ok(!cold(m));
    assert.equal(m.embryo, live);
    assert.equal(seedState(m), live);
    assert.equal(live.seedParents, original.seedParents);
    assert.deepEqual(encodeBody(live), encodeBody(original));
    live.creatureEnergy = 123.45;
    assert.deepEqual(seedFrame(m, encodeBody), encodeBody(live));
    const replacement = restSeed({ embryo: original });
    replacement.embryo = live;
    assert.equal(seedState(replacement), live);
  }
});

test('a pinned dormant cross survives loss of its parent, sequential and concurrent saves, and admission', async (t) => {
  const w = await createBasin({ scale: 1, seed: 1321, rules: 27, gpu: false });
  t.after(() => w.dispose());
  while (w.tick < 120) w.step();
  w.pinAncestry();
  // The historical cross of 17 and 0 reaches its first successful placement
  // one tick after 0 dies. Do not access .embryo before admission.
  while (w.tick < 536) w.step();
  const target = (world) =>
    world.dispersal.motes.find(
      (m) => m.kind === 'seed' && seedState(m).parentBodyId === 17 && seedState(m).pollenParentId === 0,
    );
  const m = target(w);
  assert.ok(m && cold(m));
  assert.ok(!w.living.has(0));
  const [blocks, frames, blob] = await Promise.all([
    hash(checkpointBlocks(w)),
    hash(checkpointFrames(w)),
    new Response(saveStream(w)).blob(),
  ]);
  assert.equal(blocks, frames);
  assert.ok(cold(m));
  w.step();
  assert.ok(w.population.includes(m.embryo));
  const expected = await hash(checkpointFrames(w));
  const r = await loadStream(blob.stream(), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.ok(cold(target(r)));
  assert.equal(await hash(checkpointFrames(r)), frames);
  const inspected = target(r).embryo;
  assert.equal(await hash(checkpointFrames(r)), frames);
  r.step();
  assert.ok(r.population.includes(inspected));
  assert.equal(await hash(checkpointFrames(r)), expected);
});

test('a new seed installs its deferred embryo directly or keeps a live incompatible body', async (t) => {
  const w = await createBasin({ scale: 1, seed: 1321, rules: 39, gpu: false });
  t.after(() => w.dispose());
  const parent = w.population[0];
  const moving = { kind: 'seed', regionId: 0 };
  assert.equal(restSeed(moving, parent), moving);
  assert.equal(moving.embryo, parent);
  const detached = decodeBody(encodeBody(parent), {});
  const carrier = { kind: 'seed', regionId: 0 };
  assert.equal(restSeed(carrier, detached), carrier);
  assert.ok(cold(carrier));
  assert.deepEqual(seedFrame(carrier, encodeBody), encodeBody(detached));
  assert.ok(cold(carrier));
  const child = carrier.embryo;
  assert.equal(carrier.embryo, child);
  assert.deepEqual(encodeBody(child), encodeBody(detached));
});
