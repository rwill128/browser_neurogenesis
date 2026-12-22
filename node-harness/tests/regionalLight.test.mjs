import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { REGIONAL_RULES, climateFor } from '../../sim-server/public/observatory/regionalClimate.mjs';
import { packView, unpackDisplay, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';
import { sampleLightFood, liveLight, LIGHT_FOOD_LAYER } from '../../sim-server/public/observatory/lightFoodLayer.mjs';

async function scene(t) {
  const w = await createBasin({ seed: 3396761542, rules: REGIONAL_RULES, habitat: 'archipelago',
    controller: 'adaptive', scale: 4, gpu: false });
  t.after(() => w.dispose());
  // Constant, overexposed incident light makes incorrect clamping order,
  // whole-world dimming and duplicate shading visible on either coast.
  w.tick = 20000;
  w.controls.light = 160;
  w.state.lightField.fill(.875);
  return w;
}

test('regional sky reaches live light, packet and survey before reef shade and clipping', async t => {
  const w = await scene(t);
  const packet = packView(w).packet, view = unpackDisplay(packet);
  const sky = climateFor(w), { size, scaleX, scaleY } = w.fluid;
  let dark = 0, bright = 0, shadow = 0;
  const byte = new Uint8ClampedArray(1);
  for (let i = 0; i < size ** 2; i++) {
    const x = (i % size + .5) * scaleX, y = (Math.floor(i / size) + .5) * scaleY;
    const sun = sky.lightAt(x, y), through = w.reefs.light.transmission(x, y);
    if (sun < .4) dark++;
    if (sun === 1) bright++;
    if (sun > .8 && through < .8) shadow++;
    const actual = Math.min(1, .875 * 1.6 * sun * through);
    assert.ok(Math.abs(liveLight(w, i, 160, sky) - actual) < 1e-12);
    byte[0] = 255 * actual;
    assert.equal(view.textures.field[4 * i], byte[0]);
  }
  assert.ok(dark && bright && shadow);
  assert.ok(w.state.lightField.every(v => v === .875));
  for (const copy of [view, unpackView(packet), unpackRecording(packet)]) {
    assert.deepEqual(copy.textures.field, view.textures.field);
    for (const [x, y] of [[0, 0], [250, 240], [1200, 70], [1730, 1520], [2398, 1757]]) {
      const live = sampleLightFood(w, x, y), read = sampleLightFood(copy, x, y);
      assert.ok(Math.abs(live.light - read.light) <= .5 / 255);
      assert.equal(live.count, read.count);
    }
  }
});

const noop = () => {};
const mock = methods => new Proxy(methods, { get: (o, key) => o[key] ?? noop });
const camera = { x: 300, y: 220, w: 600, h: 440, z: 1 };
const draw = (r, world, layer) => r.draw(world, camera, layer, null, null, null, 0, false, true);

test('Natural fades local relief in WebGL and Canvas, preserving diagnostics, pans and reverse seeks', async t => {
  const w = await scene(t), packet = packView(w).packet, view = unpackDisplay(packet);
  const plates = [], water = [], enabled = [];
  function upload(...args) {
    if (!args.at(-1)) return;
    if (this.slot === 107) plates.push(args.at(-1).slice());
    if (this.slot === 100) water.push(args.at(-1).slice());
  }
  const gl = mock({
    TEXTURE0: 100, TEXTURE2: 102, NO_ERROR: 0, getError: () => 0, getParameter: () => 2048,
    getShaderParameter: () => true, getProgramParameter: () => true,
    getUniformLocation: (_, name) => name,
    uniform1i(name, value) { if (name === 'localSky') enabled.push(value); },
    activeTexture(slot) { this.slot = slot; },
    texSubImage2D: upload, texImage2D: upload,
  });
  const r = makeRenderer({ width: 600, height: 440, getContext: () => gl });
  draw(r, w, 1);
  assert.deepEqual(water[0], view.textures.field);
  assert.equal(plates.length, 0);
  draw(r, w, 0);
  draw(r, view, 0);
  r.draw(view, { ...camera, x: 2290, y: 1758 }, 0, null, null, null, 0, false, true);
  assert.equal(plates.length, 1);
  const sky = climateFor(w), n = Math.sqrt(plates[0].length / 4);
  for (let i = 0; i < n * n; i++) {
    const x = (i % n + .5) * w.width / n, y = (Math.floor(i / n) + .5) * w.height / n;
    assert.equal(plates[0][4 * i + 3], Math.round(255 * .32 * (1 - sky.lightAt(x, y))));
  }
  draw(r, { ...w, rules: REGIONAL_RULES - 1 }, 0);
  draw(r, { ...w, tick: 0 }, 0);
  assert.ok(plates[1].every(v => v === 0));
  draw(r, view, 0);
  assert.deepEqual(enabled, [1, 1, 1, 0, 1, 1]);
  assert.deepEqual(plates[2], plates[0]);

  // A freshly upgraded R175 world may still be finishing a food shortage.
  // The same seed and tick then have full sun everywhere. Reuse the view.
  unpackDisplay(packView({ ...w, regionalStart: 24000 }).packet, view);
  draw(r, view, 0);
  assert.ok(plates[3].every(v => v === 0));
  unpackDisplay(packet, view);
  draw(r, view, 0);
  assert.deepEqual(plates[4], plates[0]);

  const images = [];
  const ctx = mock({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    putImageData: ({ data }) => images.push(data.slice()),
  });
  const canvas = makeRenderer({
    width: 600, height: 440, getContext: kind => kind === '2d' ? ctx : null,
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
  });
  for (const layer of [1, LIGHT_FOOD_LAYER]) {
    draw(canvas, w, layer);
    draw(canvas, view, layer);
    const [a, b] = images.splice(0);
    assert.ok(a.every((value, i) => Math.abs(value - b[i]) <= 1));
    assert.ok(a.some((value, i) => i % 4 === 0 && value < 80));
  }
  draw(canvas, view, 0);
  assert.deepEqual(images.at(-1), plates[0]);
});
