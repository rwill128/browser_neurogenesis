import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointBlocks, checkpointFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

test('a rules-1 archive without a rules field can restore two-parent seeds and advance', async (t) => {
  const w = await createBasin({ rules: 1, scale: 1, seed: 1321, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 112; i++) w.step();
  assert.ok(w.dispersal.motes.some((m) => m.kind === 'seed' && m.embryo.pollenParentId != null));
  const frames = checkpointFrames(w).getReader();
  await frames.read(); // header length
  const header = JSON.parse(new TextDecoder().decode((await frames.read()).value));
  await frames.cancel();
  assert.equal(Object.hasOwn(header, 'rules'), false);
  const bytes = await new Response(saveStream(w)).bytes();
  const load = (options) => loadStream(new Response(bytes).body, undefined, { gpu: false, ...options });
  assert.equal(await load({ captureReview: (world) => world.rules }), 1);
  const restored = await load();
  t.after(() => restored.dispose());
  async function digest(world) {
    world.step();
    const h = createHash('sha256');
    for await (const block of checkpointBlocks(world)) h.update(block);
    return h.digest('hex');
  }
  assert.equal(await digest(restored), await digest(w));
});
