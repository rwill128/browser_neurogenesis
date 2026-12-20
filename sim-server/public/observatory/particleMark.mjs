import { CURRENT_DRIFT_RULES } from '../full-sim/js/engine/currentAt.mjs';

// A velocity indicator attached to the current center. Shorten long strokes
// at high zoom. No interpolation between recording frames or matching by
// particle index (indices change whenever another particle disappears).
export const markPadding = 22;
export const driftTint = ['#ffdc7a', '#ff927d'];
export function motionLayer(world) {
  if (!(world.rules >= CURRENT_DRIFT_RULES)) return false;
  // A runner or recording can omit the optional tail. Don't advertise
  // separate colors when only ordinary dots can be drawn. Inspect the
  // packed stream first so this check never materializes its particles.
  if (world.drift) return !!world.drift.foodMotion || !world.drift.particles.length;
  return !world.buffers || !world.state.particles.length || !!world.state.particles[0].vel;
}

export function particleMark(p, z, out) {
  const vx = p.vel?.x, vy = p.vel?.y;
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return false;
  const speed = Math.sqrt(vx*vx + vy*vy);
  const span = Math.min(18, 54/z, speed * (8 * 100 / 60));
  const k = speed > 0 ? span / speed : 0;
  out.dx = vx*k;
  out.dy = vy*k;
  out.span = span;
  out.radius = Math.max(1.7/z, p.size);
  out.kind = p.remains || p.detritusEnergy !== undefined ? 1 : 0;
  out.opacity = .48 + .52*p.life;
  return true;
}
