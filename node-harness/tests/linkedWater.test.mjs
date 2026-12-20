import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { startViewer } from '../../scripts/view-host.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, geometryBytes } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openRemoteSession, openRecording, watchToken } from '../../sim-server/public/observatory/remote-session.mjs';

const config = { scale: 1, seed: 7319, gpu: false };

test('a static geometry packet does not sample water or omit any organisms, motes or inspector data', async t => {
  const w = await createBasin(config);
  t.after(() => w.dispose());
  await w.step();
  w.pinAncestry();
  const full = packView(w, 1).packet;
  const input = Object.create(w);
  const fluid = Object.create(w.fluid);
  Object.defineProperty(fluid, 'densityR', { get: () => assert.fail('sampled dynamic water') });
  Object.defineProperty(input, 'fluid', { value: fluid });
  const partial = packView(input, 1, undefined, { omitWater: true }).packet;
  const { buffers, nutrientSites, ...data } = full;
  assert.ok(nutrientSites?.length > 0);
  assert.ok(!('nutrientSites' in partial));
  const { buffers: reduced, ...result } = partial;
  assert.deepEqual(data, result);
  assert.equal(reduced[0].byteLength, 0);
  assert.deepEqual(reduced[1], buffers[1]);
  const refreshed = packView(w, 1, reduced).packet;
  assert.deepEqual(refreshed.buffers, buffers);
  assert.equal(refreshed.nutrientSites, nutrientSites);
});

test('linked static layers reuse geography safely across paused edits, late frames and reconnects', { timeout: 15000 }, async t => {
  const w = await createBasin(config);
  const host = await startViewer({ paused: true });
  const url = new URL(host.url), token = watchToken(url);
  const actual = globalThis.fetch;
  const messages = [], errors = [];
  let running = true, view, connected, hold, legacy = false, loseFrame = false, staleMaps;
  const servicing = (async () => {
    while (running) {
      await host.service(w, { advance: () => w.step(), apply: c => w.brush(c.op, c.x, c.y) });
      await delay(1);
    }
  })();
  globalThis.document = { hidden: false };
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    const command = JSON.parse(options.body);
    if (legacy) delete command.omitWater;
    const response = await actual(url.origin + path, {
      ...options, headers: { ...options.headers, origin: url.origin }, body: JSON.stringify(command),
    });
    if (command.op !== 'frame' || response.status === 204) return response;
    if (response.headers.get('content-type').startsWith('application/json')) return response;
    const bytes = await response.clone().arrayBuffer();
    if (staleMaps && command.base === null) {
      const stale = staleMaps;
      staleMaps = null;
      return stale;
    }
    const header = new DataView(bytes);
    messages.push({ request: command, maps: header.getUint32(4, true) });
    if (staleMaps === false && command.omitWater) staleMaps = response.clone();
    if (hold) {
      const gate = hold;
      hold = null;
      await gate.promise;
    }
    if (loseFrame) {
      loseFrame = false;
      throw new Error('lost response');
    }
    return response;
  });
  const session = openRemoteSession(token, v => { view = v; }, () => {}, ok => { connected = ok; }, e => errors.push(e));
  t.after(async () => {
    running = false;
    session.display(false);
    await servicing;
    await host.close();
    w.dispose();
    delete globalThis.document;
  });
  async function until(pred) {
    const end = Date.now() + 4500;
    while (!pred()) {
      assert(Date.now() < end, 'Timed out waiting for the linked frame');
      await delay(5);
    }
  }
  let activated = 0;
  const resume = () => {
    assert.equal(view.waterOmitted, false);
    assert.deepEqual(view.buffers[0], packView(w).packet.buffers[0]);
    activated++;
  };
  await session.start();
  const cells = w.fieldSize ** 2;
  const original = view.buffers[0];
  assert.equal(messages[0].maps, cells * 10);
  assert.equal(session.layerReady(true), true);
  await session.step();
  session.inspect(0);
  await until(() => view.tick === 1 && view.selectedId === 0);
  assert.equal(messages.at(-1).maps, 0);
  assert.equal(view.buffers[0], original);
  assert.equal(view.waterOmitted, true);
  assert.deepEqual(view.regions.labels, w.regions.labels);
  const full = packView(w, 0).packet;
  const n = geometryBytes(full.counts);
  assert.deepEqual(new Uint8Array(view.buffers[1], 0, n), new Uint8Array(full.buffers[1], 0, n));
  assert.deepEqual(view.textures.chemistry.filter((_, j) => j % 4 === 3),
    new Uint8ClampedArray(full.buffers[0], cells * 4, cells * 4).filter((_, j) => j % 4 === 3));
  assert.notDeepEqual(view.buffers[0], full.buffers[0]);
  await session.pinAncestry();
  await until(() => view.ancestryTick === 1);
  assert.equal(messages.at(-1).maps, 0);
  assert.equal(view.censusDetail.original, true);
  session.inspect(1);
  await until(() => view.selectedId === 1);
  assert.equal(view.waterOmitted, true);
  // A superseded full response must not activate a layer or overwrite
  // the retained arrays. The next request still needs complete water.
  const gate = hold = Promise.withResolvers();
  assert.equal(session.layerReady(false, resume), false);
  await until(() => !hold);
  assert.equal(session.layerReady(true), true);
  gate.resolve();
  staleMaps = false;
  await session.clearAncestry();
  await until(() => view.ancestryTick === null);
  assert.equal(activated, 0);
  assert.equal(view.waterOmitted, true);
  assert.equal(session.layerReady(false, resume), false);
  // Reject a geometry-only reply replayed against the full request.
  await until(() => !connected);
  assert.equal(activated, 0);
  assert.equal(view.waterOmitted, true);
  session.inspect(0);
  await until(() => activated === 1);
  assert.equal(messages.at(-1).maps, cells * 10);
  assert.equal(view.tick, 1);
  // Switch just as an omitted-water reply is about to arrive. The
  // currently displayed complete water can be used immediately.
  const delayed = hold = Promise.withResolvers();
  assert.equal(session.layerReady(true), true);
  await session.step();
  session.inspect(2);
  await until(() => !hold);
  assert.equal(messages.at(-1).maps, 0);
  assert.equal(session.layerReady(false, resume), true);
  delayed.resolve();
  await until(() => view.tick === 2);
  assert.equal(messages.at(-1).maps, cells * 8);
  assert.deepEqual(view.buffers[0], packView(w).packet.buffers[0]);
  assert.equal(activated, 1);
  // Old servers can ignore the optional request and send normal frames.
  legacy = true;
  session.layerReady(true);
  await session.step();
  session.inspect(3);
  await until(() => view.tick === 3);
  assert.equal(view.waterOmitted, false);
  legacy = false;
  loseFrame = true;
  await session.step();
  session.inspect(4);
  await until(() => !connected);
  session.inspect(5);
  await until(() => connected && view.tick === 4);
  assert.equal(messages.at(-1).maps, cells * 10);
  assert.equal(messages.at(-1).request.omitWater, undefined);
  assert.deepEqual(view.buffers[0], packView(w).packet.buffers[0]);
  session.display(false);
  const recording = await openRecording(token);
  await recording.advanceTo(5);
  assert.equal(messages.at(-1).maps, cells * 8);
  assert.deepEqual(recording.view.buffers[0], packView(w).packet.buffers[0]);
  assert.deepEqual(errors, []);
});
