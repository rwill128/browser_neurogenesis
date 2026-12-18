// One turn around the coat chemistry. Three broad, overlapping receptor
// curves give equal total intensity and meet continuously at the seam.
// Keep this pure so the viewer can use the very same intrinsic pigment.
export const SEED_SIGHT_RULES = 85;

export function seedPigment(coat, out, offset = 0) {
  const angle = (coat === 1 ? 0 : coat) * 2 * Math.PI;
  const x = 0.45 * Math.cos(angle);
  const y = 0.45 * (Math.sqrt(3) / 2) * Math.sin(angle);
  out[offset] = 0.55 + x;
  out[offset + 1] = 0.55 - 0.5 * x + y;
  out[offset + 2] = 0.55 - 0.5 * x - y;
  return out;
}
