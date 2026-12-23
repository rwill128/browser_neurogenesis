// All eyes see the same pre-motion pose. Consumption, local energy and
// contacts still resolve against live stock during the creature pass.
export const SHARED_SIGHT_RULES = 181;

export const SCAN_PERIOD = 3;
// Full neural controllers compare consecutive readings to infer retinal
// motion. Keep those samples at physics frequency. Stagger the rhythm
// controllers using stable IDs so deaths do not reschedule survivors.
export function visualTick(body, tick) {
  return !body.motionGene || !tick || tick <= 1 || (tick + body.id) % SCAN_PERIOD === 0;
}
