import { NodeType } from './constants.js';

export const BEARING_RULES = 126;
export const PRESSURE_FORWARD = 11, PRESSURE_LATERAL = 12;

// Orientation points from the tissue toward the touching surface. Weigh
// each normal by that cell's share of the existing normal speed change.
// Tangential friction, position correction and a stationary touch supply
// no separate direction. Hold the sample until the next sensory pass.
export function addPressure(p, amount, nx, ny, directional) {
  p.impactLoad = (p.impactLoad ?? 0) + amount;
  if (!directional || !(amount > 0) || p.nodeType === NodeType.EYE) return;
  p.pressureX = (p.pressureX ?? 0) + amount * nx;
  p.pressureY = (p.pressureY ?? 0) + amount * ny;
}

// Carry the direction in world axes until the controller reads it in its
// own material frame. Opposing forces can cancel even at high pressure.
// The reef normal points away from rock. Its existing bounded pressure
// weights the rock's contribution. Use the same peak as the scalar input.
export function readPressure(point, out, j, cos, sin, impact, reef) {
  const load = point.impactLoad;
  const scale = load > 0 ? impact / load : 0;
  const r = point.reefContact;
  const x = (point.pressureX ?? 0)*scale - (reef ? reef*r.nx : 0);
  const y = (point.pressureY ?? 0)*scale - (reef ? reef*r.ny : 0);
  const gain = reef && impact ? Math.max(impact,reef)/(impact+reef) : 1;
  out[j] = (x*cos + y*sin)*gain;
  out[j+1] = (y*cos - x*sin)*gain;
}

export function validPressure(point, rules, living) {
  const {pressureX:x,pressureY:y,impactLoad:load} = point;
  const enabled = living && point.nodeType !== NodeType.EYE;
  if (rules >= BEARING_RULES && point.reefContact != null) {
    const {pressure,nx,ny}=point.reefContact;
    if (!living || !Number.isFinite(pressure) || pressure < 0 || pressure > 1 ||
        !Number.isFinite(nx) || !Number.isFinite(ny) || Math.abs(nx*nx+ny*ny-1)>1e-10) return false;
  }
  if (x === undefined && y === undefined) return !(rules >= BEARING_RULES && enabled && load > 0);
  return enabled && !(rules < BEARING_RULES) && load > 0 && Number.isFinite(x) && Number.isFinite(y) &&
    Math.hypot(x,y) <= load*(1 + 1e-10);
}
