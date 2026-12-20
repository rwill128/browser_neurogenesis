import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

const camera = { x: 300, y: 220, w: 600, h: 440, z: 1 };
const mock = methods => new Proxy(methods, { get: (o, key) => o[key] ?? (() => {}) });

function canvas() {
  const maps = [], marks = [];
  const surface = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: image => maps.push(image.data.slice()),
  };
  const ctx = mock({ fill() { marks.push(this.fillStyle); } });
  const { draw } = makeRenderer({
    width: 600, height: 440, getContext: type => type === '2d' ? ctx : null,
    ownerDocument: { createElement: () => ({ getContext: () => surface }) },
  });
  return { maps, marks, draw };
}

test('Food trace uses a fixed fourth-root scale, including empty and faint water in live and recorded views', async t => {
  const w = await createBasin({ seed: 1321, rules: 131, gpu: false });
  t.after(() => w.dispose());
  const { maps, draw } = canvas();
  w.fluid.foodTrace.set([0, .16 ** 4, .38 ** 4, .6 ** 4, .8 ** 4, 1]);
  w.fluid.densityB[0] = 255;
  const packet = packView(w).packet;
  for (const view of [w, unpackView(packet), unpackRecording(packet)]) {
    draw(view, camera, 11, null, null, null, 0, false, true);
    draw(view, { ...camera, x: 400 }, 11, null, null, null, 0, false, true);
  }
  assert.equal(maps.length, 3);
  assert.deepEqual([...maps[0].slice(0, 24)], [
    6, 18, 37, 255, 13, 52, 73, 255, 9, 101, 102, 255,
    56, 165, 142, 255, 216, 201, 130, 255, 255, 241, 197, 255,
  ]);
  assert.deepEqual(maps[1], maps[0]);
  assert.deepEqual(maps[2], maps[0]);
});

test('live particles stand out against peak trace and exhausted ones leave no marker', () => {
  const { draw, marks } = canvas();
  const particles = [0, 1, 2].map(i => ({
    pos: { x: 200 + i*10, y: 100 }, size: 1, life: i === 2 ? 0 : 1, detritusEnergy: i === 1 ? 10 : undefined,
  }));
  const w = { width: 600, height: 440, rules: 131, version: 1, fluid: { size: 1, foodTrace: [1] },
    state: { particles }, dispersal: { motes: [] }, population: [], rocks: [] };
  draw(w, camera, 11);
  assert.deepEqual(marks, ['#142437', '#ffdc7a', '#142437', '#ff927d']);
});

test('WebGL switches the dye source when returning from a new world to an older one', async t => {
  const w = await createBasin({ seed: 1321, rules: 131, gpu: false });
  t.after(() => w.dispose());
  const modes = [], planes = [];
  const gl = mock({
    NO_ERROR: 0, getError: () => 0, getParameter: () => 2048,
    getShaderParameter: () => true, getProgramParameter: () => true,
    getUniformLocation: (_, name) => name,
    uniform1i(name, value) { if (name === 'hasFoodTrace') modes.push(value); },
    texSubImage2D(...args) { planes.push([...args.at(-1).slice(0, 4)]); },
  });
  const { draw } = makeRenderer({ width: 600, height: 440, getContext: () => gl });
  w.fluid.foodTrace[0] = .0625;
  w.fluid.densityR[0] = 30;
  w.fluid.densityG[0] = 20;
  w.fluid.densityB[0] = 10;
  const old = { ...w, rules: 130 };
  for (const [world, layer] of [[old, 0], [w, 11], [w, 0], [old, 0]])
    draw(world, camera, layer, null, null, null, 0, false, true);
  assert.deepEqual(modes, [0, 1, 1, 0]);
  assert.deepEqual(planes.map(p => p[2]), [60, 10, 128, 10, 60, 10]);
  for (const k of [1, 3, 5]) assert.deepEqual(planes[k].slice(0, 3), [30, 20, 10]);
});
