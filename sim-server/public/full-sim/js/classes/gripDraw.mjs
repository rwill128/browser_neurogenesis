import config from '../config.js';
import { grippedAnimal } from '../engine/clasps.mjs';
import { kinReason, sparesKin } from '../engine/kinRecognition.mjs';
import { NodeType as N } from './constants.js';
import { feedingActivity, tissueActivity } from './dyeChemistry.mjs';
import { PURSUIT_RULES } from './motionGene.mjs';

function liveMesh(body) {
  const mesh = new Map();
  for (const p of body.massPoints) if (!p.detached) mesh.set(p, []);
  for (const {p1,p2,detached} of body.springs) {
    if (detached || !mesh.has(p1) || !mesh.has(p2)) continue;
    mesh.get(p1).push(p2);
    mesh.get(p2).push(p1);
  }
  return mesh;
}

// Distance in joints, through the live mesh. A branch unrelated to the
// grip or tooth adds the same distance from both ends, so cancels out.
function distances(start, mesh) {
  const hops = new Map([[start, 0]]);
  for (const [p, d] of hops)
    for (const q of mesh.get(p)) if (!hops.has(q)) hops.set(q, d + 1);
  return hops;
}

// A real animal bond supplies a tactile cue even without distance sensing.
// Use only our own geometry and the partner's identity at the last clasp
// pass. Never read another worker's partly updated positions or reserves.
export function gripDraw(body, g, prey) {
  const grid = body.spatialGrid;
  if (!g.gripDraw || !body.numPredatorNodes || !(config.EVOLUTION_RULES >= PURSUIT_RULES)
      || grid?.omitGripDraw?.(body)) return;
  let paths, mesh;
  for (const p of body.massPoints) {
    if (!(p.adhesion > 0) || p.detached || p.reefContact?.gripped || (p.canBeGrabber && !p.isGrabbing)) continue;
    const partner = grippedAnimal(p);
    if (!partner || !(tissueActivity(p) > 0)) continue;
    mesh ??= liveMesh(body);
    const grip = distances(p, mesh);
    let fang, best = Infinity;
    for (const f of body.massPoints) {
      if (f === p || f.nodeType !== N.PREDATOR || f.thorn || !grip.has(f) || !(feedingActivity(f) > 0)) continue;
      if (f.embedded && f.embedded.id !== partner.id) continue;
      if (sparesKin(f, grid, config.EVOLUTION_RULES) && kinReason(body, partner)) continue;
      const d = Math.hypot(f.pos.x - p.pos.x, f.pos.y - p.pos.y);
      if (!(d > 0)) continue;
      const aimed = prey?.owner === partner && prey.fang === f;
      if (aimed || d < best) { fang = f; best = d; }
      if (aimed) break;
    }
    if (!fang) continue;
    const x = (fang.pos.x - p.pos.x) / best, y = (fang.pos.y - p.pos.y) / best;
    (paths ??= []).push({ partner, fang, grip, tooth: distances(fang, mesh), x, y });
  }
  if (paths) return { body, paths, gain: g.gripDraw };
}

// A shortening joint moves the ends together only to the extent that
// it points along the grip-to-fang axis. Folded-back joints get the
// opposite signal. Keep one bounded command even with several grips.
// Tension, local payment and the possibility of peeling stay in physics.
export function drawExcitation(draw, spring, command) {
  if (spring.detached) return command;
  const { p1: a, p2: b } = spring;
  const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, d = Math.hypot(dx, dy);
  if (!(d > 0)) return command;
  let selected, signal = 0;
  for (const path of draw.paths) {
    const { grip, tooth, x, y } = path;
    if (!grip.has(a) || !grip.has(b)) continue;
    const inward = (grip.get(b) - grip.get(a) + tooth.get(a) - tooth.get(b)) / 2;
    const projection = inward * (x * dx + y * dy) / d;
    if (Math.abs(projection) > Math.abs(signal)) { signal = projection; selected = path; }
  }
  const next = Math.min(1, Math.max(0, command + draw.gain * signal));
  if (next !== command && selected)
    draw.body.spatialGrid?.observeGripDraw?.(draw.body, selected.partner, selected.fang, spring, next - command);
  return next;
}
