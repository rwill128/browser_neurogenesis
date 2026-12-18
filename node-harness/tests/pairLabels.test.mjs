import test from 'node:test';
import assert from 'node:assert/strict';
import { pairTracker } from '../../sim-server/public/observatory/pairTracker.mjs';

test('pair labels avoid tracking and playback controls, including changes at a paused tick', (t) => {
  // A landscape water canvas below the header. Both preferred labels land
  // directly under controls. DOM rectangles are in viewport coordinates.
  let resized, measured = 0;
  const control = (left, top, width, height) => ({
    getBoundingClientRect() {
      measured++;
      return { left, top: top + 66, right: left + width, bottom: top + 66 + height, width, height };
    },
  });
  const controls = [control(360, 30, 124, 24), control(162, 251, 520, 53)];
  const markers = [0, 1].map(() => ({
    firstElementChild: { style: {}, offsetWidth: 72, offsetHeight: 24, setAttribute() {} },
    querySelector: () => ({ setAttribute() {} }),
  }));
  const root = {
    ownerDocument: { querySelectorAll: () => controls },
    getBoundingClientRect: () => ({ left: 0, top: 66 }),
    querySelectorAll: () => markers,
  };
  const oldDocument = globalThis.document, oldObserver = globalThis.ResizeObserver;
  globalThis.document = { getElementById: (id) => id === 'pairFocus' ? root : {} };
  globalThis.ResizeObserver = class {
    constructor(callback) { resized = callback; }
    observe() {}
    disconnect() {}
  };
  t.after(() => {
    if (oldDocument) globalThis.document = oldDocument;
    else delete globalThis.document;
    if (oldObserver) globalThis.ResizeObserver = oldObserver;
    else delete globalThis.ResizeObserver;
  });
  const camera = { view: { w: 844, h: 324, z: 1 }, framePair() {}, screenPos: p => p };
  const living = new Map([77, 247].map((y, id) => [id, {
    id, massPoints: [{ pos: { x: 422, y }, radius: 8, nodeType: 1 - id }],
    getAveragePosition: () => ({ x: 422, y }),
    getBoundingBox: () => ({ minY: y - 8, maxY: y + 8 }),
  }]));
  const tracker = pairTracker(() => {});
  tracker.start(0, 1, { start: 0, end: 1 });
  const world = { living, tick: 0, version: -1 };
  const positions = () => markers.map(({ firstElementChild: { style } }) =>
    [parseFloat(style.left), parseFloat(style.top)]);
  tracker.update(world, camera);
  const [[a, b], [c, d]] = positions();
  assert.ok(a + 36 <= 360 || a - 36 >= 484 || b + 12 <= 30 || b - 12 >= 54);
  assert.ok(c + 36 <= 162 || c - 36 >= 682 || d + 12 <= 251 || d - 12 >= 304);
  const reads = measured;
  tracker.update({ ...world, version: -2 }, camera);
  assert.equal(measured, reads, 'no layout read on an ordinary new frame');
  controls.length = 0;
  resized();
  tracker.update({ ...world, version: -2 }, camera);
  assert.deepEqual(positions(), [[422, 42], [422, 282]]);
});
