import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { runtimeState } from '../../sim-server/public/full-sim/js/engine/runtimeState.js';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

let archive;
test.before(async () => {
  const w = await createBasin({ gpu: false, rules: 2, seed: 23 });
  try {
    archive = await new Response(checkpointFrames(w)).blob();
  } finally {
    w.dispose();
  }
});

async function live(t, seed = 1321) {
  const w = await createBasin({ gpu: false, seed, habitat: 'twilight' });
  t.after(() => w.dispose());
  w.step();
  return w;
}

function checkOwner(w, settings) {
  assert.equal(runtimeState.fluidField, w.fluid);
  assert.equal(runtimeState.softBodyPopulation, w.population);
  assert.equal(runtimeState.mutationStats, w.state.mutationStats);
  assert.deepEqual(config, settings);
}

function checkReleased() {
  assert.equal(runtimeState.fluidField, null);
  assert.deepEqual(runtimeState.softBodyPopulation, []);
  assert.deepEqual(runtimeState.mutationStats, {});
}

test('failure before a header is parsed cannot resurrect a released basin', async (t) => {
  const prior = await live(t);
  const pending = loadFrames(new Blob(['bad']).stream());
  prior.dispose();
  await assert.rejects(pending, /checkpoint/);
  checkReleased();
});

test('construction and late decode failures restore the settings and references they displaced', async (t) => {
  let send;
  const stream = new ReadableStream({
    start(c) {
      send = c;
    },
  });
  const pending = loadFrames(stream);
  // This basin became active *after* the reader started, before it could bind.
  const owner = await live(t);
  const settings = { ...config };
  const size = new DataView(await archive.slice(0, 4).arrayBuffer()).getUint32(0, true);
  const h = JSON.parse(await archive.slice(4, 4 + size).text());
  h.regions.width++;
  const body = Buffer.from(JSON.stringify(h));
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32LE(body.length);
  send.enqueue(Buffer.concat([prefix, body]));
  send.close();
  await assert.rejects(pending, /Region snapshot/);
  checkOwner(owner, settings);
  await assert.rejects(loadFrames(archive.slice(0, -1).stream()), /checkpoint/);
  checkOwner(owner, settings);
});

test('a disposed previous owner stays released after a late failure or a successful recording', async (t) => {
  const prior = await live(t);
  await assert.rejects(
    loadFrames(archive.slice(0, -1).stream(), (fraction) => {
      if (fraction === 0.8) prior.dispose();
    }),
    /checkpoint/,
  );
  checkReleased();
  const next = await live(t);
  const result = await loadFrames(archive.stream(), undefined, {
    captureReview(w) {
      next.dispose();
      return w.seed;
    },
  });
  assert.equal(result, 23);
  checkReleased();
});

test('failure of a parallel read restores the surviving copy’s final mutation ledger', async (t) => {
  const [w] = await Promise.all([
    loadFrames(archive.stream()),
    assert.rejects(loadFrames(archive.slice(0, -1).stream()), /checkpoint/),
  ]);
  t.after(() => w.dispose());
  assert.equal(runtimeState.fluidField, w.fluid);
  assert.equal(runtimeState.softBodyPopulation, w.population);
  assert.equal(runtimeState.mutationStats, w.state.mutationStats);
});

test('overlapping failures skip discarded readers and return to the live basin', async (t) => {
  const prior = await live(t);
  const settings = { ...config };
  const fail = () => assert.rejects(loadFrames(archive.slice(0, -1).stream()), /checkpoint/);
  await Promise.all([fail(), fail(), fail()]);
  checkOwner(prior, settings);
});

test('a newer activation keeps its runtime when an older restore or recording fails', async (t) => {
  const newer = await live(t, 7319);
  const prior = await live(t);
  let settings;
  function activateNewer() {
    newer.step();
    settings = { ...config };
  }
  await assert.rejects(
    loadFrames(archive.slice(0, -1).stream(), (fraction) => {
      if (fraction === 0.8) activateNewer();
    }),
    /checkpoint/,
  );
  checkOwner(newer, settings);
  prior.step();
  await assert.rejects(
    loadFrames(archive.stream(), undefined, {
      captureReview() {
        activateNewer();
        throw new Error('writer failed');
      },
    }),
    /writer failed/,
  );
  checkOwner(newer, settings);
});
