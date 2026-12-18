import { rayTransmittance } from '../full-sim/js/classes/organSenses.mjs';

// Same exposure curve for every world and tick. Scale all channels together
// so a faint violet plume stays violet. Keep the original 0.92 headroom.
export const DYE_LAYER = 5;
const knee = 4;
const full = Math.asinh(255 / knee);
export const gains = Float64Array.from({ length: 256 }, (_, peak) =>
  peak ? (0.92 * 255 * Math.asinh(peak / knee)) / (peak * full) : 0,
);
export const dyeShader = `
uniform bool enhanceDye;
vec3 dyeWater(vec3 rgb) {
  float peak = max(rgb.r, max(rgb.g, rgb.b));
  float gain = 1.;
  if(enhanceDye && peak > 0.) gain = asinh(peak * ${(255 / knee).toFixed(3)}) / (peak * ${full.toPrecision(11)});
  return vec3(6.,9.,18.)/255. + .92 * gain * rgb;
}
`;

// Sight in the model is computed before the completed tick is published.
// Here the only source is the displayed 8-bit RGB grid. Offset views expose
// its three channels without copying the ocean or treating depth as opacity.
export function dyeField(world) {
  const { size, scaleX, scaleY } = world.fluid;
  const bytes = world.textures?.chemistry;
  if (!bytes) return world.fluid;
  const clip = (x) => Math.min(size - 1, Math.max(0, x));
  return {
    scaleX,
    scaleY,
    densityR: bytes,
    densityG: bytes.subarray(1),
    densityB: bytes.subarray(2),
    IX: (x, y) => 4 * (clip(x) + size * clip(y)),
  };
}

export function sampleDye(field, pt) {
  const i = field.IX(Math.floor(pt.x / field.scaleX), Math.floor(pt.y / field.scaleY));
  return [field.densityR[i], field.densityG[i], field.densityB[i]];
}

export function measureLight(field, rocks, a, b) {
  // Test the opaque geometry separately so a completely dark dye path
  // is never misidentified as a rock, even over a continental distance.
  return {
    distance: Math.hypot(b.x - a.x, b.y - a.y),
    transmission: rayTransmittance(field, a, b, null),
    blocked: rayTransmittance(null, a, b, rocks) === 0,
  };
}

// Search only on request. Geography occupies every fourth byte.
export function strongestDye(world) {
  const { size, scaleX, scaleY } = world.fluid;
  const bytes = world.textures.chemistry;
  let at = -1,
    peak = 0;
  for (let j = 0; j < bytes.length; j += 4) {
    const p = Math.max(bytes[j], bytes[j + 1], bytes[j + 2]);
    if (p > peak) {
      peak = p;
      at = j / 4;
    }
  }
  if (at < 0) return null;
  return { x: ((at % size) + 0.5) * scaleX, y: (Math.floor(at / size) + 0.5) * scaleY };
}
