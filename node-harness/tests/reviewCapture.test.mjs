import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';
import config from '../../sim-server/public/full-sim/js/config.js';
import { buildReview } from '../../scripts/build-review.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { readWorld } from '../../scripts/run-world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('recording-only restore matches every inspector, display field and pinned census of a full resume', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-capture-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'source.ngz');
  const full = join(dir, 'full.ngv');
  const review = join(dir, 'review.ngv');
  // The R95 capture includes pollen carrying a policy and a dormant seed within 600 ticks.
  const w = await createBasin({ seed: 1321, gpu: false, rules: 95 });
  try {
    w.pinAncestry();
    for (let i = 0; i < 600; i++) {
      w.step();
      if (
        w.tick >= 100 &&
        w.dispersal.motes.some((m) => m.kind === 'seed') &&
        w.dispersal.motes.some((m) => m.kind === 'pollen' && m.policy)
      )
        break;
    }
    assert.ok(w.dispersal.motes.some((m) => m.kind === 'seed'));
    assert.ok(w.dispersal.motes.some((m) => m.kind === 'pollen' && m.policy));
    assert.ok(w.population.some((b) => b.brain.brainNode?.neuronData?.learningUpdates));
    await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  } finally {
    w.dispose();
  }

  const restored = await readWorld(source);
  const writer = await openReviewWriter(full);
  try {
    await writer.capture(restored);
    await writer.finish();
    restored.step();
  } finally {
    restored.dispose();
    await writer.abort();
  }
  await buildReview(['--out', review, source], () => {});
  assert.deepEqual(await readFile(review), await readFile(full));

  // A partial read must never be offered to the writer.
  const damaged = join(dir, 'damaged.ngz');
  await writeFile(damaged, (await readFile(source)).subarray(0, -4));
  let captured = false;
  await assert.rejects(
    readWorld(damaged, undefined, {
      captureReview: () => {
        captured = true;
      },
    }),
  );
  assert.equal(captured, false);
});

test('view-only capture restores the original runtime on success and writer failure', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ng-capture-owner-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'old.ngz');
  const old = await createBasin({ seed: 711, gpu: false, rules: 2 });
  try {
    for (let i = 0; i < 25; i++) old.step();
    await writeFile(source, new Uint8Array(await new Response(saveStream(old)).arrayBuffer()));
  } finally {
    old.dispose();
  }
  const owner = await createBasin({ seed: 532, gpu: false, scale: 2 });
  t.after(() => owner.dispose());
  const settings = { ...config };
  const restored = () => {
    assert.equal(runtimeState.softBodyPopulation, owner.population);
    assert.equal(runtimeState.fluidField, owner.fluid);
    assert.deepEqual(config, settings);
  };
  const tick = await readWorld(source, undefined, {
    captureReview(w) {
      assert.equal(w.step, undefined);
      assert.equal(w.checkpoint, undefined);
      assert.equal(w.rules, 2);
      return w.tick;
    },
  });
  assert.equal(tick, 25);
  restored();
  await assert.rejects(
    readWorld(source, undefined, {
      captureReview: async () => {
        throw new Error('writer failed');
      },
    }),
    /writer failed/,
  );
  restored();
  owner.step();
  assert.equal(owner.tick, 1);
});
