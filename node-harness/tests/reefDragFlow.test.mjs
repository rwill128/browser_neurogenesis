import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';
import { nativeFlowProvider } from '../../scripts/native-flow.mjs';
import { startChrome } from '../../scripts/webgpu-world.mjs';

const settings = {
  EVOLUTION_RULES: 177, REEF_DRAG: true, FLUID_FORCE_FULL_DOMAIN: true,
  WORLD_WIDTH: 600, WORLD_HEIGHT: 440, FLUID_GRID_SIZE_CONTROL: 16,
  FLUID_REFERENCE_SIZE: 60, FLUID_DIFFUSION: 0, FLUID_VISCOSITY: 0,
  FLUID_FADE_RATE: 0, MAX_FLUID_VELOCITY_COMPONENT: 1.5,
};

// Current parallel to bands of constant drag stays divergence-free, so the
// pressure solve and advection leave an exactly measurable loss of momentum.
for (const backend of ['serial CPU', 'CPU worker', 'native WebGPU']) {
  const native = backend === 'native WebGPU';
  test(backend + ' applies reef drag once per tick and leaves dye untouched', {
    skip: native && process.env.BASIN_TEST_NATIVE_GPU !== '1' && 'Set BASIN_TEST_NATIVE_GPU=1.',
  }, async t => {
    const gpu = native && await nativeFlowProvider();
    for (const axis of ['Vx', 'Vy']) {
      const f = await createFlow({ ...config, ...settings }, { gpu });
      t.after(() => f.dispose());
      const band = i => axis === 'Vx' ? Math.floor(i / f.size) : i % f.size;
      f[axis].fill(0.5);
      f.densityR.fill(128);
      f.restoreInputs(new Float32Array());
      f.step(1);
      await f.settled();
      assert.ok(f[axis].every(v => v === 0.5), 'the initial empty map has no effect');
      f.reefDrag = Float32Array.from(f.Vx, (_, i) => [0.5, 1][band(i)] ?? 0);
      f.solver?.setReefDrag(f.reefDrag);
      f.setViscosityField(new Float32Array(f.Vx.length).fill(1));
      if (backend === 'CPU worker') await enableParallelWater({ fluid: f });
      for (let t = 2; t <= 3; t++) {
        f.overlap?.launch(f.dt);
        if (backend === 'CPU worker') assert.equal(f.overlap.pending, true);
        f.step(t);
        await f.settled();
        assert.ok(f[axis].every((v, i) => v === ([0.5 ** t, 0][band(i)] ?? 0.5)));
        assert.ok(f.densityR.every(v => v === 128));
      }
    }
  });
}

test('browser GPU retains the drag map across worker handoff and CPU fallback', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const host = await startChrome({ seed: 17, scale: 1, habitat: 'archipelago' }, {
    async intervene(world, settings) {
      const { createFlow } = await import('./observatory/flow.mjs');
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const results = [];
      for (const worker of [true, false]) {
        const f = await createFlow({ ...world.fluid.config, ...settings }, { gpu: true });
        try {
          f.Vx.fill(0.5);
          f.restoreInputs(new Float32Array());
          f.reefDrag = new Float32Array(f.Vx.length).fill(0.5, 0, f.size);
          f.solver.setReefDrag(f.reefDrag);
          f.step(1);
          await f.settled();
          results.push(f.backend, f.Vx[0]);
          if (worker) {
            if (!await enableParallelFlow({ fluid: f, tick: 1 })) throw Error('Worker did not start');
          } else f.solver.fallback('simulated device loss');
          f.step(2);
          await f.settled();
          results.push(f.backend, f.Vx[0], f.Vx[f.size]);
        } finally {
          f.dispose();
        }
      }
      return results;
    },
  });
  t.after(() => host.dispose());
  assert.deepEqual(await host.intervene(settings), [
    'WebGPU', 0.25, 'WebGPU', 0.125, 0.5, 'WebGPU', 0.25, 'CPU', 0.125, 0.5,
  ]);
});
