import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import { openNativeWorld } from '../../scripts/native-flow.mjs';
import { openWebGPUWorld, readWorld, runWorld } from '../../scripts/run-world.mjs';
import { startViewer } from '../../scripts/view-host.mjs';
import { BASELINE } from '../../sim-server/public/observatory/ancestralRegions.mjs';
import {
  openRecording,
  openRemoteSession,
  watchToken,
} from '../../sim-server/public/observatory/remote-session.mjs';
import { openSession } from '../../sim-server/public/observatory/session.mjs';
import { installSimulationWorker } from '../../sim-server/public/observatory/simulation-worker.mjs';
import { geometryBytes } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const options = { scale: 1, seed: 1321, habitat: 'basin', gpu: false };
const oldBanks = { ...options, habitat: 'archipelago', rules: 78 };

async function until(ready) {
  const deadline = Date.now() + 5000;
  while (!ready()) {
    assert(Date.now() < deadline, 'Timed out waiting for the census frame');
    await delay(5);
  }
}

test('the local session pins tick zero, replaces it and restores the saved observer', async (t) => {
  let view;
  const session = openSession(
    null,
    (next) => {
      view = next;
    },
    assert.fail,
  );
  t.after(() => session.close());
  await session.start(options);
  assert.equal(session.supportsAncestry, true);
  session.inspect(0);
  assert.equal(await session.pinAncestry(), 0);
  await until(() => view.ancestryTick === 0);
  assert.equal(view.censusDetail.original, true);
  assert(view.population.every((b) => b.ancestryStatus === BASELINE));
  const saved = await session.save();
  session.step();
  assert.equal(await session.pinAncestry(), 1);
  await until(() => view.ancestryTick === 1);
  assert.equal(view.tick, 1);
  assert.equal(await session.clearAncestry(), 1);
  await until(() => view.ancestryTick === null);
  assert.equal(view.censusDetail, null);
  assert(view.population.every((b) => b.ancestryStatus === undefined));
  await session.load(saved);
  assert.equal(view.ancestryTick, 0);
  assert.equal(view.tick, 0);
  await session.start(options);
  assert.equal(view.ancestryTick, null);
});

test('a restored Archipelago starts crossings at its current tick and cannot restart them', async (t) => {
  let view;
  const session = openSession(null, (next) => { view = next; }, assert.fail);
  t.after(() => session.close());
  await session.start(oldBanks);
  session.step();
  await session.clock(false, 1);
  await session.load(await session.save());
  assert.equal(view.tick, 1);
  assert.equal(view.passages, undefined);
  assert.equal(session.supportsPassages, true);
  assert.equal(await session.startPassages(), 1);
  await until(() => view.passages?.start === 1);
  const report = structuredClone(view.passages);
  await session.load(await session.save());
  assert.deepEqual(view.passages, report);
  await assert.rejects(session.startPassages(), /unavailable/);
  await session.start({ ...oldBanks, rules: 81 });
  assert.equal(view.passages.start, 0);
  await assert.rejects(session.startPassages(), /unavailable/);
  await session.start({ ...oldBanks, rules: 77 });
  await assert.rejects(session.startPassages(), /unavailable/);
  await session.start(options);
  await assert.rejects(session.startPassages(), /unavailable/);
});

test('observer changes dirty recovery under local backpressure and wait for a spare buffer', async (t) => {
  const packets = [],
    saved = [],
    tracked = [];
  const run = {
    id: 'test',
    save(w) {
      saved.push(w.ancestralRegions?.tick);
      tracked.push(w.passages?.start);
    },
  };
  let id = 0,
    job;
  const port = {
    postMessage(message, transfer) {
      if (message.packet) packets.push(structuredClone(message.packet, { transfer }));
      if (message.id === id) {
        if (message.error) job.reject(new Error(message.error));
        else job.resolve(message.value);
      }
    },
  };
  installSimulationWorker(port, { open: () => ({ create: () => run, close() {} }) });
  const send = (op, extra) => {
    job = Promise.withResolvers();
    port.onmessage({ data: { op, id: ++id, ...extra } });
    return job.promise;
  };
  t.after(() => port.onmessage({ data: { op: 'release' } }));
  await send('start', { options: oldBanks });
  await send('enableRecovery');
  await send('pinAncestry');
  await send('writeRecovery');
  assert.equal(packets.length, 1);
  await send('recycle', { buffers: packets[0].buffers });
  assert.equal(packets[1].meta.ancestryTick, 0);
  await send('clearAncestry');
  await send('writeRecovery');
  assert.deepEqual(saved, [undefined, 0, undefined]);
  await send('recycle', { buffers: packets[1].buffers });
  assert.equal(packets[2].meta.ancestryTick, null);
  assert.equal(packets[2].counts.ancestry, undefined);
  await assert.rejects(send('startPassages', { at: 1 }), /current tick/);
  await send('startPassages');
  await send('writeRecovery');
  await assert.rejects(send('startPassages'), /unavailable/);
  await send('writeRecovery');
  assert.deepEqual(tracked, [undefined, undefined, undefined, 0]);
  assert.equal(packets.length, 3);
  await send('recycle', { buffers: packets[2].buffers });
  assert.equal(packets[3].passages.start, 0);
});

// Use the actual runner and HTTP worker. Only the browser's same-origin
// request resolution is supplied here. A legacy host ignores the opt-in.
async function linked(t, backend, legacy = false, startOptions = options) {
  const webgpu = backend === 'Chrome',
    native = backend === 'Dawn';
  const directory = await mkdtemp(join(tmpdir(), 'census-transport-'));
  const w = webgpu
    ? await openWebGPUWorld(startOptions)
    : native
      ? await openNativeWorld(startOptions, readWorld)
      : await createBasin(startOptions);
  const viewer = await startViewer({ paused: true });
  const url = new URL(viewer.url),
    token = watchToken(url);
  const inbox = { viewer, lines: [] },
    records = [],
    sent = [];
  const finished = runWorld(
    w,
    {
      directory,
      webgpu,
      nativeGpu: native,
      ticks: Infinity,
      keep: 0,
      checkpointEvery: 0,
      reportEvery: 60,
    },
    inbox,
    (e) => records.push(e),
  );
  const request = globalThis.fetch;
  const local = (init) =>
    request(url.origin + '/live', { ...init, headers: { ...init.headers, origin: url.origin } });
  const post = (command) =>
    local({
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(command),
    });
  t.mock.method(globalThis, 'fetch', (path, init) => {
    if (path !== '/live') return request(path, init);
    const command = JSON.parse(init.body);
    sent.push(command.op);
    if (legacy) delete command.ancestryRevision;
    return local({ ...init, body: JSON.stringify(command) });
  });
  globalThis.document = { hidden: false };
  let view;
  const session = openRemoteSession(
    token,
    (next) => {
      view = next;
    },
    () => {},
    () => {},
    assert.fail,
  );
  t.after(async () => {
    session.display(false);
    delete globalThis.document;
    inbox.stop = 'test';
    try {
      await finished;
    } finally {
      await viewer.close();
      await w.dispose();
      await rm(directory, { recursive: true, force: true });
    }
  });
  await session.start();
  const archive = async () => {
    const { file } = await session.save();
    return gunzipSync(await readFile(join(directory, file)));
  };
  return { session, view, viewer, records, sent, token, post, archive };
}

for (const [backend, skip] of [
  ['CPU', false],
  ['Dawn', process.env.BASIN_TEST_NATIVE_GPU !== '1'],
  ['Chrome', process.env.BASIN_TEST_WEBGPU !== '1'],
]) {
  test(
    `linked ${backend} pins a paused census, refreshes peers and preserves recording guards`,
    { skip, timeout: 30000 },
    async (t) => {
      const { session, view, viewer, records, token, post, archive } = await linked(t, backend);
      assert.equal(session.supportsAncestry, true);
      session.inspect(0);
      await until(() => view.selectedId === 0);
      const before = await archive();
      const recording = await openRecording(token);
      const initial = view.version;
      assert.equal(await session.pinAncestry(), 0);
      await until(() => view.ancestryTick === 0);
      assert.equal(view.version, initial + 1);
      assert.equal(view.censusDetail.original, true);
      assert(view.population.every((b) => b.ancestryStatus === BASELINE));
      const pinned = await archive();
      assert(!before.equals(pinned));
      // Selecting a different resident now needs only the tiny detail reply.
      session.inspect(1);
      await until(() => view.selectedId === 1);
      assert.equal(view.version, initial + 1);
      assert.equal(view.censusDetail.tick, 0);
      assert.equal(view.censusDetail.primary, view.living.get(1).observation.regionId);
      // A second viewer pins the same tick. Every observer-aware viewer must
      // replace its full geometry even though neither the tick nor pin changed.
      assert.equal((await post({ op: 'pinAncestry' })).status, 200);
      await until(() => view.version === initial + 2);
      assert.equal((await post({ op: 'clearAncestry', at: 1 })).status, 400);
      assert.equal(await session.clearAncestry(), 0);
      await until(() => view.ancestryTick === null);
      assert.equal(view.version, initial + 3);
      assert.equal(view.censusDetail, null);
      assert(view.population.every((b) => b.ancestryStatus === undefined));
      assert(before.equals(await archive()));
      assert.equal(viewer.paused, true);
      assert.equal(records.filter((r) => r.event === 'command').length, 0);
      session.display(false);
      await recording.advanceTo(1);
      assert.equal(recording.view.tick, 1);
      assert.equal(viewer.paused, true);
    },
  );
}

test('linked crossings dirty a paused save and refresh peers without disturbing a pin or recording', async (t) => {
  const { session, view, viewer, records, token, post, archive } = await linked(t, 'CPU', false, {
    ...oldBanks,
    rules: 80,
  });
  assert.equal(session.supportsPassages, true);
  assert.equal((await post({ op: 'startPassages', at: 1 })).status, 400);
  await session.pinAncestry();
  await until(() => view.ancestryTick === 0);
  const before = await archive();
  const recording = await openRecording(token);
  const prior = view.version;
  let peer;
  const second = openRemoteSession(token, (v) => { peer = v; }, () => {}, () => {}, assert.fail);
  t.after(() => second.display(false));
  await second.start();
  assert.equal(peer.passages, undefined);
  assert.equal(await session.startPassages(), 0);
  await until(() => view.passages?.start === 0 && peer.passages?.start === 0);
  second.display(false);
  assert.equal(view.version, prior + 1);
  assert.equal(view.ancestryTick, 0);
  const after = await archive();
  assert(!before.equals(after));
  const header = JSON.parse(after.subarray(4, 4 + after.readUInt32LE(0)));
  assert.deepEqual(header.passages.report, view.passages);
  await assert.rejects(session.startPassages(), /already/);
  assert(after.equals(await archive()));
  assert.equal(viewer.paused, true);
  assert.equal(records.filter((r) => r.event === 'command').length, 0);
  session.display(false);
  await recording.advanceTo(1);
  assert.equal(recording.view.tick, 1);
  assert.equal(viewer.paused, true);
});

test('linked viewers opt into bound dye separately from the census', async (t) => {
  const {session,view,post} = await linked(t, 'CPU', false, {...options, rules:162});
  session.display(false);
  assert.equal(view.hasDyeLoad, true);
  for (const extra of [{}, {boundDye:true}]) {
    const response = await post({op:'frame', ancestryRevision:null, ...extra});
    const data = await response.arrayBuffer(), sizes = new DataView(data);
    const {packet:{counts}} = JSON.parse(new TextDecoder().decode(new Uint8Array(data,12,sizes.getUint32(0,true))));
    assert.equal(counts.dyeLoad, extra.boundDye ? counts.points : undefined);
    assert.equal(sizes.getUint32(8,true),geometryBytes(counts));
  }
});

test('legacy watchers receive the original geometry and detail while another viewer has a pin', async (t) => {
  const { session, view, post } = await linked(t, 'CPU');
  await session.pinAncestry();
  await until(() => view.ancestryTick === 0);
  session.display(false);
  const response = await post({ op: 'frame', selected: 0 });
  const data = await response.arrayBuffer();
  const sizes = new DataView(data);
  const json = sizes.getUint32(0, true);
  const { packet, base, ancestryRevision } = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 12, json)),
  );
  assert.equal(ancestryRevision, undefined);
  assert.equal(packet.meta.ancestryTick, undefined);
  assert.equal(packet.counts.ancestry, undefined);
  assert.equal(packet.detail.census, undefined);
  assert.equal(sizes.getUint32(8, true), geometryBytes(packet.counts));
  const detail = await (await post({ op: 'frame', selected: 1, base })).json();
  assert.equal(detail.detail.id, 1);
  assert.equal(detail.detail.census, undefined);
});

test('a viewer attached to an older runner declines unsupported actions while preserving inspection', async (t) => {
  const { session, view, sent } = await linked(t, 'CPU', true);
  assert.equal(session.supportsAncestry, false);
  assert.equal(session.supportsPassages, false);
  await assert.rejects(session.startPassages(), /cannot track/);
  await assert.rejects(session.pinAncestry(), /cannot pin/);
  await assert.rejects(session.clearAncestry(), /cannot pin/);
  session.inspect(0);
  await until(() => view.selectedId === 0);
  assert(sent.every((op) => op === 'frame'));
});
