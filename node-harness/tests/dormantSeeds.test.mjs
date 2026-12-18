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
    const detached = restSeed({ kind: 'seed' }, original, 33, true);
    // Non-standard records here have IDs not present on the body.
    assert.equal(seedState(detached).seedParents, original.seedParents);
    assert.equal(seedState(detached).layout, undefined);
    assert.deepEqual(encodeBody(detached.embryo), encodeBody(original));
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
  assert.equal(seedState(target(r)).seedParents, undefined); // Records live in the frame until admission.
  assert.equal(await hash(checkpointFrames(r)), frames);
  const inspected = target(r).embryo;
  assert.deepEqual(inspected.seedParents, m.embryo.seedParents);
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

test('lifted labels and ancestry vectors never alias siblings or caller-owned frames', async (t) => {
  const w = await createBasin({ scale: 1, seed: 1321, rules: 6, gpu: false });
  t.after(() => w.dispose());
  const layout = b => b.brain.brainNode?.neuronData?.policyLayout;
  const fixture = encodeBody(w.population.find(b => layout(b)?.inputs.length >= 8));
  const siblings = [];
  for (const [i, name] of ['', 'a'.repeat(127), 'a'.repeat(128), 'a'.repeat(16383), 'µ', 'a'.repeat(16384)].entries()) {
    const b = decodeBody(fixture, {});
    b.parentBodyId = i;
    b.pollenParentId = i + 100;
    const baseline = Array.from({ length: 56 }, (_, j) => j / 64);
    b.seedParents = [i, i + 100].map(id => ({ id, descent: { baseline: baseline.slice() } }));
    layout(b).inputs[0] = name;
    b.sparse = [1, ...Array(8).fill(0), -0, Number.MIN_VALUE, ...Array(6).fill(0)];
    b.again = b.sparse;
    const encoded = encodeBody(b);
    const m = restSeed({ kind: 'seed' }, b, 6, true);
    assert.ok(cold(m));
    // No access to the original decoded body is needed, even for a reserve resize.
    layout(b).inputs[0] = 'changed';
    b.seedParents[0].descent.baseline[0] = -8;
    b.sparse.fill(-1);
    const exposed = seedFrame(m, encodeBody);
    assert.deepEqual(exposed, encoded);
    exposed.fill(0);
    siblings.push({ m, encoded });
  }
  for (const { m, encoded } of siblings) {
    const b = decodeBody(encoded, {}), s = seedState(m);
    for (const e of [235, 21.25, 0, -0, Number.MIN_VALUE]) {
      b.creatureEnergy = s.creatureEnergy = e;
      assert.deepEqual(seedFrame(m, () => assert.fail('cold seed re-encoded')), encodeBody(b));
      assert.ok(cold(m));
    }
    const child = m.embryo;
    assert.deepEqual(encodeBody(child), encodeBody(b));
    assert.equal(child.sparse, child.again);
    assert.ok(Object.is(child.sparse[9], -0));
    child.seedParents[0].descent.baseline.fill(5);
    assert.equal(child.seedParents[1].descent.baseline[0], 0);
    layout(child).inputs[0] = 'other family';
  }
});
