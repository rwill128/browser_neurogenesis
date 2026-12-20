import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { gzipSync, gunzipSync } from 'node:zlib';
import { openBackgroundEngine } from '../../scripts/background-engine.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

async function location(t) {
  const dir = await mkdtemp(join(tmpdir(), 'neurogenesis-run-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, 'world.ngz');
}

test('background CPU batches return control, stop at a tick limit and preserve the full checkpoint', async t => {
  const path = await location(t);
  const world = await createBasin({ seed: 1321, scale: 1, gpu: false, controller: 'adaptive' });
  let reference;
  try {
    world.step();
    await writeFile(path, await buffer(saveStream(world)));
    for (let i = 0; i < 11; i++) world.step();
    reference = await digest(world);
  } finally {
    world.dispose();
  }
  const engine = await openBackgroundEngine(path);
  t.after(() => engine.dispose());
  assert.equal(engine.backend, 'CPU');
  assert.equal(engine.helpers, 0);
  assert.equal(engine.viable, true);
  assert.equal(engine.tick, 1);
  await engine.step(0);
  assert.equal(engine.tick, 1);
  await assert.rejects(engine.step(-1), /limit/);
  let yielded = false;
  setImmediate(() => { yielded = true; });
  while (engine.tick < 12) {
    const before = engine.tick;
    await engine.step(12 - before);
    assert.ok(yielded && engine.tick > before);
  }
  assert.equal(engine.tick, 12);
  const saving = engine.stream();
  const first = await saving.next();
  await assert.rejects(engine.step(), /previous step or save/);
  const bytes = Buffer.concat([first.value, await buffer(saving)]);
  assert.equal(createHash('sha256').update(gunzipSync(bytes)).digest('hex'), reference);
  await engine.dispose();
  await assert.rejects(engine.step(), /closed/);
});

test('background routing rejects oversized headers and requires a complete checkpoint after the header', async t => {
  const path = await location(t);
  await writeFile(path, gzipSync(Buffer.alloc(4, 255)));
  await assert.rejects(openBackgroundEngine(path), /Invalid checkpoint header/);
  const header = Buffer.from('{"backend":"CPU"}');
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  await writeFile(path, gzipSync(Buffer.concat([length, header])));
  await assert.rejects(openBackgroundEngine(path));
});
