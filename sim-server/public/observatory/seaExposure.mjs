// Water enters the casing under repeated wave wash. The existing inherited
// buoyancy clock in calm water is independent. Never debit the embryo.
export const OCEAN_RULES = 94;
export const EXPOSURE_LIMIT = 600;

// Depth is the evolving physical depth plane, not a bank label, incident
// light or a fertility test. Sheltered shallows do not add a second cost.
export function seaExposure(z) {
  if (z <= 0.6) return 0;
  if (z >= 0.9) return 1;
  const x = (z - 0.6) / 0.3;
  return x * x * (3 - 2 * x);
}

// Pass the unwrapped proposed segment after moveSeed, BEFORE the reef sweep.
// Return true at first saturation. The caller still sweeps to this point,
// wraps, records landing, and lets later contact shift a resting seed.
export function wetSeed(m, x0, y0, fluid, depthField, dt) {
  const dx = m.x - x0,
    dy = m.y - y0;
  if (dx === 0 && dy === 0) return false;
  const { scaleX: sx, scaleY: sy } = fluid;
  let i = Math.floor(x0 / sx),
    j = Math.floor(y0 / sy);
  let wash = seaExposure(depthField[fluid.IX(i, j)]);
  const local = i === Math.floor(m.x / sx) && j === Math.floor(m.y / sy);
  if (local && !wash) return false;

  // Baseline wash per exposed length, plus pressure against a quieter
  // deep layer. Limit extra uptake through finite pores. One carrier
  // speed unit (100 world units/s) gives half of the maximum extra dose.
  // Speeding up can never save buoyancy by shortening the trip.
  const d2 = dx * dx + dy * dy;
  const dose = Math.sqrt(d2) * (1 + d2 / (d2 + 10000 * dt * dt));
  let used = m.exposure ?? 0;
  if (local && used + wash * dose < EXPOSURE_LIMIT) {
    m.exposure = used + wash * dose;
    return false;
  }

  // Traverse in an unwrapped chart. IX alone wraps cell addresses. A swept
  // seed cannot skip even a narrow strait or use the remainder of its last
  // step to jump ashore. A zero-length corner interval contributes nothing.
  const ix = dx < 0 ? -1 : 1,
    iy = dy < 0 ? -1 : 1;
  const stepX = dx ? sx / Math.abs(dx) : Infinity;
  const stepY = dy ? sy / Math.abs(dy) : Infinity;
  let tx = dx ? ((i + (dx > 0 ? 1 : 0)) * sx - x0) / dx : Infinity;
  let ty = dy ? ((j + (dy > 0 ? 1 : 0)) * sy - y0) / dy : Infinity;
  let t = 0;
  for (;;) {
    const end = Math.min(tx, ty, 1);
    if (wash && end > t) {
      const rate = wash * dose;
      if (used + (end - t) * rate >= EXPOSURE_LIMIT) {
        const stop = Math.min(end, t + (EXPOSURE_LIMIT - used) / rate);
        m.x = x0 + dx * stop;
        m.y = y0 + dy * stop;
        m.exposure = EXPOSURE_LIMIT;
        return true;
      }
      used += (end - t) * rate;
    }
    if (end >= 1) break;
    if (end === tx) {
      i += ix;
      tx += stepX;
    }
    if (end === ty) {
      j += iy;
      ty += stepY;
    }
    t = Math.max(t, end);
    wash = seaExposure(depthField[fluid.IX(i, j)]);
  }
  m.exposure = used;
  return false;
}
