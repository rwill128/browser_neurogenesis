import { hasShelves } from './dimensions.mjs';
// One clock for the world's relief and every display cache, including seeks
// into older samples. Region labels are independent of this clock.
export const TERRAIN_RULES = 80;
export const TERRAIN_INTERVAL = 240;
export function terrainEpoch(world) {
  return hasShelves(world.habitat) && world.rules >= TERRAIN_RULES
    ? Math.floor(world.tick / TERRAIN_INTERVAL)
    : 0;
}
