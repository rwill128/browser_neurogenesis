import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, dimensions, headlessScales, worldScales, branchName } from '../../sim-server/public/observatory/world.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';

test('all playable sizes keep constant cell spacing, stocking density and unique branch labels', () => {
  assert.deepEqual(worldScales, [8, 12, 16]);
  assert.deepEqual(headlessScales, [8, 12, 16, 24, 32]);
  for (const n of headlessScales) {
    const d = dimensions(n);
    assert.ok(d.width >= 4800 && d.height >= 3520);
    assert.equal(d.width / d.fieldSize, 600 / 96);
    assert.equal(d.height / d.fieldSize, 440 / 96);
    assert.equal(d.founders / d.area, 58);
    assert.equal(d.particles / d.area, 465);
    const names = Array.from({ length: d.founders }, (_, id) => branchName(id));
    assert.equal(new Set(names).size, d.founders);
    assert.ok(names.every((name) => !name.includes('undefined')));
  }
  for (const n of [0, -1, 0.5, 33, Infinity, NaN]) assert.throws(() => dimensions(n), RangeError);
});

test('distant bodies and fields step at full resolution in a connected large world', async (t) => {
  const w = await createBasin({ seed: 179, scale: 8, gpu: false });
  t.after(() => w.dispose());
  assert.equal(w.population.length, 3712);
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
