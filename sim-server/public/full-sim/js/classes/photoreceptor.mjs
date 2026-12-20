// Dimensionless irradiance and response use the same endpoints as the
// original eye. At gain 1 there is no bleaching and the response is linear.
export const MIN_RESPONSE = .03;
const RECOVERY_SECONDS = 2;

export function receptorGain(sensitivity) {
  return 2 ** (7 * sensitivity);
}

// One independent reserve of available pigment per eye, even when there is
// nothing to look at. Backward Euler for dq/dt = (1-q-(G-1)*A*q)/tau.
// The light at the eye drives bleaching. The light from a target, reduced
// by shade and extinction, drives that target's response. Never adapt per ray.
export function adaptPigment(ready, ambient, gain, dt) {
  const t = dt / RECOVERY_SECONDS;
  return (ready + t) / (1 + t * (1 + (gain - 1) * ambient));
}

// Finite receptor occupancy. Aging reduces the output of the eye, including
// its maximum at full light. Sensitivity cannot undo a completely lost eye.
export function receptorSignal(raw, gain, ready, ageScale) {
  return ready * ageScale * (gain * raw / (1 + (gain - 1) * raw));
}
