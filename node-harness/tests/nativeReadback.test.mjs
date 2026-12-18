import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';
import { nativeFlowProvider } from '../../scripts/native-flow.mjs';

const enabled = process.env.BASIN_TEST_NATIVE_GPU === '1' || process.env.BASIN_TEST_GIANT_FLOW === '1';
const hardware = { skip: !enabled && 'Set BASIN_TEST_NATIVE_GPU=1 with Dawn and hardware WebGPU.' };

// A standalone field just over the native readback threshold, with no population.
const size = 1856;
async function fieldFor(t, n = size, strict = true) {
  const gpu = await nativeFlowProvider();
  const field = await createFlow(
    {
      ...config,
      FLUID_GRID_SIZE_CONTROL: n,
      FLUID_REFERENCE_SIZE: 96,
      WORLD_WIDTH: (600 * n) / 96,
      WORLD_HEIGHT: (440 * n) / 96,
    },
    { gpu: { ...gpu, strict } },
  );
  t.after(() => field.dispose());
  assert.equal(field.backend, 'WebGPU');
  return field;
}

function snapshot(solver) {
  const hash = createHash('sha256');
  for (const plane of solver.planes) hash.update(plane);
  return hash.digest('hex');
}

function advance(field, tick) {
  for (let i = 0; i < 2048; i++) {
    const k = (i * 104729 + tick * 53) % field.Vx.length;
    const x = k % field.size,
      y = Math.floor(k / field.size);
    field.addVelocity(x, y, ((i % 9) - 4) * 0.01, 0.015);
    field.addDensity(x, y, 159, 241, 82, 32);
  }
  field.step(tick);
}

test(
  'only large strict snapshots split, and all five planes match a single readback byte for byte',
  hardware,
  async (t) => {
    const small = await fieldFor(t, 96);
    assert.ok(!Array.isArray(small.solver.free[0]));
    small.dispose();

    async function run(strict) {
      const field = await fieldFor(t, size, strict);
      const solver = field.solver;
      assert.equal(solver.free.length, 1);
      const first = solver.free[0];
      assert.equal(Array.isArray(first), strict);
      let open = 0,
        peak = 0;
      for (const buffer of solver.free.flat()) {
        const get = buffer.getMappedRange.bind(buffer),
          unmap = buffer.unmap.bind(buffer);
        buffer.getMappedRange = () => {
          const data = get();
          open += data.byteLength;
          peak = Math.max(peak, open);
          return data;
        };
        buffer.unmap = () => {
          unmap();
          open -= buffer.size;
        };
      }
      const hashes = [];
      for (let i = 0; i < 3; i++) {
        advance(field, i);
        await field.settled();
        assert.equal(solver.free.length, 1);
        assert.equal(solver.free[0], first);
        assert.equal(solver.published, i + 1);
        assert.equal(open, 0);
        for (const plane of solver.planes) assert.ok(plane.some(Boolean));
        hashes.push(snapshot(solver));
      }
      assert.equal(peak, field.Vx.byteLength * (strict ? 1 : 5));
      field.dispose();
      return hashes;
    }
    assert.deepEqual(await run(true), await run(false));
  },
);

for (const operation of ['mapAsync', 'getMappedRange', 'unmap']) {
  test(
    'a failed ' + operation + ' keeps the previous five planes and stops the native run',
    hardware,
    async (t) => {
      const field = await fieldFor(t);
      const solver = field.solver;
      advance(field, 0);
      await field.settled();
      const before = snapshot(solver);
      const buffers = solver.free.at(-1);
      // Failure in the fourth plane can follow three successful transfers.
      buffers[3][operation] = () => {
        const error = new Error('injected readback failure');
        if (operation === 'mapAsync') return Promise.reject(error);
        throw error;
      };
      advance(field, 1);
      await assert.rejects(field.settled(), /injected readback failure/);
      assert.equal(solver.published, 1);
      assert.equal(snapshot(solver), before);
      assert.throws(() => field.step(2), /injected readback failure/);
      for (const buffer of buffers) assert.equal(buffer.mapState, 'unmapped');
    },
  );
}

test('a delayed readback never overwrites a newer completed snapshot or a reset', hardware, async (t) => {
  const field = await fieldFor(t);
  const solver = field.solver;
  for (const reset of [false, true]) {
    const buffers = solver.free.at(-1);
    const slow = buffers[3];
    const map = slow.mapAsync.bind(slow);
    const gate = Promise.withResolvers();
    slow.mapAsync = async (mode) => {
      await map(mode);
      await gate.promise;
    };
    let latest;
    try {
      advance(field, solver.serial);
      if (reset) {
        field.clear();
        for (const plane of solver.planes) assert.ok(!plane.some(Boolean));
      } else {
        advance(field, solver.serial);
        await [...solver.pending][1];
        for (const plane of solver.planes) assert.ok(plane.some(Boolean));
      }
      assert.equal(solver.published, solver.serial);
      latest = snapshot(solver);
    } finally {
      gate.resolve();
      slow.mapAsync = map;
      await field.settled();
    }
    assert.equal(snapshot(solver), latest);
    assert.equal(solver.free.length, 2);
    for (const buffer of buffers) assert.equal(buffer.mapState, 'unmapped');
  }
});
