import { meshClear, STRUT_RADIUS } from './meshClearance.mjs';

const live = p => p && !p.detached && Number.isFinite(p.pos?.x) && Number.isFinite(p.pos?.y)
  && Number.isFinite(p.radius) && p.radius > 0;

// A closing link occupies the same capsule as a moving strut. The animal
// already spans periodic seams in continuous coordinates. Only the exterior
// queries below need periodic images.
export function blockedSpan(body, p, q, space, reefs) {
  const a = p.pos, b = q.pos, dx = b.x - a.x, dy = b.y - a.y, d2 = dx*dx + dy*dy;
  const width = STRUT_RADIUS * Math.min(p.radius, q.radius);
  const rest = { massPoints: body.massPoints.filter(cell => cell !== p && cell !== q), springs: [] };
  for (const link of body.springs) {
    const { p1, p2 } = link;
    const pin = p1 === p || p1 === q ? p1 : p2 === p || p2 === q ? p2 : null;
    if (pin) {
      // Shared pins are fine, two coincident rods leaving a pin are not.
      const end = (p1 === pin ? p2 : p1).pos;
      const x = end.x - pin.pos.x, y = end.y - pin.pos.y;
      if (x*dy === y*dx && (x*dx + y*dy) * (pin === p ? 1 : -1) > 0) return 'self';
    } else rest.springs.push(link);
  }
  const span = { massPoints: [p,q], springs: [{ p1:p, p2:q }] };
  if (!meshClear(span, rest)) return 'self';
  if (reefs) {
    const rocks = reefs.visible(Math.min(a.x,b.x)-width, Math.min(a.y,b.y)-width,
      Math.max(a.x,b.x)+width, Math.max(a.y,b.y)+width);
    for (const {x,y,radius} of rocks) {
      const t = Math.max(0, Math.min(1, ((x-a.x)*dx + (y-a.y)*dy) / d2));
      if ((a.x + t*dx - x)**2 + (a.y + t*dy - y)**2 < (radius + width)**2) return 'rock';
    }
  }
  // Reuse the growth queries for this strut AND its existing terminal
  // disk. A tip already crowded by a neighbor can be refused. No new
  // disk is created or reserved. Pending births and live bodies are
  // disjoint here, the latter query excludes the growing body.
  const anchors = [p];
  if (!space.clearNewLinks(body, anchors, b.x, b.y, q.radius)) return 'pending';
  if (!space.clearLiveLinks(body, anchors, b.x, b.y, q.radius)) return 'live';
  return null;
}

// Query once at the end of elongation, before the next bud emerges.
// Return live references only to the caller. No energy, RNG or mesh edits.
// A reused experiment report describes this call only. If all candidates
// fail clearance, code gives the nearest candidate's obstruction.
export function closingSpan(body, active, reach, config, reefs, report = null, space = body.spatialGrid?.growthSpace) {
  if (report) Object.assign(report, { code: null, neighbors: 0, inRange: 0, tried: 0 });
  function reject(code) {
    if (report) report.code = code;
    return null;
  }
  const scale = config.BODY_LENGTH_SCALE ?? 1;
  const min = config.GROWTH_DISTANCE_MIN * scale, max = Math.min(reach, config.GROWTH_DISTANCE_MAX) * scale;
  if (!Number.isFinite(reach) || !(max >= min)) return reject('reach');
  if (!(active?.seconds > 0 && active.elapsed === active.seconds)) return reject('growing');
  if (active.rods?.length !== 1) return reject('multiple');
  const stem = active.rods[0].s, root = stem?.p1, tip = active.point;
  const { massPoints, springs } = body;
  if (body.isUnstable || !live(root) || !live(tip) || root === tip || stem.p2 !== tip ||
      stem.detached || !massPoints.includes(root) || !massPoints.includes(tip) || !springs.includes(stem))
    return reject('detached');

  // Consider only the other ends of the root's present spokes. No age,
  // identity, role or hypothetical loss enters the ordering.
  const candidates = [];
  let neighbors = 0;
  for (const spoke of springs) {
    if (spoke === stem || spoke.detached) continue;
    if (spoke.p1 === tip || spoke.p2 === tip) return reject('attached');
    const p = spoke.p1 === root ? spoke.p2 : spoke.p2 === root ? spoke.p1 : null;
    if (!live(p) || p === root || !massPoints.includes(p)) continue;
    neighbors++;
    const dx = p.pos.x - tip.pos.x, dy = p.pos.y - tip.pos.y;
    const length = Math.sqrt(dx*dx + dy*dy);
    if (length >= min && length <= max && length > p.radius + tip.radius)
      candidates.push({p1:p, p2:tip, root, stem, spoke, length});
  }
  if (report) Object.assign(report, { neighbors, inRange: candidates.length });
  if (!neighbors) return reject('isolated');
  if (!candidates.length) return reject('range');
  if (!space?.clearNewLinks || !space.clearLiveLinks) return reject('space');
  // Stable sort leaves exact ties in physical spring order.
  candidates.sort((a,b) => a.length - b.length);
  let first;
  for (const candidate of candidates) {
    if (report) report.tried++;
    const code = blockedSpan(body, candidate.p1, tip, space, reefs);
    if (!code) {
      if (report) report.code = 'clear';
      return candidate;
    }
    first ??= code;
  }
  return reject(first);
}
