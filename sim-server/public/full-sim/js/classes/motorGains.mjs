import { MOTOR_GAIN_FIELDS, rowOf } from '../engine/organPattern.mjs';
import { mulberry32 } from '../engine/random.mjs';

export { MOTOR_GAIN_FIELDS };
export const MOTOR_GAIN_RULES = 191;
export const validMotorGains = p => !!p && MOTOR_GAIN_FIELDS.every(k => Number.isFinite(p[k]) && Math.abs(p[k]) <= 1);
export const sameMotorGains = (a,b) => MOTOR_GAIN_FIELDS.every(k => a[k] === b[k]);

// A site retains its response even when its current tissue has no motor.
// New sites without a template have a neutral response.
export function copyMotorGains(target, source) {
  for (const k of MOTOR_GAIN_FIELDS) target[k] = source?.[k] ?? 0;
  return target;
}

export function seedMotorGains(body, seed) {
  const draw = mulberry32(seed ^ 0x4d474149 ^ Math.imul(body.id, 0x9e3779b1));
  const rows = [];
  for (const p of body.blueprintPoints) {
    const row = p.organRepeat && rowOf(p);
    const prior = row && rows[row];
    if (prior) copyMotorGains(p, prior);
    else {
      for (const k of MOTOR_GAIN_FIELDS) p[k] ??= 2 * draw() - 1;
      if (row) rows[row] = p;
    }
  }
}

// Mutate once per organ instruction, including any unlinked exception.
// Newly built embryos still have a one-to-one map from plan to live cells.
export function mutateMotorGains(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  const rows = [];
  for (const [i,p] of body.blueprintPoints.entries()) {
    const row = p.organRepeat && rowOf(p);
    const prior = row && rows[row];
    if (prior) copyMotorGains(p, prior);
    else {
      for (const k of MOTOR_GAIN_FIELDS) {
        if (draw() >= rate / 3) continue;
        const delta = (2 * draw() - 1) * (draw() < .1 ? 1 : .24);
        p[k] = Math.max(-1, Math.min(1, (p[k] ?? 0) + delta));
      }
      if (row) rows[row] = p;
    }
    if (body.massPoints?.[i]) copyMotorGains(body.massPoints[i], p);
  }
}
