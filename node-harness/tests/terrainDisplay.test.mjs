import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { startViewer } from '../../scripts/view-host.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openRemoteSession, watchToken } from '../../sim-server/public/observatory/remote-session.mjs';
import { packView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { terrainEpoch } from '../../sim-server/public/observatory/terrainEpoch.mjs';
import { refreshGeography } from '../../sim-server/public/observatory/surveyMap.mjs';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';

// A display fixture only. Move the same depth array through an epoch
// boundary without running the terrain model or advancing a population.
async function fixture(t) {
  const w = await createBasin({ scale: 1, seed: 7319, gpu: false, habitat: 'archipelago', rules: 78 });
  t.after(() => w.dispose());
  w.tick = 239;
  w.rules = 80;
  w.state.depthField.fill(0);
  return w;
}

test('in-place relief updates survive independent recording frames and reverse seeks', async t => {
  const w = await fixture(t);
  const first = unpackRecording(packView(w).packet);
  w.tick = 240;
  assert.equal(terrainEpoch(first), 0);
  assert.equal(terrainEpoch(w), 1);
  assert.equal(terrainEpoch({ ...w, rules: 79 }), 0);
  assert.equal(terrainEpoch({ ...w, habitat: 'basin' }), 0);
  w.state.depthField.fill(1);
  const next = unpackRecording(packView(w).packet);
  const pixels = [];
  const surface = {
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(4 * width * height) }),
    putImageData: ({ data }) => pixels.push([...data.subarray(0, 4)]),
  };
  const base = { width: 2, height: 2, getContext: () => surface };
  for (const view of [first, first, next, first]) refreshGeography(view, base);
  assert.deepEqual(pixels, [[21, 54, 68, 255], [8, 24, 39, 255], [21, 54, 68, 255]]);
});

test('linked map layers fetch only new depth and restore full water when paused', { timeout: 7000 }, async t => {
  const w = await fixture(t);
  const host = await startViewer({ paused: true });
  const url = new URL(host.url), fetch = globalThis.fetch;
  const sizes = [], cells = w.fieldSize ** 2;
  let legacy, view, frame;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    const request = JSON.parse(options.body);
    if (legacy) delete request.terrainEpoch;
    const response = await fetch(url.origin + path, {
      ...options, headers: { ...options.headers, origin: url.origin }, body: JSON.stringify(request),
    });
    if (response.headers.get('content-type')?.startsWith('application/octet-stream'))
      sizes.push(new DataView(await response.clone().arrayBuffer()).getUint32(4, true));
    return response;
  });
  globalThis.document = { hidden: false };
  const session = openRemoteSession(watchToken(url), v => {
    view = v;
    frame?.resolve();
  }, () => {}, () => {}, assert.fail);
  let running = true;
  const service = (async () => {
    while (running) {
      await host.service(w, {});
      await delay(2);
    }
  })();
  t.after(async () => {
    session.display(false);
    running = false;
    await service;
    await host.close();
    delete globalThis.document;
  });
  await session.start();
  const original = view.buffers[0];
  assert.equal(session.layerReady(true), true);
  for (const [tick, depth] of [[240, 0.5], [241, 0.5], [960, 1]]) {
    w.tick = tick;
    w.state.depthField.fill(depth);
    w.fluid.densityR[0] = 75;
    frame = Promise.withResolvers();
    session.inspect(tick);
    await frame.promise;
    assert.equal(view.tick, tick);
    assert.equal(view.buffers[0], original);
    assert.equal(view.waterOmitted, true);
    assert.equal(view.textures.chemistry[0], 0);
    assert.equal(view.textures.chemistry[3], Math.round(depth * 255));
    assert.equal(view.textures.chemistry.at(-1), Math.round(depth * 255));
    assert.deepEqual(view.regions.labels, w.regions.labels);
  }
  frame = Promise.withResolvers();
  assert.equal(session.layerReady(false, () => {}), false);
  await frame.promise;
  assert.deepEqual(view.buffers[0], packView(w).packet.buffers[0]);
  legacy = true;
  session.layerReady(true);
  w.tick = 1200;
  frame = Promise.withResolvers();
  session.inspect(0);
  await frame.promise;
  assert.equal(view.waterOmitted, false);
  assert.deepEqual(sizes, [10 * cells, cells, 0, cells, 10 * cells, 8 * cells]);
});

test('returning from Abundance uploads new relief once, including across omitted frames', async t => {
  const w = await fixture(t);
  const view = unpackRecording(packView(w).packet);
  const uploads = [], rasters = [];
  const noop = () => {};
  const mock = (methods) => new Proxy(methods, { get: (obj, key) => obj[key] ?? noop });
  const gl = mock({
    NO_ERROR: 0, getError: () => 0, getParameter: () => 2048,
    getShaderParameter: () => true, getProgramParameter: () => true,
    texSubImage2D(...args) {
      if (args.at(-1) === view.textures.chemistry) uploads.push(view.textures.chemistry[3]);
    },
  });
  const context = mock({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: ({ data }) => rasters.push(data[0]),
  });
  const canvas = {
    width: 600, height: 440, getContext: kind => kind === '2d' ? context : null,
    ownerDocument: { createElement: () => ({ getContext: () => context }) },
  };
  const hardware = makeRenderer({ ...canvas, getContext: () => gl });
  const fallback = makeRenderer(canvas);
  const camera = { x: 300, y: 220, w: 600, h: 440, z: 1 };
  hardware.draw(view, camera, 6);
  fallback.draw(view, camera, 0);
  view.tick = 240;
  view.version++;
  view.textures.chemistry[3] = 255;
  hardware.draw(view, camera, 9);
  for (let i = 0; i < 2; i++) {
    view.tick++;
    view.version++;
    view.waterOmitted = true;
    hardware.draw(view, camera, 6);
    fallback.draw(view, camera, 0);
  }
  assert.deepEqual(uploads, [0, 255]);
  assert.deepEqual(rasters, [8, 7]);
});
