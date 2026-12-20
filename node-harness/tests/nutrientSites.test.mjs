import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { drawCurrents, nutrientSites, packNutrientSites } from '../../sim-server/public/observatory/nutrientSites.mjs';
import { nutrientKey } from '../../sim-server/public/observatory/nutrientKey.mjs';
import { openRecording } from '../../sim-server/public/observatory/remote-session.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function start(t, rules = 127, habitat = 'archipelago') {
  const w = await createBasin({ rules, seed: 1321, scale: 1, habitat, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('nutrient samples mark real cell centers, wrap at both seams and preserve values above the color ramp', async t => {
  const w = await start(t);
  const { scaleX, scaleY, Vx, Vy } = w.fluid;
  w.state.nutrientField[0] = 1.963;
  w.targetNutrients[0] = .543;
  Vx[0] = 1 / scaleX;
  Vy[0] = -1 / scaleY;
  w.state.nutrientField[1] = 2; // An unsampled neighbor cannot move the probe.
  const { packet, transfer } = packView(w);
  const view = unpackDisplay(structuredClone(packet, { transfer }));
  const sites = nutrientSites(view);
  const spot = { x: scaleX / 2, y: scaleY / 2 };
  assert.deepEqual(sites.surplus, spot);
  for (const point of [spot, { x: -.1, y: 0 }, { x: w.width, y: w.height - .1 }])
    assert.deepEqual(sites.sample(point), { ...spot, stock: 1.96, target: .54 });
  assert.equal(view.textures.field[1], 255);
  assert.equal(sites.flow(0, 0) >> 5, 7);
  assert.equal(sites.flow(0, 0) & 31, 28); // A 45° rising diagonal in world units.
  const lines = [], noop = () => {};
  const ctx = { beginPath: noop, moveTo: (...p) => lines.push(p), lineTo: (...p) => lines.push(p), stroke: noop };
  drawCurrents(ctx, sites, { view: { w: 1800, h: 1320, z: 3 }, screenPos: p => ({x: p.x * 3, y: p.y * 3}) });
  assert.equal(lines.length, 5, 'the still tiles have no arrow');
  const [[x0, y0], [x1, y1]] = lines;
  assert.ok(x1 > x0 && y1 < y0 && Math.abs(x1 - x0 + y1 - y0) < 1e-8);
  assert.equal((x0 + x1) / 2, spot.x * 3);
});

test('sites are bounded, optional and never reused from an older or omitted map', async t => {
  const w = await start(t), older = await start(t, 126);
  const { packet } = packView(w), view = unpackDisplay(packet);
  assert.ok(nutrientSites(view));
  for (const args of [{ omitWater: true }, { depthOnly: true }])
    assert.equal(packView(w, null, undefined, args).packet.nutrientSites, undefined);
  const before = packView(older).packet;
  assert.equal(Object.hasOwn(before, 'nutrientSites'), false);
  assert.equal(nutrientSites(unpackDisplay(before, view)), undefined);
  for (const payload of [undefined, '!!', ' ' + packet.nutrientSites.slice(1), '////' + packet.nutrientSites.slice(4)]) {
    assert.equal(nutrientSites(unpackDisplay({ ...packet, nutrientSites: payload }, view)), undefined);
  }
  const zeros = new Proxy({}, { get: () => 0 });
  const size = 96 * 40;
  const encoded = packNutrientSites({ rules: 127, state: { nutrientField: zeros }, targetNutrients: zeros,
    fluid: { size, scaleX: 6.25, scaleY: 440 / 96, referenceSize: 96, Vx: zeros, Vy: zeros } });
  assert.equal(encoded.length, 36 * 1024);
});

test('linked frames preserve the same samples and leave both binary planes intact', async t => {
  const w = await start(t);
  const { buffers, ...packet } = packView(w, null, undefined, { exactGeometry: true }).packet;
  t.mock.method(globalThis, 'fetch', () => {
    const json = Buffer.from(JSON.stringify({ packet, base: '0/0', version: '0', paused: true }));
    const sizes = Buffer.alloc(12);
    [json, ...buffers].forEach((part, i) => sizes.writeUInt32LE(part.byteLength, i * 4));
    return new Response(new Blob([sizes, json, ...buffers]), { headers: { 'Content-Type': 'application/octet-stream' } });
  });
  const { view } = await openRecording('fixture');
  // The receiver reserves spare geometry after the occupied bytes.
  for (const [i, buffer] of buffers.entries())
    assert.equal(Buffer.compare(Buffer.from(view.buffers[i], 0, buffer.byteLength), Buffer.from(buffer)), 0);
  assert.equal(view.nutrientSites, packet.nutrientSites);
  assert.equal(nutrientSites(view).surplus, null);
});

test('live, review-only conversion and a recorded seek agree without any change to saved state', async t => {
  const w = await start(t, 127, 'basin');
  const dir = await mkdtemp(join(tmpdir(), 'ng-flow-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'frame.ngv');
  const writer = await openReviewWriter(file);
  t.after(() => writer.abort());
  const data = [];
  for (const tick of [0, 4]) {
    while (w.tick < tick) w.step();
    const hash = await digest(w);
    const { packet } = packView(w);
    data.push(packet.nutrientSites);
    assert.ok(nutrientSites(unpackRecording(packet)));
    await writer.capture(w);
    assert.equal(await digest(w), hash);
    const converted = await loadFrames(checkpointFrames(w), undefined, {
      gpu: false, captureReview: x => packView(x).packet.nutrientSites,
    });
    assert.equal(converted, packet.nutrientSites);
  }
  assert.notEqual(data[1], data[0]);
  await writer.finish();
  const review = await openReview(new Blob([await readFile(file)]));
  for (const i of [1, 0, 1]) assert.equal((await review.frame(i)).view.nutrientSites, data[i]);
});

test('the map key retains a tap, zooms to surplus, and restores the original legend without field data', async t => {
  const w = await start(t);
  const { scaleX, scaleY } = w.fluid;
  w.state.nutrientField[0] = 2;
  w.targetNutrients[0] = .2;
  const view = unpackDisplay(packView(w).packet);
  const noop = () => {};
  const canvas = { getContext: () => new Proxy({}, { get: () => noop }) };
  const fields = [{}, {}], buttons = {};
  const key = { querySelector: k => buttons[k] ??= { setAttribute: noop }, querySelectorAll: () => fields };
  const camera = { view: { x: 300, y: 220, z: 1, w: 600, h: 440 },
    screenPos: p => p, worldPos: (x, y) => ({ x, y }),
    visit: (x, y) => Object.assign(camera.view, { x, y, z: 1 }) };
  const map = nutrientKey(key, canvas, { camera, changed: noop, current: () => view });
  map.open('legacy');
  map.update();
  assert.equal(map.survey({x: 2, y: 2}, true), false, 'detail mode still permits body selection');
  map.survey(null);
  assert.deepEqual(fields.map(f => f.textContent), ['≈2.00', '≈0.20']);
  camera.view.z = .2;
  assert.ok(map.overview);
  buttons['[data-life]'].onclick();
  assert.ok(!map.overview);
  buttons['[data-surplus]'].onclick();
  assert.deepEqual([camera.view.x, camera.view.y], [scaleX / 2, scaleY / 2]);
  view.nutrientSites = undefined;
  map.update();
  assert.equal(key.innerHTML, 'legacy');
  assert.equal(canvas.hidden, true);
});
