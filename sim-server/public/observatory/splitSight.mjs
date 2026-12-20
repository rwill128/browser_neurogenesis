import { EyeTargetType, NodeType } from '../full-sim/js/classes/constants.js';
import { MIN_RESPONSE } from '../full-sim/js/classes/photoreceptor.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { EYE_REACH } from './dimensions.mjs';

// Different measured spots, not necessarily different animals. A food eye
// can see either loose material or a seed. Use the pose at scan time, never
// the current mesh, which has already moved when a frame is recorded.
function pair(eyes, width, height, live) {
  if (!(eyes?.length >= 2 && Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0)) return;
  let food, tissue;
  for (const b of eyes) {
    if (!b) continue;
    if (live) {
      if (b.nodeType !== NodeType.EYE || b.detached || !b.seesTarget ||
        (b.eyeTargetType !== EyeTargetType.PARTICLE && b.eyeTargetType !== EyeTargetType.FOREIGN_BODY_POINT)) continue;
    } else if (!(Number.isSafeInteger(b.cell) && b.cell > 0 &&
      (b.food === true ? b.target === 0 || b.target === 2 : b.food === false && b.target === 1))) continue;
    const x = live ? b.eyeScanX : b.x, y = live ? b.eyeScanY : b.y;
    const range = live ? b.nearestTargetMagnitude : b.range, angle = live ? b.nearestTargetDirection : b.direction;
    const signal = live ? b.eyeTransmission : b.signal, ready = live ? b.pigmentReady : b.ready;
    const light = live ? b.eyeIrradiance : b.light;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(angle) || Math.abs(angle) > Math.PI ||
      !Number.isFinite(range) || range < 0 || range > 1 || !Number.isFinite(signal) || signal < MIN_RESPONSE ||
      !Number.isFinite(ready) || ready > 1 || signal > ready + 1e-12 ||
      !Number.isFinite(light) || light <= 0 || light > 1) continue;
    const isFood = live ? b.eyeTargetType === EyeTargetType.PARTICLE : b.food;
    const group = isFood ? (food ??= []) : (tissue ??= []);
    const tx = x + EYE_REACH * range * Math.cos(angle), ty = y + EYE_REACH * range * Math.sin(angle);
    // Repeated views of one spot take one distance test each. Until a
    // spot reaches half a unit from the first, the triangle inequality
    // rules out a split. Beyond that, check the other pairs as well.
    for (const a of group) {
      if (live ? a.eye === b : a.eye.cell === b.cell) continue;
      const dx = wrapDelta(tx - a.x, width), dy = wrapDelta(ty - a.y, height);
      const distance = Math.hypot(dx, dy);
      if (Number.isFinite(distance) && distance >= 1) return { a: a.eye, b, distance };
      if (a === group[0]) {
        if (distance >= .5) a.spread = true;
        if (!a.spread) break;
      }
    }
    group.push({ eye:b, x:tx, y:ty, spread:false });
  }
}

export function splitSightPair(eyes, width, height) {
  return pair(eyes, width, height, false);
}

export function hasSplitSight(body, width, height) {
  return !(body.numEyeNodes < 2) && !!pair(body.massPoints, width, height, true);
}
