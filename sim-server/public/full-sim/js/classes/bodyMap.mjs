import { NodeType } from './constants.js';
import config from '../config.js';

// One egocentric map for tissue and sight. These are observations only.
// No cell is designated as a destination, effector or source of reward.
export const BODY_MAP_RULES = 113;
const eye = p => p.nodeType === NodeType.EYE;

export function mapColumns(points) {
  const names = [];
  for (const p of points) {
    const id = p.policyOrigin + '/' + p.nodeType;
    names.push('pose/' + id + '/forward', 'pose/' + id + '/lateral');
    if (eye(p)) {
      const target = 'image/' + id + '/' + p.eyeTargetType;
      names.push(target + '/forward', target + '/lateral');
    }
  }
  return names;
}

// Position is relative to the average of the live mesh, in the frame
// already used by eyes, motors and flow. Smooth radial compression avoids
// clipping long limbs and preserves bearing for every distance. The mesh
// is continuous across seams. A ray already uses the nearest periodic image.
function write(out, i, dx, dy, cos, sin, reach, signal) {
  const factor = signal / Math.sqrt(reach * reach + dx * dx + dy * dy);
  out[i] = (dx * cos + dy * sin) * factor;
  out[i + 1] = (dy * cos - dx * sin) * factor;
}

export function writeImage(out, i, p, center, cos, sin, direction, reach) {
  if (!p.seesTarget) {
    out[i] = out[i+1] = 0;
    return;
  }
  const range = p.nearestTargetMagnitude * reach;
  const dx = p.pos.x - center.x + range * Math.cos(direction);
  const dy = p.pos.y - center.y + range * Math.sin(direction);
  write(out, i, dx, dy, cos, sin, reach, p.eyeTransmission);
}

export function sampleBodyMap(points, center, heading, out, i) {
  const cos = Math.cos(heading), sin = Math.sin(heading), reach = config.EYE_DETECTION_RADIUS;
  for (const p of points) {
    write(out, i, p.pos.x - center.x, p.pos.y - center.y, cos, sin, reach, 1);
    i += 2;
    if (eye(p)) {
      writeImage(out, i, p, center, cos, sin, p.nearestTargetDirection, reach);
      i += 2;
    }
  }
  return i;
}
