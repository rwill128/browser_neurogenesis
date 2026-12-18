import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { startViewer } from '../../scripts/view-host.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openRecording, watchToken } from '../../sim-server/public/observatory/remote-session.mjs';

const record = fileURLToPath(new URL('../../scripts/record-basin.mjs', import.meta.url));
const run = promisify(execFile);

async function fixture(t) {
  const w = await createBasin({ scale: 1, seed: 1321, gpu: false });
  const host = await startViewer({ paused: true });
  const url = new URL(host.url),
    token = watchToken(url);
  let running = true;
  const service = (async () => {
    while (running) {
      await host.service(w, {
        advance: () => w.step(),
        apply: (command) => w.brush(command.op, command.x, command.y),
      });
      await delay(1);
    }
  })();
  t.after(async () => {
    running = false;
    await service;
    await host.close();
    w.dispose();
  });
  const fetchLocal = globalThis.fetch;
  const send = (path, init) =>
    fetchLocal(url.origin + path, { ...init, headers: { ...init.headers, origin: url.origin } });
  const post = (message) =>
    send('/live', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(message),
    });
  const calls = [];
  const control = {};
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    const command = JSON.parse(init.body);
    calls.push(command.op);
    if (command.op === 'frame' && control.busy) {
      control.busy = false;
      return new Response(null, { status: 204 });
    }
    const response = await send(path, init);
    if (command.op === 'stepIfUnchanged') await control.afterStep?.(response);
    return response;
  });
  return { w, host, token, post, calls, control };
}

test('recording retries a busy frame, advances once per tick and recycles viewer storage', async (t) => {
  const { w, host, token, calls, control } = await fixture(t);
  control.busy = true;
  const player = await openRecording(token);
  const maps = player.view.buffers[0];
  assert.equal(w.tick, 0);
  await player.advanceTo(0);
  await player.advanceTo(3);
  assert.equal(player.view.tick, 3);
  assert.equal(w.tick, 3);
  assert.deepEqual(calls, [
    'frame',
    'frame',
    'stepIfUnchanged',
    'stepIfUnchanged',
    'stepIfUnchanged',
    'frame',
  ]);
  await player.advanceTo(4);
  assert.equal(player.view.buffers[0], maps);
  assert.equal(player.counts.bodies, w.population.length);
  assert.equal(
    player.counts.points,
    w.population.reduce((n, b) => n + b.massPoints.length, 0),
  );
  assert.deepEqual(player.view.regions.labels, w.regions.labels);
  assert.equal(player.view.births, w.births);
  assert.equal(player.view.deaths, w.deaths);
  assert.equal(host.paused, true);
  await assert.rejects(player.advanceTo(2), /Invalid recording tick/);
  assert.equal(w.tick, 4);
});

test('competing recorders, edits and playback cannot advance a stale snapshot', async (t) => {
  const { w, host, token, post } = await fixture(t);
  const first = await openRecording(token),
    second = await openRecording(token);
  await first.advanceTo(1);
  await assert.rejects(second.advanceTo(1), /changed/);
  assert.equal(w.tick, 1);
  assert.equal((await post({ op: 'shade', x: 10, y: 20 })).status, 200);
  await assert.rejects(first.advanceTo(2), /changed/);
  assert.equal(w.tick, 1);
  const fresh = await openRecording(token);
  await post({ op: 'clock', paused: false });
  await assert.rejects(fresh.advanceTo(2), /changed/);
  await assert.rejects(openRecording(token), /already paused/);
  assert.equal(w.tick, 1);
  assert.equal(host.paused, false);
});

test('an intervention after step acknowledgement aborts before returning an edited frame', async (t) => {
  const { w, token, control, post } = await fixture(t);
  const player = await openRecording(token);
  control.afterStep = () => post({ op: 'feed', x: 10, y: 20 });
  await assert.rejects(player.advanceTo(1), /changed/);
  assert.equal(w.tick, 1);
  assert.equal(player.view.tick, 0);
});

test('a stale water field fails before the last complete display buffers are touched', async (t) => {
  const { w, token } = await fixture(t);
  w.snapshot = () => {
    const { packet } = packView(w);
    packet.fluid.backend = 'WebGPU';
    packet.fluid.published = 0;
    return packet;
  };
  const player = await openRecording(token);
  const previous = player.view.buffers.map((buffer) => Buffer.from(new Uint8Array(buffer)));
  await assert.rejects(player.advanceTo(1), /Incomplete water snapshot/);
  assert.equal(w.tick, 1);
  assert.equal(player.view.tick, 0);
  previous.forEach((bytes, i) => assert.ok(bytes.equals(Buffer.from(player.view.buffers[i]))));
});

test('an ambiguous step failure never causes an automatic retry', async (t) => {
  const { w, token, calls, control } = await fixture(t);
  const player = await openRecording(token);
  control.afterStep = () => {
    throw new Error('lost acknowledgement');
  };
  await assert.rejects(player.advanceTo(1), /lost acknowledgement/);
  assert.equal(w.tick, 1);
  assert.deepEqual(calls, ['frame', 'stepIfUnchanged']);
});

test('the CLI rejects invalid links and incompatible options without printing the capability', async () => {
  const token = '01234567-89ab-cdef-0123-456789abcdef';
  const url = 'http://127.0.0.1:1234/observatory/#watch=' + token;
  for (const [link, args, reason] of [
    [url.replace('127.0.0.1', 'example.org'), [], /loopback/],
    [url, ['--resume', 'file.ngz'], /running world/],
    [url, ['--ticks-per-frame', '2'], /one frame per tick/],
    [url, ['--camera', 'fixed', '--x', '0'], /fixed camera/],
    [url, ['--camera', 'fixed', '--x', '1', '--y', 'Infinity'], /fixed camera/],
    [url, ['--camera', 'fixed', '--x', '1', '--y', '0', '--follow', '0'], /fixed camera/],
    [url, ['--camera', 'reveal', '--y', '2'], /Coordinates require/],
    ['', [url], /BASIN_WATCH_URL/],
  ]) {
    await assert.rejects(
      run(process.execPath, [record, '--watch', ...args], { env: { ...process.env, BASIN_WATCH_URL: link } }),
      (error) => {
        assert.match(error.stderr, reason);
        assert.ok(!error.stderr.includes(token) && !error.stdout.includes(token));
        return true;
      },
    );
  }
});

for (const fixed of [false, true]) {
  test(
    `Chrome records every tick with a ${fixed ? 'fixed' : 'reveal'} camera and emits no credentials`,
    {
      skip:
        !(process.env.BASIN_TEST_WEBGPU === '1' && process.env.FFMPEG_PATH) &&
        'Set BASIN_TEST_WEBGPU=1 and FFMPEG_PATH with Chrome available.',
      timeout: 90000,
    },
    async (t) => {
      const { w, host, token } = await fixture(t);
      const directory = await mkdtemp(join(tmpdir(), 'basin-recording-'));
      t.after(() => rm(directory, { recursive: true, force: true }));
      const metadata = join(directory, 'clip.json'),
        out = join(directory, 'clip.mp4');
      if (fixed) {
        // Bounds depend on the runner. A typo must not consume the warm-up.
        await assert.rejects(
          run(
            process.execPath,
            [record, '--watch', '--out', out, '--start', '2', '--camera', 'fixed', '--x', '601', '--y', '0'],
            { env: { ...process.env, BASIN_WATCH_URL: host.url } },
          ),
          (error) => {
            assert.match(error.stderr, /site lies outside/);
            assert.ok(!error.stderr.includes(token));
            return true;
          },
        );
        assert.equal(w.tick, 0);
        assert.deepEqual(await readdir(directory), []);
      }
      const { stdout, stderr } = await run(
        process.execPath,
        [
          record,
          '--watch',
          '--out',
          out,
          '--metadata',
          metadata,
          '--fps',
          '30',
          '--seconds',
          '0.1',
          '--width',
          '320',
          '--height',
          '240',
          '--start',
          '1',
          ...(fixed ? ['--camera', 'fixed', '--x', '0', '--y', '251.5', '--span', '120'] : []),
        ],
        {
          env: { ...process.env, BASIN_WATCH_URL: host.url },
        },
      );
      const text = await readFile(metadata, 'utf8');
      for (const content of [stdout, stderr, text]) assert.ok(!content.includes(token));
      const results = JSON.parse(text);
      assert.deepEqual(
        results.samples.map((sample) => sample.tick),
        [1, 2, 3],
      );
      assert.equal(results.samples.at(-1).counts.bodies, w.population.length);
      assert.equal(results.playbackRate, 0.5);
      if (fixed) {
        assert.deepEqual(results.site, { x: 0, y: 251.5 });
        for (const sample of results.samples) {
          assert.equal(sample.subject, null);
          assert.deepEqual(sample.view, { x: 80, y: 251.5, w: 320, h: 240, z: 2 });
        }
      } else {
        assert.equal(results.site, undefined);
        assert.ok(Number.isInteger(results.samples[0].subject));
        assert.ok(results.samples[0].view.z > results.samples.at(-1).view.z);
      }
      assert.equal(w.tick, 3);
      assert.equal(host.paused, true);
      assert.deepEqual((await readdir(directory)).sort(), ['clip.json', 'clip.mp4']);
      assert.equal((await readFile(out)).toString('ascii', 4, 8), 'ftyp');
    },
  );
}
