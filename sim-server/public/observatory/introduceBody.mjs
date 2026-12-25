import config from '../full-sim/js/config.js';
import { SEGMENT_RULES } from '../full-sim/js/engine/segmentPlan.mjs';
import { createBirthSpace } from '../full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../full-sim/js/engine/reproductionIndex.mjs';
import { stabilizeNewbornBody } from '../full-sim/js/engine/newbornStability.mjs';
import { withRandomSource } from '../full-sim/js/engine/randomScope.mjs';
import { Founder, seedFounderTraits } from './founders.mjs';
import { philox4x32 } from '../full-sim/js/engine/counterRandom.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { FLOOR_INTERVAL, PLAN_KINDS, planCounts } from './planFloor.mjs';
import { planClass } from './planClass.mjs';

// Called inside the active world after all movement, births and removals.
// Rebuild once for this census. Birth space reserves each successful
// placement against the remaining candidates until the next grid rebuild.
export function introductionSites(world) {
  return {
    index: buildReproductionIndex(world.population, world.population, config),
    space: createBirthSpace(config),
  };
}

// Sample the whole map, letting either energy source favor a location.
// A random factor keeps choices spread across the habitat. An empty patch
// has priority over a crowd on the same terrain, regardless of its lineage.
function candidates(world, index, rng) {
  const { width, height, state, fluid } = world;
  const choices = [];
  for (let i = 0; i < 24; i++) {
    const x = rng()*width, y = rng()*height;
    const k = fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
    const light = state.lightField[k] * (fluid.climate?.lightAtIndex(k) ?? 1);
    const food = state.nutrientField[k] / config.MAX_NUTRIENT_VALUE * (fluid.climate?.foodAtIndex(k) ?? 1);
    const neighbors = index.countNearby(null, {x,y}, 64 * world.bodyScale);
    const score = Math.max(light,food) * (.5 + rng()) / (1 + neighbors);
    choices.push({x,y,score});
  }
  return choices.sort((a,b) => b.score - a.score);
}

export function introduceBody(world, kind, rng, sites) {
  const { state, rules } = world;
  if (world.planKinds && !world.planKinds.includes(kind)) return null;
  if (rules < SEGMENT_RULES || state.nextSoftBodyId >= Number.MAX_SAFE_INTEGER) return null;
  const { index, space } = sites ?? introductionSites(world);
  const body = withRandomSource(rng, () =>
    new Founder(state.nextSoftBodyId, world.width/2, world.height/2, null, false, undefined, kind));
  // A failed geometry search can fall back to an irregular starter.
  // Never admit that fallback in place of the requested plan.
  if (planClass(body) !== kind) return null;
  body.birthOrigin = 'floor_spawn';
  body.parentBodyId = null;
  body.generation = 0;
  body.lineageRootId = body.id;
  body.absoluteAgeTicks = 0;
  body.reproductionEventsCompleted = 0;
  body.ticksSinceLastReproduction = null;
  body.setNutrientField(state.nutrientField);
  body.setLightField(state.lightField);
  body.setParticles(state.particles);
  body.setSpatialGrid(state.spatialGrid);
  stabilizeNewbornBody(body, {config,dt:1/60});
  body.__newbornStabilityApplied = true;
  seedFounderTraits([body], Math.floor(rng()*2**32), rules);
  body.creatureEnergy = body.currentMaxEnergy * (.56 + .38*rng());
  body.ticksSinceBirth = 0;

  const center = body.getAveragePosition();
  const left = body.getMinX(), right = body.getMaxX(), top = body.getMinY(), bottom = body.getMaxY();
  for (const {x,y} of candidates(world, index, rng)) {
    const dx = x-center.x, dy = y-center.y;
    // Keep links clear of rocks as well as nodes. Both indices handle seams.
    if (world.reefs.visible(left+dx,top+dy,right+dx,bottom+dy).length) continue;
    if (!space.canPlace(body,null,world.population,index,dx,dy)) continue;
    body.translateBody(dx,dy);
    for (const p of body.massPoints) {
      p.reefGripOnly = true;
      p.reefContact = null;
    }
    space.reserve(body);
    state.nextSoftBodyId++;
    return body;
  }
  return null;
}

// Keep introductions out of the normal birth and dispersal queues. All
// natural losses and births settle first. Admission at the end of a step
// gives every new body a full first turn, including on resident workers.
export function maintainPlanFloor(world, observe) {
  const floor = world.planFloor;
  if (!floor.enabled || world.tick % FLOOR_INTERVAL !== 1) return;
  const counts = planCounts(world.population);
  let sites;
  for (let i=0; i<PLAN_KINDS.length; i++) {
    const kind = PLAN_KINDS[i];
    if (counts[kind] >= floor.minimum || (world.planKinds && !world.planKinds.includes(kind))) continue;
    // Independent of decisions, camera, save boundaries and failed placements
    // in other classes. At most one attempt per plan per census.
    const words = new Uint32Array(4);
    philox4x32(world.tick|0, (world.tick / 2**32)|0, i, 0, world.seed|0, 0x464c4f52, words);
    sites ??= introductionSites(world);
    const draw = mulberry32(words[0]);
    const b = introduceBody(world,kind,draw,sites);
    if (!b) continue;
    world.dispersal.initializeArrival(b, draw);
    world.population.push(b);
    observe(b);
    floor.introduced++;
  }
}
