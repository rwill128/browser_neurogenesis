import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, dimensions, headlessScales, worldScales, branchName } from '../../sim-server/public/observatory/world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';

test('all playable sizes keep constant cell spacing, stocking density and unique branch labels', () => {
  assert.deepEqual(worldScales, [4, 8, 12, 16]);
  assert.deepEqual(headlessScales, [4, 8, 12, 16, 24, 32, 40]);
  for (const n of headlessScales) {
    const d = dimensions(n);
    assert.ok(d.width >= 2400 && d.height >= 1760);
    assert.equal(d.width / d.fieldSize, 600 / 96);
    assert.equal(d.height / d.fieldSize, 440 / 96);
    assert.equal(d.founders / d.area, 44);
    assert.equal(d.particles / d.area, 465);
    const names = Array.from({ length: d.founders }, (_, id) => branchName(id));
    assert.equal(new Set(names).size, d.founders);
    assert.ok(names.every((name) => !name.includes('undefined')));
  }
  for (const n of [0, -1, 0.5, 33, 39, 41, Infinity, NaN]) assert.throws(() => dimensions(n), RangeError);
});

test('distant bodies and fields step at full resolution in a connected large world', async (t) => {
  const w = await createBasin({ seed: 179, scale: 8, gpu: false });
  t.after(() => w.dispose());
  assert.equal(w.population.length, 2816);
  assert.equal(w.fluid.size, 768);
  const corners = [
    [0, 0],
    [w.width, 0],
    [0, w.height],
    [w.width, w.height],
  ].map(([x, y]) =>
    w.population.find((b) => Math.hypot(b.massPoints[0].pos.x - x, b.massPoints[0].pos.y - y) < 220),
  );
  for (const b of corners) {
    assert.ok(b instanceof SoftBody && b.massPoints.length && b.springs.length);
    const { x, y } = b.getAveragePosition();
    w.brush('stir', x, y, 2, 1);
  }
  w.step();
  for (const b of corners) assert.equal(b.absoluteAgeTicks, 1);
  assert.equal(w.living.size, w.founders + w.births - w.deaths);
});

test('the 4× browser basin supports distinct populated regions and full organism control', async t => {
  const w = await createBasin({ seed: 1321, scale: 4, gpu: false });
  t.after(() => w.dispose());
  assert.equal(w.population.length, 704);
  assert.equal(config.CREATURE_POPULATION_FLOOR, 58 * 16);
  assert.equal(config.CREATURE_POPULATION_CEILING, 2 ** 32 - 1);
  assert.equal(w.admissions, undefined);
  assert.equal(w.fluid.size, 384);
  assert.equal(w.state.particles.length, 7440);
  assert.equal(w.regions.areas.length, 4);
  assert.ok(w.regions.areas.every(a => a.population > 0));
  assert.ok(w.population.every(b => b instanceof SoftBody && b.brain.brainNode && b.springs.length));
  w.step();
  assert.ok(w.population.every(b => b.absoluteAgeTicks === 1));
});

test('historical density remains part of the saved rules', () => {
  for (const scale of headlessScales) {
    const area = scale ** 2;
    const current = dimensions(scale);
    for (const rules of [1, 2, 3, 4, 5]) {
      const historical = dimensions(scale, rules);
      assert.equal(historical.founders, 58 * area);
      assert.deepEqual({ ...historical, founders: 44 * area }, current);
    }
  }
});
