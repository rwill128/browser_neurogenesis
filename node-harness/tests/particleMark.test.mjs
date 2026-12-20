import test from 'node:test';
import assert from 'node:assert/strict';
import { abundanceKey } from '../../sim-server/public/observatory/abundanceKey.mjs';
import { LIGHT_FOOD_LAYER } from '../../sim-server/public/observatory/lightFoodLayer.mjs';
import { driftTint, markPadding, motionLayer, particleMark } from '../../sim-server/public/observatory/particleMark.mjs';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';
import { readDrift } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { writeFoodMotion } from '../../sim-server/public/observatory/foodMotion.mjs';

const noop = () => {};
const mock = methods => new Proxy(methods, { get: (o, key) => o[key] ?? noop });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' vs ' + b);
const camera = { x: 2, y: 220, z: 3, w: 180, h: 120 };
const point = (x, vx, vy) => ({ pos: { x, y: 220 }, vel: { x: vx, y: vy }, life: 1, size: 1 });

function scene() {
  return {
    width: 600, height: 440, rules: 108, version: 1, tick: 0,
    population: [], rocks: [], ripples: [], dispersal: { motes: [] },
    fluid: { size: 1 }, textures: { field: [255, 0, 0, 0], chemistry: [0, 0, 0, 0] },
    state: { particles: [
      { ...point(596, .45, .6), detritusEnergy: 1 }, // wraps to -4
      point(12, 0, 0),
      point(45, 3, 0), // center outside the chart, tail reaches inside
      { ...point(24, 1, 0), life: 0 },
    ] },
  };
}

test('a mark measures eight ticks of present velocity with world and screen limits, including a true stop', () => {
  const out = {};
  const [p, stopped, fast] = scene().state.particles;
  assert.ok(particleMark(p, 1, out));
  near(out.dx, 6);
  near(out.dy, 8);
  near(out.span, 10);
  assert.equal(out.kind, 1);
  assert.equal(out.radius, 1.7);
  for (const zoom of [.85, 1, 3, 10]) {
    assert.ok(particleMark(fast, zoom, out));
    near(out.dx, Math.min(18, 54 / zoom));
    assert.ok(out.span + out.radius <= markPadding);
    assert.equal(out.dy, 0);
  }
  assert.ok(particleMark(stopped, 4, out));
  assert.deepEqual([out.span, out.dx, out.dy, out.kind], [0, 0, 0, 0]);
  assert.equal(particleMark({}, 2, out), false);
  assert.equal(particleMark(point(10, Infinity, 0), 2, out), false);
});

// Observe renderer inputs directly. Canvas gradients run tail → head, while
// the GPU receives the midpoint, rotation and length of each instanced mark.
test('Canvas and WebGL preserve the head at the true wrapped position and draw only living food in detail', () => {
  const gradients = [], heads = [], quads = [];
  const dots = [], sprites = [];
  const ctx = mock({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    createLinearGradient(...ends) { gradients.push(ends); return { addColorStop: noop }; },
    arc(x, y) { if (driftTint.includes(this.fillStyle)) heads.push([x, y, this.fillStyle]); },
    fillRect(x, y, width) { if (width === .7) dots.push([x, y]); },
  });
  const gl = mock({
    NO_ERROR: 0, getError: () => 0, getParameter: () => 2048,
    getShaderParameter: () => true, getProgramParameter: () => true,
    bufferData(_, instances) {
      for (let i = 0; i < instances.length; i += 12) {
        if (instances[i + 8] === 18) quads.push(instances.slice(i, i + 12));
        if (instances[i + 8] === 1) sprites.push([instances[i], instances[i + 1]]);
      }
    },
  });
  const canvas = {
    width: camera.w, height: camera.h, getContext: name => name === '2d' ? ctx : null,
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
  };
  const raster = makeRenderer(canvas);
  const gpu = makeRenderer({ ...canvas, getContext: () => gl });
  const w = scene();
  function draw(view) {
    raster.draw(w, view, LIGHT_FOOD_LAYER);
    gpu.draw(w, view, LIGHT_FOOD_LAYER);
  }
  draw({ ...camera, z: .5 });
  assert.equal(heads.length + gradients.length + quads.length, 0);
  draw(camera);
  assert.deepEqual(heads, [[-4, 220, driftTint[1]], [12, 220, driftTint[0]], [45, 220, driftTint[0]]]);
  assert.deepEqual(gradients, [[-10, 212, -4, 220], [27, 220, 45, 220]]);
  assert.equal(quads.length, heads.length);
  for (const [i, q] of quads.entries()) {
    const [x, y, color] = heads[i];
    near(q[0] + Math.cos(q[9]) * q[11] / 2, x);
    near(q[1] + Math.sin(q[9]) * q[11] / 2, y);
    near(q[11], [10, 0, 18][i]);
    for (let j = 0; j < 3; j++) near(q[4 + j], parseInt(color.slice(1 + 2*j, 3 + 2*j), 16) / 255);
  }
  heads.length = gradients.length = quads.length = 0;
  assert.equal(dots.length + sprites.length, 0);
  w.rules = 107;
  draw(camera);
  assert.equal(heads.length + gradients.length + quads.length, 0);
  assert.deepEqual(dots, [[-4, 220], [12, 220]]);
  assert.deepEqual(sprites, dots);
});

test('the key follows detail zoom and optional motion availability without decoding the food list', () => {
  const w = scene(), p = w.state.particles[0];
  const bytes = new Uint8Array(2);
  writeFoodMotion(bytes, 0, p);
  const drift = { motes: [], particles: [p.pos.x, p.pos.y, p.size, p.life], foodMotion: bytes };
  readDrift(w, drift, true);
  const stock = {}, hint = {}, counts = Array.from({ length: 6 }, () => ({}));
  const key = { querySelectorAll: () => counts, querySelector: s => s === '[data-stock]' ? stock : hint };
  const frame = { style: {}, querySelector: () => ({ setAttribute: noop }) };
  const survey = abundanceKey(key, frame, noop);
  const update = z => survey.update(w, { view: { ...camera, z }, screenPos: p => p });
  survey.open(LIGHT_FOOD_LAYER);
  update(3);
  for (const color of driftTint) assert.ok(stock.innerHTML.includes(color));
  assert.match(stock.innerHTML, /Plankton.*Remains/);
  assert.deepEqual(counts.slice(0, 2).map(el => el.textContent), ['1', '100%']);
  update(.5);
  assert.match(stock.innerHTML, /Smoothed/);
  update(3);
  readDrift(w, { ...drift, foodMotion: null }, true);
  update(3);
  assert.match(stock.innerHTML, /Smoothed/);
  assert.equal(motionLayer(w), false);
  assert.equal(w.drift.food, undefined);
  const eager = scene();
  eager.buffers = [];
  readDrift(eager, { ...drift, foodMotion: null }, false);
  assert.equal(motionLayer(eager), false);
  readDrift(eager, drift, false);
  assert.equal(motionLayer(eager), true);
  survey.close();
  assert.equal(frame.hidden, true);
});
