// A full tick of fluid, metabolism, sensing and actuation can span several
// mechanical steps of a light, stiff mesh. Only internal loads are re-sampled.
export const ELASTIC_RULES = 82;
const index = new Map();
let stiffness = new Float64Array(32);
let damping = new Float64Array(32);
const margin = 3.2;
const limit = 64;

export function elasticSteps(body, dt, maxWeight = Infinity, maxDegreePerMass = Infinity) {
  // The fluid pass already touches every point and link. Two endpoints
  // with the worst possible loads still fit in one step for most bodies.
  if (2 * dt * dt * maxWeight * maxDegreePerMass <= margin) return 1;
  const edges = body.springs;
  if (!edges.length) return 1;
  const count = body.massPoints.length;
  if (count > stiffness.length) {
    stiffness = new Float64Array(2 * count);
    damping = new Float64Array(2 * count);
  }
  for (let i = 0; i < count; i++) {
    index.set(body.massPoints[i], i);
    stiffness[i] = damping[i] = 0;
  }
  for (const edge of edges) {
    const i = index.get(edge.p1),
      j = index.get(edge.p2);
    stiffness[i] += edge.stiffness;
    stiffness[j] += edge.stiffness;
    damping[i] += edge.dampingFactor;
    damping[j] += edge.dampingFactor;
  }

  // The nonzero squared frequencies of M^-1 B K B^T are those of
  // B^T M^-1 B K (one row per link). Unit directions have dot product
  // at most one in magnitude. The absolute row sum is bounded by the
  // incident stiffness at each endpoint divided by its own mass.
  // For damped Verlet with n equal subdivisions, require
  // dt² (K + 2 n D) < 4 n² in these mass-normalized units. D acts
  // on *full-tick* displacement. Use a margin for changes in geometry.
  let n = 1;
  const scale = (dt * dt) / margin;
  for (const { p1, p2 } of edges) {
    const a = p1.isFixed ? 0 : p1.invMass;
    const b = p2.isFixed ? 0 : p2.invMass;
    const i = index.get(p1),
      j = index.get(p2);
    const k = scale * (a * stiffness[i] + b * stiffness[j]);
    const d = scale * (a * damping[i] + b * damping[j]);
    if (k + 2 * n * d > n * n) {
      n = Math.ceil(d + Math.sqrt(d * d + k));
      if (n >= limit) break;
    }
  }
  index.clear();
  return Math.min(limit, n);
}

// Reused only during one synchronous body update. Never retain an organism
// or put intermediate solver state into a checkpoint.
let loads = new Float64Array(32);
export function advanceElastic(body, dt, n, terrain) {
  const points = body.massPoints;
  if (loads.length < 2 * points.length) loads = new Float64Array(4 * points.length);
  let i = 0;
  for (const p of points) {
    loads[i++] = p.force.x;
    loads[i++] = p.force.y;
    p.prevPos.x = p.pos.x - (p.pos.x - p.prevPos.x) / n;
    p.prevPos.y = p.pos.y - (p.pos.y - p.prevPos.y) / n;
  }
  const h = dt / n;
  for (let j = 0; j < n; j++) {
    if (j) {
      i = 0;
      for (const p of points) {
        p.force.x = loads[i++];
        p.force.y = loads[i++];
      }
    }
    body._advanceMesh(h, n, j === 0, terrain);
    if (body.isUnstable) break;
  }
  for (const p of points) {
    p.prevPos.x = p.pos.x - (p.pos.x - p.prevPos.x) * n;
    p.prevPos.y = p.pos.y - (p.pos.y - p.prevPos.y) * n;
  }
}
