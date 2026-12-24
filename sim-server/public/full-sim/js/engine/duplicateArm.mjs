import { ORGAN_PATTERN_RULES } from './organPattern.mjs';
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';

// Copy a connected part of a private germline mesh. The original tissue
// stays in place, including every bond to the rest of the animal. Only
// the hub (and, for a reflection, its axis neighbor) is shared.
function copyPath(body, config, hub, axis, path, copies) {
  const { blueprintPoints: points, blueprintSprings: springs } = body;
  if (points.length + path.length * (copies - 1) > config.GROWTH_MAX_POINTS_PER_CREATURE) return false;
  const mirrored = axis >= 0,
    origin = points[hub];
  let nx, ny, hand;
  if (mirrored) {
    const x = points[axis].relX - origin.relX,
      y = points[axis].relY - origin.relY;
    const span = Math.hypot(x, y);
    if (!(span > 0)) return false;
    nx = -y / span;
    ny = x / span;
  }
  const next = points.slice(),
    edges = springs.slice();
  const clearance = Math.max(1, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR);
  for (let arm = 1; arm < copies; arm++) {
    const start = next.length,
      angle = (2 * Math.PI * arm) / copies,
      c = Math.cos(angle),
      s = Math.sin(angle);
    for (const i of path) {
      const p = points[i],
        x = p.relX - origin.relX,
        y = p.relY - origin.relY;
      let relX, relY;
      if (mirrored) {
        const offset = x * nx + y * ny;
        hand ??= Math.sign(offset);
        if (!(hand * offset > 0)) return false;
        relX = p.relX - 2 * nx * offset;
        relY = p.relY - 2 * ny * offset;
      } else {
        relX = origin.relX + c * x - s * y;
        relY = origin.relY + s * x + c * y;
      }
      for (const q of next) {
        if ((relX - q.relX) ** 2 + (relY - q.relY) ** 2 < ((p.radius + q.radius) * clearance) ** 2)
          return false;
      }
      const cell = newOrganLocus(structuredClone(p));
      if (mirrored) {
        for (const key of ['fangAngle', 'fangSwing', 'touchTurn']) if (cell[key]) cell[key] *= -1;
      }
      cell.relX = relX;
      cell.relY = relY;
      cell.frameSite = (mirrored ? -1 : 1) * (16 * (arm + 1) + next.length - start + 1);
      next.push(cell);
    }
    function image(i) {
      if (i === hub || i === axis) return i;
      const index = path.indexOf(i);
      return index < 0 ? -1 : start + index;
    }
    for (const edge of springs) {
      const a = image(edge.p1Index),
        b = image(edge.p2Index);
      if (a < 0 || b < 0 || (a < start && b < start)) continue;
      if (
        !(
          edge.restLength >= next[a].radius + next[b].radius &&
          edge.restLength <= config.NEW_SPRING_REST_LENGTH_MAX &&
          edge.stiffness > 0 &&
          edge.damping > 0 &&
          Number.isFinite(edge.stiffness + edge.damping)
        )
      )
        return false;
      edges.push({ ...edge, p1Index: a, p2Index: b });
    }
  }
  if (!clearGeometry(next, edges)) return false;
  // Only now can any existing cell be annotated. Point order and old
  // organ labels survive, so only the additions need new neural channels.
  next[hub].frameSite = 0;
  for (const [i, k] of path.entries()) next[k].frameSite = 17 + i;
  if (config.EVOLUTION_RULES >= ORGAN_PATTERN_RULES) {
    for (const p of next) if (p.frameSite) p.organRepeat = true;
  }
  body.blueprintPoints = next;
  body.blueprintSprings = edges;
  body.planChange = { duplication: { mirrored, copies, rows: path.length } };
  return true;
}

// A single stochastic walk, independent of functional roles and the
// separate symmetry used for postnatal growth. A blocked proposal fails
// even if another site, a shorter walk or fewer copies might have fit.
export function duplicateArm(body, config, rng) {
  const points = body.blueprintPoints,
    plan = body.growthGenome.growthPlan;
  if (body.planChange || points.some((p) => p.frameSite !== undefined || p.segmentSite !== undefined || p.fork) || plan.branchDepthCap < 2)
    return false;
  const graph = points.map(() => []);
  for (const { p1Index: a, p2Index: b } of body.blueprintSprings) {
    graph[a].push(b);
    graph[b].push(a);
  }
  const mirrored = rng() < 0.5;
  const copies = mirrored ? 2 : 2 + Math.floor(4 * rng());
  const starts = [];
  for (let hub = 0; hub < graph.length; hub++)
    for (const to of graph[hub]) {
      if (mirrored) {
        // An edge in exactly one triangle gives a local axis, with
        // the third vertex as the first cell on the source side.
        const shared = graph[hub].filter((i) => graph[to].includes(i));
        if (shared.length === 1) starts.push([hub, to, shared[0]]);
      } else starts.push([hub, -1, to]);
    }
  if (!starts.length) return false;
  const [hub, axis, first] = starts[Math.floor(starts.length * rng())];
  const path = [first];
  const depth = Math.min(4, plan.branchDepthCap);
  while (path.length < depth && (path.length < 2 || rng() < plan.continuation)) {
    const options = graph[path.at(-1)].filter((i) => i !== hub && i !== axis && !path.includes(i));
    if (!options.length) return false;
    path.push(options[Math.floor(rng() * options.length)]);
  }
  return copyPath(body, config, hub, axis, path, copies);
}
