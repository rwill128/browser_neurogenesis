import { bindFlexor, muscleTorque } from './flexion.mjs';

// Pivot material travels with the frame. A separate allele in the growth
// program governs new tips. Zero is a free joint, including after mutation.
export function bending(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export function varyBending(value, amount, rng) {
  return bending(bending(value) + (2 * rng() - 1) * amount);
}

// A fan of edge-sharing triangles already fixes the opening between its
// spokes. Pick one material reference per fan, including isolated rods.
// At most degree - 1 springs per pivot and none inside a triangulated fan.
function spokes(graph, center) {
  const neighbors = graph[center];
  const seen = new Set(),
    axes = [];
  for (const n of neighbors) {
    if (seen.has(n)) continue;
    axes.push(n);
    seen.add(n);
    const todo = [n];
    for (const i of todo)
      for (const j of graph[i]) {
        if (neighbors.includes(j) && !seen.has(j)) {
          seen.add(j);
          todo.push(j);
        }
      }
  }
  return axes;
}

// The harmonic length scale turns an axial stiffness into energy per
// radian squared. Record the rest direction once, never from a later pose.
function attach(body, a, c, b, cos, sin, left, right, material) {
  if (!(left > 0 && right > 0 && material > 0)) return;
  const k = 36 * material * ((left * right) / (left + right)) ** 2;
  if (!(k > 0) || !Number.isFinite(k + cos + sin)) return;
  (body.bends ??= []).push({ a, c, b, cos, sin, k, count: 1 });
}

// Bound the combined step even on a thin hub supporting several joints.
// Count only joints sharing a physical endpoint, once per topology change.
function support(bends, validate = false) {
  if (!bends?.length) return true;
  if (bends.length === 1) {
    if (!validate) bends[0].count = 1;
    return bends[0].count === 1;
  }
  const load = new Map();
  for (const { a, c, b } of bends) {
    for (const p of [a, c, b]) load.set(p, (load.get(p) ?? 0) + 1);
  }
  for (const j of bends) {
    const count = Math.max(load.get(j.a), load.get(j.c), load.get(j.b));
    if (validate && j.count !== count) return false;
    if (!validate) j.count = count;
  }
  return true;
}

export function bindBends(body, chance, rng, lengthScale = 1) {
  const { blueprintPoints: plan, massPoints: live } = body;
  body.bends = null;
  let graph;
  for (let i = 0; i < plan.length; i++) {
    const pivot = plan[i];
    const vary = chance > 0 && rng() < chance;
    let value = bending(pivot.bending);
    if (!vary && !value) continue;
    if (!graph) {
      graph = plan.map(() => []);
      for (const { p1Index: x, p2Index: y } of body.blueprintSprings) {
        if (graph[x] && graph[y]) {
          graph[x].push(y);
          graph[y].push(x);
        }
      }
    }
    if (graph[i].length < 2) continue;
    // When a spine has side branches, use the two axial rods as the
    // angular reference even if a copied section was appended last.
    if (pivot.flexGene) {
      const axial=n=>Math.abs(plan[n].segmentSite-pivot.segmentSite)===8;
      graph[i].sort((a,b)=>Number(axial(b))-Number(axial(a)));
    }
    const axes = spokes(graph, i);
    if (axes.length < 2) continue;
    if (vary) pivot.bending = value = varyBending(value, 0.6, rng);
    if (!value) continue;
    const a = axes[0],
      ax = plan[a].relX - pivot.relX,
      ay = plan[a].relY - pivot.relY;
    const l = Math.hypot(ax, ay);
    for (let j = 1; j < axes.length; j++) {
      const b = axes[j],
        bx = plan[b].relX - pivot.relX,
        by = plan[b].relY - pivot.relY;
      const r = Math.hypot(bx, by);
      const before = body.bends?.length ?? 0;
      attach(
        body,
        live[a],
        live[i],
        live[b],
        (ax * bx + ay * by) / (l * r),
        (ax * by - ay * bx) / (l * r),
        l * lengthScale,
        r * lengthScale,
        value / (axes.length - 1),
      );
      if (pivot.flexGene && body.bends?.length>before)
        bindFlexor(body.bends.at(-1),pivot,plan[a],plan[b]);
    }
  }
  support(body.bends);
}

export function bindBudBend(body, { point, axis, along, across, links }, end, material) {
  const value = bending(material ?? body.growthGenome?.growthPlan?.bending);
  if (!value || links.length !== 1) return;
  const pivot = links[0].p1;
  const source = body.springs.find(
    (s) => (s.p1 === pivot && s.p2 === axis) || (s.p2 === pivot && s.p1 === axis),
  );
  if (!source) return;
  const d = Math.hypot(along, across);
  attach(body, axis, pivot, point, along / d, across / d, source.restLength, end, value);
  support(body.bends);
}

export function shedBends(body, lost, cut) {
  const matches = (a, b) => (a === cut.p1 && b === cut.p2) || (b === cut.p1 && a === cut.p2);
  // The two ends of a torn brace may still belong to the same body.
  // A bend needs an actual rod on each side of its pivot.
  const missing = cut && !body.springs.some(s => matches(s.p1, s.p2));
  body.bends = body.bends.filter(({ a, c, b }) => !lost.has(a) && !lost.has(c) && !lost.has(b) &&
    !(missing && (matches(a, c) || matches(b, c))));
  if (!body.bends.length) body.bends = null;
  support(body.bends);
}

export function validBends(body, points) {
  const links = body.springs;
  const joined = (a, b) => links.some((s) => (s.p1 === a && s.p2 === b) || (s.p1 === b && s.p2 === a));
  const { bends } = body;
  return (
    Array.isArray(bends) &&
    bends.length <= 2 * links.length &&
    bends.every(
      (j) =>
        j &&
        points.has(j.a) &&
        points.has(j.b) &&
        points.has(j.c) &&
        j.a !== j.b &&
        j.b !== j.c &&
        j.c !== j.a &&
        joined(j.a, j.c) &&
        joined(j.b, j.c) &&
        Number.isFinite(j.k) &&
        j.k > 0 &&
        Number.isFinite(j.cos) &&
        Number.isFinite(j.sin) &&
        Math.abs(j.cos ** 2 + j.sin ** 2 - 1) < 1e-8,
    ) &&
    support(bends, true)
  );
}

// U = k(1 - cos(theta - rest)). Force follows the signed opening gradient,
// so internal loads sum to zero in both translation and rotation. Damping
// acts on relative angular velocity only. No global orientation or motor.
export function applyBends(body, dt) {
  const active = body.maturation?.active;
  for (const joint of body.bends) {
    const { a, c, b, cos, sin, k, count } = joint;
    const ax = a.pos.x - c.pos.x,
      ay = a.pos.y - c.pos.y;
    const bx = b.pos.x - c.pos.x,
      by = b.pos.y - c.pos.y;
    const l = ax * ax + ay * ay,
      r = bx * bx + by * by;
    if (!(l > 1e-12 && r > 1e-12)) continue;
    const u = ay / l,
      v = -ax / l,
      w = -by / r,
      x = bx / r,
      s = -u - w,
      t = -v - x;
    const inverse = a.invMass / l + b.invMass / r + c.invMass * (s * s + t * t);
    if (!(inverse > 0)) continue;
    const velocity =
      (u * (a.pos.x - a.prevPos.x) +
        v * (a.pos.y - a.prevPos.y) +
        w * (b.pos.x - b.prevPos.x) +
        x * (b.pos.y - b.prevPos.y) +
        s * (c.pos.x - c.prevPos.x) +
        t * (c.pos.y - c.prevPos.y)) /
      dt;
    const error = ((ax * by - ay * bx) * cos - (ax * bx + ay * by) * sin) / Math.sqrt(l * r);
    // A newly exposed tip has no initial load. Ramp alongside its paid
    // mass and length. Limit the common torque on compressed or light rods
    // before the ordinary per-cell acceleration guard can break symmetry.
    const f = active?.point === b ? active.elapsed / active.seconds : 1;
    const limit = 1 / (dt * count * inverse);
    const gain = Math.min(k * f * f * (3 - 2 * f), (0.36 * limit) / dt);
    const drag = 0.35 * Math.min(Math.sqrt(gain / inverse), limit);
    let torque = -gain * error - drag * velocity;
    if (joint.flexor?.effort) torque += muscleTorque(body,joint,gain,velocity,dt);
    if (!Number.isFinite(torque)) continue;
    a.force.x += u * torque;
    a.force.y += v * torque;
    b.force.x += w * torque;
    b.force.y += x * torque;
    c.force.x += s * torque;
    c.force.y += t * torque;
  }
}
