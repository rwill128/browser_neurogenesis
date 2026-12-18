import test from 'node:test';
import assert from 'node:assert/strict';
import {
  wetSeed,
  seaExposure,
  EXPOSURE_LIMIT as limit,
} from '../../sim-server/public/observatory/seaExposure.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
const near = (x, y) => assert.ok(Math.abs(x - y) <= 3e-9, [x, y]);
const f = {
  scaleX: 6.25,
  scaleY: 440 / 96,
  size: 12,
  IX(i, j) {
    return (((i % 12) + 12) % 12) + 12 * (((j % 12) + 12) % 12);
  },
};
const full = new Float32Array(144).fill(1);
test('no new cost at rest, or through sheltered water at any speed', () => {
  const m = { x: 3, y: 4, vx: 2, age: 5, life: null, energy: 17, exposure: 20 },
    before = { ...m };
  assert.equal(wetSeed(m, 3, 4, f, full, 1 / 60), false);
  assert.deepEqual(m, before);
  assert.equal(wetSeed(m, 600, -500, f, new Float32Array(144).fill(0.52), 1 / 60), false);
  assert.deepEqual(m, before);
  near(seaExposure(0.75), 0.5);
});
test('straight, reverse, diagonal, extreme and slow trajectories stop at first dose exhaustion', () => {
  for (const speed of [1, 20, 50, 100, 300, 1200, 1e7]) {
    for (const angle of [0, Math.PI, -Math.PI / 2, 0.48, 2.44]) {
      const x = 2,
        y = 4;
      const dx = 9000 * Math.cos(angle),
        dy = 9000 * Math.sin(angle);
      const m = { x: x + dx, y: y + dy, exposure: 11, vx: 7, age: 4, life: null };
      assert.ok(wetSeed(m, x, y, f, full, 9000 / speed));
      const pressure = (speed / 100) ** 2;
      near(Math.hypot(m.x - x, m.y - y), (limit - 11) / (1 + pressure / (1 + pressure)));
      assert.deepEqual([m.exposure, m.vx, m.age, m.life], [limit, 7, 4, null]);
    }
  }
});
test('fast unwrapped crossing of a single offshore cell, both directions, seam and exact corners', () => {
  const z = new Float32Array(144);
  z[0] = 1;
  for (const [x0, y0, x1, y1] of [
    [-6.25, 0, 12.5, 0],
    [12.5, 0, -6.25, 0],
    [87.5, 0, 68.75, 0],
    [-6.25, -f.scaleY, 12.5, f.scaleY * 2],
  ]) {
    const m = { x: x1, y: y1, exposure: 0 };
    const length = Math.hypot(x1 - x0, y1 - y0);
    assert.equal(wetSeed(m, x0, y0, f, z, length / 100), false);
    near(m.exposure, (length * 1.5) / 3);
    near(m.x, x1);
    near(m.y, y1);
  }
  const m = { x: 100, y: 0, exposure: limit - 1 };
  assert.ok(wetSeed(m, 74, 0, f, z, 0.26));
  near(m.x, 75 + 1 / 1.5);
});
test('a resumed journey and split moves charge the same depth integral', () => {
  const z = Float32Array.from(full, (_, i) => 0.5 + ((i * 113) % 89) / 200);
  const consume = (x, y, dx, dy, n) => {
    let m = { x, y, exposure: limit - 50 };
    for (let i = 1; i <= n; i++) {
      m = JSON.parse(JSON.stringify(m));
      const sx = m.x,
        sy = m.y;
      m.x = x + (dx * i) / n;
      m.y = y + (dy * i) / n;
      if (wetSeed(m, sx, sy, f, z, 2 / n)) break;
    }
    return m;
  };
  for (let i = 1; i <= 150; i++) {
    const args = [(i % 5) * 6.25, (i % 7) * f.scaleY, 150 * Math.sin(i), 135 * Math.cos(i)];
    const a = consume(...args, 1),
      b = consume(...args, 60);
    for (const k of ['x', 'y', 'exposure']) near(a[k], b[k]);
  }
});

test('only new Archipelago seeds waterlog early, with one wrapped landing and intact reserves', () => {
  const dt = 1 / 60;
  for (const [rules, archipelago] of [
    [93, true],
    [94, false],
    [94, true],
  ]) {
    const config = {
      EVOLUTION_RULES: rules,
      WORLD_WIDTH: 75,
      WORLD_HEIGHT: 55,
      GRID_CELL_SIZE: 5,
      GRID_COLS: 15,
      GRID_ROWS: 11,
      ENERGY_PER_PARTICLE: 62,
      CREATURE_POPULATION_CEILING: 100,
      canCreaturesReproduceGlobally: false,
    };
    const fluid = {
      ...f,
      Vx: new Float32Array(144),
      Vy: new Float32Array(144),
      referenceSize: 96,
      periodic: true,
    };
    const state = { fluidField: fluid, depthField: full, softBodyPopulation: [], simulationStep: 100 };
    const events = [],
      regions = { seabed: archipelago ? {} : null, trackMote() {} };
    const d = createDispersal({
      archipelago,
      state,
      config,
      regions,
      rng: () => assert.fail('unexpected draw'),
      onLanding: (row) => events.push(row.slice()),
    });
    const seed = {
      kind: 'seed',
      x: 74.8,
      y: 23,
      vx: 2,
      vy: 0,
      age: 0.5,
      readyAt: 1.8,
      life: null,
      response: 1,
      settleAt: 130,
      landed: false,
      journey: [1, 14, 20, 70, 72, 23, 73, 23],
      exposure: limit - 1,
      coat: 0.2,
      leaving: null,
      embryo: { creatureEnergy: 92 },
    };
    d.motes.push(seed);
    d.step(dt, 0);
    const exposed = archipelago && rules >= 94;
    assert.equal(seed.landed, exposed);
    assert.equal(events.length, Number(exposed));
    if (exposed) {
      assert.ok(seed.x > 0 && seed.x < 0.8);
      const where = seed.x;
      assert.equal(seed.exposure, limit);
      assert.equal(events[0][9], where);
      assert.equal(d.stats.waterlogged, 1);
      assert.equal(seed.vx, 0);
      seed.age = 1e8;
      state.simulationStep++;
      d.step(dt, 0);
      assert.equal(d.stats.waterlogged, 1);
      assert.equal(events.length, 1);
      assert.equal(seed.x, where);
    } else {
      assert.equal(d.stats.waterlogged, undefined);
      assert.ok(seed.x > 2);
    }
    assert.equal(seed.embryo.creatureEnergy, 92);
    assert.equal(d.motes[0], seed);
  }
});
