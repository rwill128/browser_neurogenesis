import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';
import { nativeFlowProvider } from '../../scripts/native-flow.mjs';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { groundAt } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { Particle } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { beached, entrainSeed, moveSeed } from '../../sim-server/public/observatory/seedTravel.mjs';

const settings = {
  EVOLUTION_RULES: 178, REEF_DRAG: true, DRY_LAND: true, FLUID_FORCE_FULL_DOMAIN: true,
  WORLD_WIDTH: 96, WORLD_HEIGHT: 96, FLUID_GRID_SIZE_CONTROL: 16,
  FLUID_REFERENCE_SIZE: 60, FLUID_DIFFUSION: 0, FLUID_VISCOSITY: 0,
  FLUID_FADE_RATE: 0, MAX_FLUID_VELOCITY_COMPONENT: 1.5,
};

for (const backend of ['serial CPU', 'CPU worker', 'native WebGPU']) {
  const native = backend === 'native WebGPU';
  test(backend + ' combines shore and reef drag, and pressure never starts a dry current', {
    skip: native && process.env.BASIN_TEST_NATIVE_GPU !== '1' && 'Set BASIN_TEST_NATIVE_GPU=1.',
  }, async t => {
    const f = await createFlow({ ...config, ...settings }, { gpu: native && await nativeFlowProvider() });
    t.after(() => f.dispose());
    const n = f.size;
    f.Vx.fill(.5);
    f.densityG.fill(128);
    f.restoreInputs(new Float32Array());
    f.reefDrag = new Float32Array(n*n).fill(.5, n, 3*n);
    f.solver?.setReefDrag(f.reefDrag);
    f.setLand(new Float32Array(n*n).fill(1,0,n).fill(.5,n,2*n));
    f.setViscosityField(new Float32Array(n*n).fill(1));
    if (backend === 'CPU worker') await enableParallelWater({ fluid: f });
    for (let tick=1; tick<=3; tick++) {
      if (tick > 1) {
        f.addVelocity(3, 0, 1, 1);
        f.addVelocity(4, n-1, -1, 1); // force a pressure gradient across the seam
      }
      f.overlap?.launch(f.dt);
      if (backend === 'CPU worker') assert.ok(f.overlap.pending);
      f.step(tick);
      await f.settled();
      if (tick === 1) {
        assert.ok(f.Vx.every((v, i) => v === ([0, .125, .25][Math.floor(i/n)] ?? .5)));
        assert.ok(f.densityG.every(v => v === 128));
      }
      assert.ok(f.Vx.subarray(0,n).every(v => v === 0));
      assert.ok(f.Vy.subarray(0,n).every(v => v === 0));
    }
  });
}

test('a fast grain strands at the periodic shore while a seed coasts onto the bank', async t => {
  const f = await createFlow({ ...config, ...settings }, { gpu: false });
  t.after(() => f.dispose());
  const patch = { ...settings, IS_WORLD_WRAPPING: true, PARTICLE_FLUID_INFLUENCE: .26 };
  const prior = Object.fromEntries(Object.keys(patch).map(k => [k, config[k]]));
  Object.assign(config, patch);
  t.after(() => Object.assign(config, prior));
  f.setLand(Float32Array.from(f.Vx, (_, i) => i % f.size < 5 ? 1 : 0));
  f.Vx.fill(1);
  const grain = new Particle(92, 24, f);
  grain.vel.x = 8;
  const scrap = new Particle(9, 24, f);
  scrap.detritusEnergy = 60;
  const seed = { x: 95, y: 24, vx: .5, vy: 0, response: .3 };
  for (let i=0; i<60; i++) {
    grain.update(f.dt);
    assert.ok(grain.pos.x > 95 && grain.pos.x < 96);
    scrap.update(f.dt);
    entrainSeed(seed, f, f.dt);
    moveSeed(seed, 96, 96, f.dt, true);
    seed.x %= 96;
  }
  assert.ok(beached(seed, f) && seed.x > 0 && seed.x < 15);
  assert.equal(groundAt(f, scrap.pos.x, scrap.pos.y), 1);
  assert.deepEqual([scrap.pos.x, scrap.pos.y, scrap.walkAge, scrap.detritusEnergy], [9,24,60,60]);
});

for (const rules of [204,205,206,207,208,209,210,211,212,213,214,215,216,217,218,219,220,221,222,223])
for (const controller of rules >= 221 ? ['genetic','adaptive'] : ['adaptive'])
for (const spawnEyes of rules>=220 ? [false,true] : [true])
test(`Tidelands Chrome water, drift and cell samples agree on both sides of the shore after resume (rules ${rules}) · ${controller}${spawnEyes ? '' : ' without eyes'}`, {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  // Use enough cells for both terrain workers to take a real batch.
  const host = await startChrome({ seed: 1321, scale: 4, rules, spawnEyes, bodyScale:rules === 209 ? .5 : 1, habitat: 'tidelands', controller }, {
    async intervene(world) {
      const { checkpointFrames, loadStream, saveStream } = await import('./observatory/checkpoints.mjs');
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      const { groundAt } = await import('./full-sim/js/engine/land.mjs');
      const f = world.fluid;
      if (!f.land.some(x => x === 1) || !f.land.some(x => x === 0)) throw Error('Missing coast');
      const inland = world.state.particles.some(p => groundAt(f,p.pos.x,p.pos.y) >= .5);
      if (inland !== (world.rules >= 205)) throw Error('Unexpected inland supply');
      const i = f.land.indexOf(1);
      const x = (i % f.size + .5) * f.scaleX, y = (Math.floor(i / f.size) + .5) * f.scaleY;
      world.brush('feed', x, y, 0, 0);
      const copy = await loadStream(saveStream(world));
      try {
        if (!await enableParallelFlow(copy) || !await enableParallelDrift(copy, 2))
          throw Error('Missing helpers');
        if (copy.controller !== world.controller) throw Error('Controller changed on resume');
        if (copy.spawnEyes !== world.spawnEyes) throw Error('Eye setting changed on resume');
        // Inspect the actual nonzero requests. Archive equality alone
        // would also hold if neither controller sampled the new fields.
        const courses = [0,0,0];
        if (copy.rules >= 217) copy.state.spatialGrid.observeHabitat = {
          course(body,{sun,land,water}) {
            if (sun?.x || sun?.y) courses[0]++;
            if (land?.x || land?.y) courses[1]++;
            if (water?.x || water?.y) courses[2]++;
          },
        };
        let reprioritized = 0;
        if (copy.rules >= 218) copy.state.spatialGrid.watchAppetite = (body, cue) => {
          if (cue && Math.abs(cue.preyShare - cue.baseline) > 1e-6) reprioritized++;
        };
        for (let j=0; j<16; j++) for (const w of [world, copy]) {
          if (j===1) w.brush('stir', x, y, 3, 2);
          w.step();
          await w.fluid.settled();
          const {Vx,Vy,land} = w.fluid;
          if (land.some((v,i) => v === 1 && (Vx[i] || Vy[i]))) throw Error('Dry current');
        }
        const bytes = async w => new Uint8Array(await new Response(checkpointFrames(w)).arrayBuffer());
        const a = await bytes(world), b = await bytes(copy);
        if (a.length !== b.length || !a.every((v,j) => v === b[j])) throw Error('Archive mismatch');
        const drift = copy.state.drift;
        if (!copy.spawnEyes && (drift.sight.stats.predicted || !drift.sight.stats.batches))
          throw Error('Expected food indexing without eye searches');
        return { particles: drift.stats.predicted, cells: drift.cells.stats.predicted, courses, reprioritized };
      } finally { copy.dispose(); }
    },
  });
  t.after(() => host.dispose());
  const { particles, cells, courses, reprioritized } = await host.intervene();
  assert.ok(particles > 0 && cells > 0);
  if (rules >= 217) assert.ok(courses.every(count => count > 0));
  if (rules >= 218) assert.ok(reprioritized > 0);
});
