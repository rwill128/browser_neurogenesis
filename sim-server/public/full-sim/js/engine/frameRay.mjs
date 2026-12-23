// Increase radial order by one. Work in the animal's rest coordinates.
// Rotate entire rays around the same hub, preserving bends, missing sites,
// organ identities and pre-existing deviations from equal spacing.
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { LINK_RULES } from './linkTissue.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';

const distance = (a, b) => Math.hypot(a.relX - b.relX, a.relY - b.relY);
const tau = 2 * Math.PI;

function rotate(p, hub, angle) {
  const x = p.relX - hub.relX, y = p.relY - hub.relY;
  const c = Math.cos(angle), s = Math.sin(angle);
  p.relX = hub.relX + c * x - s * y;
  p.relY = hub.relY + s * x + c * y;
}

// linked is the second row returned by matchedRows. Requiring the entire
// ring to reach that far avoids rebuilding a missing arm from its label.
export function divideRay(body, config, linked, pick) {
  const points = body.blueprintPoints, links = body.blueprintSprings;
  const n = linked?.length ?? 0;
  if (body.planChange || n < 2 || n >= 8 || !(pick >= 0 && pick < 1)) return false;
  const center = points.findIndex(p => p.frameSite === 0);
  if (center < 0 || points.some(p => p.frameSite < 0 || (p.frameSite >> 4) > n)) return false;
  const hub = points[center], donor = linked[Math.floor(pick * n)].prior;
  const source = points[donor].frameSite >> 4;
  const sector = points.flatMap((p, i) => (p.frameSite >> 4) === source ? [i] : []);
  if (sector.length + points.length > config.GROWTH_MAX_POINTS_PER_CREATURE) return false;
  // Copy only one connected piece, including any side branches.
  const reached = new Set([donor]);
  for (let size = 0; size !== reached.size;) {
    size = reached.size;
    for (const { p1Index: a, p2Index: b } of links) {
      if (reached.has(a) && sector.includes(b)) reached.add(b);
      if (reached.has(b) && sector.includes(a)) reached.add(a);
    }
  }
  if (reached.size !== sector.length) return false;

  // The two halves straddle the old bearing. Move each other ray by its
  // share of the smaller angular interval. Sort actual bearings rather
  // than renumbering material sites after each duplication.
  const bearing = i => Math.atan2(points[i].relY - hub.relY, points[i].relX - hub.relX);
  const start = bearing(donor);
  const order = linked.map(({ prior }) => prior).sort((i, j) =>
    (bearing(i) - start + tau) % tau - (bearing(j) - start + tau) % tau);
  const half = Math.PI / (n + 1);
  const turn = new Map(order.map((i, k) => [points[i].frameSite >> 4, half * (1 - 2 * k / n)]));
  const previous = order.at(-1);
  const next = points.map(p => {
    const angle = turn.get(p.frameSite >> 4);
    if (angle === undefined) return p;
    const q = { ...p };
    rotate(q, hub, angle);
    return q;
  });
  const images = new Map([[center, center]]);
  for (const i of sector) {
    const p = next[i];
    p.radius /= Math.SQRT2;
    p.mass /= 2;
    if (p.mass < .1 || p.radius < .5) return false;
    const copy = newOrganLocus(structuredClone(points[i]));
    copy.mass = p.mass;
    copy.radius = p.radius;
    copy.frameRay = true;
    copy.frameSite = 16 * (n + 1) + (p.frameSite & 15);
    if (p.organRepeat) copy.organRepeat = true;
    rotate(copy, hub, -half);
    images.set(i, next.length);
    next.push(copy);
  }

  // Keep strain across sectors. Split a shoulder brace or an outer band
  // at the corresponding new site, carrying its tissue on both sides.
  const edges = [];
  function add(edge, i, j) {
    const before = distance(points[edge.p1Index], points[edge.p2Index]);
    const after = distance(next[i], next[j]);
    const length = Math.abs(after - before) < 1e-10 ? edge.restLength : edge.restLength * after / before;
    if (!(length >= 1 && length >= next[i].radius + next[j].radius &&
          length <= Math.max(edge.restLength, config.NEW_SPRING_REST_LENGTH_MAX))) return false;
    edges.push({ ...edge, p1Index: i, p2Index: j, restLength: length });
    return true;
  }
  for (const edge of links) {
    const a = edge.p1Index, b = edge.p2Index;
    let joint = (a === donor && b === previous) || (b === donor && a === previous)
      ? images.get(donor) : undefined;
    if (config.EVOLUTION_RULES >= LINK_RULES && joint === undefined) {
      const i = images.has(a) ? a : b, j = i === a ? b : a;
      const row = points[i].frameSite & 15;
      if (row >= 2 && row <= 7 && (points[j].frameSite & 15) === row &&
          (points[j].frameSite >> 4) === (points[previous].frameSite >> 4)) joint = images.get(i);
    }
    if (joint !== undefined) {
      if (!add(edge, a, joint) || !add(edge, joint, b)) return false;
    } else {
      if (!add(edge, a, b)) return false;
      if (images.has(a) && images.has(b) && !add(edge, images.get(a), images.get(b))) return false;
    }
  }
  const clearance = Math.max(1, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR ?? 1);
  for (let i = points.length; i < next.length; i++) {
    for (let j = 0; j < i; j++) {
      if (distance(next[i], next[j]) < clearance * (next[i].radius + next[j].radius)) return false;
    }
  }
  if (!clearGeometry(next, edges)) return false;
  body.blueprintPoints = next;
  body.blueprintSprings = edges;
  body.planChange = { ray: { from: n, to: n + 1, source, cells: sector.length } };
  return true;
}
