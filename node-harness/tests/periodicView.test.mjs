import assert from 'node:assert/strict';
import test from 'node:test';
import { mapWindow } from '../../sim-server/public/observatory/ancestorMap.mjs';
import { createCamera } from '../../sim-server/public/observatory/camera.mjs';
import { chart, images, lineImages } from '../../sim-server/public/observatory/viewImages.mjs';
import { abundance, sampleAbundance } from '../../sim-server/public/observatory/abundance.mjs';
import { dyeField, measureLight, sampleDye } from '../../sim-server/public/observatory/dyeField.mjs';
import { journeyPanel } from '../../sim-server/public/observatory/journeyView.mjs';
import { visitDrift } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { compareRanges } from '../../sim-server/public/observatory/rangeStats.mjs';
import { nearestDot, rangeCamera } from '../../sim-server/public/observatory/rangeCamera.mjs';
import { findFeeding } from '../../sim-server/public/observatory/feedingFinder.mjs';

const basin = { width: 600, height: 440, rules: 86 };
const old = { ...basin, rules: 85 };
const fit = { x: 300, y: 220, z: 1, w: 900, h: 440 };

test('pan, hit testing, Follow, pair fitting, brush and cursor zoom share a local chart', t => {
  const elements = {};
  const el = id => elements[id] ??= { style: {} };
  globalThis.document = { querySelector: el, getElementById: el };
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.devicePixelRatio = 1;
  t.after(() => {
    delete globalThis.document;
    delete globalThis.ResizeObserver;
    delete globalThis.devicePixelRatio;
  });
  const canvas = { clientWidth: fit.w, clientHeight: fit.h, style: {},
    setPointerCapture() {}, addEventListener(name, callback) { this[name] = callback; } };
  const bounds = { minX: 586, minY: 430, maxX: 608, maxY: 447, width: 22, height: 17 };
  const body = { id: 42, bounds, getBoundingBox: () => bounds, getAveragePosition: () => ({ x: 598, y: 439 }),
    massPoints: [{ pos: { x: 604, y: 443 }, radius: 2 }] };
  const paints = [];
  const world = { ...basin, population: [body], brush: (...xs) => paints.push(xs) };
  let tool = 'inspect', selected;
  const camera = createCamera(canvas, { world: () => world, select: b => { selected = b; },
    unfollow() {}, tool: () => tool }, world);
  const click = (x, y) => {
    const p = { pointerId: 1, button: 0, offsetX: x, offsetY: y };
    canvas.onpointerdown(p);
    canvas.onpointerup(p);
  };
  camera.reset(true);
  assert.deepEqual(camera.view, fit);
  assert.equal(camera.worldPos(50, 200), null);
  click(154, 3);
  assert.equal(selected, body);
  const p = { pointerId: 1, button: 1, offsetX: 200, offsetY: 40 };
  canvas.onpointerdown(p);
  canvas.onpointermove({ ...p, offsetX: 502, offsetY: 263 });
  canvas.onpointerup(p);
  assert.deepEqual(camera.worldPos(450, 220), { x: 598, y: 437 });
  assert.deepEqual(camera.screenPos({ x: 4, y: 3 }), { x: 456, y: 226 });
  tool = 'feed';
  click(456, 226);
  click(80, 226);
  assert.deepEqual(paints, [['feed', 4, 3, 0, 0]]);
  canvas.wheel({ offsetX: 456, offsetY: 226, deltaY: -210, preventDefault() {} });
  const at = camera.worldPos(456, 226);
  assert.ok(Math.hypot(at.x - 4, at.y - 3) < 1e-10);
  camera.focus(body, true);
  assert.equal(camera.view.x, 598);
  camera.framePair(body, { getBoundingBox: () => ({ minX: 2, maxX: 14, minY: 4, maxY: 10 }) }, true);
  assert.equal(camera.view.x, 0);
  assert.ok(camera.view.z > 4);
  camera.frameSites([{ x: 597, y: 2 }, { x: 3, y: 438 }]);
  assert.equal(camera.view.x + camera.view.y, 0);
  camera.setWorld(old);
  camera.reset(true);
  assert.equal(camera.worldPos(50, 200).x, -100);
  tool = 'inspect';
  click(154, 3);
  assert.equal(selected, null);
});

test('only the pieces crossing a chart cut are drawn at both edges', () => {
  const moved = [];
  images(chart(basin, fit), 593, 436, 608, 446, (x, y) => moved.push([x, y]));
  assert.deepEqual(moved, [[-600, -440], [0, -440], [-600, 0], [0, 0]]);
  let n = 0;
  images(chart(basin, fit), -1e30, -1e30, 1e30, 1e30, () => n++);
  assert.ok(n <= 9);
  const a = { x: 748, y: 437 }, b = { x: 152, y: 3 };
  const lengths = world => {
    const result = [];
    lineImages(world, fit, a, b, (u, v) => result.push(Math.hypot(u.x - v.x, u.y - v.y)));
    return result;
  };
  assert.deepEqual(lengths(basin), [Math.hypot(2, 3), Math.hypot(2, 3)]);
  assert.deepEqual(lengths(old), [Math.hypot(596, 434)]);
  const visible = w => {
    const seen = [];
    visitDrift({ ...w, dispersal: { motes: [{ x: 599, y: 1 }, { x: 120, y: 1 }] },
      state: { particles: [{ pos: { x: 1, y: 437 } }] } },
      m => seen.push(m.x), p => seen.push(p.pos.y), 2, 2, 5, 5);
    return seen;
  };
  assert.deepEqual(visible(basin), [599, 437]);
  assert.deepEqual(visible(old), []);
});

test('the wrapped abundance halo agrees with direct counting at every window, without double counting', () => {
  const population = Array.from({ length: 225 }, (_, i) => ({
    getAveragePosition: () => ({ x: (i * 243) % 601, y: (i * 179) % 441 }),
    energyGainedFromEating: i % 3,
  }));
  const world = { ...basin, version: 1, population };
  const { width, height } = abundance(world);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const counts = [0, 0, 0, 0];
    for (const p of population) {
      const { x, y } = p.getAveragePosition();
      if ((Math.floor(x / 40) - i + width + 2) % width >= 5 ||
          (Math.floor(y / 40) - j + height + 2) % height >= 5) continue;
      counts[0]++;
      if (p.energyGainedFromEating) counts[2]++;
    }
    assert.deepEqual([...sampleAbundance(world, i * 40, j * 40).totals], counts);
  }
  assert.deepEqual(sampleAbundance(world, -1, -1), sampleAbundance(world, 599, 439));
});

test('dye path, rocks, seed and pollen displacements use the short image', () => {
  const chemistry = new Uint8Array(4 * 60 * 60);
  chemistry[4 * 59] = 255;
  const field = dyeField({ ...basin, fluid: { size: 60, scaleX: 10, scaleY: 440 / 60 }, textures: { chemistry } });
  assert.deepEqual(sampleDye(field, { x: -1, y: 1 }), [255, 0, 0]);
  const a = { x: 5, y: 1 }, b = { x: 595, y: 1 };
  const m = measureLight(field, [{ x: 300, y: 1, radius: 2 }], a, b);
  assert.equal(m.distance, 10);
  assert.equal(m.blocked, false);
  assert.ok(Math.abs(m.transmission - Math.exp(-.135 * 5)) < 1e-12);
  assert.ok(measureLight(field, [{ x: 597, y: 1, radius: 1 }], a, b).blocked);
  const journey = [10, 598, 7, 140, 2, 7, 2, 7, 230, 599, 7, 1, 360, 4, 7];
  const panel = w => journeyPanel({ ...w, tick: 400, regions: { regionAt: () => ({ name: 'Sea' }) } },
    { observation: { donor: 10, parent: 12, journey } }, null);
  assert.match(panel(basin), /Pollen <b>4.0/);
  assert.match(panel(basin), /Seed <b>3.0/);
  assert.match(panel(basin), /shifted 5.0 units/);
  assert.match(panel(old), /Pollen <b>596.0/);
});

test('range search counts individuals once and dots are pickable around a joint edge', () => {
  const a = [{ x: 1, y: 1, id: 1, region: 0 }], b = [{ x: 598, y: 437, id: 2, region: 1 }];
  for (let i = 0; i < 32; i++) b.push({ x: 195 + i, y: 20 + i, id: 3 + i, region: 0 });
  assert.equal(compareRanges(a, b).nearest, null);
  const r = compareRanges(a, b, true, basin);
  assert.deepEqual(r.nearest, { a: 1, b: 2, distance: 5 });
  assert.equal(r.nearA, 1);
  assert.equal(r.nearB, 1 / 33);
  assert.deepEqual(r.neighbors.b, [b[0]]);
  const sightings = [a[0], b[0]];
  assert.equal(mapWindow(sightings, 600, 440, 2, false, true).w, 160);
  assert.ok(mapWindow(sightings, 600, 440, 2, false).w > 600);
  const view = rangeCamera(basin, a, b, r.nearest, 'neighbors');
  assert.ok(view.width < 350);
  assert.equal(nearestDot(view, [a, b], 601, 441, 2), 1);
});

test('feeding checks both frames across a short final bin and visits each pair once', async () => {
  const row = (id, parent, type, x, y) => ({
    id, parent, donor: -1, region: 0, age: 1, count: 2, growth: 0, x, y,
    eaters: +(type === 1), predators: +(type === 0), light: 0, food: 0, prey: 0,
    cells: [1, 2 * type + 1, 1, 45],
  });
  const begin = [row(1,-1,1,0,0), row(2,1,1,1,3), row(3,1,0,599,379)];
  const end = begin.slice(1).map(r => ({ ...r, age: 61, food: r.eaters * 7, prey: r.predators * 9 }));
  const match = (period, radius = 100) => findFeeding({ ticks: [0,60], period,
    parents: async i => i ? end : begin }, { radius, minBirths: 0 });
  assert.equal((await match()).found, 0);
  assert.equal((await match(basin)).found, 1);
  assert.equal((await match(basin, 250)).found, 1);
  assert.equal((await match(basin, 800)).found, 1);
  begin[1].x = 300;
  assert.equal((await match(basin)).found, 0);
});
