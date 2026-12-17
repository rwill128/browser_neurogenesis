#!/usr/bin/env node
/**
 * CPU-only, same seeded 100-body workload, excluding rendering. Node 22.12+.
 * Run each tree in its own process, from the repository root:
 *   baseline=$(mktemp -d)
 *   git archive d47bd70 sim-server/public/full-sim/js | tar -x -C "$baseline"
 *   node scripts/bench-world.mjs "$baseline/sim-server/public/full-sim/js"
 *   node scripts/bench-world.mjs
 * Add --explicit-tick to both commands to feed the same fluid schedule to
 * both revisions. Add --no-timing to the current tree to measure the viewer's
 * fast path. The old runtime always collects per-body timings.
 */
import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { 'explicit-tick': { type: 'boolean' }, 'no-timing': { type: 'boolean' } }
});
const root = positionals.length ? pathToFileURL(resolve(positionals[0]) + '/') :
  new URL('../sim-server/public/full-sim/js/', import.meta.url);
const load = path => import(new URL(path, root));
const { default: config } = await load('config.js');
const { FluidField } = await load('classes/FluidField.js');
const { SoftBody } = await load('classes/SoftBody.js');
const { mulberry32 } = await load('engine/random.mjs');
const { syncRuntimeState } = await load('engine/runtimeState.js');
const { createWorldState } = await load('engine/worldState.mjs');
const { createConfigViews } = await load('engine/configViews.mjs');
const { initializeSpatialGrid, initializeEnvironmentMaps, initializePopulation } = await load('engine/initWorld.mjs');
const { stepWorld, rebuildSpatialGrid } = await load('engine/stepWorld.mjs');

const seed = 1321, dt = 0.01, count = 100, warmup = 120, ticks = 600;
const rng = mulberry32(seed);
Object.assign(config, {
  IS_HEADLESS_MODE: true, USE_GPU_FLUID_SIMULATION: false, velocityEmitters: [],
  WORLD_WIDTH: 20000, WORLD_HEIGHT: 16000, GRID_CELL_SIZE: 100, GRID_COLS: 200, GRID_ROWS: 160,
  FLUID_GRID_SIZE_CONTROL: 128, CREATURE_POPULATION_FLOOR: count,
  CREATURE_POPULATION_CEILING: count, GROWTH_ENABLED: false,
  PREDATOR_SELF_DAMAGE_BASE: 0, PREDATOR_SELF_DAMAGE_MAX_BONUS: 0,
  RED_DYE_POISON_STRENGTH: 0, DYE_OVEREXPOSURE_ENERGY_DRAIN: 0
});
const configViews = createConfigViews(config);
const size = config.FLUID_GRID_SIZE_CONTROL;
const fluidField = new FluidField(size, config.FLUID_DIFFUSION, config.FLUID_VISCOSITY, dt,
  config.WORLD_WIDTH / size, config.WORLD_HEIGHT / size);
const state = createWorldState({ fluidField });
initializeSpatialGrid(state, configViews);
initializeEnvironmentMaps(state, { configViews, rng });
fluidField.setViscosityField(state.viscosityField);
initializePopulation(state, { configViews, SoftBodyClass: SoftBody, count, newbornDt: dt, rng });
syncRuntimeState({ fluidField, softBodyPopulation: state.softBodyPopulation, mutationStats: state.mutationStats });
const options = { configViews, rng, SoftBodyClass: SoftBody, allowReproduction: false,
  maintainCreatureFloor: false, captureStepTiming: !values['no-timing'] };

/** Report both startup equivalence and whether the simulation trajectories diverge. */
function fingerprint() {
  const points = state.softBodyPopulation.flatMap(b => b.massPoints.map(p => [p.nodeType, p.pos.x, p.pos.y]));
  if (state.softBodyPopulation.length !== count || points.some(p => !p.every(Number.isFinite))) {
    throw new Error('Invalid or changing population, refusing to report a fixed-workload result');
  }
  return { nodes: points.length, hash: createHash('sha256').update(JSON.stringify(points)).digest('hex').slice(0, 16) };
}

/** Batch only the fast grid microbenchmark. Every tick is timed separately. */
function measure(samples, batch, work) {
  const times = [];
  for (let i = 0; i < samples; i++) {
    const start = performance.now();
    for (let j = 0; j < batch; j++) work();
    times.push((performance.now() - start) / batch);
  }
  times.sort((a, b) => a - b);
  const percentile = p => times[Math.max(0, Math.ceil(samples * p) - 1)];
  const mean = times.reduce((a, b) => a + b, 0) / samples;
  return { samples, batch, mean, p50: percentile(0.5), p95: percentile(0.95),
    p99: percentile(0.99), max: times.at(-1), perSecond: 1000 / mean };
}

const initial = fingerprint();
const rebuild = () => rebuildSpatialGrid(state, configViews);
for (let i = 0; i < 100; i++) rebuild();
const gridMs = measure(40, 100, rebuild);
const tick = () => {
  if (values['explicit-tick']) state.tick = state.simulationStep;
  stepWorld(state, dt, options);
};
for (let i = 0; i < warmup; i++) tick();
const tickMs = measure(ticks, 1, tick);
console.log(JSON.stringify({
  path: fileURLToPath(root), node: process.version, cpu: cpus()[0].model,
  seed, dt, count, warmup, explicitTick: Boolean(values['explicit-tick']),
  captureStepTiming: options.captureStepTiming, initial, final: fingerprint(), gridMs, tickMs
}, (_, value) => typeof value === 'number' ? +value.toFixed(6) : value, 2));
