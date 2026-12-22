import { spendLocal } from './localEnergy.mjs';
import { expressedRenewal } from '../classes/renewal.mjs';

export const FRACTURE_RULES = 169;

// Damage is a fraction of load-bearing fibers on a physical link. No
// target search outside this cell's incident links. The outward normal of
// the puncture is -n. An impact on the other side can still nick the
// neck, but it cannot spend the same work on all the radiating branches.
export function woundJoint(body, target, load, grid) {
  if (!(load.cutWork > 0 && load.width > 0) || !body.springs.length) return;
  let edge, facing = -Infinity;
  for (const s of body.springs) {
    const q = s.p1 === target ? s.p2 : s.p2 === target ? s.p1 : null;
    if (!q || q.detached || s.detached || s.isRigid) continue;
    const dx = q.pos.x-target.pos.x, dy = q.pos.y-target.pos.y;
    const d = Math.sqrt(dx*dx + dy*dy);
    if (!(d > 0)) continue;
    const dot = -(dx*load.nx + dy*load.ny) / d;
    if (dot > facing) { edge = s; facing = dot; }
  }
  if (!edge || grid.omitJointWound?.(body, target, edge)) return;
  const section = Math.min(edge.p1.radius, edge.p2.radius) * Math.sqrt(edge.stiffness/160);
  const dose = load.cutWork / (.0025 * load.width * Math.max(.5, section));
  const injury = (.43 + .32 * facing) * -Math.expm1(-dose);
  const prior = edge.fray ?? 0;
  const next = prior + (1-prior) * injury;
  if (!(next-prior > 1e-5)) return;
  edge.fray = next;
  grid.observeJointWound?.(body, target, edge, prior, load);
}

// The remaining fibers must bear a tensile load with a growing stress
// concentration at the notch. Compression cannot open a tear. Compare at
// the end of a full physics step, independent of subdivision count.
export function tearRatio(edge) {
  const { p1, p2, restLength, fray } = edge;
  if (!(fray > 0 && restLength > 0)) return 0;
  const dx = p1.pos.x-p2.pos.x, dy = p1.pos.y-p2.pos.y;
  const limit = .002 + .19*(1-fray)**2;
  return Math.max(0, Math.sqrt(dx*dx+dy*dy)/restLength-1)/limit;
}

function mend(body, point, amount, price, dt) {
  const renewal = expressedRenewal(body.surfaceGenes?.renewal ?? 0, point.renewalBias ?? 0);
  const supply = Math.min(point.localReserve ?? 0, body.creatureEnergy);
  if (!(supply > 0)) return 0;
  const step = dt * (.024 + .12*renewal) * Math.min(1, supply/20);
  const cost = Math.min(supply, Math.min(step, amount)*price);
  if (!(cost > 0)) return 0;
  body.creatureEnergy -= spendLocal(body, point, cost);
  return cost/price;
}

// One topology edit per body per step. If a cut sheds a whole branch,
// the next test must run on what is still attached. Both living ends can
// mend a partial injury. A depleted end contributes nothing.
export function advanceWounds(body, dt) {
  let worst, peak = 1;
  for (const edge of body.springs) {
    if (!(edge.fray > 0) || edge.detached || edge.p1.detached || edge.p2.detached) continue;
    const ratio = tearRatio(edge);
    if (ratio >= 1) {
      if (!worst || ratio > peak) { worst = edge; peak = ratio; }
      continue;
    }
    const price = 2 + .6*edge.restLength;
    const half = edge.fray / 2;
    const repaired = mend(body, edge.p1, half, price, dt) + mend(body, edge.p2, half, price, dt);
    edge.fray = Math.max(0, edge.fray-repaired);
  }
  return worst;
}
