import { jawSample } from './preyJaw.mjs';
import { touchSignal } from '../engine/touch.mjs';
import { TOOTH_REACH, toothReach } from './livingSurface.mjs';
import { moveFang, fangProjection } from './fangControl.mjs';
import { MAX_BEND, JAW_RULES } from './jawGenes.mjs';

// The existing muscle machinery pays for tension and positive work. Apply
// the two signed inputs to its target, never to the stored motor sample.
// Inhibitory input can relax a loaded muscle, not push through a hard stop.
export function tactileExcitation(s, command) {
  const {p1, p2} = s;
  const a = p1.touchGain ? p1.touchGain * touchSignal(p1) : 0;
  const b = p2.touchGain ? p2.touchGain * touchSignal(p2) : 0;
  return Math.min(1, Math.max(0, command + a + b));
}

// Local mechanoreception, attenuated across one intact joint. No identity,
// direction to another animal, or information about the outcome of a bite.
export function socketTouch(body, p) {
  let input = touchSignal(p);
  for (const edge of body.springs) {
    if (edge.detached) continue;
    const q = edge.p1 === p ? edge.p2 : edge.p2 === p ? edge.p1 : null;
    if (q && !q.detached) input = Math.max(input, .75 * touchSignal(q));
  }
  return input;
}

// The genetic rhythm or neural action supplies one extension request.
// A signed linkage converts the same command into rotation about the
// inherited rest angle. A separate reflex can aid, cancel or reverse it.
// Measure both displacements in units of the historical linear stroke.
export function articulate(body, p, sampled, power, dt, price, budget) {
  if (!(power > 0 && dt > 0)) return 0;
  const stroke = TOOTH_REACH - 1;
  const travel = toothReach(p, JAW_RULES) - 1;
  const paid = sampled ? moveFang(p, power * Math.min(1, stroke / travel),
    price * travel / stroke, budget) : 0;
  const turn = p.touchTurn ? p.touchTurn * socketTouch(body, p) : 0;
  const motor = (sampled ? jawSample(body, p) : p.jawCommand) ??
    (p.fangSwing ?? 0) * (2 * p.currentExertionLevel - 1);
  const target = Math.max(-MAX_BEND, Math.min(MAX_BEND, motor + turn));
  const from = p.fangBend ?? 0;
  if (target === from) return paid;
  const radius = 1 + fangProjection(p) * travel;
  const perRad = price * radius / stroke;
  const allowed = perRad > 0 ? Math.max(0, budget - paid) / perRad : Infinity;
  const step = Math.min(Math.abs(target - from), 12 * dt * power / radius, allowed);
  p.fangBend = step === Math.abs(target - from) ? target : from + Math.sign(target - from) * step;
  return paid + perRad * step;
}
