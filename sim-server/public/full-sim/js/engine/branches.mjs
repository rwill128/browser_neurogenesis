import { maxSections, SEGMENT_RULES } from './segmentPlan.mjs';
import { canAttach } from './inheritedGeometry.mjs';
import { newOrganLocus } from '../classes/neuralInheritance.mjs';

// A repeated segment is defined relative to the incoming edge, never to a
// compass direction. These genes describe geometry only. They carry no
// motor patterns, environmental preferences or prescribed tissue types.
const traits = [
  ['bend', -Math.PI / 2, Math.PI / 2, 0],
  ['extension', 0.72, 1.55, 1],
  ['taper', 0.68, 1.18, 1],
  ['continuation', 0, 1, 0.5],
];
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

export function seedBranches(population, rng, rules) {
  for (const body of population) {
    const plan = body.growthGenome.growthPlan;
    for (const [key, low, high] of traits) plan[key] = low + rng() * (high - low);
  }
  // Use the branch-only stream after all preexisting founder traits.
  if (rules >= 41) for (const body of population) {
    // One draw for the material expressed by future one-link buds. Keep
    // the founder frame, later site affinities and original saves intact.
    // Mutation can still clamp to zero, leaving a genuinely free joint.
    const material = rng();
    body.growthGenome.growthPlan.bending = rules >= 144 ? material : Math.max(0, 2 * material - 1);
    // Founder frames are triangulated. A latent material can be expressed
    // later, if a descendant exposes a joint by changing its geometry.
    for (const point of body.blueprintPoints) {
      // An articulated starting frame already has live material. Do not
      // replace its rest properties after the joints have been assembled.
      if (rules < 87 || point.bending === undefined) point.bending = Math.max(0, 2 * rng() - 1);
    }
  }
  // The founder branch stream is private. Append only, preserving all
  // earlier anatomy, event draws and the independent placement stream.
  if (rules >= 67) for (const body of population) {
    for (const op of body.growthGenome.growthProgram) {
      if (op.op === 'GROW' && op.site) op.site.anchorAffinity = rng();
    }
  }
}

export function branchGenes(plan) {
  const result = {};
  for (const [key, low, high, fallback] of traits) {
    result[key] = Number.isFinite(plan[key]) ? clamp(plan[key], low, high) : fallback;
  }
  return result;
}

export function mutateBranchGenes(plan, chance, magnitude, rng) {
  let changed = false;
  for (const [key, low, high] of traits) {
    if (rng() >= chance) continue;
    const old = plan[key];
    plan[key] = clamp(old + (rng() - 0.5) * magnitude * (high - low), low, high);
    if (plan[key] !== old) changed = true;
  }
  return changed;
}

export function extendSegment(x, y, dx, dy, radius, plan, minLength, maxLength, lengthScale = 1) {
  const incoming = Math.hypot(dx, dy);
  if (!(incoming > 1e-6)) return null;
  const length = clamp(incoming * plan.extension, minLength, maxLength);
  const cos = (Math.cos(plan.bend) * length) / incoming;
  const sin = (Math.sin(plan.bend) * length) / incoming;
  return {
    x: x + cos * dx - sin * dy,
    y: y + sin * dx + cos * dy,
    radius: clamp(radius * plan.taper, 0.5 * lengthScale, 12 * lengthScale),
    length,
  };
}

// Do not extrude a rod through existing tissue or across an unrelated
// spring. Once born, its shape is governed by the ordinary physics solver.
function fits(points, edges, anchor, tip, clearance) {
  const a = points[anchor];
  const vx = tip.x - a.relX,
    vy = tip.y - a.relY;
  const l2 = vx * vx + vy * vy;
  for (let i = 0; i < points.length; i++) {
    const q = points[i];
    const x = q.relX - a.relX,
      y = q.relY - a.relY;
    if ((x - vx) ** 2 + (y - vy) ** 2 < ((q.radius + tip.radius) * clearance) ** 2) return false;
    if (i === anchor) continue;
    const t = clamp((x * vx + y * vy) / l2, 0, 1);
    if ((x - vx * t) ** 2 + (y - vy * t) ** 2 < q.radius ** 2) return false;
  }
  for (const { p1Index: i, p2Index: j } of edges) {
    if (i === anchor || j === anchor) continue;
    const x = points[i].relX - a.relX,
      y = points[i].relY - a.relY;
    const dx = points[j].relX - points[i].relX,
      dy = points[j].relY - points[i].relY;
    const cross = vx * dy - vy * dx;
    if (Math.abs(cross) < 1e-9) continue;
    const t = (x * dy - y * dx) / cross,
      u = (x * vy - y * vx) / cross;
    if (t > 0 && t < 1 && u > 0 && u < 1) return false;
  }
  return true;
}

// Repeat local cell and spring genes as an articulated chain. A site is
// tried at most once in each direction. A collision terminates repetition.
// No live state, experience, velocity or neural parameter is duplicated.
export function duplicateBranch(body, config, rng) {
  const points = body.blueprintPoints,
    edges = body.blueprintSprings;
  const plan = body.growthGenome.growthPlan;
  const limit = Math.min(plan.branchDepthCap, config.GROWTH_MAX_POINTS_PER_CREATURE - points.length);
  if (limit <= 0 || !edges.length) return 0;
  const choices = 2 * edges.length;
  const start = Math.floor(rng() * choices);
  for (let k = 0; k < choices; k++) {
    const direction = (start + k) % choices;
    const source = edges[direction >> 1];
    let from = direction % 2 ? source.p1Index : source.p2Index;
    let anchor = direction % 2 ? source.p2Index : source.p1Index;
    const base = anchor;
    let count = 0;
    while (count < limit) {
      const p = points[anchor],
        q = points[from];
      const tip = extendSegment(
        p.relX,
        p.relY,
        p.relX - q.relX,
        p.relY - q.relY,
        p.radius,
        plan,
        config.GROWTH_DISTANCE_MIN,
        config.GROWTH_DISTANCE_MAX,
      );
      if (!tip || !fits(points, edges, anchor, tip, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR)) break;
      if (config.EVOLUTION_RULES >= 28 &&
          !canAttach(points,edges,{relX:tip.x,relY:tip.y,radius:tip.radius},[anchor])) break;
      const cell = newOrganLocus(structuredClone(p));
      cell.relX = tip.x;
      cell.relY = tip.y;
      cell.radius = tip.radius;
      cell.mass = clamp(p.mass * (tip.radius / p.radius) ** 2, 0.1, 2.5);
      const index = points.push(cell) - 1;
      edges.push({ ...source, p1Index: anchor, p2Index: index, restLength: tip.length });
      count++;
      if (count === limit || rng() >= plan.continuation) break;
      from = anchor;
      anchor = index;
    }
    // A chain of copied cells already has an order and the same tissue
    // at each position. Let it found a new axis without displacing any
    // inherited radial or longitudinal organization.
    if (count >= 2 && count < maxSections(config.EVOLUTION_RULES) && config.EVOLUTION_RULES >= SEGMENT_RULES && config.VARY_ANATOMY &&
        !points.some(p=>p.frameSite!==undefined || p.segmentSite!==undefined || p.fork)) {
      for (let j=0; j<=count; j++) {
        const p=points[j ? points.length-count+j-1 : base];
        p.segmentSite=8*(j+1);
        p.segmentGroup=j===0 ? 1 : j===count ? 3 : 2;
        p.organRepeat=true;
      }
    }
    if (count) return count;
  }
  return 0;
}
