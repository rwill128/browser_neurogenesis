import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { startViewer } from '../../scripts/view-host.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { geometryBytes, inspectView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openRemoteSession } from '../../sim-server/public/observatory/remote-session.mjs';

// Use the actual loopback worker and client. Control when one already fetched
// response reaches the viewer, independent of the speed of the machine.
test('linked inspection reuses only acknowledged frames across commands and reconnects', { timeout: 15000 }, async t => {
  const world = await createBasin({ scale: 1, seed: 1321, gpu: false });
  const host = await startViewer({ paused: true });
  const { origin, hash } = new URL(host.url);
  let running = true, view, online, paused, hold, disconnect = false;
  const actions = {
    advance: () => world.step(),
    apply: c => world.brush(c.op, c.x, c.y),
    save: () => 'test.ngz',
  };
  const service = (async () => {
    while (running) {
      await host.service(world, actions);
      await delay(1);
    }
  })();
  const original = globalThis.fetch;
  const replies = [], published = [], errors = [];
  globalThis.document = { hidden: false };
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    const command = JSON.parse(options.body);
    if (disconnect && command.op === 'frame') {
      disconnect = false;
      throw new Error('Connection interrupted');
    }
    const response = await original(origin + path, { ...options, headers: { ...options.headers, origin } });
    if (command.op !== 'frame' || response.status === 204) return response;
    const json = response.headers.get('content-type').includes('application/json');
    if (json) replies.push({ detail: (await response.clone().json()).detail?.id ?? null });
    else {
      const bytes = await response.clone().arrayBuffer();
      const header = new DataView(bytes), n = header.getUint32(0, true);
      const { packet } = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 12, n)));
      replies.push({ maps: header.getUint32(4, true), geometry: header.getUint32(8, true),
        used: geometryBytes(packet.counts) });
    }
    if (hold) {
      const gate = hold;
      hold = null;
      await gate.promise;
    }
    return response;
  });
  const session = openRemoteSession(hash.slice(7), v => {
    view = v;
    published.push(v.selectedId);
  }, p => { paused = p; }, status => { online = status; }, error => errors.push(error));
  t.after(async () => {
    running = false;
    session.display(false);
    await service;
    await host.close();
    world.dispose();
    delete globalThis.document;
  });
  const until = async predicate => {
    const deadline = Date.now() + 3500;
    while (!predicate()) {
      assert(Date.now() < deadline, 'Timed out waiting for linked view');
      await delay(2);
    }
  };
  await session.start();
  assert.equal(view.hasFormIds, true);
  assert.equal(view.living.get(1).formId, world.living.get(1).observation.descent.form);
  const version = view.version, maps = view.buffers[0], cells = world.fieldSize ** 2;
  assert.equal(replies[0].maps, cells * 10);
  assert.equal(replies[0].geometry, replies[0].used);

  const stale = (hold = Promise.withResolvers());
  session.inspect(0);
  await until(() => !hold);
  session.inspect(1);
  stale.resolve();
  await until(() => view.selectedId === 1);
  assert.deepEqual(published, [null, 1]);
  assert.deepEqual(replies.slice(-2), [{ detail: 0 }, { detail: 1 }]);
  assert.deepEqual(view.descent.inspect(1), inspectView(world, 1).ancestry);
  assert.equal(view.living.get(1).formId, world.living.get(1).observation.descent.form);
  assert.equal(view.version, version);

  await session.clock(true);
  assert.equal(paused, false);
  await session.clock(false);
  await session.save();
  session.inspect(null);
  await until(() => view.selectedId === null);
  assert.equal(paused, true);
  assert.equal(view.version, version);
  assert.deepEqual(replies.at(-1), { detail: null });

  view.brush('feed', 200, 100);
  await until(() => view.paintVersion === 1);
  assert.equal(view.state.particles.length, world.state.particles.length);
  assert.equal(replies.at(-1).maps, cells * 8);
  assert.equal(replies.at(-1).geometry, replies.at(-1).used);
  assert.equal(view.buffers[0], maps);
  assert.deepEqual(view.regions.labels, world.regions.labels);
  await session.step();
  await until(() => view.tick === 1);
  assert.equal(view.version, version + 2);
  disconnect = true;
  session.inspect(2);
  await until(() => !online);
  session.inspect(3);
  await until(() => online && view.selectedId === 3);
  assert.equal(replies.at(-1).maps, cells * 10);
  assert.deepEqual(view.regions.labels, world.regions.labels);
  assert.deepEqual(errors, []);
});
