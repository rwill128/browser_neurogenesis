import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { startViewer } from '../../scripts/view-host.mjs';
import { runWorld, parseOptions } from '../../scripts/run-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

const digest = async (path) =>
  createHash('sha256')
    .update(gunzipSync(await readFile(path)))
    .digest('hex');
function api(viewer) {
  const { origin, hash } = new URL(viewer.url);
  return (body, overrides = {}) =>
    fetch(origin + '/live', {
      method: 'POST',
      headers: {
        origin,
        authorization: 'Bearer ' + hash.slice('#watch='.length),
        'content-type': 'application/json',
        ...overrides,
      },
      body: JSON.stringify(body),
    });
}

async function frame(post, selected = null, version = null) {
  const reply = await post({ op: 'frame', selected, version });
  if (reply.status === 204) return null;
  assert.equal(reply.status, 200);
  const data = await reply.arrayBuffer();
  const header = new DataView(data);
  const jsonSize = header.getUint32(0, true),
    maps = header.getUint32(4, true),
    geometry = header.getUint32(8, true);
  const offset = 12 + jsonSize;
  assert.equal(data.byteLength, offset + maps + geometry);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 12, jsonSize)));
  info.packet.buffers = [data.slice(offset, offset + maps), data.slice(offset + maps)];
  return { ...info, view: unpackView(info.packet) };
}

test('runner viewer is a local, authenticated interface with no filesystem operations', async (t) => {
  const v = await startViewer();
  t.after(() => v.close());
  const post = api(v);
  const root = new URL(v.url).origin;
  assert.match(root, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.match(await (await fetch(v.url)).text(), /Neurogenesis/);
  assert.equal((await fetch(root + '/scripts/run-world.mjs')).status, 404);
  assert.equal((await fetch(root + '/observatory/secret.ngz')).status, 404);
  assert.equal((await post({ op: 'frame' }, { authorization: 'Bearer wrong' })).status, 403);
  assert.equal((await post({ op: 'clock', paused: true }, { origin: 'https://example.com' })).status, 403);
  assert.equal((await post({ op: 'set', payload: 'a'.repeat(6000) })).status, 413);
  assert.throws(() => parseOptions(['--out', 'x', '--ticks', '1', '--paused']), /requires --viewer/);
});

test(
  'live inspection, a brush, a manual step, a scheduled change and a save reproduce the unattended run',
  { timeout: 30000 },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'ng-live-'));
    const config = { seed: 1321, gpu: false, scale: 1 };
    const w = await createBasin(config);
    const viewer = await startViewer({ paused: true });
    const records = [];
    const inbox = { viewer, lines: [JSON.stringify({ op: 'set', light: 37, at: 1 })] };
    const opts = { directory, reportEvery: 1, checkpointEvery: 0, keep: 3, ticks: 4 };
    const finished = runWorld(w, opts, inbox, (r) => records.push(r));
    t.after(async () => {
      inbox.stop = 'test';
      await finished.catch(() => {});
      await viewer.close();
      w.dispose();
      await rm(directory, { recursive: true, force: true });
    });
    const post = api(viewer);
    const first = await frame(post);
    assert.equal(first.view.tick, 0);
    assert.equal(first.paused, true);
    assert.equal(await frame(post, null, first.version), null);
    const observed = await frame(post, 0, first.version);
    assert.equal(observed.view.selectedId, 0);
    assert.equal((await post({ op: 'stop' })).status, 400);
    assert.equal((await post({ op: 'feed', x: -1, y: 5 })).status, 400);
    assert.equal((await post({ op: 'set', mutation: 350 })).status, 400);
    const floor = { op: 'planFloor', enabled: true, minimum: 6 };
    for (const patch of [{ enabled: 1 }, { minimum: 51 }, { minimum: 1.2 }, { at: 0 }, { introduced: 3 }])
      assert.equal((await post({ ...floor, ...patch })).status, 400);
    assert.equal(await frame(post, 0, observed.version), null);
    assert.equal((await post(floor)).status, 200);
    const stocked = await frame(post, 0, observed.version);
    assert.notEqual(stocked.base, observed.base);
    assert.equal(stocked.view.tick, 0);
    assert.equal(stocked.view.planFloor.enabled, true);
    assert.equal(stocked.view.planFloor.minimum, 6);
    assert.equal((await post({ op: 'feed', x: 150, y: 112 })).status, 200);
    const painted = await frame(post, 0, observed.version);
    assert.ok(painted.view.state.particles.length > first.view.state.particles.length);
    assert.deepEqual(await (await post({ op: 'step' })).json(), { tick: 1, paused: true });
    const next = await frame(post, 0, painted.version);
    assert.equal(next.view.tick, 1);
    assert.equal(next.view.controls.light, 37);
    const snapshot = await (await post({ op: 'save' })).json();
    assert.equal(snapshot.tick, 1);
    assert.match(snapshot.file, /^tick-\d+-\d+\.ngz$/);
    assert.equal((await post({ op: 'clock', paused: false })).status, 200);
    const actual = await finished;
    assert.equal(w.tick, 4);
    assert.equal(records.filter((x) => x.event === 'command').length, 3);
    const reference = await createBasin(config);
    t.after(() => reference.dispose());
    const expected = await runWorld(
      reference,
      opts,
      {
        lines: [
          JSON.stringify(floor),
          JSON.stringify({ op: 'feed', x: 150, y: 112 }),
          JSON.stringify({ op: 'set', light: 37, at: 1 }),
        ],
      },
      () => {},
    );
    assert.equal(await digest(actual), await digest(expected));
  },
);
