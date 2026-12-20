import { CURRENT_DRIFT_RULES } from '../full-sim/js/engine/currentAt.mjs';
import { PLANKTON_RULES } from '../full-sim/js/classes/plankton.mjs';

// A display-only tail, in the same order as the four-float food records.
// The first byte is direction. The next holds the detritus flag and seven
// bits of logarithmic speed, in Particle.vel units (100 world units/s).
// Keep slow drift visible and saturate at 8 without changing direction.
const turns = 256 / (2 * Math.PI);
const scale = Math.log1p(64 * 8) / 127;
const speed = Float64Array.from({ length: 128 }, (_, i) => Math.expm1(i * scale) / 64);
const sine = Float64Array.from({ length: 256 }, (_, i) => Math.sin(i / turns));
sine[128] = 0;

export function validFoodMotion({ foodMotion, foodStock, particles }, rules) {
  if (foodStock !== undefined && !(rules >= PLANKTON_RULES && foodStock === foodMotion)) return false;
  return foodMotion === undefined || (rules >= CURRENT_DRIFT_RULES &&
    Number.isSafeInteger(foodMotion) && foodMotion >= 0 && foodMotion === particles);
}

// Validate external frames before exposing any values to the map.
export function validFoodStock(view) {
  for (let offset = 0; offset < view.byteLength; offset += 4) {
    const amount = view.getFloat32(offset, true);
    if (!Number.isFinite(amount) || amount < 0) return false;
  }
  return true;
}

export function writeFoodMotion(bytes, offset, p) {
  const x = p.vel?.x ?? 0, y = p.vel?.y ?? 0;
  const magnitude = Math.min(8, Math.sqrt(x * x + y * y));
  bytes[offset] = Math.round(Math.atan2(y, x) * turns) & 255;
  bytes[offset + 1] = Math.round(Math.log1p(64 * magnitude) / scale) |
    (Number.isFinite(p.detritusEnergy) ? 128 : 0);
}

export function readFoodMotion(p, bytes, offset) {
  const angle = bytes[offset], code = bytes[offset + 1];
  const v = speed[code & 127], vel = (p.vel ??= {});
  vel.x = v ? v * sine[(angle + 64) & 255] : 0;
  vel.y = v ? v * sine[angle] : 0;
  p.remains = !!(code & 128);
}
