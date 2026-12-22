import { REGIONAL_RULES, climateFor } from './regionalClimate.mjs';
import { EPOCH_RULES, effectiveLight, epochAt } from './epochs.mjs';

// Apply the sky once when building the light plane. Reef projection uses
// percentages before clamping. Keep older recordings' exact byte rounding.
export function lightPercent(world) {
  return world.rules >= EPOCH_RULES ? effectiveLight(world) * 100 : world.controls.light;
}

// Fade the ambient water in Natural only. Preserve enough relief to navigate
// at minimum irradiance. The measured light plane already includes the sun.
export function waterDimmer(world) {
  if (!(world.rules >= EPOCH_RULES && world.rules < REGIONAL_RULES)) return 0;
  return .32 * (1 - epochAt(world.seed, world.tick, world.epochOrigin).light);
}

// Each water pixel samples the same sky as a leaf at that cell centre.
// The live field remains unchanged. A packet already contains the result.
export function lightByte(incident, i, light, climate) {
  const raw = (incident[i] * 255 * light) / 100;
  return climate ? raw * climate.lightAtIndex(i) : raw;
}

// Natural view also darkens unlit relief. Sample this smooth, purely
// visual wash at the exact centre of each 3x3 block of fluid cells. Keep
// the light plane at full resolution. Camera moves reuse the sky texture.
export function skyRaster() {
  let key, pixels;
  return (world, upload) => {
    if (!(world.rules >= REGIONAL_RULES)) return false;
    const { seed, tick, epochOrigin, regionalStart, width, height, fluid } = world;
    const next = [seed, tick, epochOrigin, regionalStart, width, height, fluid.size].join('/');
    if (key === next) return true;
    const climate = climateFor(world);
    const step = fluid.size % 3 ? 1 : 3, centre = step >> 1;
    const n = fluid.size / step;
    if (pixels?.length !== 4 * n * n) pixels = new Uint8ClampedArray(4 * n * n);
    for (let y = centre, j = 3; y < fluid.size; y += step) {
      const row = y * fluid.size;
      for (let x = centre; x < fluid.size; x += step, j += 4)
        pixels[j] = 255 * .32 * (1 - climate.lightAtIndex(row + x));
    }
    upload(pixels, n);
    key = next;
    return true;
  };
}
