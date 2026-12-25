import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamera } from '../../sim-server/public/observatory/camera.mjs';
import { CENSUS_LAYER, censusColors } from '../../sim-server/public/observatory/censusMap.mjs';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';
import {
  applyViewDetail,
  geometryBytes,
  inspectView,
  packView,
  unpackView,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('bearings survive the full signed range, due east, old hosts and a recycled point', async (t) => {
  const world = await createBasin({ seed: 1321, gpu: false, spawnEyes:true });
  t.after(() => world.dispose());
  world.step();
  const b = world.population.find((b) => b.massPoints.some((p) => p.nodeType === 6 && p.seesTarget));
  const i = b.massPoints.findIndex((p) => p.nodeType === 6 && p.seesTarget);
  const p = b.massPoints[i];
  const packet = () => packView(world, b.id, undefined, { exactGeometry: true }).packet;
  const first = packet();
  const view = unpackView(first);
  const eye = view.living.get(b.id).massPoints[i];
  assert.ok(eye.seesTarget && Math.abs(eye.nearestTargetDirection - p.nearestTargetDirection) < 1e-6);
  for (const angle of [Math.PI, -Math.PI, 0, Math.PI / 2, -Math.PI / 2]) {
    p.nearestTargetDirection = angle;
    const frame = packet();
    assert.equal(frame.buffers[1].byteLength, geometryBytes(first.counts));
    unpackView(frame, view);
    assert.equal(view.living.get(b.id).massPoints[i], eye);
    assert.equal(eye.seesTarget, true);
    assert.ok(Math.abs(eye.nearestTargetDirection - angle) < 1e-6);
  }
  delete first.meta.eyeBearings;
  unpackView(first, view);
  assert.equal(view.eyeBearings, false);
  assert.equal(eye.seesTarget, false);
  assert.equal(eye.nearestTargetDirection, 0);
  unpackView(packet(), view);
  p.nodeType = 2;
  unpackView(packet(), view);
  assert.equal(eye.seesTarget, false);
  assert.equal(eye.nearestTargetDirection, 0);
  p.nodeType = 6;
  p.seesTarget = false;
  unpackView(packet(), view);
  assert.equal(eye.seesTarget, false);
  assert.equal(eye.nearestTargetDirection, 0);
});

// Only record geometry and paint passed to the Canvas fallback.
function painted(world, body, layer = 0, z = 8, focus = body) {
  const marks = [], stack = [];
  let arc, transform, rect;
  const ctx = {
    setTransform(sx, _, __, sy, x, y) { transform = { sx, sy, x, y }; },
    translate(x, y) { transform.x += x * transform.sx; transform.y += y * transform.sy; },
    scale(x, y) { transform.sx *= x; transform.sy *= y; },
    save() { stack.push({ ...transform }); },
    restore() { transform = stack.pop(); },
    rect(x, y, w, h) {
      const { sx, sy } = transform;
      const left = transform.x + x * sx, top = transform.y + y * sy;
      rect = { left, top, right: left + w * sx, bottom: top + h * sy };
    },
    clip() { transform.clip = rect; },
    fillRect() {},
    ellipse() {}, // The pores on mouth links are separate from cell arcs.
    rotate() {}, // Local link strokes have no cell arcs.
    moveTo() {},
    lineTo() {},
    bezierCurveTo() {},
    beginPath() {
      arc = null;
    },
    arc(...args) {
      const { sx, sy, clip } = transform;
      const x = transform.x + args[0] * sx, y = transform.y + args[1] * sy, radius = args[2] * sx;
      arc = clip && (x + radius < clip.left || x - radius > clip.right ||
        y + radius < clip.top || y - radius > clip.bottom) ? null : args;
      if (arc) arc.screen = [x, y];
    },
    stroke() {
      if (arc) marks.push({ arc, color: this.strokeStyle });
    },
    fill() {
      if (arc) marks.push({ arc, color: this.fillStyle });
    },
  };
  // Regional light is a separate raster beneath the anatomy being measured.
  ctx.createPattern = () => ({});
  const ownerDocument = { createElement: () => ({ getContext: () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  }) }) };
  const renderer = makeRenderer({ ownerDocument, width: 600, height: 440, getContext: (k) => (k === '2d' ? ctx : null) });
  renderer.draw(world, { ...body.getAveragePosition(), w: 600, h: 440, z }, layer, focus);
  assert.equal(stack.length, 0);
  return marks;
}

test('close Canvas anatomy follows measured bearings and only marks a selected, resolved grip', async (t) => {
  const world = await createBasin({ seed: 1321, gpu: false, spawnEyes:true });
  t.after(() => world.dispose());
  const body = world.population.find((b) => b.massPoints.some((p) => p.nodeType === 6));
  const i = body.massPoints.findIndex((p) => p.nodeType === 6);
  const eye = body.massPoints[i];
  body.reefGrips = 1;
  eye.reefContact = { gripped: true, nx: 0, ny: 1 };
  eye.seesTarget = true;
  eye.nearestTargetDirection = 0;
  world.pinAncestry();
  const { packet } = packView(world, body.id);
  const view = unpackView(packet);
  assert.deepEqual(view.anchors, [{ index: i, nx: 0, ny: 1 }]);
  const grip = (m) => m.color === '#ffe79b';
  const pupil = (m) => m.color === '#041527';
  for (const w of [world, view]) {
    const b = w.living.get(body.id);
    const p = b.massPoints[i];
    const marks = painted(w, b);
    assert.ok(marks.some((m) => pupil(m) && m.arc[0] > p.pos.x && m.arc[1] === p.pos.y));
    const [x, y, r, start, end] = marks.find(grip).arc;
    assert.deepEqual([x, y, r], [p.pos.x, p.pos.y, p.radius]);
    assert.equal((start + end) / 2, -Math.PI / 2);
    assert.equal(painted(w, b, 0, 8, null).some(grip), false);
    for (const [layer, zoom] of [
      [0, 0.2],
      [4, 8],
      [CENSUS_LAYER, 8],
    ]) {
      const diagnostic = painted(w, b, layer, zoom);
      assert.ok(!diagnostic.some((m) => grip(m) || pupil(m)));
      if (layer === CENSUS_LAYER) assert.ok(diagnostic.some((m) => m.color === censusColors.original));
    }
  }
  const b = view.living.get(body.id);
  const other = world.population.find((p) => p.id !== body.id);
  applyViewDetail(view, inspectView(world, other.id));
  assert.equal(painted(view, b).some(grip), false);
  const old = inspectView(world, body.id);
  delete old.anchors;
  applyViewDetail(view, old);
  assert.equal(painted(view, b).some(grip), false);
  eye.reefContact = null;
  body.reefGrips = 0;
  eye.seesTarget = false;
  unpackView(packView(world, body.id).packet, view);
  applyViewDetail(view, packet.detail);
  const marks = painted(view, b);
  assert.equal(marks.some(grip), false);
  assert.ok(
    marks.some((m) => pupil(m) && m.arc[0] === b.massPoints[i].pos.x && m.arc[1] === b.massPoints[i].pos.y),
  );
});

test('Follow fits asymmetric bodies on phones and respects manual zoom while tracking', (t) => {
  const buttons = {};
  globalThis.document = { querySelector: (key) => (buttons[key] ??= {}) };
  let resize;
  globalThis.ResizeObserver = class {
    constructor(fn) {
      resize = fn;
    }
    observe() {}
  };
  globalThis.devicePixelRatio = 2;
  t.after(() => {
    delete globalThis.document;
    delete globalThis.ResizeObserver;
    delete globalThis.devicePixelRatio;
  });
  const body = (left, right, top, bottom) => ({
    getAveragePosition: () => ({ x: 600, y: 600 }),
    getBoundingBox: () => ({
      minX: 600 - left,
      maxX: 600 + right,
      minY: 600 - top,
      maxY: 600 + bottom,
      width: left + right,
      height: top + bottom,
    }),
  });
  const ordinary = body(9, 11, 8, 6);
  const large = body(108, 20, 24, 131);
  for (const [clientWidth, clientHeight] of [
    [320, 720],
    [720, 320],
    [1122, 834],
  ]) {
    const canvas = { clientWidth, clientHeight, addEventListener() {} };
    const cam = createCamera(canvas, { unfollow() {} }, { width: 2400, height: 1760 });
    const base = cam.view.z;
    cam.focus(ordinary, true);
    const normal = cam.view.z;
    assert.ok(normal > 2.05 * base && normal <= 4.4 * base);
    assert.ok(20 * normal <= 0.32 * clientWidth && 14 * normal <= 0.32 * clientHeight);
    cam.focus(ordinary, 'part');
    assert.ok(cam.view.z >= normal && cam.view.z <= 5.5 * base);
    buttons['#plus'].onclick();
    const manual = cam.view.z;
    cam.focus(ordinary, true);
    assert.equal(cam.view.z, manual);
    buttons['#minus'].onclick();
    const reduced = cam.view.z;
    cam.focus(ordinary);
    assert.equal(cam.view.z, reduced);
    for (const close of [true, 'part', false]) {
      if (!close) {
        canvas.clientWidth = clientHeight;
        canvas.clientHeight = clientWidth;
        resize();
      }
      cam.focus(large, close);
      const box = large.getBoundingBox();
      const a = cam.screenPos({ x: box.minX, y: box.minY });
      const b = cam.screenPos({ x: box.maxX, y: box.maxY });
      assert.ok(a.x >= 0.09 * canvas.clientWidth && a.y >= 0.09 * canvas.clientHeight);
      assert.ok(b.x <= 0.91 * canvas.clientWidth && b.y <= 0.91 * canvas.clientHeight);
    }
  }
});

test('Canvas keeps the magnified rim within 1.25 pixels of the physical tissue', async (t) => {
  const world = await createBasin({ seed: 1321, gpu: false });
  t.after(() => world.dispose());
  const body = world.population[0], cell = body.massPoints[0];
  for (const [zoom, layer] of [[1, 0], [8, 0], [8, 4]]) {
    const marks = painted(world, body, layer, zoom);
    const shell = marks.find(({ arc }) => arc[0] === cell.pos.x && arc[1] === cell.pos.y);
    const expected = zoom === 8 && !layer ? cell.radius + 1.25 / zoom : 1.35 * cell.radius;
    assert.ok(Math.abs(shell.arc[2] - expected) < 1e-8);
  }
});

test('Canvas translates a whole organism into a corner view and clips its other images', () => {
  const body = {
    id: 7, massPoints: [{ pos: { x: 598, y: 438 }, radius: 2 }], springs: [],
    getBoundingBox: () => ({ minX: 596, minY: 436, maxX: 600, maxY: 440 }),
    getAveragePosition: () => ({ x: 598, y: 438 }),
  };
  const world = { width: 600, height: 440, rules: 86, population: [body], rocks: [],
    dispersal: { motes: [] }, state: { particles: [] } };
  const center = { getAveragePosition: () => ({ x: 3, y: 3 }) };
  const marks = painted(world, center, 4, 8, null);
  assert.deepEqual(marks.map(m => m.arc.screen), [[260, 180]]);
  assert.deepEqual(painted({ ...world, rules: 85 }, center, 4, 8, null), []);
});
