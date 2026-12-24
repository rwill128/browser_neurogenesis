import { NodeType as N, EyeTargetType } from './constants.js';
import { eyeRow, strength } from './eyeResponses.mjs';
import { TRIAL } from './trialControl.mjs';

// Sum the sine steering terms as a vector, so every actuator can sample
// the same scan at its own aim. Weak signals stay weak. Several bright
// targets can reinforce or cancel each other without unbounded thrust.
export function combineEyes(body, local = false) {
  let scan, optical = 0, thrustX = 0, thrustY = 0;
  for (const p of body.massPoints) {
    if (p.nodeType !== N.EYE || p.detached) continue;
    if (p.dyeSignal > 0) {
      const receptor = eyeRow(body.dyeReceptors, p);
      scan ??= { total: 0, drive: 0, x: 0, y: 0, heading: 0 };
      scan.total += p.dyeSignal;
      scan.drive += p.dyeSignal * receptor.drive;
      scan.x += p.dyeX * receptor.steer;
      scan.y += p.dyeY * receptor.steer;
    }
    const signal = strength(p);
    if (!(signal > 0)) continue;
    const r = eyeRow(body.eyeResponses, p);
    scan ??= { total: 0, drive: 0, x: 0, y: 0, heading: 0 };
    scan.total += signal;
    scan.drive += signal * r.drive;
    const x = Math.cos(p.nearestTargetDirection), y = Math.sin(p.nearestTargetDirection);
    scan.x += signal * r.steer * x;
    scan.y += signal * r.steer * y;
    // Two inherited components in each optical ray's own frame. No
    // target classification, position lookup or access to unseen rays.
    // A replay can remove or reverse one connection, preserving the
    // original sight for drive, local responses, the brain and the jaw.
    if (r.radial !== undefined) {
      const weight = signal * (body[TRIAL]?.bearingScale?.(p) ?? 1);
      optical += signal;
      thrustX += weight * (x*r.radial - y*r.lateral);
      thrustY += weight * (y*r.radial + x*r.lateral);
    }
    if (local) {
      // Keep individual sight lines until the last actuator samples them.
      // The optical gain includes transmission, distance and aperture.
      const tissue = p.eyeTargetType === EyeTargetType.FOREIGN_BODY_POINT;
      // A paired replay can mute only one animal's new tissue input.
      // Keep the total so its other receptors are not amplified.
      if (!tissue || !body[TRIAL]?.muteTissueRay)
        (scan.rays ??= []).push({ from:p.pos, x, y, signal, tissue });
      scan.lightSum = (scan.lightSum ?? 0) + signal;
    }
  }
  if (!scan) return;
  scan.total = Math.max(1, scan.total);
  scan.drive /= scan.total;
  scan.x *= Math.PI / scan.total;
  scan.y *= Math.PI / scan.total;
  if (thrustX || thrustY) {
    // Half response at 0.2 total optical signal. Dim images fade to
    // nothing and adding more eyes cannot multiply motor capacity.
    scan.thrustX = thrustX / (.2 + optical);
    scan.thrustY = thrustY / (.2 + optical);
  }
  return scan;
}

// A sighting on the motor's side of an eye reaches that motor more
// strongly. The sign of the response is inherited by the receiving site.
// Positions lie in one continuous body frame even across a world seam.
export function localSight(scan, p) {
  if (!scan?.rays || (!p.foodGain && !p.bodyGain)) return 0;
  let drive = 0;
  for (const ray of scan.rays) {
    const gain = ray.tissue ? p.bodyGain : p.foodGain;
    if (!gain) continue;
    const dx = p.pos.x - ray.from.x, dy = p.pos.y - ray.from.y;
    const length = Math.sqrt(dx*dx + dy*dy);
    const projection = length ? (dx*ray.x + dy*ray.y) / length : 0;
    drive += gain * ray.signal * (1 + Math.max(-1, Math.min(1, projection)));
  }
  return drive / (2 * Math.max(1, scan.lightSum));
}

const clamp = (x, max) => Math.max(-max, Math.min(max, x));

// Separate the learned drive and turn readouts for each eye. Each uses
// visibility and the forward and lateral components in body coordinates.
// The same motor exploration and delayed energy reward train both the
// direct sensory connections and the rest of the recurrent controller.
export function neuralSight(body, scan, width, push, steer) {
  const input = { drive: 0, turn: 0, hidden: [0, 0, 0, 0] };
  for (const p of body.massPoints) {
    if (p.nodeType !== N.EYE || p.detached) continue;
    if (p.dyeSignal > 0) {
      const receptor = eyeRow(body.dyeReceptors, p);
      const cos = Math.cos(scan.heading), sin = Math.sin(scan.heading);
      const value = p.dyeSignal / scan.total;
      const x = (p.dyeX * cos + p.dyeY * sin) / scan.total;
      const y = (p.dyeY * cos - p.dyeX * sin) / scan.total;
      const w = receptor.inputs;
      for (let u = 0; u < width; u++)
        input.hidden[u] += w[3*u] * value + w[3*u+1] * x + w[3*u+2] * y;
      readout(input, receptor, value, x, y, push, steer);
    }
    const signal = strength(p) / scan.total;
    if (!(signal > 0)) continue;
    const r = eyeRow(body.eyeResponses, p);
    const angle = p.nearestTargetDirection - scan.heading;
    const x = signal * Math.cos(angle), y = signal * Math.sin(angle);
    for (let u = 0; u < width; u++)
      input.hidden[u] += r.inputs[2*u] * x + r.inputs[2*u+1] * y;
    readout(input, r, signal, x, y, push, steer);
  }
  return input;
}

// A chemical gradient and a sighting on the same organ have separate
// weights and eligibility. Both can contribute on the same decision.
function readout(input, r, signal, x, y, push, steer) {
  const w = r.learned ??= r.inherited?.slice() ?? Array(6).fill(0);
  const t = r.trace ??= Array(6).fill(0);
  input.drive += w[0]*signal + w[1]*x + w[2]*y;
  input.turn += w[3]*signal + w[4]*x + w[5]*y;
  t[0] = clamp(t[0] + push*signal, 6);
  t[1] = clamp(t[1] + push*x, 6);
  t[2] = clamp(t[2] + push*y, 6);
  t[3] = clamp(t[3] + steer*signal, 6);
  t[4] = clamp(t[4] + steer*x, 6);
  t[5] = clamp(t[5] + steer*y, 6);
}

export function settleEyes(rows, step, decay, frozen) {
  let changed = false;
  for (const r of rows) {
    if (!r.trace) continue;
    for (let i = 0; i < 6; i++) {
      const next = clamp(r.learned[i] + step * r.trace[i], 2);
      if (next !== r.learned[i]) changed = true;
      if (!frozen) r.learned[i] = next;
      r.trace[i] *= decay;
    }
  }
  return changed;
}
