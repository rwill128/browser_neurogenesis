import { frameSite, strokePath } from './embryonicStroke.mjs';

// A second connection cannot stand in for a missing original shaft.
// Springs are undirected even when a saved array has been reordered.
function uniqueRod(edges, a, b, plan) {
  let found;
  for (const s of edges) {
    if (!s) continue;
    const p = plan ? s.p1Index : s.p1;
    const q = plan ? s.p2Index : s.p2;
    if ((p === a && q === b) || (p === b && q === a)) {
      if (found || s.detached || s.closingSite != null) return null;
      found = s;
    }
  }
  return found;
}

// Trace the whole set or leave the caller to choose its fallback. This
// resolves attachment and orientation only. Placement still tests the
// resulting cells one tier at a time, in the usual sector and hand order.
export function mountedStroke(body, g, mount) {
  return resolveMount(body, g, mount, false);
}

// The finder checks the same live rods and bearings. It never needs the
// proposed path coordinates, and a match says nothing about clearance.
export function hasMountedRoots(body, g, mount) {
  return resolveMount(body, g, mount, true) === true;
}

function resolveMount(body, g, mount, probe) {
  const { row, angle } = mount ?? {};
  if (!Number.isInteger(row) || row < 1 || row > 7 || !Number.isFinite(angle) || Math.abs(angle) > Math.PI)
    return null;
  if (!Number.isInteger(g?.order) || typeof g.reflect !== 'boolean' ||
      !Number.isInteger(g.segments) || g.segments < 1 || g.segments > 6 ||
      !(g.pitch > 0 && g.width > 0 && g.taper > 0) ||
      !Number.isFinite(g.pitch + g.width + g.taper + g.turn)) return null;
  const copies = g.order * (g.reflect ? 2 : 1);
  const plan = body?.blueprintPoints;
  if (copies < 2 || copies > 8 || !plan?.length || !body.blueprintSprings?.length ||
      !body.massPoints?.length || !body.springs?.length) return null;

  // Signed addresses specify copy order even if bent arms cross. The
  // high bit of a site's low nibble denotes its fork, never its shaft.
  const sites = new Map(), loci = new Set(), live = new Map();
  for (let i = 0; i < plan.length; i++) {
    const { frameSite: key, policyLocus: locus } = plan[i] ?? {};
    if (locus != null) {
      if (loci.has(locus)) return null;
      loci.add(locus);
    }
    if (key === undefined) continue;
    if (!frameSite(key)) return null;
    const address = Math.abs(key), ray = address >> 4;
    const reflected = g.reflect && ray > 0 && ray % 2 === 0;
    if (sites.has(address) || ray > copies || (key < 0) !== reflected ||
        typeof locus !== 'string' || !locus.startsWith('locus/')) return null;
    sites.set(address, i);
  }
  for (const p of body.massPoints) {
    if (!loci.has(p?.policyOrigin)) continue;
    if (live.has(p.policyOrigin)) return null;
    live.set(p.policyOrigin, p);
  }
  const point = i => live.get(plan[i]?.policyLocus);
  const valid = p => !p?.detached && Number.isFinite(p?.pos?.x) && Number.isFinite(p.pos.y);
  const hub = sites.get(0);
  if (!valid(point(hub))) return null;

  const lines = probe ? null : [];
  for (let copy = 0; copy < copies; copy++) {
    const sector = g.reflect ? copy >> 1 : copy;
    const flip = g.reflect ? copy & 1 : 0;
    const hand = flip ? -1 : 1;
    let prior = hub, anchor = point(hub), axis, source;
    for (let step = 1; step <= row; step++) {
      const index = sites.get((copy + 1) * 16 + step);
      axis = anchor;
      anchor = point(index);
      if (!valid(anchor) || !uniqueRod(body.blueprintSprings, prior, index, true)) return null;
      source = uniqueRod(body.springs, axis, anchor, false);
      if (!source) return null;
      prior = index;
    }
    if (probe) {
      if (!Number.isFinite(mountedBearing(anchor, axis, g, angle, copy))) return null;
      continue;
    }
    const path = mountedPath(anchor, axis, g, mount, copy);
    if (!path) return null;
    lines.push({ sector, flip, hand, path, anchor, source, axis });
  }
  return probe || lines;
}

function mountedBearing(anchor, axis, g, angle, copy) {
  const hand = g.reflect && copy % 2 ? -1 : 1;
  const { x, y } = anchor.pos;
  const dx = x - axis.pos.x, dy = y - axis.pos.y;
  if (!(Math.hypot(dx, dy) > 1e-6)) return null;
  let bearing = Math.atan2(dy, dx) + hand * angle;
  if (copy === g.variant) bearing += g.offset;
  return bearing;
}

// Inspector and solver use the same bend and per-copy offset.
export function mountedPath(anchor, axis, g, {angle}, copy) {
  const bearing = mountedBearing(anchor, axis, g, angle, copy);
  if (!Number.isFinite(bearing)) return null;
  const hand = g.reflect && copy % 2 ? -1 : 1;
  const { x, y } = anchor.pos;
  return strokePath({ x, y, width: g.pitch * g.width }, bearing, hand, g);
}
