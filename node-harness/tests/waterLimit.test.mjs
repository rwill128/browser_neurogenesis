import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';

const view = { x: 300, y: 220, z: 1, w: 600, h: 440 };
const scene = size => ({
  width: 600, height: 440, fluid: { size }, tick: 0, version: 0, population: [], rocks: [], ripples: [],
  reefs: { visible: () => [] }, dispersal: { motes: [] }, state: { particles: [] },
  textures: { field: new Uint8Array(4 * size ** 2), chemistry: new Uint8Array(4 * size ** 2) },
});

// Track the two water allocations without allocating device storage.
function device(limit) {
  const calls = [], noop = () => {};
  const gl = new Proxy({
    RGBA8: 1, NO_ERROR: 0, TEXTURE0:100, TEXTURE2:102, error: 0, getParameter: () => limit,
    activeTexture(slot) { this.bound = slot; },
    getShaderParameter: () => true, getProgramParameter: () => true,
    getError() { calls.push('check'); return this.error; },
    texImage2D(_target, _level, format, w, h) {
      assert.ok(w <= limit && h <= limit);
      if (format === 1 && w > 1 && [this.TEXTURE0,this.TEXTURE2].includes(this.bound)) calls.push([w, h]);
    },
    texSubImage2D() { calls.push('upload'); },
  }, {get: (obj, key) => obj[key] ?? noop});
  const canvas = { width: 600, height: 440, getContext: () => gl };
  const ctx = new Proxy({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: ({ data }) => calls.push([data.length, ...data.slice(-4)]),
  }, {get: (obj, key) => obj[key] ?? noop});
  const surface = {
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
    getContext: () => ctx, remove: () => calls.push('removed'),
  };
  const fallback = message => { calls.push(message); return surface; };
  return { canvas, gl, surface, fallback, calls };
}

test('oversized review uses full-resolution Canvas, resizes and returns to the live WebGL view', () => {
  const { canvas, surface, fallback, calls } = device(32);
  const display = makeRenderer(canvas, fallback);
  const small = scene(32), large = scene(33);
  large.textures.chemistry[4 * 33 ** 2 - 4] = 255;
  display.draw(small, view, 5);
  display.draw(small, view, 5);
  assert.deepEqual(calls, [[32, 32], [32, 32], 'check', 'upload', 'upload']);
  calls.length = 0;
  display.draw(large, view, 5);
  assert.equal(display.backend, 'Canvas 2D');
  assert.match(calls.shift(), /33 × 33.*32/);
  assert.deepEqual(calls.splice(0), [[33 ** 2 * 4, 241, 9, 18, 255]]);
  canvas.width *= 2;
  canvas.height *= 2;
  display.draw(large, view, 5);
  assert.equal(surface.width, 1200);
  assert.equal(surface.height, 880);
  display.draw(small, view, 5);
  assert.equal(display.backend, 'WebGL2');
  assert.deepEqual(calls, ['removed', 'upload', 'upload']);
});

test('failure to allocate a permitted size falls back once without repeatedly requesting textures', () => {
  const { canvas, gl, fallback, calls } = device(64);
  const display = makeRenderer(canvas, fallback), world = scene(32);
  gl.error = 0x0505; // OUT_OF_MEMORY
  display.draw(world, view, 5);
  display.draw(world, view, 5);
  assert.equal(display.backend, 'Canvas 2D');
  assert.match(calls[3], /allocate/);
  assert.equal(calls.filter(v => v === 'check').length, 1);
  assert.ok(!calls.includes('upload'));
});

test('a direct recorder rejects a 40× map above the limit before allocation or capture', () => {
  const { canvas, calls } = device(2048);
  const display = makeRenderer(canvas);
  assert.throws(() => display.draw({ fluid: { size: 3840 } }, view, 0), /3840 × 3840.*2048/);
  assert.deepEqual(calls, []);
});
