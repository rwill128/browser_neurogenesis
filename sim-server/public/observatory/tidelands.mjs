import { createPerlinNoise } from '../full-sim/js/engine/environmentFields.js';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';

function smooth(x) {
  const t = Math.min(1, Math.max(0, x));
  return t*t*(3-2*t);
}

// The same static outcrops in the solver, the viewer and an arbitrary
// recording seek. Keep the physical wavelength as the world grows. This
// stream never consumes draws from the water, founders or their offspring.
export function islands(seed, { size: n, scaleX, scaleY }) {
  const { periodic } = createPerlinNoise(mulberry32(seed ^ 0x1a4db4e5));
  const field = (length, a, b) => periodic(n*scaleX, n*scaleY, 1/length, a, b);
  const hill = field(605, 2.14, 6.72), ridge = field(202, 9.71, 4.33);
  const spit = field(84, 76.2, 24.05), inlet = field(35, 94.07, 12.21);
  const elevation = new Float32Array(n*n), land = new Float32Array(n*n);
  for (let j=0, i=0; j<n; j++) {
    const y = (j+.5)*scaleY;
    for (let k=0; k<n; k++, i++) {
      const x = (k+.5)*scaleX;
      elevation[i] = 1.5*(hill(x,y) + .39*ridge(x,y) + .16*spit(x,y) + .074*inlet(x,y) - .279);
      land[i] = smooth(.5 + elevation[i]/.15);
    }
  }
  return { land, elevation };
}

// A submerged apron joins the old moving seabed to the fixed waterline.
// Taking the shallower of the two keeps an adjacent shelf continuous.
export const islandDepth = (z, h) => Math.min(z, Math.max(0, -h*4));

export function islandSoil(nutrient, h, moisture) {
  // Wet lowlands hold more nutrients than a dry crest. The same local
  // depletion, circulation, recycling and light budget apply on both sides.
  const lowland = 1.34 + .52*moisture - .67*smooth(h/.53);
  return nutrient + (lowland - nutrient)*smooth(1 + h/.24);
}

export function viewLand(view, cache) {
  const { fluid, seed, habitat } = view;
  if (habitat !== 'tidelands') {
    if (fluid.land) {
      delete fluid.land;
      delete fluid.elevation;
      delete fluid.islandSeed;
    }
  } else if (fluid.islandSeed !== seed || fluid.land?.length !== fluid.size**2) {
    // A recording owns fresh, independent views but its rock and soil
    // contours never change. Avoid rebuilding and uploading them on seeks.
    const { size, scaleX, scaleY } = fluid;
    if (size !== view.fieldSize || scaleX !== view.width / size || scaleY !== view.height / size)
      throw new Error('Invalid Tidelands map scale.');
    const same = cache && cache.seed === seed && cache.size === size;
    const map = same ? cache.map : islands(seed, fluid);
    if (cache && !same) Object.assign(cache, { seed, size, map });
    Object.assign(fluid, map, { islandSeed: seed });
  }
}
