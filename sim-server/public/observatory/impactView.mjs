import { FRAME_RULES, frameSite } from '../full-sim/js/engine/embryonicStroke.mjs';
import { impactPressure } from '../full-sim/js/classes/organSenses.mjs';

// The integral part of a cell's flag word still holds its role, brain
// and grip bits. All 257 fractions survive Float32 transfer exactly.
// Zero is absent. A resting touch has its own code, even with no impulse.
export function impactBits(load) {
  return (1 + Math.round(255 * impactPressure(load))) / 512;
}

// Float32 keeps 24 significant bits. At most six hold the ten tissue
// types and two flags, nine hold contact, and nine hold an optional
// material address. Zero means absent, one marks the common origin.
export function frameBits(site) {
  return (site > 0 ? site * 2 : 1 - site * 2) / 262144;
}

export function readFrameSite(flags) {
  const code = (flags * 262144) & 511;
  if (code) return code & 1 ? (1 - code) / 2 : code / 2;
}

export function impactCode(flags) {
  return (flags * 512) & 511;
}

export function validCellFlags(value, types, rules, tagged = rules >= FRAME_RULES) {
  if (!(value >= 0 && value < types * 4)) return false;
  const code = impactCode(value);
  if (code && !(rules >= 70 && code <= 256)) return false;
  if (Number.isInteger(value * 512)) return true;
  return tagged && rules >= FRAME_RULES && Number.isInteger(value * 262144) && frameSite(readFrameSite(value));
}

export function readImpact(flags) {
  const code = impactCode(flags);
  return code ? (code - 1) / 255 : undefined;
}

function pressure(point) {
  return point.impactLoad === undefined ? point.impactPressure : impactPressure(point.impactLoad);
}

// A body in a recording may only be a summary. Scan cells only for
// selected animals or for live physics without a packet.
export function touchingBody(body) {
  return body.hasImpact ?? !!body.massPoints?.some((p) => p.impactLoad !== undefined);
}

export function impactLabel(body) {
  let index,
    peak = -1;
  for (let i = 0; i < body.massPoints.length; i++) {
    const value = pressure(body.massPoints[i]);
    if (value > peak) {
      peak = value;
      index = i;
    }
  }
  return peak < 0 ? 'None' : 'Cell ' + (index + 1) + ' · ' + Math.round(peak * 100) + '%';
}

export function showImpacts(focus, zoom, draw) {
  if (!focus || zoom <= 1 || focus.hasImpact === false) return;
  for (const p of focus.massPoints) {
    const value = pressure(p);
    if (value !== undefined) draw(p.pos, p.radius + Math.max(2.8 / zoom, 0.22 * p.radius), 0.8 + 0.2 * value);
  }
}
