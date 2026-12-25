import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { installSimulationWorker } from '../../sim-server/public/observatory/simulation-worker.mjs';
import { reviewPlayer } from '../../sim-server/public/observatory/reviewPlayer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

const options = { seed: 1321, scale: 1, gpu: false };
const digest = async (blob) => createHash('sha256').update(gunzipSync(await blob.arrayBuffer())).digest('hex');

test('fast-forward coalesces paints, preserves ticks and publishes on inspection and pause', async (t) => {
  let time = 0, nonce = 0;
  const pending = new Map(), frames = [];
  const port = {
    postMessage(data, transfer) {
      const reply = structuredClone(data, { transfer });
      if (reply.packet) frames.push(reply.packet);
      if (reply.id && reply.fraction === undefined) pending.get(reply.id)(reply);
    },
  };
  installSimulationWorker(port);
  function send(op, fields = {}) {
    const id = ++nonce;
    return new Promise((resolve, reject) => {
      pending.set(id, (reply) => {
        pending.delete(id);
        if (reply.error) reject(new Error(reply.error));
        else resolve(reply.value);
      });
      port.onmessage({ data: { id, op, ...fields } });
    });
  }
  const recycle = () => send('recycle', { buffers: frames.at(-1).buffers });
  await send('start', { options });
  await recycle();
  // Drive the timer ticks ourselves so no test depends on host speed.
  t.mock.method(performance, 'now', () => time);
  // Only the initial, immediately due wake-up is queued on this channel.
  // The test sends its own serial tick commands while it remains pending.
  t.mock.method(globalThis, 'MessageChannel', class {
    port1 = { postMessage() {}, close() {} };
    port2 = { postMessage() {}, close() {} };
  });
  await send('clock', { playing: true, speed: 4 });
  for (let i = 1; i <= 8; i++) {
    time = i * 5;
    assert.equal(await send('tick'), i);
    if (i === 1) await recycle();
  }
  assert.deepEqual(frames.map((p) => p.meta.tick), [0, 1, 8]);
  // Request an inspector while the packet for tick 8 is still in flight.
  await send('inspect', { body: 0 });
  await recycle();
  assert.equal(frames.at(-1).detail.id, 0);
  assert.equal(frames.length, 4);
  await recycle();
  time += 5;
  await send('tick');
  assert.equal(frames.length, 4);
  assert.equal(await send('clock', { playing: false, speed: 4 }), 9);
  assert.equal(frames.at(-1).meta.tick, 9);
  assert.equal(frames.length, 5);
  t.mock.restoreAll();
  const actual = await send('save');
  const w = await createBasin({ ...options, planFloorEnabled: true });
  try {
    for (let i = 0; i < 9; i++) w.step();
    assert.equal(await digest(actual), await digest(await new Response(saveStream(w)).blob()));
  } finally {
    w.dispose();
    port.onmessage({ data: { op: 'release' } });
  }
});

test('recording speed includes time spent decoding, without skipping a slow sample', async (t) => {
  let time = 0;
  t.mock.method(performance, 'now', () => time);
  const original = globalThis.document;
  const elements = new Map();
  globalThis.document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, { setAttribute() {} });
    return elements.get(id);
  } };
  t.after(() => {
    if (original) globalThis.document = original;
    else delete globalThis.document;
  });
  const frames = [], requests = [], slow = Promise.withResolvers();
  const source = {
    ticks: [0, 10, 40, 100],
    async frame(index) {
      requests.push(index);
      if (index === 1) await slow.promise;
      return { view: { index } };
    },
  };
  const player = reviewPlayer(source, { view: {} }, {
    present: (v) => frames.push(v.index), pause() {}, notify: assert.fail,
  });
  const advance = (ms) => player.advance(time = ms, 4);
  player.play();
  advance(249);
  assert.equal(requests.length, 0);
  advance(250);
  advance(650);
  assert.deepEqual(requests, [1]);
  slow.resolve();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(frames, [1]);
  advance(651);
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(frames, [1, 2]);
  advance(900);
  assert.deepEqual(requests, [1, 2]);
  advance(901);
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(frames, [1, 2, 3]);
  player.close();
});
