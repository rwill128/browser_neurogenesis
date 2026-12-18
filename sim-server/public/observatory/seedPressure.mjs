import { Particle } from '../full-sim/js/classes/Particle.js';
import { withRandomSource } from '../full-sim/js/engine/randomScope.mjs';
import { philox4x32 } from '../full-sim/js/engine/counterRandom.mjs';
import { seedState } from './seed-state.mjs';
import { EXPOSURE_LIMIT } from './seaExposure.mjs';

export const PRESSURE_RULES = 95;

// A dry casing can withstand descent to any bed. Water in the casing
// increases stress during descent. A completely soaked casing can still
// land intact on any shelf down to 80% of maximum depth. Never apply this
// test to a floating or already resting seed, or for a failed root probe.
export function ruptures(depth, exposure) {
  const fraction = exposure / EXPOSURE_LIMIT;
  return depth * (1 + 0.25 * fraction * fraction) > 1;
}

// One pollen release per donor and tick. Keep this seed's particles on
// their own stream so even a remote rupture leaves other draws in place.
function fragments(seed, donor, release) {
  const words = new Uint32Array(4);
  let i = 0;
  return () => {
    if (!(i & 3)) philox4x32(
      donor | 0, (donor / 2 ** 32) | 0 | 0x40000000,
      release | 0, (release / 2 ** 32) | 0 | ((i >>> 2) << 21),
      seed | 0, 0x53454142 + Math.floor(i / 8192), words,
    );
    return words[i++ & 3] / 2 ** 32;
  };
}

export function sinkReserve(m, stats, state, config) {
  const child = seedState(m);
  let reserve = child.creatureEnergy;
  child.creatureEnergy = 0;
  stats.ruptured++;
  if (m.bitten) stats.rupturedAfterBite++;
  stats.ruptureEnergy += reserve;
  const draw = fragments(config.EXPLORATION_SEED, child.pollenParentId, m.journey[0]);
  const count = Math.ceil(reserve / config.ENERGY_PER_PARTICLE);
  for (let i = 0; i < count && state.particles.length < config.PARTICLE_POPULATION_CEILING; i++) {
    const p = withRandomSource(draw, () => new Particle(m.x, m.y, state.fluidField));
    p.detritusEnergy = reserve / (count - i);
    reserve -= p.detritusEnergy;
    state.particles.push(p);
  }
  stats.buriedEnergy += reserve;
}
