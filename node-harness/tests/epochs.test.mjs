import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createCanopy, updateCanopy } from '../../sim-server/public/full-sim/js/engine/canopy.mjs';
import { epochAt, EPOCH_RULES, effectiveLight } from '../../sim-server/public/observatory/epochs.mjs';
import { planktonFlux } from '../../sim-server/public/observatory/foodLight.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' != ' + b);
const seed = 3396761542;
const options = { gpu: false, habitat: 'archipelago', controller: 'adaptive', rules: EPOCH_RULES, seed };

test('only one resource declines at a time, smoothly through lows, boundaries and long clocks', () => {
  const origin = 4294967296 + 37;
  let prior;
  for (let t = 0; t <= 48000; t++) {
    const e = epochAt(seed, origin + t, origin);
    assert.equal(e.source, t % 24000 < 12000 ? 'light' : 'food');
    const k = e.source;
    assert.equal(e[k === 'light' ? 'food' : 'light'], 1);
    assert.equal(e.trough - e.start, 7000);
    assert.equal(e.end - e.start, 12000);
    if (t % 12000 === 0) assert.equal(e[k], 1);
    if (t % 12000 === 7000) assert.ok(k === 'light' ? e[k] >= .18 && e[k] <= .34 : e[k] >= .08 && e[k] <= .22);
    if (prior) {
      for (const key of ['light', 'food']) assert.ok(Math.abs(e[key] - prior[key]) < .00028);
      if (t % 12000) assert.equal(e[k] < prior[k], origin + t <= e.trough);
    }
    prior = e;
  }
  assert.notEqual(epochAt(seed, 7000).light, epochAt(seed, 31000).light);
  assert.notEqual(epochAt(seed, 7000).light, epochAt(1321, 7000).light);
  assert.equal(effectiveLight({ rules: 174, tick: 7000, controls: { light: 165 } }), 1.65);
});

test('a dense canopy shares diffuse light across the seam and leaves unrelated patches alone', () => {
  const field = createCanopy(240, 160, true);
  const a = {}, b = {}, far = {};
  field.add(a, -1, 0, 5);
  field.add(b, 241, 0, 5);
  field.add(far, 120, 80, 5);
  const grab = field.solar.collect;
  assert.equal(grab(a), grab(b));
  assert.ok(grab(a) > .52 && grab(a) < .53);
  assert.equal(grab(far), 1);
  assert.equal(grab({}), 0);
  field.reset();
  field.add(b, 1, 0, 5);
  assert.equal(grab(a), 0);
  close(grab(b), 1);
  field.reset(.125);
  for (let i = 0; i < 8; i++) field.add(i ? {} : b, 0, 0, 5);
  close(grab(b), 1);
});

test('total collection is bounded by area, independent of traversal order and frozen during movement', () => {
  for (const [w, h] of [[133, 101], [17, 27], [600, 440]]) {
    const field = createCanopy(w, h, true);
    const cells = Array.from({ length: 2100 }, (_, i) =>
      ({ x: Math.sin(i) * w, y: Math.cos(i * 12.7) * h, radius: 1.2 + (i % 5) }));
    const collect = order => {
      field.reset();
      for (const p of order) field.add(p, p.x, p.y, p.radius);
      return cells.map(field.solar.collect);
    };
    const forward = collect(cells);
    const total = forward.reduce((a, b) => a + b, 0);
    assert.ok(total <= w * h / 1600 && total > .98 * w * h / 1600);
    assert.deepEqual(collect(cells.toReversed()), forward);
    cells[0].x += 65;
    cells[0].radius *= 2;
    assert.equal(field.solar.collect(cells[0]), forward[0]);
  }
});

test('the actual leaf energy ledger receives only its frozen share and responds to the sky', async t => {
  const w = await createBasin(options);
  t.after(() => w.dispose());
  const b = w.population.find(b => b.massPoints.some(p => p.nodeType === NodeType.PHOTOSYNTHETIC));
  const leaves = b.massPoints.filter(p => p.nodeType === NodeType.PHOTOSYNTHETIC);
  for (const p of leaves) Object.assign(p.pos, { x: 80, y: 80 });
  const others = Array.from({ length: 40 }, () => ({ ...leaves[0], radius: 5 }));
  w.fluid.reefs.light = null;
  w.state.lightField.fill(.2);
  const income = (extra, sky) => {
    config.globalLightMultiplier = sky;
    updateCanopy(w.fluid, [b, { massPoints: extra }], config);
    b._updateEnergyBudget(DT, w.fluid, b.nutrientField, b.lightField);
    return b.energyGainedFromPhotosynthesisThisTick;
  };
  const sparse = income([], 1), dense = income(others, 1);
  assert.ok(dense > 0 && dense < sparse / 8);
  close(income(others, .2), dense * .2);
  assert.equal(income([], 0), 0);
});

test('plankton scarcity thins the same proposals and reduces other habitats’ direct inflow', async t => {
  const w = await createBasin(options);
  t.after(() => w.dispose());
  w.tick = 18999;
  w.step();
  const flux = planktonFlux(seed, w.fluid, w.state.depthField, w.targetNutrients);
  const low = epochAt(seed, 19000).food;
  let checked = 0;
  for (let x = 0; x < w.width; x += 10) for (let y = 0; y < w.height; y += 10) {
    const chance = flux(x, y);
    if (!(chance > 0)) continue;
    assert.ok(w.state.ambientFood(x, y, () => chance * low * .99));
    assert.ok(!w.state.ambientFood(x, y, () => chance * low * 1.01));
    checked++;
  }
  assert.ok(checked > 0);
  const tide = await createBasin({ ...options, habitat: 'twilight' });
  t.after(() => tide.dispose());
  tide.tick = 18999;
  tide.step();
  close(config.PARTICLES_PER_SECOND, 42 * 1.65 * low);
  close(config.globalLightMultiplier, .24);
  tide.tick = 6999;
  tide.step();
  close(config.PARTICLES_PER_SECOND, 42 * 1.65);
  close(config.globalLightMultiplier, .24 * epochAt(seed, 7000).light);
});

test('a voluntary upgrade keeps the organisms, clock and origin while regular 174 replay is exact', async t => {
  const original = await createBasin({ ...options, rules: 174 });
  t.after(() => original.dispose());
  for (let k = 0; k < 17; k++) original.step();
  const snapshot = await digest(original);
  async function copy(w, startEpochs = false) {
    const next = await loadFrames(checkpointFrames(w), undefined, { gpu: false, startEpochs });
    t.after(() => next.dispose());
    return next;
  }
  const old = await copy(original), fork = await copy(original, true);
  assert.equal(old.rules, 174);
  assert.equal(fork.rules, 175);
  assert.equal(fork.epochOrigin, 17);
  assert.equal(fork.tick, 17);
  assert.equal(effectiveLight(fork), 1);
  assert.deepEqual(fork.population.map(b => [b.id, b.creatureEnergy]), original.population.map(b => [b.id, b.creatureEnergy]));
  assert.equal(await digest(original), snapshot);
  for (let i = 0; i < 10; i++) { old.step(); original.step(); fork.step(); }
  assert.ok(config.solarCompetition > 0 && config.solarCompetition < .001);
  assert.equal(old.fluid.canopy.solar, null);
  assert.equal(await digest(old), await digest(original));
  const saved = await copy(fork);
  assert.equal(saved.epochOrigin, 17);
  close(saved.fluid.config.globalLightMultiplier, effectiveLight(fork));
  for (let i = 0; i < 25; i++) { fork.step(); original.step(); saved.step(); }
  assert.equal(await digest(saved), await digest(fork));
  await assert.rejects(copy(fork, true), /rules 174/);
  saved.epochOrigin = saved.tick + 1;
  await assert.rejects(copy(saved));
});

test('observing an epoch requires no population scan and keeps two previous cycles with the current one', async () => {
  const { noteEpoch, validEpochCensus } = await import('../../sim-server/public/observatory/epochs.mjs');
  const w = { epochCensus: [], population: { length: 100 } };
  for (const tick of [0, 1, 7000, 9000, 12000, 19000, 24000, 31000, 36000, 43000, 43001]) {
    w.tick = tick;
    w.population.length++;
    const phase = epochAt(seed, tick);
    noteEpoch(w, phase);
    noteEpoch(w, phase);
  }
  assert.deepEqual(w.epochCensus, [[12000,105],[19000,106],[24000,107],[31000,108],[36000,109],[43000,110]]);
  assert.ok(validEpochCensus(w.epochCensus, EPOCH_RULES, w.tick));
  for (const invalid of [[[1, 2]], [[0, -1]], [[0, 2], [0, 3]], [[48000, 1]], [[0, '44']], Array(7).fill([0, 1])])
    assert.equal(validEpochCensus(invalid, EPOCH_RULES, w.tick), false);
});
