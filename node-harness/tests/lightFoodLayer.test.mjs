import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { makeRenderer } from '../../sim-server/public/observatory/renderer.mjs';
import { packView, unpackDisplay, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { ABUNDANCE_LAYER, abundance } from '../../sim-server/public/observatory/abundance.mjs';
import { LIGHT_FOOD_LAYER, foodDensity, lightFoodRaster, sampleLightFood } from '../../sim-server/public/observatory/lightFoodLayer.mjs';
import { abundanceKey } from '../../sim-server/public/observatory/abundanceKey.mjs';
import { EPOCH_RULES, epochAt } from '../../sim-server/public/observatory/epochs.mjs';

const point = (x, y, life = 1) => ({ pos: { x, y }, size: 1, life });
const resident = (x, y, light = 0, food = 0, prey = 0) => ({
  getAveragePosition: () => ({ x, y }),
  energyGainedFromPhotosynthesis: light, energyGainedFromEating: food, energyGainedFromPredation: prey,
});

test('the fixed food scale gives sparse and dense patches separate colors and never caps the reading', () => {
  const w = { width: 600, height: 440, rules: 86, tick: 0, state: {} };
  for (const [count, value] of [[0, 0], [2, 85], [8, 170], [24, 219], [36, 255], [60, 255]]) {
    w.tick++;
    w.state.particles = Array.from({ length: count }, () => point(0, 0));
    const map = foodDensity(w);
    assert.equal(map.counts[0], count);
    assert.equal(map.pixels[0], value);
  }
});

for (const rules of [85, 86]) test('100 × 100 food samples count particle centers, rules ' + rules, () => {
  const particles = [
    point(0, 0), point(599, 439), point(59.9, 59.9), point(60, 60),
    { ...point(99.9, 99.9, .01), size: 42, isDetritus: true },
    point(100, 100), point(345, 368), point(10, 10, 0), point(10, 10, -1), point(10, 10, NaN),
  ];
  const w = { width: 600, height: 440, rules, state: { particles }, tick: 3 };
  const { counts, width, height } = foodDensity(w);
  function inside(x, start, size) {
    if (rules >= 86) return (x - start + size) % size < 100;
    const low = Math.max(0, Math.min(size - 100, start));
    return low <= x && x < low + 100;
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const n = particles.filter(p => p.life > 0 &&
      inside(p.pos.x, x * 20 - 40, 600) && inside(p.pos.y, y * 20 - 40, 440)).length;
    assert.equal(counts[y * width + x], n, `at ${x},${y}`);
  }
});

test('food agrees in living, linked, streamed and recorded views, including paused edits and reverse seeks', async t => {
  const w = await createBasin({ gpu: false, seed: 1321 });
  t.after(() => w.dispose());
  const first = packView(w).packet, view = unpackDisplay(first), before = foodDensity(w).counts.slice();
  for (const v of [view, unpackView(first), unpackRecording(first)]) {
    assert.deepEqual(foodDensity(v).counts, before);
    assert.equal(v.drift?.food, undefined);
  }
  const cached = foodDensity(view);
  const { version } = cached;
  assert.equal(foodDensity(view).version, version);
  w.brush('feed', 1, 1);
  const after = foodDensity(w).counts.slice();
  assert.equal(after[0], before[0] + 15);
  assert.equal(after.at(-1), before.at(-1) + 15);
  unpackDisplay(packView(w).packet, view);
  assert.equal(foodDensity(view), cached);
  assert.deepEqual(cached.counts, after);
  assert.equal(cached.version, version + 1);
  unpackDisplay(first, view);
  assert.deepEqual(foodDensity(view).counts, before);
  assert.equal(view.drift.food, undefined);
});

test('the energy map measures remaining food across both seams, including saved and rewound views', async t => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: 117 });
  t.after(() => w.dispose());
  const food = w.state.particles;
  food.length = 4;
  for (const p of food) Object.assign(p.pos, { x: 0, y: 0 });
  Object.assign(food[0], { planktonEnergy: 100, foodFraction: .25 });
  delete food[1].planktonEnergy;
  Object.assign(food[1], { detritusEnergy: 75, foodFraction: .5 });
  Object.assign(food[1].pos, { x: w.width - 1, y: w.height - 1 });
  food[2].pos.x = 60; // Excluded right edge.
  food[3].life = 0;
  const first = packView(w).packet, view = unpackDisplay(first);
  for (const v of [w, view, unpackView(first), unpackRecording(first)]) {
    const { count, energy } = sampleLightFood(v, 0, 0);
    assert.deepEqual([count, energy], [2, 100]);
    assert.equal(v.drift?.food, undefined);
  }
  food[1].detritusEnergy = 15;
  unpackDisplay(packView(w).packet, view);
  assert.equal(sampleLightFood(view, 0, 0).energy, 40);
  unpackDisplay(first, view);
  assert.equal(sampleLightFood(view, 0, 0).energy, 100);
  const old = await createBasin({ gpu: false, seed: 1321, rules: 116 });
  t.after(() => old.dispose());
  unpackDisplay(packView(old).packet, view);
  assert.equal(Object.hasOwn(sampleLightFood(view, 0, 0), 'energy'), false);
});

test('two clouds of equal count can differ in food energy in the texture and Canvas raster', () => {
  const particles = Array.from({ length: 36 }, () => ({ ...point(300, 220), planktonEnergy: 100 }));
  const w = { width: 600, height: 440, rules: 117, state: { particles }, tick: 0, fluid: { size: 1 } };
  function color(channel) {
    const out = new Uint8ClampedArray(4);
    lightFoodRaster(w, channel)(0, 0, out, 0);
    return Array.from(out);
  }
  const rich = [14, 193, 216, 255];
  assert.deepEqual(color(0), rich);
  assert.deepEqual(color(1), rich);
  for (const p of particles) p.foodFraction = .01;
  w.paintVersion = 1;
  const map = foodDensity(w), center = 11 * 30 + 15;
  assert.equal(map.counts[center], 36);
  assert.equal(map.energy[center], 36);
  assert.equal(map.pixels[4 * center], 255);
  assert.equal(map.pixels[4 * center + 1], 31);
  assert.deepEqual(color(0), rich);
  assert.deepEqual(color(1), [10, 38, 61, 255]);
});

test('mean illumination weights partial texels on both seams, independent of the smoothed particle color', () => {
  // Only the upper left quadrant is bright. The indicated square runs
  // from -40 to +60 on each axis, so precisely 36% of its area is lit.
  const w = {
    width: 600, height: 440, rules: 86, tick: 0, fluid: { size: 2, scaleX: 300, scaleY: 220 },
    state: { particles: [point(599, 439), point(5, 5)], lightField: [1, 0, 0, 0] },
    controls: { light: 100 },
  };
  const sample = sampleLightFood(w, 0, 0);
  assert.equal(sample.count, 2);
  assert.ok(Math.abs(sample.light - .36) < 1e-12);
  assert.deepEqual(sample, sampleLightFood(w, 600, 440));
  const field = foodDensity(w);
  // The square to the right starts at x=20. Only the interpolated
  // color extends into it. The numerical readout must remain exact.
  assert.equal(sampleLightFood(w, 60, 0).count, 0);
  assert.ok(field.pixels[3 * 4] > 0);
  w.reefs = { light: { transmission: () => .5 } };
  assert.ok(Math.abs(sampleLightFood(w, 0, 0).light - .18) < 1e-12);
  w.textures = { field: Uint8Array.of(255, 0, 0, 0, ...Array(12).fill(0)) };
  assert.deepEqual(sampleLightFood(w, 0, 0), sample);
  w.rules = 85;
  assert.deepEqual(sampleLightFood(w, 0, 0), { x: 0, y: 0, count: 1, light: 1, residents: [0, 0, 0, 0] });
  assert.equal(sampleLightFood(w, -1, 0), undefined);
});

test('one visit per organism indexes lifetime sources for all hovered windows, with exact ties and seams', () => {
  let visits = 0;
  const population = [
    resident(-1, -1), resident(0, 0, 3, 3, 3), resident(59.9, 59.9, 0, 2, 2),
    resident(60, 60, 0, 0, 7), resident(100, 100), resident(599, 439, 1, 1, 2),
    resident(600, 440), resident(NaN, 0),
  ];
  for (const b of population) {
    const center = b.getAveragePosition;
    b.getAveragePosition = () => { visits++; return center(); };
  }
  const w = {
    width: 600, height: 440, rules: 86, tick: 0, fluid: { size: 1 }, textures: { field: [0] },
    population, state: { particles: [] },
  };
  const read = (x, y) => sampleLightFood(w, x, y).residents;
  assert.deepEqual(read(0, 0), [2, 1, 1, 1]);
  assert.deepEqual(read(60, 60), [1, 0, 1, 1]);
  assert.deepEqual(read(300, 220), [0, 0, 0, 0]);
  for (let i = 0; i < 500; i++) read(i, i);
  assert.equal(visits, population.length);
  w.rules = 85;
  assert.deepEqual(read(0, 0), [0, 1, 1, 1]);
  assert.deepEqual(read(600, 440), [1, 0, 0, 1]);
  w.tick++;
  w.population = Array.from({ length: 310 }, () => resident(10, 20, 0, 0, 1));
  assert.deepEqual(read(0, 0), [0, 0, 0, 310]);
  assert.deepEqual(read(600, 440), [0, 0, 0, 0]);
});

test('same-tick seeks refresh resident counts without opening archived body geometry', async t => {
  const w = await createBasin({ gpu: false, seed: 1321 });
  t.after(() => w.dispose());
  const body = w.population[0], { x, y } = body.getAveragePosition();
  body.energyGainedFromEating = 1000;
  const read = v => sampleLightFood(v, x, y).residents;
  const first = packView(w).packet, view = unpackDisplay(first), recording = unpackRecording(first);
  const before = read(w);
  assert.ok(before[2] > 0);
  for (const v of [view, unpackView(first), recording]) assert.deepEqual(read(v), before);
  assert.ok(recording.population.every(b => b.shape === null));
  body.energyGainedFromPhotosynthesis = 2000;
  unpackDisplay(packView(w).packet, view);
  const [none, light, food, prey] = before;
  assert.deepEqual(read(view), [none, light + 1, food - 1, prey]);
  unpackDisplay(first, view);
  assert.deepEqual(read(view), before);
  assert.deepEqual(read(recording), before);
});

const camera = { x: 300, y: 220, w: 600, h: 440, z: 1 };
const noop = () => {};
const mock = methods => new Proxy(methods, { get: (o, key) => o[key] ?? noop });

test('sun scarcity reaches the live sky, map packets and survey once, including under reefs', async t => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: EPOCH_RULES });
  t.after(() => w.dispose());
  const { trough } = epochAt(w.seed, 0);
  const sun = epochAt(w.seed, trough).light;
  w.epochOrigin = 14300;
  w.epochCensus = [[w.epochOrigin, w.population.length]];
  w.tick = w.epochOrigin + trough;
  assert.ok(sun > 0 && .875 * 1.6 * sun < 1);
  w.controls.light = 160;
  w.state.lightField.fill(.875);
  const packet = packView(w).packet, view = unpackDisplay(packet);
  const { size, scaleX, scaleY } = w.fluid;
  let shadows = 0;
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + .5) * scaleX, y = (Math.floor(i / size) + .5) * scaleY;
    const through = w.reefs.light.transmission(x, y);
    if (through < 1) shadows++;
    assert.equal(view.textures.field[i * 4], Math.round(255 * .875 * 1.6 * sun * through));
  }
  assert.ok(shadows > 0);
  const sample = sampleLightFood(w, 0, 0).light;
  assert.ok(sample > 0 && sample <= .875 * 1.6 * sun + 1e-10);
  for (const copy of [view, unpackView(packet), unpackRecording(packet)]) {
    assert.equal(copy.epochOrigin, w.epochOrigin);
    assert.deepEqual(copy.epochCensus, w.epochCensus);
    assert.equal(copy.controls.light, 160);
    assert.ok(Math.abs(sample - sampleLightFood(copy, 0, 0).light) <= .5 / 255);
  }

  // The direct WebGL path builds its own plane. Switching from a recording
  // to an older world reuses the shader, but the older sky must stay clear.
  const planes = [], dimming = [];
  const gl = mock({
    NO_ERROR: 0, getError: () => 0, getParameter: () => 2048,
    getShaderParameter: () => true, getProgramParameter: () => true,
    getUniformLocation: (_, name) => name,
    uniform1f(name, value) { if (name === 'waterDimmer') dimming.push(value); },
    texSubImage2D(...args) { planes.push(args.at(-1).slice()); },
  });
  const { draw } = makeRenderer({ width: 600, height: 440, getContext: () => gl });
  for (const source of [w, view, { ...w, rules: EPOCH_RULES - 1 }])
    draw(source, camera, 0, null, null, null, 0, false, true);
  assert.deepEqual(planes[0], view.textures.field);
  assert.deepEqual(planes[2], view.textures.field);
  assert.ok(dimming[0] > 0 && dimming[0] === dimming[1]);
  assert.equal(dimming[2], 0);
  const through = w.reefs.light.transmission(scaleX / 2, scaleY / 2);
  assert.equal(planes[4][0], Math.min(255, Math.round(255 * .875 * 1.6 * through)));

  const reds = [];
  const ctx = mock({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    putImageData: ({ data }) => reds.push(data[0]),
  });
  const canvas = makeRenderer({
    width: 600, height: 440, getContext: kind => kind === '2d' ? ctx : null,
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
  });
  for (const source of [w, view]) canvas.draw(source, camera, 1, null, null, null, 0, false, true);
  assert.equal(reds[0], Math.round(8 + 120 * .875 * 1.6 * sun * through));
  assert.equal(reds[1], Math.round(8 + 120 * view.textures.field[0] / 255));
  const { epochOrigin, epochCensus, ...meta } = packet.meta;
  assert.throws(() => unpackDisplay({ ...packet, meta: { ...meta, epochCensus } }), /epoch origin/);
  assert.throws(() => unpackDisplay({ ...packet, meta: { ...meta, epochOrigin: w.tick + 1 } }), /epoch origin/);
  unpackDisplay({ ...packet, meta }, view);
  assert.equal(view.epochOrigin, undefined);
  assert.equal(view.epochCensus, undefined);
});

test('the shared survey draws split square edges, zooms to that sample, then allows organism picks', () => {
  const w = {
    width: 600, height: 440, rules: 86, tick: 0, fluid: { size: 1 }, textures: { field: [51] },
    state: { particles: [point(599, 439)] },
    population: [resident(1, 1, 7), resident(599, 1), resident(2, 2, 0, 0, 3)],
  };
  const counters = Array.from({ length: 6 }, () => ({})), hint = {};
  const key = { querySelectorAll: () => counters, querySelector: () => hint };
  let d;
  const frame = { style: {}, querySelector: () => ({ setAttribute: (_, value) => { d = value; } }) };
  const survey = abundanceKey(key, frame, noop);
  const view = { ...camera }, pt = { x: 1, y: 1 };
  const cam = { view, screenPos: p => p, visit(x, y) { Object.assign(view, { x, y, z: 2 }); } };
  survey.open(LIGHT_FOOD_LAYER);
  assert.equal(survey.survey(w, cam, pt, false), true);
  assert.equal(d.match(/M/g).length, 8);
  assert.deepEqual(counters.map(el => el.textContent), ['1', '20%', '1', '0', '1', '1']);
  assert.equal(hint.textContent, '3 organisms · Tap to zoom');
  assert.equal(survey.survey(w, cam, pt, true), true);
  assert.equal(view.x, 10);
  assert.equal(view.y, 10);
  assert.equal(survey.survey(w, cam, pt, true), false);
  survey.close();
  assert.equal(frame.hidden, true);
});

test('Canvas compares actual Light, including shadows, against living particles independently of nutrients', () => {
  const images = [];
  const ctx = mock({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    putImageData: ({ data }) => images.push([...data.subarray(0, 4)]),
  });
  const renderer = makeRenderer({
    width: 600, height: 440, getContext: kind => kind === '2d' ? ctx : null,
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
  });
  const w = {
    width: 600, height: 440, rules: 86, tick: 0, controls: { light: 0 },
    state: { lightField: [1], particles: [] }, fluid: { size: 1, scaleX: 600, scaleY: 440 },
    reefs: { light: { transmission: () => .5 } },
  };
  function draw() { renderer.draw(w, camera, LIGHT_FOOD_LAYER); }
  draw();
  draw(); // Same display frame reuses the raster.
  w.controls.light = 200;
  draw();
  w.controls.light = 100;
  draw();
  w.state.particles = Array.from({ length: 45 }, () => point(300, 220));
  w.tick++;
  draw();
  assert.equal(foodDensity(w).counts[11 * 30 + 15], 45); // Scale caps color only.
  w.textures = { field: [0, 255, 0, 0] };
  w.tick++;
  draw();
  w.textures.field = [255, 0, 0, 0]; // Packed Light already includes scene attenuation.
  w.tick++;
  draw();
  assert.deepEqual(images, [
    [9, 17, 39, 255], [255, 188, 51, 255], [132, 102, 45, 255],
    [130, 224, 218, 255], [14, 193, 216, 255], [245, 255, 220, 255],
  ]);
});

test('WebGL refreshes both shared textures when switching from Abundance and reuses them while panning', async t => {
  const w = await createBasin({ gpu: false, seed: 7319 });
  t.after(() => w.dispose());
  const view = unpackRecording(packView(w).packet), maps = [], light = [];
  const gl = mock({
    NO_ERROR: 0, getError: () => 0, getParameter: () => 2048,
    getShaderParameter: () => true, getProgramParameter: () => true,
    texImage2D(...args) { if (args.at(-1) instanceof Uint8Array) maps.push(args.at(-1)); },
    texSubImage2D(...args) { if (args.at(-1) === view.textures.field) light.push(view.version); },
  });
  const renderer = makeRenderer({ width: 600, height: 440, getContext: () => gl });
  renderer.draw(view, camera, ABUNDANCE_LAYER);
  assert.equal(light.length, 0);
  renderer.draw(view, camera, LIGHT_FOOD_LAYER);
  renderer.draw(view, { ...camera, x: 10 }, LIGHT_FOOD_LAYER);
  renderer.draw(view, camera, ABUNDANCE_LAYER);
  renderer.draw(view, camera, LIGHT_FOOD_LAYER);
  assert.equal(light.length, 1);
  assert.equal(maps.length, 4);
  for (const [i, map] of maps.entries())
    assert.equal(map, (i % 2 ? foodDensity(view) : abundance(view)).pixels);
  assert.equal(view.drift.food, undefined);
});
