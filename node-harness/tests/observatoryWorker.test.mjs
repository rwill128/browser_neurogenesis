import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { installSimulationWorker } from '../../sim-server/public/observatory/simulation-worker.mjs';
import { openSession } from '../../sim-server/public/observatory/session.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

const options = { seed: 1321, scale: 1, gpu: false };
async function digest(file) {
  return createHash('sha256')
    .update(gunzipSync(await file.arrayBuffer()))
    .digest('hex');
}

test('a stalled viewer drops only display frames, preserves every step and drains exactly on pause', async () => {
  const sent = [];
  const port = { postMessage: (data, transfer) => sent.push(structuredClone(data, { transfer })) };
  installSimulationWorker(port);
  let id = 0;
  function enqueue(op, fields) {
    port.onmessage({ data: { op, ...fields, id: ++id } });
  }
  async function drained() {
    for (let i = 0; i < 100; i++) {
      const response = sent.find((m) => m.id === id && m.fraction === undefined);
      if (response) {
        assert.equal(response.error, undefined);
        return response.value;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail('Worker did not acknowledge its command');
  }
  enqueue('start', { options });
  await drained();
  const first = sent[0].packet;
  assert.equal(first.meta.tick, 0);
  enqueue('inspect', { body: 0 });
  for (let i = 0; i < 18; i++) enqueue('step');
  enqueue('clock', { playing: false, speed: 1 });
  assert.equal(await drained(), 18);
  assert.equal(sent.filter((m) => m.packet).length, 1);
  enqueue('recycle', { buffers: first.buffers });
  assert.equal(await drained(), 18);
  const packets = sent.filter((m) => m.packet);
  assert.equal(packets.length, 2);
  assert.equal(packets[1].packet.meta.tick, 18);
  assert.equal(packets[1].packet.detail.id, 0);
  enqueue('save');
  const saved = await drained();
  const w = await createBasin(options);
  try {
    for (let i = 0; i < 18; i++) w.step();
    const expected = await new Response(saveStream(w)).blob();
    assert.equal(await digest(saved), await digest(expected));
  } finally {
    w.dispose();
  }
});

test('the viewer can inspect, paint, stream, restore and recover from a truncated file while paused', async (t) => {
  const errors = [];
  let view;
  const session = openSession(
    null,
    (packet) => (view = packet),
    (e) => errors.push(e),
  );
  t.after(() => session.close());
  await session.start(options);
  const first = view;
  session.step();
  view.brush('shade', 160, 110);
  view.setControls({ light: 27 });
  session.inspect(0);
  session.step();
  await session.clock(false, 1);
  assert.equal(view.tick, 2);
  assert.equal(view.controls.light, 27);
  assert.equal(view.selectedId, 0);
  const blob = await session.save();
  session.step();
  await session.clock(false, 1);
  assert.equal(view.tick, 3);
  const advanced = await digest(await session.save());
  await assert.rejects(session.load(blob.slice(0, -90)));
  assert.equal(view.tick, 3);
  assert.equal(await digest(await session.save()), advanced);
  await session.load(blob);
  assert.notEqual(view, first);
  assert.equal(view.tick, 2);
  assert.equal(view.selectedId, null);
  session.step();
  await session.clock(false, 1);
  const { readable, writable } = new TransformStream();
  const [, result] = await Promise.all([session.save(undefined, writable), new Response(readable).blob()]);
  assert.equal(await digest(result), advanced);
  assert.deepEqual(errors, []);
});

test(
  'the clock runs without visible frames and returns a complete paused snapshot',
  { timeout: 10000 },
  async (t) => {
    const errors = [];
    let view,
      packets = 0;
    const session = openSession(
      null,
      (next) => {
        view = next;
        packets++;
      },
      (e) => errors.push(e),
    );
    t.after(() => session.close());
    await session.start(options);
    session.display(false);
    await session.clock(true, 4);
    await new Promise((resolve) => setTimeout(resolve, 140));
    assert.equal(packets, 1);
    await session.clock(false, 1);
    const paused = view.tick;
    assert.ok(paused > 0);
    session.display(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(view.tick, paused);
    assert.equal(packets, 2);
    assert.deepEqual(errors, []);
  },
);
