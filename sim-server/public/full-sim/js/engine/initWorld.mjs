import { createEnvironmentFields, createLightField, createNutrientField, createViscosityField } from './environmentFields.js';
import { withRandomSource } from './randomScope.mjs';
import { resolveConfigViews } from './configViews.mjs';
import { stabilizeNewbornBody } from './newbornStability.mjs';
import { PLANKTON_RULES, loadPlankton } from '../classes/plankton.mjs';

function defaultRangeRandom(rng, min, max) {
  return min + rng() * (max - min);
}

function attachWorldRefsToBody(body, worldState) {
  body.setNutrientField(worldState.nutrientField);
  body.setLightField(worldState.lightField);
  body.setParticles(worldState.particles);
  body.setSpatialGrid(worldState.spatialGrid);
}

export function initializeSpatialGrid(worldState, configOrViews) {
  const { runtime: config } = resolveConfigViews(configOrViews);
  const total = Math.max(1, config.GRID_COLS * config.GRID_ROWS);
  worldState.spatialGrid = new Array(total);
  for (let i = 0; i < total; i++) {
    worldState.spatialGrid[i] = [];
  }
  return worldState.spatialGrid;
}

export function initializePopulation(worldState, {
  config,
  configViews = null,
  SoftBodyClass,
  count = (configViews?.runtime || config).CREATURE_POPULATION_FLOOR,
  spawnMargin = 50,
  newbornDt = 1 / 30,
  newbornFitPadding = 0.5,
  rng = Math.random
} = {}) {
  const { runtime: runtimeConfig } = resolveConfigViews(configViews || config);
  if (!SoftBodyClass) throw new Error('initializePopulation requires SoftBodyClass');

  worldState.softBodyPopulation = [];
  worldState.nextSoftBodyId = 0;

  for (let i = 0; i < count; i++) {
    const x = defaultRangeRandom(rng, spawnMargin, runtimeConfig.WORLD_WIDTH - spawnMargin);
    const y = defaultRangeRandom(rng, spawnMargin, runtimeConfig.WORLD_HEIGHT - spawnMargin);
    const body = withRandomSource(rng, () => new SoftBodyClass(worldState.nextSoftBodyId++, x, y, null));
    body.birthOrigin = 'initial_population';
    body.parentBodyId = null;
    body.generation = 0;
    body.lineageRootId = body.id;
    body.absoluteAgeTicks = 0;
    body.reproductionEventsCompleted = 0;
    body.ticksSinceLastReproduction = null;
    attachWorldRefsToBody(body, worldState);

    // Newborn spawn safety: fit inside world and clamp spring aggressiveness for tiny worlds.
    stabilizeNewbornBody(body, {
      config: runtimeConfig,
      dt: newbornDt,
      fitPadding: newbornFitPadding
    });
    body.__newbornStabilityApplied = true;

    worldState.softBodyPopulation.push(body);
  }

  return worldState.softBodyPopulation;
}

// Each attempt spends one unit of ambient supply, including proposals that
// fall in unproductive water. Local recycling has its own source coordinates.
export function spawnParticle(state, config, ParticleClass, rng) {
  if (state.ambientDraw) rng = state.ambientDraw();
  const x = rng() * config.WORLD_WIDTH;
  const y = rng() * config.WORLD_HEIGHT;
  if (state.ambientFood && !state.ambientFood(x, y, rng)) return;
  const particle = withRandomSource(rng, () => new ParticleClass(x, y, state.fluidField));
  if (config.EVOLUTION_RULES >= PLANKTON_RULES) loadPlankton(particle, state, config.EVOLUTION_RULES);
  state.particles.push(particle);
}

export function initializeParticles(worldState, {
  config,
  configViews = null,
  ParticleClass = null,
  count = 0,
  rng = Math.random
} = {}) {
  const { runtime: runtimeConfig } = resolveConfigViews(configViews || config);
  worldState.particles = [];

  if (ParticleClass && worldState.fluidField && count > 0) {
    for (let i = 0; i < count; i++) {
      spawnParticle(worldState, runtimeConfig, ParticleClass, rng);
    }
  }

  return worldState.particles;
}

export function initializeEnvironmentMaps(worldState, {
  config,
  configViews = null,
  size = null,
  rng = Math.random
} = {}) {
  const { runtime: runtimeConfig } = resolveConfigViews(configViews || config);
  const resolvedSize = size ?? Math.round(runtimeConfig.FLUID_GRID_SIZE_CONTROL);
  const env = createEnvironmentFields({ size: resolvedSize, random: rng, rules: runtimeConfig.EVOLUTION_RULES });
  worldState.nutrientField = env.nutrientField;
  worldState.lightField = env.lightField;
  worldState.viscosityField = env.viscosityField;
  return env;
}

export function initializeNutrientMap(worldState, {
  config,
  configViews = null,
  size = null,
  rng = Math.random
} = {}) {
  const { runtime: runtimeConfig } = resolveConfigViews(configViews || config);
  const resolvedSize = size ?? Math.round(runtimeConfig.FLUID_GRID_SIZE_CONTROL);
  worldState.nutrientField = createNutrientField(resolvedSize, rng);
  return worldState.nutrientField;
}

export function initializeLightMap(worldState, {
  config,
  configViews = null,
  size = null,
  rng = Math.random
} = {}) {
  const { runtime: runtimeConfig } = resolveConfigViews(configViews || config);
  const resolvedSize = size ?? Math.round(runtimeConfig.FLUID_GRID_SIZE_CONTROL);
  worldState.lightField = createLightField(resolvedSize, rng);
  return worldState.lightField;
}

export function initializeViscosityMap(worldState, {
  config,
  configViews = null,
  size = null,
  rng = Math.random
} = {}) {
  const { runtime: runtimeConfig } = resolveConfigViews(configViews || config);
  const resolvedSize = size ?? Math.round(runtimeConfig.FLUID_GRID_SIZE_CONTROL);
  worldState.viscosityField = createViscosityField(resolvedSize, rng);
  return worldState.viscosityField;
}
