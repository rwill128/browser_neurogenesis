import { spendLocal } from './localEnergy.mjs';
import { linkRadius } from './linkTissue.mjs';
import { REPAIR_DELAY } from '../classes/livingSurface.mjs';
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
  const section = (edge.girth === undefined ? Math.min(edge.p1.radius, edge.p2.radius) :
    linkRadius(edge)/.215) * Math.sqrt(edge.stiffness/160);
  const dose = load.cutWork / (.0025 * load.width * Math.max(.5, section));
  const injury = (.43 + .32 * facing) * -Math.expm1(-dose);
  const prior = edge.fray ?? 0;
  const next = prior + (1-prior) * injury;
  if (!(next-prior > 1e-5)) return;
  if (edge.girth !== undefined && injury > prior) edge.frayAt = edge.p1 === target ? 0 : 1;
  edge.fray = next;
  grid.observeJointWound?.(body, target, edge, prior, load);
}

// A blow across a shaft can go all the way through it. Work per unit of
// cut area is in the solver's mass/tick² units. The damaged section costs
// less to finish cutting. Keep the deepest notch on each spring. Two hits
// far apart cannot add up to a complete cut at either location.
const FIBER_WORK = .05;
export function woundSpan(body, edge, t, load, grid) {
  const near = t <= .5 ? edge.p1 : edge.p2;
  if (!(load.cutWork > 0 && load.width > 0) || grid.omitJointWound?.(body,near,edge)) return;
  const prior = edge.fray ?? 0;
  const dose = load.cutWork / (FIBER_WORK * load.width * 2 * linkRadius(edge));
  const distance = Math.abs((edge.frayAt ?? t)-t) * edge.restLength;
  const overlap = Math.max(0,1-distance/load.width);
  const next = Math.min(1, prior*overlap + dose);
  if (!(next-prior > 1e-5)) return;
  edge.fray = next;
  edge.frayAt = t;
  grid.observeJointWound?.(body,near,edge,prior,load);
}

// The remaining fibers must bear a tensile load with a growing stress
// concentration at the notch. Compression cannot open a tear. Compare at
// the end of a full physics step, independent of subdivision count.
export function tearRatio(edge) {
  const { p1, p2, restLength, fray } = edge;
  if (!(fray > 0 && restLength > 0)) return 0;
  // A fully cut link no longer needs a stretching force. Defer the
  // topology edit to the same pass as all other fractures.
  if (edge.girth !== undefined && fray >= 1) return Number.MAX_VALUE;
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
    if (!(edge.fray > 0 || edge.coat < edge.armor) || edge.detached || edge.p1.detached || edge.p2.detached) continue;
    const ratio = tearRatio(edge);
    if (ratio >= 1) {
      if (!worst || ratio > peak) { worst = edge; peak = ratio; }
      continue;
    }
    if (edge.coat < edge.armor && (body.spatialGrid?.surfaceTick === undefined ||
        body.spatialGrid.surfaceTick - edge.cutTick > REPAIR_DELAY)) {
      const price = (1 + 2*(body.surfaceGenes?.hardness ?? 0))*linkRadius(edge)*edge.restLength;
      const half = (edge.armor-edge.coat)/2;
      const repaired = mend(body,edge.p1,half,price,dt)+mend(body,edge.p2,half,price,dt);
      edge.coat = Math.min(edge.armor,edge.coat+repaired);
    }
    if (!(edge.fray > 0)) continue;
    const price = 2 + .6*edge.restLength;
    const half = edge.fray / 2;
    const repaired = mend(body, edge.p1, half, price, dt) + mend(body, edge.p2, half, price, dt);
    edge.fray = Math.max(0, edge.fray-repaired);
  }
  return worst;
}
