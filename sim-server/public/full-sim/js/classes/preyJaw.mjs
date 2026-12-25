// A bearing can change the next socket request. The ordinary motor still
// pays for all movement, then the contact pass resolves the actual tip.
import config from '../config.js';
import { NodeType as N } from './constants.js';
import { MAX_BEND, HELD_JAW_RULES } from './jawGenes.mjs';
import { toothAxis, toothReach } from './livingSurface.mjs';

export const PREY_JAW_RULES = 210;

// Rules 210–211 used one transient sample per body. From 212 each socket
// keeps its own last motor command between decisions. The worker receives
// just the signed command, never a target or a pending energy payment.
const samples = new WeakMap();

export function jawSample(body, p) {
  if (config.EVOLUTION_RULES >= HELD_JAW_RULES) return p.jawCommand;
  const sample = samples.get(body);
  if (sample?.point === p && sample.age === body.absoluteAgeTicks) return sample.motor;
}

export function setJawSample(body, p, motor) {
  if (config.EVOLUTION_RULES >= HELD_JAW_RULES) {
    p.jawCommand = Number.isFinite(motor) ? motor : undefined;
    return;
  }
  const sample = samples.get(body);
  if (!Number.isFinite(motor)) {
    if (sample?.point === p) sample.point = null;
    return;
  }
  const row = sample ?? {};
  if (!sample) samples.set(body, row);
  row.point = p;
  row.age = body.absoluteAgeTicks;
  row.motor = motor;
}

// dx,dy are the present displacement from the socket in the nearest
// periodic image. Long-range pursuit can lead a moving animal, but the
// much shorter stroke has to line up with the tissue that's there now.
export function aimJaw(body, p, dx, dy, gain, command) {
  setJawSample(body, p);
  const rules = config.EVOLUTION_RULES;
  if (!(rules >= PREY_JAW_RULES && gain > 0) || p.nodeType !== N.PREDATOR ||
      p.thorn || p.detached || !body.springs?.length) return command;
  const d2 = dx*dx + dy*dy;
  const reach = p.radius * toothReach(p, rules);
  if (!(d2 > 0 && d2 < 16 * reach * reach)) return command;
  const strength = body._sanitizePredatorRadiusGene(p.predatorRadiusGene) / config.PREDATOR_RADIUS_GENE_MAX;
  const axis = toothAxis(body, p, strength, true, rules);
  if (!axis.tip) return command;

  // The inherited insertion angle is the center of the bend range. The
  // signed correction can turn a left or right socket within its stops.
  const angle = p.fangAngle ?? 0, c = Math.cos(angle), s = Math.sin(angle);
  const x = axis.ux*c - axis.uy*s, y = axis.ux*s + axis.uy*c;
  const bearing = Math.atan2(x*dy - y*dx, x*dx + y*dy);
  const target = Math.max(-MAX_BEND, Math.min(MAX_BEND, bearing));
  const near = Math.min(1, 4 - Math.sqrt(d2)/(axis.length + axis.tip));
  const blend = Math.min(1,gain) * near * Math.cos(bearing - target);
  if (!(near > 0 && blend > 0)) return command;
  const extension = command + blend * (1 - command);
  const motor = (p.fangSwing ?? 0) * (2*extension - 1);
  setJawSample(body, p, motor + blend * (target - motor));
  return extension;
}
