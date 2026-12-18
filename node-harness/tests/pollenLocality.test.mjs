import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { pollenDraws } from '../../sim-server/public/observatory/pollenDraws.mjs';
import { captureRngSnapshot } from '../../sim-server/public/full-sim/js/engine/rngState.mjs';
import { philox4x32 } from '../../sim-server/public/full-sim/js/engine/counterRandom.mjs';

test('each release uses the entire donor ID and tick, independent of skipped draws and motor noise', () => {
  const at = pollenDraws(0);
  const word = 2 ** 32;
  function sample(id, tick) {
    const next = at(id, tick);
    return Array.from({ length: 6 }, () => next());
  }
  const a = sample(12, 37);
  const b = sample(word + 12, 37);
  const c = sample(12, word + 37);
  assert.notDeepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.notDeepEqual(a.slice(0, 2), a.slice(4));
  const motor = new Uint32Array(4);
  philox4x32(12, 0, 37, 0, 0, 0x504f4c4c, motor);
  assert.notDeepEqual(
    a.slice(0, 4),
    Array.from(motor, (x) => x / word),
  );
  assert.deepEqual(sample(12, word + 37), c);
  at(19, 44)();
  assert.deepEqual(sample(word + 12, 37), b);
  assert.deepEqual(sample(12, 37), a);
  assert.notEqual(pollenDraws(1)(12, 37)(), a[0]);
});

function observe(w, suppress) {
  const donor = w.living.get(suppress);
  const allocation = donor?.dispersalGenes.allocation;
  if (donor) donor.dispersalGenes.allocation = 0;
  try {
    w.step();
  } finally {
    if (donor) donor.dispersalGenes.allocation = allocation;
  }
  return {
    rng: captureRngSnapshot(w.checkpoint.rng),
    grains: w.dispersal.motes.map((m) => [
      m.donor.record.id,
      m.x,
      m.y,
      m.vx,
      m.vy,
      m.energy,
      m.threshold,
      m.passesPolicy,
      m.policy,
    ]),
    animals: new Map(
      w.population.map((body) => {
        const { x, y } = body.getAveragePosition();
        const neural = body.brain?.brainNode?.neuronData;
        return [
          body.id,
          {
            x,
            y,
            energy: body.creatureEnergy,
            input: Array.from(neural?.pendingState ?? []),
            actions: neural?.currentFrameActionDetails?.map((a) => a.sampledAction),
          },
        ];
      }),
    ),
  };
}

async function pair(t, rules, donor) {
  const control = await createBasin({ gpu: false, rules, seed: 7319, scale: 4 });
  const file = await new Response(saveStream(control)).blob();
  // Each trial owns the legacy engine bindings for its entire duration.
  const a = observe(control);
  const nextControl = observe(control);
  control.dispose();
  const edited = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => edited.dispose());
  const b = observe(edited, donor);
  const nextEdited = observe(edited);
  assert.ok(a.grains.some(([id]) => id === donor));
  assert.ok(!b.grains.some(([id]) => id === donor));
  return { a, b, nextControl, nextEdited };
}

test('archived rule 47 reproduces a long-distance shift in pollen cost and action', async (t) => {
  const { a, b } = await pair(t, 47, 176);
  const donor = a.animals.get(176);
  const remote = a.animals.get(238),
    changed = b.animals.get(238);
  assert.ok(Math.hypot(remote.x - donor.x, remote.y - donor.y) > 1100);
  assert.ok(!a.grains.some(([id]) => id === 238));
  assert.ok(b.grains.some(([id]) => id === 238));
  assert.ok(changed.energy < remote.energy);
  assert.notDeepEqual(remote.actions, changed.actions);
});

test('skipping one release leaves all other grains intact while a nearby eye still responds', async (t) => {
  const { a, b, nextControl, nextEdited } = await pair(t, 48, 171);
  assert.ok(a.grains.some(([id, ...fields]) => id !== 171 && fields.at(-1)));
  assert.deepEqual(
    b.grains,
    a.grains.filter(([id]) => id !== 171),
  );
  assert.deepEqual(b.rng, a.rng);
  assert.notDeepEqual(a.animals.get(61).input, b.animals.get(61).input);
  const donor = a.animals.get(171);
  for (const frame of [
    [a, b],
    [nextControl, nextEdited],
  ]) {
    assert.deepEqual(frame[0].rng, frame[1].rng);
    let count = 0;
    for (const [id, v] of frame[0].animals) {
      if (Math.hypot(v.x - donor.x, v.y - donor.y) <= 100) continue;
      assert.deepEqual(frame[1].animals.get(id), v);
      count++;
    }
    assert.ok(count > 600);
  }
});

test('a save with airborne pollen resumes the same future releases without a stored random cursor per body', async (t) => {
  const w = await createBasin({ gpu: false, rules: 48, scale: 4, seed: 7319 });
  w.step();
  const released = w.dispersal.stats.released;
  assert.ok(released > 0);
  const file = await new Response(saveStream(w)).blob();
  async function advance(v) {
    for (let i = 0; i < 12; i++) v.step();
    const hash = createHash('sha256');
    for await (const frame of checkpointFrames(v)) hash.update(frame);
    return hash.digest('hex');
  }
  const reference = await advance(w);
  assert.ok(w.dispersal.stats.released > released);
  w.dispose();
  const restored = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.equal(await advance(restored), reference);
});
