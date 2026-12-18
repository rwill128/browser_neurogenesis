import { inspectTurn } from './turnView.mjs';

// A loop alone cannot tell us which mutation first produced it.
// Descendants retain no birth-event tag.
function joinsWithout(links, start, end, avoid) {
  const seen = new Set([start]);
  for (const i of seen) {
    for (const j of links[i]) {
      if (j === end) return true;
      if (j !== avoid) seen.add(j);
    }
  }
  return false;
}

function deflection(a, point, b) {
  const x = a.x - point.x,
    y = a.y - point.y,
    u = b.x - point.x,
    v = b.y - point.y;
  if (!(x * x + y * y > 1e-12 && u * u + v * v > 1e-12)) return NaN;
  return (Math.atan2(y * u - x * v, -(x * u + y * v)) * 180) / Math.PI;
}

function graph(points, edges, connect) {
  const links = points.map(() => []);
  for (const edge of edges) {
    const [a, b] = connect(edge);
    if (links[a] && links[b]) {
      links[a].push(b);
      links[b].push(a);
    }
  }
  return links;
}

// Track one inherited two-link corner by material identity, even when a
// different cell was shed or a new bud occupies its former array index.
// Prefer the recorded division. Otherwise track the straightest corner of
// an inherited open polygon, chosen on the plan so the marker does not jump
// from one corner to another as the animal flexes.
function planBend(body) {
  const { blueprintPoints: p, blueprintSprings: e } = body;
  if (!p?.length || !e?.length) return;
  const links = graph(p, e, (s) => [s.p1Index, s.p2Index]);
  const at = body.planChange?.division,
    known = Number.isInteger(at);
  const xy = (i) => ({ x: p[i].relX, y: p[i].relY });
  let best;
  for (let i = 0; i < p.length; i++) {
    if ((known && i !== at) || links[i].length !== 2) continue;
    const [a, b] = links[i];
    if (a === b || links[a].includes(b)) continue;
    const loop = joinsWithout(links, a, b, i);
    if (!loop && !known) continue;
    const plan = Math.abs(deflection(xy(a), xy(i), xy(b)));
    if (Number.isFinite(plan) && (!best || plan < best.plan)) best = { a, b, i, plan, loop };
  }
  return best;
}

// The inherited graph stays fixed for the lifetime of a resident. Most
// plans have no such joint. Cache only the candidate, never a live match.
// A cell or either incident link can disappear between viewer frames.
const candidates = new WeakMap();
function activeBend(body) {
  const { blueprintPoints: p, blueprintSprings: e, massPoints: live } = body;
  if (!p?.length || !e?.length || !live?.length) return;
  let best = candidates.get(e);
  if (best === undefined || best?.division !== body.planChange?.division) {
    best = planBend(body) ?? null;
    if (best) best.division = body.planChange?.division;
    candidates.set(e, best);
  }
  if (!best) return;
  const match = (k) => {
    const id = p[k].policyLocus;
    return typeof id === 'string' ? live.findIndex((q) => q.policyOrigin === id) : -1;
  };
  const j = match(best.i),
    u = match(best.a),
    v = match(best.b);
  if (j < 0 || u < 0 || v < 0) return;
  let left = false,
    right = false;
  for (const s of body.springs) {
    const tip = s.p1 === live[j] ? s.p2 : s.p2 === live[j] ? s.p1 : null;
    if (tip === live[u]) left = true;
    if (tip === live[v]) right = true;
    if (left && right) return { best, j, u, v };
  }
}

export function hasBend(body) {
  return !!activeBend(body);
}

// Only the selected body needs live angles and the return path.
export function inspectBend(body) {
  const bend = activeBend(body);
  if (!bend) return;
  const {
    best: { i, plan, loop },
    j,
    u,
    v,
  } = bend;
  const live = body.massPoints;
  const index = new Map(live.map((q, k) => [q, k]));
  const current = graph(live, body.springs, (s) => [index.get(s.p1), index.get(s.p2)]);
  const left = live[u],
    right = live[v];
  const signed = deflection(left.pos, live[j].pos, right.pos);
  if (!Number.isFinite(signed)) return;
  const gap = Math.hypot(left.pos.x - right.pos.x, left.pos.y - right.pos.y);
  return {
    inherited: i,
    living: j,
    plan,
    now: Math.abs(signed),
    signed,
    left: u,
    right: v,
    key:
      'hinge-' +
      encodeURIComponent(JSON.stringify([left.policyOrigin, live[j].policyOrigin, right.policyOrigin])),
    loop: loop && joinsWithout(current, u, v, j),
    overlap: Math.max(0, 1 - gap / (left.radius + right.radius)),
  };
}

// The old corner probe measures geometry alone. These are the actual
// three-point supports the solver still uses, including newly grown arms.
// Stable keys follow the ordered material addresses, never display numbers.
export function inspectJoints(body) {
  if (!body.bends?.length) return [];
  const points = body.massPoints;
  const result = [];
  for (const { a, c, b, cos, sin, k } of body.bends) {
    const left = points.indexOf(a),
      living = points.indexOf(c),
      right = points.indexOf(b);
    if (Math.min(left, living, right) < 0) continue;
    const ids = [a.policyOrigin, c.policyOrigin, b.policyOrigin];
    if (ids.some((id) => !id) || new Set(ids).size !== 3) continue;
    const signed = deflection(a.pos, c.pos, b.pos);
    if (!Number.isFinite(signed)) continue;
    const rest = (Math.atan2(-sin, -cos) * 180) / Math.PI;
    const active = body.maturation?.active;
    const grown = !body.blueprintPoints.some((p) => p.policyLocus === b.policyOrigin);
    const stage = active?.point === b ? active.elapsed / active.seconds : 1;
    const turn = grown && inspectTurn(body, b, rest);
    result.push({
      ...(turn ? { turn } : {}),
      key: 'hinge-elastic-' + encodeURIComponent(JSON.stringify(ids)),
      left,
      living,
      right,
      signed,
      rest,
      grown,
      stage,
      k,
    });
  }
  return result;
}
