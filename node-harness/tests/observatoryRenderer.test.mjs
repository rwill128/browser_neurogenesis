import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, pigment } from '../../sim-server/public/observatory/world.mjs';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { SECTORS, SECTOR_ANGLE } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';

// Exercise the legacy, non-repeating map path. Capture the raster passed to Canvas, before scaling and organism overlays.
// This keeps pixel-level checks available without a browser or native canvas.
function canvasProbe() {
  const maps = [], tints = [], draws = [], fills = [], rims = [];
  let arc;
  const surface = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: ({ data }) => maps.push(data.slice()),
  };
  const context = {
    save() {}, restore() {}, rect() {}, clip() {},
    globalAlpha: 1,
    setTransform() {}, translate() {}, scale() {}, beginPath() { arc = undefined; },
    arc(x, y, radius, start, end) { arc = { x, y, radius, start, end }; },
    fill() { if (arc) fills.push({ ...arc, color: this.fillStyle }); },
    fillRect() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {},
    stroke() {
      tints.push(this.strokeStyle);
      if (arc && this.strokeStyle === '#398aff') rims.push({ ...arc, width: this.lineWidth, alpha: this.globalAlpha });
    },
    drawImage(map, x, y, width, height) { draws.push([map.width, map.height, x, y, width, height]); },
  };
  const renderer = makeRenderer({
    width: 600, height: 440,
    getContext: (kind) => kind === '2d' ? context : null,
    ownerDocument: { createElement: () => ({ getContext: () => surface }) },
  });
  assert.equal(renderer.backend, 'Canvas 2D');
  return { maps, tints, draws, fills, rims, draw: renderer.draw };
}
const camera = { x: 300, y: 220, w: 600, h: 440, z: 1 };

test('Canvas shows shell and damage at colony scale, including wear on a stripped cell', async t => {
  const w = await createBasin({ rules: 104, scale: 1, seed: 1321, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  const body = w.population[0], [a, b] = body.massPoints;
  a.shell = .45;
  b.shell = 0;
  b.shellHit = w.tick;
  for (const world of [w, unpackView(packView(w).packet)]) {
    const { draw, tints } = canvasProbe();
    const close = { ...camera, ...body.getAveragePosition(), z: 5 };
    draw(world, { ...camera, z: .25 }, 0);
    draw(world, close, 4);
    assert.ok(!tints.includes('#398aff') && !tints.includes('#ff9261'));
    draw(world, { ...close, z: .6 }, 0);
    assert.ok(tints.includes('#398aff') && tints.includes('#ff9261'));
    tints.length = 0;
    draw(world, close, 0);
    assert.ok(tints.includes('#398aff') && tints.includes('#ff9261'));
  }
});

test('a scarlet fang and hollow golden mouth retain distinct cores while the blue rim follows surviving material', async t => {
  const w = await createBasin({ rules: 125, scale: 1, seed: 1321, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  const [fang, mouth] = w.population[0].massPoints;
  fang.nodeType = 0;
  mouth.nodeType = 1;
  const thickness = Array(SECTORS).fill(0);
  thickness[2] = .25;
  thickness[3] = .75;
  fang.shell = 1 / SECTORS;
  fang.shellHit = w.tick;
  fang.ring = { angle: 0, start: 0, count: 2, thickness };
  const { draw, fills, rims } = canvasProbe();
  draw(w, { ...camera, ...fang.pos, z: 8 }, 0);
  const colors = p => fills.filter(a => a.x === p.pos.x && a.y === p.pos.y).map(a => a.color);
  assert.ok(colors(fang).includes('#ff4055') && !colors(fang).includes('#060c19'));
  assert.deepEqual(colors(mouth).slice(-2), ['#ffd479', '#060c19']);
  const coat = rims.filter(a => a.x === fang.pos.x && a.y === fang.pos.y);
  assert.deepEqual(coat.map(a => a.start), [1.5 * SECTOR_ANGLE, 2.5 * SECTOR_ANGLE]);
  assert.ok(coat[0].width < coat[1].width && coat[0].alpha < coat[1].alpha);
});

test('Canvas diagnostics use live and packed field channels, including opaque depth and RGB dye', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 85 });
  t.after(() => w.dispose());
  w.state.lightField.set([0, 1]);
  w.state.nutrientField.set([0, 2]);
  w.state.depthField.set([0, 1]);
  w.fluid.Vx.set([0, 0]);
  w.fluid.Vy.set([0, 2]);
  w.fluid.densityR.set([300, 0]);
  w.fluid.densityG.set([0, 255]);
  w.fluid.densityB.set([255, 0]);
  const { maps, draws, draw } = canvasProbe();
  const packed = unpackView(packView(w).packet);
  for (const world of [w, packed]) {
    for (const [layer, expected] of [
      [1, [8, 9, 28, 255, 128, 92, 26, 255]],
      [2, [8, 4, 20, 255, 5, 89, 74, 255]],
      [3, [5, 8, 19, 255, 46, 120, 201, 255]],
      [5, [241, 9, 253, 255, 6, 244, 18, 255]],
      [6, [8, 69, 69, 255, 7, 7, 28, 255]],
    ]) {
      draw(world, camera, layer);
      assert.deepEqual([...maps.at(-1).subarray(0, 8)], expected, 'layer ' + layer);
      assert.deepEqual(draws.at(-1), [w.fluid.size, w.fluid.size, 0, 0, w.width, w.height]);
    }
  }
  assert.equal(maps.length, 10);
  // Pan and a new tick with the same geography reuse the existing depth map.
  w.step();
  unpackView(packView(w).packet, packed);
  draw(packed, { ...camera, x: 100, z: 2 }, 6);
  assert.equal(maps.length, 10);
  draw(packed, camera, 5);
  draw(packed, { ...camera, y: 120 }, 5);
  assert.equal(maps.length, 11);
  w.fluid.densityR[0] = 212;
  unpackView(packView(w).packet, packed);
  draw(packed, camera, 5);
  assert.equal(maps.length, 12);
  assert.equal(maps.at(-1)[0], 201);
});

test('diet colors follow lifetime intake and stay independent of ancestry and the active map', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 85 });
  t.after(() => w.dispose());
  const meals = [[0, 0, 0], [4, 3, 2], [2, 4, 3], [2, 3, 4]];
  meals.forEach(([light, food, prey], i) => {
    const b = w.population[i];
    b.energyGainedFromPhotosynthesis = light;
    b.energyGainedFromEating = food;
    b.energyGainedFromPredation = prey;
  });
  for (const world of [w, unpackView(packView(w).packet)]) {
    const { draw, tints, maps } = canvasProbe();
    draw(world, camera, 4);
    assert.deepEqual(tints.slice(0, 4), ['#9ba9bf', '#bde978', '#ffd376', '#ff8d78']);
    assert.equal(maps.length, 0);
    draw(world, camera, 0);
    assert.deepEqual(tints.slice(world.population.length), world.population.map(b => pigment(b.lineageRootId)));
  }
});

test('focusing an animal draws its cells last and leaves world order untouched', async t => {
  const w = await createBasin({ gpu: false, rules: 85 });
  t.after(() => w.dispose());
  const v = unpackView(packView(w, 0).packet);
  const first = v.population[0];
  const order = v.population.map(b => b.id);
  const { draw, tints } = canvasProbe();
  draw(v, camera, 0, first);
  assert.equal(tints[v.population.length - 1], pigment(first.lineageRootId));
  assert.deepEqual(tints.slice(v.population.length), first.massPoints.map(() => '#effffb'));
  assert.deepEqual(v.population.map(b => b.id), order);
});

test('Canvas abundance reuses counts on pan and restores the water map on exit', async t => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 85 });
  t.after(() => w.dispose());
  const { maps, draws, tints, draw } = canvasProbe();
  const wide = { ...camera, z: .5 };
  draw(w, wide, 9);
  draw(w, { ...wide, x: 50 }, 9);
  assert.equal(maps.length, 1);
  assert.deepEqual(draws[0], [15, 11, 0, 0, 600, 440]);
  assert.equal(tints.length, 0);
  draw(w, wide, 9, null, null, null, 3);
  assert.notDeepEqual(maps[0], maps[1]);
  draw(w, { ...camera, z: 1.25 }, 9, null, null, null, 3);
  assert.ok(tints.length > 0);
  assert.equal(maps.length, 2);
  draw(w, camera, 6);
  assert.equal(maps.length, 3);
  assert.deepEqual(draws.at(-1), [w.fluid.size, w.fluid.size, 0, 0, 600, 440]);
});

test('Canvas enhancement changes the dye raster once per toggle without changing water or depth', () => {
  const { maps, draw } = canvasProbe();
  const chemistry = new Uint8ClampedArray([4, 2, 0, 180, 0, 0, 0, 255, 2, 4, 6, 0, 3, 9, 6, 170]);
  const original = chemistry.slice();
  const w = { width: 600, height: 440, fluid: { size: 2 }, textures: { chemistry }, state: { particles: [] }, population: [],
    rocks: [], dispersal: { motes: [] }, tick: 0, version: 1 };
  const paint = boost => draw(w, camera, 5, null, null, null, 0, boost);
  paint(false);
  const linear = maps[0].slice();
  paint(true);
  paint(true);
  assert.equal(maps.length, 2);
  assert.ok(maps[1][0] > linear[0] * 3);
  assert.ok(Math.abs(maps[1][0] - 6 - 2 * (maps[1][1] - 9)) <= 1);
  assert.deepEqual([...maps[1].subarray(4, 8)], [6, 9, 18, 255]);
  paint(false);
  assert.deepEqual(maps[2], linear);
  assert.deepEqual(chemistry, original);
});

test('Dye overview keeps rocks and reuses the same map without reading life geometry', () => {
  const { draw, draws, maps } = canvasProbe();
  let reefs = 0, bodies = 0, drift = 0;
  const w = {
    version: 1, width: 600, height: 440, fluid: { size: 2 }, textures: { chemistry: new Uint8ClampedArray(16) },
    get rocks() { reefs++; return [{ x: 12, y: 3, radius: 4, fixed: true }]; },
    get population() { bodies++; return []; },
    get drift() { drift++; return { motes: [], particles: [] }; },
  };
  const paint = only => draw(w, { ...camera, z: .08 }, 5, null, null, null, 0, true, only);
  paint(true);
  assert.ok(reefs > 0);
  assert.equal(bodies + drift, 0);
  paint(false);
  assert.ok(bodies > 0 && drift > 0);
  assert.equal(maps.length, 1);
  assert.equal(draws.length, 2);
});
