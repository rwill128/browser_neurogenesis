import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { followDepth, replayPressure } from '../../scripts/replay-pressure.mjs';

const open = () => createBasin({ rules: 106, scale: 1, seed: 1321, habitat: 'archipelago', gpu: false });

test('holding only a single acclimation state leaves the opening budget and inherited setting intact', async t => {
  const dir = await mkdtemp(join(tmpdir(),'membrane-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz'), w = await open();
  const opts = { id: 0, ticks: 18, every: 1 };
  let normal;
  try {
    w.step();
    await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
    for (let i = 0; i < opts.ticks; i++) w.step();
    normal = await digest(w);
  } finally { w.dispose(); }
  const { reference, runs: [live, held] } = await replayPressure({ source, ...opts });
  assert.equal(normal, reference);
  assert.equal(normal, live.digest);
  assert.notEqual(normal, held.digest);
  assert.equal(live.samples.length, 19);
  assert.equal(live.samples[1].base, held.samples[1].base);
  assert.notEqual(live.samples[2].base, held.samples[2].base);
  assert.notEqual(live.samples.at(-1).tuned, held.samples[0].tuned);
  assert.ok(held.samples.every(s => s.tuned === held.samples[0].tuned));
});

test('a failed capture releases the hold without losing its original storage or changing germline', async t => {
  const w = await open();
  t.after(() => w.dispose());
  const b = w.living.get(0), initial = b.tunedDepth, genes = { ...b.surfaceGenes };
  const descriptor = Object.getOwnPropertyDescriptor(b, 'tunedDepth');
  await assert.rejects(followDepth(w, { id: b.id, ticks: 3, every: 1, hold: true,
    capture: async world => { if (world.tick) throw Error('stop capture'); } }), /stop capture/);
  assert.deepEqual(Object.getOwnPropertyDescriptor(b, 'tunedDepth'), descriptor);
  assert.equal(b.tunedDepth, initial);
  w.step();
  assert.notEqual(b.tunedDepth, initial);
  assert.deepEqual(b.surfaceGenes, genes);
});
