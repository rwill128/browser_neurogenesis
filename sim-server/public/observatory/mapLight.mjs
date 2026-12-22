import { EPOCH_RULES, effectiveLight, epochAt } from './epochs.mjs';

// Apply the sky once when building the light plane. Reef projection uses
// percentages before clamping. Keep older recordings' exact byte rounding.
export function lightPercent(world) {
  return world.rules >= EPOCH_RULES ? effectiveLight(world) * 100 : world.controls.light;
}

// Fade the ambient water in Natural only. Preserve enough relief to navigate
// at minimum irradiance. The measured light plane already includes the sun.
export function waterDimmer(world) {
  return world.rules >= EPOCH_RULES ? .32 * (1 - epochAt(world.seed, world.tick, world.epochOrigin).light) : 0;
}
