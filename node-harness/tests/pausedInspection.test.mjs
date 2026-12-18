import test from 'node:test';
import assert from 'node:assert/strict';
import { installSimulationWorker } from '../../sim-server/public/observatory/simulation-worker.mjs';
import { openSession } from '../../sim-server/public/observatory/session.mjs';

const options = { seed: 1321, scale: 1, gpu: false };

test('a paused selection at a matching snapshot updates only the inspector, even for ID zero', async (t) => {
  const errors = [],
    frames = [];
  const session = openSession(
    null,
    (v, reset) => frames.push({ v, reset, id: v.selectedId }),
    (e) => errors.push(e),
  );
  t.after(() => session.close());
  await session.start(options);
  const initial = frames[0].v,
    version = initial.version;
  const buffers = initial.buffers,
    first = initial.living.get(0);
  const file = await session.save();
  for (const id of [0, 2, null, 0]) {
    const n = frames.length;
    session.inspect(id);
    await session.clock(false, 1);
    const { v, reset } = frames.at(-1);
    assert.equal(frames.length, n + 1);
    assert.equal(reset, false);
    assert.equal(v, initial);
    assert.equal(v.version, version);
    assert.equal(v.buffers, buffers);
    assert.equal(v.living.get(0), first);
    assert.equal(v.selectedId, id);
    if (id === null) {
      assert.equal(v.development, null);
      assert.equal(v.descent.selected, null);
      assert.equal(v.anchors, null);
      assert.equal(v.exchanges, null);
    } else {
      assert.equal(v.development.ages.length, v.living.get(id).massPoints.length);
      assert.ok(v.living.get(id).observation.ancestors);
    }
  }
  await session.load(file);
  session.inspect(0);
  await session.clock(false, 1);
  const restored = frames.at(-1).v;
  assert.notEqual(restored, initial);
  assert.equal(restored.selectedId, 0);
  assert.equal(restored.tick, 0);
  assert.deepEqual(restored.development, initial.development);
  assert.deepEqual(errors, []);
});

test('same-tick edits, census changes, backpressure and world resets cannot use an old snapshot', async (t) => {
  let nonce = 0,
    complete;
  const seen = [];
  const port = {
    postMessage(data, transfer) {
      if (data.id === nonce) {
        complete(data);
        return;
      }
      seen.push(structuredClone(data, { transfer }));
    },
  };
  installSimulationWorker(port);
  t.after(() => port.onmessage({ data: { op: 'release' } }));
  async function send(op, fields) {
    const ack = await new Promise((resolve) => {
      complete = resolve;
      port.onmessage({ data: { op, ...fields, id: ++nonce } });
    });
    assert.equal(ack.error, undefined);
  }
  await send('start', { options });
  const [first] = seen;
  assert.ok(first.snapshot > 0);
  await send('recycle', { buffers: [] });
  await send('inspect', { body: 0, snapshot: first.snapshot });
  assert.deepEqual(Object.keys(seen.at(-1)).sort(), ['inspection', 'snapshot']);
  assert.equal(seen.at(-1).inspection.id, 0);
  await send('inspect', { body: null, snapshot: first.snapshot });
  assert.equal(seen.at(-1).inspection, null);
  await send('brush', { args: ['shade', 160, 110] });
  const brushed = seen.at(-1);
  assert.notEqual(brushed.snapshot, first.snapshot);
  assert.equal(brushed.packet.meta.tick, 0);
  // Leave the brush packet in flight, then mutate the same tick again.
  await send('controls', { patch: { light: 27 } });
  await send('pinAncestry');
  await send('inspect', { body: 1, snapshot: brushed.snapshot });
  assert.equal(seen.at(-1), brushed);
  await send('recycle', { buffers: first.packet.buffers });
  const edited = seen.at(-1);
  assert.equal(edited.packet.detail.id, 1);
  assert.equal(edited.packet.meta.tick, 0);
  assert.notEqual(edited.snapshot, brushed.snapshot);
  await send('recycle', { buffers: brushed.packet.buffers });
  await send('inspect', { body: 2, snapshot: brushed.snapshot });
  assert.equal(seen.at(-1).packet.detail.id, 2);
  const older = seen.at(-1);
  await send('start', { options: { ...options, seed: 78 } });
  const reset = seen.at(-1);
  assert.equal(reset.reset, true);
  assert.notEqual(reset.snapshot, older.snapshot);
  await send('recycle', { buffers: [] });
  await send('inspect', { body: 0, snapshot: older.snapshot });
  assert.equal(seen.at(-1).packet.detail.id, 0);
  assert.equal(seen.at(-1).packet.meta.seed, 78);
});
