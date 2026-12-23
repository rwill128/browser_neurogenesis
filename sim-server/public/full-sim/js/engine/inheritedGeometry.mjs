import { depthOf, sectionOf, SEGMENT_RULES } from './segmentPlan.mjs';
import { FRAME_RULES, frameSite } from './embryonicStroke.mjs';
// Shape variation operates on the inherited rest frame, before any live
// particles or learned channels are created. Sites are indexed by the
// existing spring graph. No compass direction or organ role enters the draw.

function distances(n, springs, start) {
  const distance = new Int16Array(n).fill(-1);
  distance[start] = 0;
  // Plans contain at most a few dozen cells. Walk frontiers directly to
  // avoid building and discarding an adjacency list on every birth.
  for (let depth = 0, grew = true; grew; depth++) {
    grew = false;
    for (const { p1Index: a, p2Index: b } of springs) {
      if (distance[a] === depth && distance[b] === -1) {
        distance[b] = depth + 1;
        grew = true;
      } else if (distance[b] === depth && distance[a] === -1) {
        distance[a] = depth + 1;
        grew = true;
      }
    }
  }
  return distance;
}

const side = (a, b, p) => (b.relX - a.relX) * (p.relY - a.relY) - (b.relY - a.relY) * (p.relX - a.relX);
const span = (a, b) => Math.hypot(b.relX - a.relX, b.relY - a.relY);

// Validate the complete proposal before writing any part of it. A link
// cannot pass through an unrelated cell, including a newly enlarged one.
function cutsDisk(a, b, p) {
  const dx = b.relX - a.relX,
    dy = b.relY - a.relY;
  const l2 = dx * dx + dy * dy;
  const x = p.relX - a.relX,
    y = p.relY - a.relY;
  const projection = x * dx + y * dy;
  return projection > 0 && projection < l2 && (x * dy - y * dx) ** 2 < p.radius * p.radius * l2;
}

function crosses(a, b, c, d) {
  // Rotation can put nearly collinear, widely separated spinal joints
  // on opposite sides of the infinite line by a few units of roundoff.
  if (Math.max(a.relX,b.relX) < Math.min(c.relX,d.relX) ||
      Math.max(c.relX,d.relX) < Math.min(a.relX,b.relX) ||
      Math.max(a.relY,b.relY) < Math.min(c.relY,d.relY) ||
      Math.max(c.relY,d.relY) < Math.min(a.relY,b.relY)) return false;
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function overlap(a, b) {
  return (b.relX - a.relX) ** 2 + (b.relY - a.relY) ** 2 < (b.radius + a.radius) ** 2;
}

// A single added disk and its new links. Inspect both directions. A new
// tip can sit on top of an existing link without its own link crossing it.
export function canAttach(points, springs, tip, anchors) {
  for (const p of points) if (overlap(p, tip)) return false;
  for (const { p1Index: i, p2Index: j } of springs) {
    const a = points[i],
      b = points[j];
    if (cutsDisk(a, b, tip)) return false;
    for (const k of anchors) if (k !== i && k !== j && crosses(a, b, points[k], tip)) return false;
  }
  for (const k of anchors) {
    for (let i = 0; i < points.length; i++) {
      if (i !== k && cutsDisk(points[k], tip, points[i])) return false;
    }
  }
  return true;
}

export function clearGeometry(points, springs) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    if (!(a.radius >= 0.5 && a.radius <= 12 && a.mass >= 0.1 && a.mass <= 2.5)) return false;
    if (!Number.isFinite(a.relX) || !Number.isFinite(a.relY)) return false;
    for (let j = 0; j < i; j++) if (overlap(a, points[j])) return false;
  }
  for (let k = 0; k < springs.length; k++) {
    const { p1Index: i, p2Index: j } = springs[k];
    const a = points[i],
      b = points[j];
    for (let t = 0; t < points.length; t++) {
      if (t !== i && t !== j && cutsDisk(a, b, points[t])) return false;
    }
    for (let t = 0; t < k; t++) {
      const { p1Index: u, p2Index: v } = springs[t];
      if (u === i || v === i || u === j || v === j) continue;
      if (crosses(a, b, points[u], points[v])) return false;
    }
  }
  return true;
}

function accept(body, points, maxLength) {
  const { blueprintPoints: old, blueprintSprings: springs } = body;
  if (!clearGeometry(points, springs)) return false;
  const lengths = [];
  for (const s of springs) {
    const { p1Index: i, p2Index: j } = s;
    const before = span(old[i], old[j]),
      after = span(points[i], points[j]);
    // Preserve any inherited pre-strain. Moving a complete branch as a
    // unit must not gradually change the length of every link inside it.
    const length = Math.abs(after - before) > 1e-10 ? s.restLength * (after / before) : s.restLength;
    if (
      !(
        length >= 1 &&
        length <= Math.max(maxLength, s.restLength) &&
        length >= points[i].radius + points[j].radius
      )
    )
      return false;
    lengths.push(length);
  }
  let x = 0,
    y = 0;
  for (const p of points) {
    x += p.relX;
    y += p.relY;
  }
  x /= points.length;
  y /= points.length;
  for (let i = 0; i < points.length; i++) {
    old[i].relX = points[i].relX - x;
    old[i].relY = points[i].relY - y;
  }
  for (let i = 0; i < springs.length; i++) springs[i].restLength = lengths[i];
  return true;
}

// The two endpoints split the graph by travel distance in links. A tie
// moves halfway, allowing triangular braces to follow a changing joint.
// A distal subtree moves intact even when it curves back near the trunk.
export function reshapeJoint(body, from, to, stretch, angle, maxLength) {
  const { blueprintPoints: points, blueprintSprings: springs } = body;
  const a = points[from],
    b = points[to];
  const vx = b.relX - a.relX,
    vy = b.relY - a.relY;
  const c = stretch * Math.cos(angle) - 1,
    s = stretch * Math.sin(angle);
  const dx = c * vx - s * vy,
    dy = s * vx + c * vy;
  if (!(stretch > 0 && dx * dx + dy * dy > 1e-12)) return false;
  const left = distances(points.length, springs, from),
    right = distances(points.length, springs, to);
  const next = points.map((p, i) => {
    const weight = left[i] === right[i] ? 0.5 : left[i] > right[i] ? 1 : 0;
    return { relX: p.relX + weight * dx, relY: p.relY + weight * dy, radius: p.radius, mass: p.mass };
  });
  return accept(body, next, maxLength);
}

// Transfer the same fraction of a donor's cross section and mass. Larger
// organs gain physical reach and inertia at the expense of a neighbor.
export function redistributeTissue(body, from, to, fraction) {
  if (!(fraction > 0 && fraction < 1) || from === to) return false;
  const { blueprintPoints: points, blueprintSprings: springs } = body;
  const a = points[from],
    b = points[to];
  const mass = a.mass * fraction,
    area = a.radius ** 2 * fraction;
  const next = points.slice();
  next[from] = { ...a, radius: Math.sqrt(a.radius ** 2 - area), mass: a.mass - mass };
  next[to] = { ...b, radius: Math.sqrt(b.radius ** 2 + area), mass: b.mass + mass };
  if (!clearGeometry(next, springs)) return false;
  for (const { p1Index: i, p2Index: j, restLength } of springs) {
    if (restLength < next[i].radius + next[j].radius) return false;
  }
  for (const i of [from, to]) {
    points[i].mass = next[i].mass;
    points[i].radius = next[i].radius;
  }
  return true;
}

// Edit a repeated joint on the inherited frame. The same change of turn
// acts in opposite senses on reflected rays. Rotate the distal section as
// a unit so that a new angle need not stretch all the following segments.
// Only a complete viable proposal can replace the original geometry.
export function reshapeRepeat(body, row, stretch, bend, maxLength) {
  if (
    !Number.isInteger(row) ||
    row < 1 ||
    row > 7 ||
    !(stretch > 0) ||
    !Number.isFinite(stretch + bend) ||
    (stretch === 1 && bend === 0)
  )
    return 0;
  const points = body.blueprintPoints,
    sites = new Map();
  for (let i = 0; i < points.length; i++) {
    const key = points[i].frameSite;
    if (!frameSite(key)) continue;
    if (sites.has(key)) return 0;
    sites.set(key, i);
  }
  const next = points.slice();
  let copies = 0;
  for (const [key, index] of sites) {
    if ((Math.abs(key) & 15) !== row) continue;
    const sign = Math.sign(key);
    const anchor = sites.get(row === 1 ? 0 : key - sign);
    if (
      anchor === undefined ||
      !body.blueprintSprings.some(
        ({ p1Index: i, p2Index: j }) => (i === index && j === anchor) || (i === anchor && j === index),
      )
    )
      continue;
    const a = points[anchor],
      b = points[index];
    const c = Math.cos(bend),
      s = sign * Math.sin(bend);
    const dx = (b.relX - a.relX) * (stretch - 1),
      dy = (b.relY - a.relY) * (stretch - 1);
    for (const [address, i] of sites) {
      if (Math.trunc(address / 16) !== Math.trunc(key / 16)) continue;
      const level = Math.abs(address) & 7;
      // A fork at this same level is a sibling of the edited endpoint.
      if (level < row || (level === row && address !== key)) continue;
      const p = points[i],
        x = p.relX - a.relX + dx,
        y = p.relY - a.relY + dy;
      next[i] = { ...p, relX: a.relX + c * x - s * y, relY: a.relY + s * x + c * y };
    }
    copies++;
  }
  return copies >= 2 && accept(body, next, maxLength) ? copies : 0;
}

// Transform corresponding limbs about their own hinges. For a root
// move, the distal tips follow without stretching their own ligaments.
// Existing cross braces must still fit after the complete edit.
export function reshapeLimbs(body, index, stretch, bend, limit) {
  const { blueprintPoints: ps, blueprintSprings: springs } = body;
  const site = ps[index], depth = site && depthOf(site);
  if (!depth || !site.organRepeat || !(stretch > 0) || !Number.isFinite(stretch+bend) ||
      (stretch===1 && bend===0)) return 0;
  const linked=(a,b)=>springs.some(s=>(s.p1Index===a && s.p2Index===b) ||
                                    (s.p1Index===b && s.p2Index===a));
  const next = ps.map(p=>({...p}));
  let copies=0;
  for (const [i,p] of ps.entries()) {
    if (!p.organRepeat || p.segmentGroup!==site.segmentGroup || depthOf(p)!==depth) continue;
    const hand = Math.sign(p.segmentSite);
    const pivot = depth === 1 ? sectionOf(p)*8 : p.segmentSite-hand;
    const j = ps.findIndex(q=>q.segmentSite===pivot);
    if (j<0 || !linked(i,j)) continue;
    const dx=p.relX-ps[j].relX, dy=p.relY-ps[j].relY;
    const c=Math.cos(bend), s=hand*Math.sin(bend);
    next[i].relX = ps[j].relX+stretch*(c*dx-s*dy);
    next[i].relY = ps[j].relY+stretch*(s*dx+c*dy);
    if (depth === 1) {
      const k=ps.findIndex(q=>q.segmentSite===p.segmentSite+hand);
      if (k>=0 && linked(i,k)) {
        const u=ps[k].relX-p.relX, v=ps[k].relY-p.relY;
        next[k].relX=next[i].relX+c*u-s*v;
        next[k].relY=next[i].relY+s*u+c*v;
      }
    }
    copies++;
  }
  return copies>1 && accept(body,next,limit) ? copies : 0;
}

export function varyGeometry(body, config, rng) {
  const rate = config.GLOBAL_MUTATION_RATE_MODIFIER;
  const edges = body.blueprintSprings;
  if (!(rate > 0) || !edges.length) return;
  const limit = config.NEW_SPRING_REST_LENGTH_MAX;
  // A whole-frame scale mutation changes spacing. Keep the material budget
  // fixed, just as for a local change. Placement uses the new blueprint.
  if (rng() < rate * config.BODY_SCALE_MUTATION_CHANCE) {
    const scale = 1 + (2 * rng() - 1) * config.BODY_SCALE_MUTATION_MAGNITUDE;
    if (scale > 0 && Math.abs(scale - 1) > 0.001) {
      const next = body.blueprintPoints.map((p) => ({
        relX: p.relX * scale,
        relY: p.relY * scale,
        radius: p.radius,
        mass: p.mass,
      }));
      if (accept(body, next, limit)) {
        (body.planChange ??= {}).scale = scale;
        body._bumpMutationStat('bodyScale');
      }
    }
  }
  const site = () => {
    const s = edges[Math.floor(rng() * edges.length)];
    return rng() < 0.5 ? [s.p1Index, s.p2Index, s] : [s.p2Index, s.p1Index, s];
  };
  if (rng() < rate * 0.35) {
    const [a, b, link] = site();
    const before = link.restLength;
    const stretch = Math.exp((2 * rng() - 1) * 0.32),
      bend = ((2 * rng() - 1) * Math.PI) / 6;
    const siteA = body.blueprintPoints[a].frameSite,
      siteB = body.blueprintPoints[b].frameSite;
    const row = Math.max(Math.abs(siteA) & 15, Math.abs(siteB) & 15);
    const points = body.blueprintPoints, u = points[a], v = points[b];
    const limb = depthOf(u)>depthOf(v) ? a : b;
    if (config.EVOLUTION_RULES >= SEGMENT_RULES && u.segmentSite && v.segmentSite &&
        sectionOf(u)===sectionOf(v) && Math.abs(depthOf(u)-depthOf(v))===1 &&
        points[limb].organRepeat && rng()<.88) {
      const copies=reshapeLimbs(body,limb,stretch,bend,limit);
      if (copies) (body.planChange ??= {}).joint = { a,b,before,after:link.restLength,bend };
      body._bumpMutationStat(copies ? 'limbsReshaped' : 'limbsBlocked');
    } else if (
      config.EVOLUTION_RULES >= FRAME_RULES &&
      frameSite(siteA) &&
      frameSite(siteB) &&
      row <= 7 &&
      Math.abs((Math.abs(siteA) & 15) - (Math.abs(siteB) & 15)) === 1 &&
      rng() < (body.blueprintPoints[a].organRepeat || body.blueprintPoints[b].organRepeat ? 0.9 : 0.55)
    ) {
      const copies = reshapeRepeat(body, row, stretch, bend, limit);
      if (copies) (body.planChange ??= {}).repeat = { row, copies, stretch, bend };
      body._bumpMutationStat(copies ? 'repeatReshaped' : 'repeatBlocked');
    } else {
      const changed = reshapeJoint(body, a, b, stretch, bend, limit);
      if (changed) (body.planChange ??= {}).joint = { a, b, before, after: link.restLength, bend };
      body._bumpMutationStat(changed ? 'jointReshaped' : 'jointBlocked');
    }
  }
  if (rng() < rate * 0.16) {
    const [a, b] = site();
    const fraction = 0.05 + 0.25 * rng();
    const changed = redistributeTissue(body, a, b, fraction);
    if (changed) (body.planChange ??= {}).tissue = { from: a, to: b, fraction };
    body._bumpMutationStat(changed ? 'tissueRedistributed' : 'redistributionBlocked');
  }
}
