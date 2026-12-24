// A daughter cell can form partway along an existing connection. The
// reverse change absorbs a two-link cell into one neighbor. Endpoints,
// material and any control channels on unaffected tissue are preserved.
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';

const distance = (a, b) => Math.hypot(a.relX - b.relX, a.relY - b.relY);

// A shorter segment of the same material has higher axial stiffness.
// Apply the same bounds as the blueprint sanitizer. The ordinary physical
// limits on newborns still apply after expression.
export function segment(s, p1Index, p2Index, t) {
  return {
    ...s,
    p1Index,
    p2Index,
    restLength: t * s.restLength,
    stiffness: Math.min(10000, s.stiffness / t),
    damping: Math.min(50, s.damping / t),
  };
}

function commit(body, points, edges) {
  if (!clearGeometry(points, edges)) return false;
  for (const { p1Index: i, p2Index: j, restLength, stiffness, damping } of edges) {
    if (!(restLength >= points[i].radius + points[j].radius)) return false;
    if (![restLength, stiffness, damping].every(Number.isFinite)) return false;
  }
  body.blueprintPoints = points;
  body.blueprintSprings = edges;
  return true;
}

// Use a private proposal. Daughter and donor share the original area and
// mass. Divide both the actual span and unloaded length in the same ratio.
// Both segments retain the original role and contraction fraction.
// Existing neural layout code assigns a new strain sensor to each one.
export function divideLink(body, link, reverse, fraction, config) {
  const points = body.blueprintPoints,
    edges = body.blueprintSprings;
  const s = edges[link],
    k = points.length;
  if (!s || k >= config.GROWTH_MAX_POINTS_PER_CREATURE || !(fraction > 0 && fraction < 1)) return false;
  const i = reverse ? s.p2Index : s.p1Index,
    j = reverse ? s.p1Index : s.p2Index;
  const a = points[i],
    b = points[j];
  const remaining = a.radius * Math.sqrt(1 - fraction);
  const radius = a.radius * Math.sqrt(fraction);
  const span = Math.min(distance(a, b), s.restLength);
  if (!(span >= remaining + 2 * radius + b.radius)) return false;
  // Equal clearance at the two ends, including the smaller donor radius.
  const t = 0.5 + (remaining - b.radius) / (2 * span);
  if (Math.max(t, 1 - t) * s.restLength > config.NEW_SPRING_REST_LENGTH_MAX) return false;
  const next = points.slice(),
    links = edges.slice();
  next[i] = { ...a, radius: remaining, mass: a.mass * (1 - fraction) };
  const daughter = newOrganLocus(structuredClone(a));
  daughter.radius = radius;
  daughter.mass = a.mass * fraction;
  daughter.relX = a.relX + t * (b.relX - a.relX);
  daughter.relY = a.relY + t * (b.relY - a.relY);
  // Match the margin used on new branch tissue. Checking only hard
  // overlap at rest makes the joint pinch as soon as either link shortens.
  const clearance = Math.max(1, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR ?? 1);
  for (const p of next) {
    if (distance(p, daughter) < clearance * (p.radius + radius)) return false;
  }
  next.push(daughter);
  links[link] = segment(s, i, k, t);
  links.push(segment(s, k, j, 1 - t));
  return commit(body, next, links);
}

function jointSites(body) {
  const list = body.blueprintPoints.map(() => []);
  for (const s of body.blueprintSprings) {
    list[s.p1Index].push(s.p2Index);
    list[s.p2Index].push(s.p1Index);
  }
  const sites = [];
  for (let i = 0; i < list.length; ++i) {
    const [a, b] = list[i];
    if (list[i].length === 2 && !list[a].includes(b)) sites.push(i);
  }
  return sites;
}

// The recipient keeps its organ role and its link's actuation genes.
// Merge the serial compliances. Shortening a bent path to the chord
// preserves the aggregate rest-to-span ratio and cannot add length.
export function fuseJoint(body, site, reverse, config) {
  const points = body.blueprintPoints,
    edges = body.blueprintSprings;
  if (!points[site] || points.length <= config.OFFSPRING_MIN_BLUEPRINT_POINTS) return false;
  const pair = edges.filter((e) => e.p1Index === site || e.p2Index === site);
  if (pair.length !== 2) return false;
  if (reverse) pair.reverse();
  const [i, j] = pair.map((s) => (s.p1Index === site ? s.p2Index : s.p1Index));
  if (
    i === j ||
    edges.some((s) => (s.p1Index === i && s.p2Index === j) || (s.p1Index === j && s.p2Index === i))
  )
    return false;
  const a = points[i],
    b = points[j],
    c = points[site];
  const restLength =
    ((pair[0].restLength + pair[1].restLength) * distance(a, b)) / (distance(a, c) + distance(c, b));
  if (!(restLength > 0 && restLength <= config.NEW_SPRING_REST_LENGTH_MAX)) return false;
  const series = (key) => 1 / (1 / pair[0][key] + 1 / pair[1][key]);
  const stiffness = Math.max(100, series('stiffness')),
    damping = Math.max(0.1, series('damping'));
  const next = points.slice(),
    links = [];
  next[i] = { ...a, radius: Math.hypot(a.radius, c.radius), mass: a.mass + c.mass };
  next.splice(site, 1);
  const move = (k) => (k > site ? k - 1 : k);
  for (const s of edges) {
    if (s === pair[1]) continue;
    if (s === pair[0])
      links.push({ ...s, p1Index: move(i), p2Index: move(j), restLength, stiffness, damping });
    else links.push({ ...s, p1Index: move(s.p1Index), p2Index: move(s.p2Index) });
  }
  return commit(body, next, links);
}

// Sample one site, with no search for a more favorable outcome on failure.
// A blocked proposal has no effect on the inherited structure.
export function varyJoints(body, config, rng) {
  const chance = config.GLOBAL_MUTATION_RATE_MODIFIER * config.MUTATION_CHANCE_BOOL;
  if (!(chance > 0) || rng() >= chance) return;
  const reverse = rng() < 0.5;
  if (rng() < 0.5) {
    const link = Math.floor(rng() * body.blueprintSprings.length);
    const changed = divideLink(body, link, reverse, 0.25 + 0.5 * rng(), config);
    body._bumpMutationStat(changed ? 'linkDivided' : 'divisionBlocked');
    if (changed) (body.planChange ??= {}).division = body.blueprintPoints.length - 1;
  } else {
    const sites = jointSites(body);
    if (!sites.length) return;
    const site = sites[Math.floor(rng() * sites.length)];
    const changed = fuseJoint(body, site, reverse, config);
    body._bumpMutationStat(changed ? 'jointFused' : 'fusionBlocked');
    if (changed) (body.planChange ??= {}).fusion = true;
  }
}
