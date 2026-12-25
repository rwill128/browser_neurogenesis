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

test('a stalled viewer drops only display frames, preserves every step and drains exactly on pause', { timeout: 30000 }, async () => {
  const sent = [], pending = new Map();
  const port = {
    postMessage(data, transfer) {
      const message = structuredClone(data, { transfer });
      sent.push(message);
      // Saving can send progress before the final acknowledgement.
      if (message.id != null && message.fraction === undefined) {
        pending.get(message.id)?.(message);
        pending.delete(message.id);
      }
    },
  };
  installSimulationWorker(port);
  let id = 0, last;
  function enqueue(op, fields) {
    const request = ++id;
    last = new Promise(resolve => pending.set(request, resolve));
    port.onmessage({ data: { op, ...fields, id: request } });
  }
  async function drained() {
    const response = await last;
    assert.equal(response.error, undefined);
    assert.equal(pending.size, 0);
    return response.value;
  }
  enqueue('start', { options });
  await drained();
  const first = sent[0].packet;
  assert.equal(first.meta.tick, 0);
  assert.equal(first.counts.ranges, first.counts.bodies);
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
  const w = await createBasin({ ...options, planFloorEnabled: true });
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
  assert.equal(view.hasFormIds, true);
  assert.equal(view.living.get(0).formId, 0);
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

test('a continuously overdue CPU clock yields to the first display and pause command', async t => {
  const errors = [];
  let view, first;
  const frame = new Promise(resolve => { first = resolve; });
  const session = openSession(null, next => {
    view = next;
    if (view.tick > 0) first(view.tick);
  }, e => errors.push(e));
  t.after(() => session.close());
  await session.start(options);
  // Make every step miss its deadline, independent of host CPU speed.
  await session.clock(true, 1e9);
  const observed = await frame;
  await session.clock(false, 1);
  assert.ok(view.tick >= observed);
  assert.ok(view.tick - observed < 16, 'pause waited for a queue of ' + (view.tick - observed) + ' extra steps');
  assert.deepEqual(errors, []);
});

test('a wake-up queued behind a frame return cannot start a second clock', async t => {
  const wakes = [];
  const original = globalThis.MessageChannel;
  t.after(() => { globalThis.MessageChannel = original; });
  globalThis.MessageChannel = class {
    port1 = { postMessage: () => wakes.push(this.port2.onmessage) };
    port2 = { postMessage: () => wakes.push(this.port1.onmessage) };
  };
  const replies = new Map();
  let id = 0, buffers;
  const port = {
    postMessage(data) {
      if (data.packet) buffers = data.packet.buffers;
      if (data.id) replies.get(data.id)(data);
    },
  };
  installSimulationWorker(port);
  const send = (op, fields) => new Promise(resolve => {
    replies.set(++id, resolve);
    port.onmessage({ data: { op, id, ...fields } });
  });
  await send('start', { options });
  await send('clock', { playing: true, speed: 1e9 });
  assert.equal(wakes.length, 1);
  // Trigger the scheduled callback with the previous packet still queued.
  const recycling = send('recycle', { buffers });
  wakes.shift()();
  const progress = await send('progress');
  await recycling;
  assert.equal(progress.value.tick, 1);
  assert.equal(wakes.length, 1);
  await send('release');
});
