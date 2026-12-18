import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import {
  validRelief,
  reliefPanel,
  reliefLocation,
} from '../../sim-server/public/observatory/seabedPanel.mjs';
import { terrainEpoch, TERRAIN_INTERVAL } from '../../sim-server/public/observatory/terrainEpoch.mjs';

const options = { scale: 4, seed: 1321, habitat: 'archipelago', gpu: false, rules: 80 };
const bytes = (x) => createHash('sha256').update(x).digest('hex');
async function digest(w) {
  const h = createHash('sha256');
  for await (const data of checkpointFrames(w)) h.update(data);
  return h.digest('hex');
}
const fields = (w) => [w.state.depthField, w.terrain.light, w.terrain.nutrients].map(bytes);
const live = (w) =>
  [w.state.lightField, w.state.nutrientField, w.state.viscosityField, w.regions.labels].map(bytes);

test('slow ridge shifts can open and close a passage while another stays deep', async (t) => {
  const w = await createBasin(options);
  t.after(() => w.dispose());
  const original = fields(w),
    conditions = live(w),
    staticCells = w.state.depthField.slice();
  assert.equal(w.terrain.ridges, 4);
  assert.ok(w.terrain.tiles * 16 < 0.1 * w.fluid.size ** 2);
  const visit = (tick) => {
    w.tick = tick;
    w.terrain.refresh(w);
    return fields(w);
  };
  assert.deepEqual(visit(0), original);
  assert.deepEqual(visit(TERRAIN_INTERVAL - 1), original);
  assert.notDeepEqual(visit(TERRAIN_INTERVAL), original);
  // The reference banks are fixed starting sites. A four-neighbor flood
  // checks potential continuity in the supply fields, without testing animals.
  const n = w.fluid.size;
  const mask = new Uint8Array(n * n),
    queue = new Uint32Array(n * n);
  const components = () => {
    const { light: L, nutrients: N } = w.terrain;
    mask.fill(0);
    let count = 0;
    function eligible(i) {
      return !mask[i] && N[i] >= 0.58 && L[i] * N[i] >= 0.067;
    }
    for (let i = 0; i < n * n; i++) {
      if (!eligible(i)) continue;
      let end = 0;
      const add = (j) => {
        if (eligible(j)) {
          queue[end++] = j;
          mask[j] = 1;
        }
      };
      add(i);
      for (let k = 0; k < end; k++) {
        const j = queue[k];
        if (j % n > 0) add(j - 1);
        if (j % n < n - 1) add(j + 1);
        if (j >= n) add(j - n);
        if (j < n * n - n) add(j + n);
      }
      if (end * w.fluid.scaleX * w.fluid.scaleY >= 40000) count++;
    }
    return count;
  };
  assert.equal(components(), 4);
  const shifted = visit(60000);
  assert.equal(components(), 3);
  assert.deepEqual(live(w), conditions);
  assert.ok(w.terrain.relief.every(Boolean));
  let raised = 0,
    sunk = 0,
    steady = 0;
  for (let i = 0; i < n * n; i++) {
    const old = staticCells[i],
      now = w.state.depthField[i];
    assert.ok(now >= 0 && now <= 1);
    const a = w.terrain.light[i] - w.checkpoint.baseLight[i],
      b = w.terrain.nutrients[i] - w.checkpoint.baseNutrients[i];
    assert.ok((old - now) * a >= 0 && (old - now) * b >= 0);
    if (now < old) raised++;
    else if (now > old) sunk++;
    else steady++;
  }
  assert.ok(raised > 1000 && sunk > 1000 && steady > 0.9 * n * n);
  const view = unpackView(packView(w).packet);
  assert.match(reliefPanel(view), /Shallower by.*Deeper by/s);
  for (const side of [0, 1]) {
    const p = reliefLocation(view, side);
    const cell = Math.floor(p.y / w.fluid.scaleY) * n + Math.floor(p.x / w.fluid.scaleX);
    assert.equal(cell, view.relief[side][0]);
    assert.equal(staticCells[cell], view.relief[side][1]);
    assert.equal(w.state.depthField[cell], view.relief[side][2]);
  }
  visit(96000);
  assert.equal(components(), 4);
  assert.deepEqual(visit(60000), shifted);
  assert.deepEqual(visit(0), original);
  assert.deepEqual(live(w), conditions);
});

test('initial biology, field textures, geography and currents retain their seeded geometry', async (t) => {
  const a = await createBasin({ ...options, rules: 79 });
  t.after(() => a.dispose());
  const b = await createBasin(options);
  t.after(() => b.dispose());
  assert.ok(!a.terrain);
  assert.deepEqual(live(a), live(b));
  assert.equal(bytes(a.state.depthField), bytes(b.state.depthField));
  assert.deepEqual(a.regions.snapshot(), b.regions.snapshot());
  assert.deepEqual(a.regions.currents, b.regions.currents);
  assert.deepEqual(
    a.population.map((o) => [o.getAveragePosition(), o.growthGenome]),
    b.population.map((o) => [o.getAveragePosition(), o.growthGenome]),
  );
  assert.equal(reliefPanel(unpackView(packView(a).packet)), '');
  assert.equal(terrainEpoch({ ...options, tick: 333333, habitat: 'basin' }), 0);
  assert.equal(terrainEpoch({ ...options, tick: 333333, rules: 79 }), 0);
  assert.equal(
    validRelief(
      [
        [0, 1, 0],
        [0, 0, 1],
      ],
      2,
    ),
    false,
  );
  for (const v of [
    [[-1, 1, 0], null],
    [[2, 1, 'x'], null],
    [[0, 0.2, 0.5], null],
    [null, [0, 0.1, 0.5, 1]],
    [[4, 0.5, 0.1], null],
  ])
    assert.equal(validRelief(v, 2), false);
});

test('real step and resume retain shade, live depletion and a changing floor across the next terrain update', async (t) => {
  const w = await createBasin(options);
  t.after(() => w.dispose());
  const initial = fields(w);
  while (w.tick < TERRAIN_INTERVAL) w.step();
  assert.notDeepEqual(fields(w), initial);
  const location = w.terrain.relief[0][0];
  w.state.lightField[location] = 0;
  w.state.nutrientField[location] = 0.15;
  const saved = await digest(w);
  const r = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.equal(r.tick, w.tick);
  assert.deepEqual(fields(r), fields(w));
  assert.deepEqual(live(r), live(w));
  assert.deepEqual(r.terrain.relief, w.terrain.relief);
  assert.equal(await digest(r), saved);
  const before = fields(r);
  while (w.tick < 2 * TERRAIN_INTERVAL + 1) w.step();
  while (r.tick < w.tick) r.step();
  assert.notDeepEqual(before, fields(r));
  assert.deepEqual(fields(r), fields(w));
  assert.equal(await digest(w), await digest(r));
});
