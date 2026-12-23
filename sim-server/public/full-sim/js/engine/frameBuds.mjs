import { rowOf } from './organPattern.mjs';
// A repeated section can divide at conception. Each participating ray
// uses its own material and direction. No world axis or organ preference.
import { branchGenes, extendSegment } from './branches.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { divideRay } from './frameRay.mjs';
import { RAY_RULES, matchedRows } from './embryonicStroke.mjs';

// The point-add draw is uniform on [chance,1) when ordinary extrusion
// did not fire. Reuse its residual for one opportunity per repeated row.
// A miss or a rejected division consumes no extra draws.
export function varyFrameBuds(body, config, chance, draw) {
  const points = body.blueprintPoints, links = body.blueprintSprings;
  if (body.planChange || !(chance > 0 && chance < 1 && draw >= chance && draw < 1) ||
      points.length+2 > config.GROWTH_MAX_POINTS_PER_CREATURE) return false;
  const groups = [...matchedRows(points,links)].filter(([,members]) => members.length >= 2);
  if (!groups.length) return false;
  const attempt = (draw-chance)/(1-chance);
  const probability = 1 - (1-chance)**groups.length;
  if (attempt >= probability) {
    // One extra mutable site for the number of sectors. Reuse only the
    // residual after all ordinary branch and row opportunities have missed.
    if (!(config.EVOLUTION_RULES >= RAY_RULES) || probability === 1) return false;
    const draw = (attempt - probability) / (1 - probability);
    if (draw >= chance) return false;
    return divideRay(body, config, groups[0][1], draw / chance);
  }
  const pick = attempt/probability*groups.length;
  const [row,members] = groups[Math.floor(pick)];
  const plan = branchGenes(body.growthGenome.growthPlan);
  const fork = pick % 1 >= plan.continuation;
  if (!fork && row === 7) return false;
  if (points.length + members.length > config.GROWTH_MAX_POINTS_PER_CREATURE) return false;

  const next = points.slice(), edges = links.slice();
  // Divide the donor's mass and disk area. The taper gene controls the
  // daughter-to-remainder radius ratio. Never clamp an undersized cell up.
  const fraction = plan.taper**2/(1 + plan.taper**2);
  const clearance = Math.max(1, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR ?? 1);
  for (const {prior,index,edge,key,sign} of members) {
    const dest = key + sign*(fork ? 8 : 1);
    if (points.some(p => p.frameSite === dest)) return false;
    const donor = points[index], base = points[prior];
    const anchor = fork ? prior : index;
    const tip = extendSegment(points[anchor].relX, points[anchor].relY,
      donor.relX-base.relX, donor.relY-base.relY, donor.radius,
      {...plan,bend:sign*plan.bend}, config.GROWTH_DISTANCE_MIN, config.GROWTH_DISTANCE_MAX);
    if (!tip || tip.length > config.NEW_SPRING_REST_LENGTH_MAX) return false;
    next[index] = {...donor, radius:donor.radius*Math.sqrt(1-fraction), mass:donor.mass*(1-fraction)};
    const daughter = newOrganLocus(structuredClone(donor));
    daughter.radius = donor.radius*Math.sqrt(fraction);
    daughter.mass = donor.mass*fraction;
    daughter.frameSite = dest;
    // A fragment of an older row may still occupy this address on other arms.
    if (donor.organRepeat && !points.some(p => p.organRepeat && rowOf(p) === rowOf(daughter)))
      daughter.organRepeat = true;
    daughter.frameBud = true;
    daughter.relX = tip.x;
    daughter.relY = tip.y;
    edges.push({...edge,p1Index:anchor,p2Index:next.length,restLength:tip.length});
    next.push(daughter);
  }
  // Check after all donors have divided so iteration order cannot decide
  // which arms get space. Reject the whole change if even one copy fails.
  for (let i=points.length;i<next.length;i++) {
    const p=next[i];
    for (let j=0;j<i;j++) {
      const q=next[j];
      if (Math.hypot(p.relX-q.relX,p.relY-q.relY) < (p.radius+q.radius)*clearance) return false;
    }
  }
  if (!clearGeometry(next, edges)) return false;
  body.blueprintPoints = next;
  body.blueprintSprings = edges;
  body.planChange = {buds:{row,copies:members.length,fork}};
  return true;
}
