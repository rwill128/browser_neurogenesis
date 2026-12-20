// A passive trace in the water. It is a cue, never an energy or nutrient
// source. The sensory column belongs to each non-visual cell independently.
export const TRACE_RULES = 131;
export const POLARITY_RULES = 132;
export const TRACE_SLOT = 4;
export const TRACE_LABEL = 'Food trace';

// The same membrane machinery is synthesized throughout the animal. Eyes
// use the corresponding neural input for target color. Maintaining a dense
// population of receptors is expensive even in water with no signal.
export const traceUpkeep = density => .06 * density * density;

// The concentration at each cell center is bilinear in the four adjacent
// water samples. Cell centers straddle both periodic seams during motion.
export function traceAt(water, x, y) {
  const a = water.foodTrace;
  const u = x / water.scaleX - .5, v = y / water.scaleY - .5;
  const i = Math.floor(u), j = Math.floor(v), dx = u - i, dy = v - j;
  // In the interior, all four tile addresses follow from one offset.
  // Keep the field's exact wrapping convention for unwrapped limbs.
  const n = water.size;
  let nw, ne, sw, se;
  if (i >= 0 && j >= 0 && i+1 < n && j+1 < n) {
    const k = j*n+i;
    nw = a[k]; ne = a[k+1]; sw = a[k+n]; se = a[k+n+1];
  } else {
    nw = a[water.IX(i,j)]; ne = a[water.IX(i+1,j)];
    sw = a[water.IX(i,j+1)]; se = a[water.IX(i+1,j+1)];
  }
  return (nw + dx * (ne-nw)) * (1-dy) + (sw + dx * (se-sw)) * dy;
}

// Surface coating impedes access. A high receptor density can saturate
// in a rich plume, reducing contrast between adjacent parts of the body.
export function traceResponse(concentration, density, coating) {
  const bound = concentration * density * (1 - .8 * coating);
  return bound / (.012 + bound);
}
