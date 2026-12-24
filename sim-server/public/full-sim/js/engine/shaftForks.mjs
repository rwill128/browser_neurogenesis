// Forks have their own address space. A group identifies one inherited
// instruction, the sign of a copy records reflection and role 0 is the
// pivot. A tip (1 or 2) can survive even after other copies have gone.
import { MAX_BODY_CELLS } from './bodyCapacity.mjs';

export const SHAFT_FORK_RULES = 201;
const stride = MAX_BODY_CELLS;
export const forkKey = f => f.group * stride + Math.abs(f.copy);
export const forkRow = f => 144 + 3 * f.group + f.role;
const validGroup = n => Number.isInteger(n) && n > 0 && n <= 2 * MAX_BODY_CELLS;
const validCopy = n => Number.isInteger(n) && n > 0 && n <= MAX_BODY_CELLS / 2;
export function validForkSite(f) {
  return !!f && validGroup(f.group) && validCopy(Math.abs(f.copy)) && Number.isInteger(f.copy) &&
    Number.isInteger(f.role) && f.role >= 0 && f.role <= 2 &&
    (f.on === undefined || (!f.role && Number.isInteger(f.on) && validGroup(Math.floor(f.on / stride)) &&
      validCopy(f.on % stride) && f.on !== forkKey(f)));
}

// Reserve the name of a lost pivot as long as one of its branches still
// refers to it. Indices can shift after pruning or segment duplication.
export function unusedGroup(points) {
  const used = new Set();
  for (const {fork:f} of points) if (f) {
    used.add(f.group);
    if (f.on) used.add(Math.floor(f.on / stride));
  }
  let g = 1;
  while (used.has(g)) g++;
  return g;
}

// A branch is the lateral path, not either half of the main shaft.
// Additional junctions along that path are siblings. Only splitting a
// lateral of one of those junctions adds another level.
const owner = f => f && (f.role ? forkKey(f) : f.on);
export function shaftOwner(a, b) {
  if (!a || !b) return;
  if (!a.role && forkKey(a) === owner(b)) return forkKey(a);
  if (!b.role && forkKey(b) === owner(a)) return forkKey(b);
  if (owner(a) === owner(b)) return owner(a);
}

const empty = Object.freeze({forks:0, depth:0, live:0, liveDepth:0});
export function forkStats(body, detail = false) {
  const plan = body.blueprintPoints;
  if (!plan?.some(p => p.fork?.role === 0)) return detail ? {...empty, junctions:[]} : empty;
  const result = {...empty}, junctions = [];
  if (detail) result.junctions = junctions;
  const graph = plan.map(() => []);
  for (const {p1Index:a,p2Index:b} of body.blueprintSprings) {
    graph[a].push(b);
    graph[b].push(a);
  }
  // Align the two meshes once. Shedding renumbers cells, regrowth can
  // restore them, and the living mesh can have extra links of its own.
  const indices = [], live = [];
  if (body.massPoints?.length) {
    const material = new Map(), index = new Map();
    for (const [i,p] of plan.entries()) if (p.policyLocus) material.set(p.policyLocus,i);
    for (const [k,p] of body.massPoints.entries()) {
      const i = material.get(p.policyOrigin);
      if (i === undefined || p.detached) continue;
      indices[i] = k;
      index.set(p,i);
      live[i] = [];
    }
    for (const s of body.springs ?? []) {
      if (s.detached) continue;
      const a = index.get(s.p1), b = index.get(s.p2);
      if (a === undefined || b === undefined || !graph[a].includes(b)) continue;
      live[a].push(b);
      live[b].push(a);
    }
  }

  // Count a junction only while it has a lateral and two through
  // connections. New braces and unrelated postnatal buds cannot stand
  // in for the lost lateral. Check the physical path back to its parent.
  function depths(edges) {
    const intact = new Map(), depths = [];
    for (const [i,p] of plan.entries()) if (p.fork?.role === 0 && edges[i]?.length >= 3) {
      const key = forkKey(p.fork);
      const sides = edges[i].filter(j => owner(plan[j].fork) === key).length;
      if (sides > 0 && edges[i].length - sides >= 2) intact.set(key, i);
    }
    function depth(i) {
      if (depths[i] !== undefined) return depths[i];
      depths[i] = 1;
      const on = plan[i].fork.on, parent = intact.get(on);
      if (parent !== undefined) {
        const reached = new Set([i]);
        for (const k of reached) {
          if (k === parent) { depths[i] += depth(k); break; }
          for (const j of edges[k]) if (j === parent || owner(plan[j].fork) === on) reached.add(j);
        }
      }
      return depths[i];
    }
    for (const i of intact.values()) depth(i);
    return depths;
  }
  const inherited = depths(graph), expressed = live.length ? depths(live) : [];
  for (const [i,d] of inherited.entries()) if (d) {
    result.forks++;
    result.depth = Math.max(result.depth,d);
    if (expressed[i]) {
      result.live++;
      result.liveDepth = Math.max(result.liveDepth,expressed[i]);
    }
    if (detail) junctions.push({index:i, living:expressed[i] ? indices[i] : -1, depth:d});
  }
  return result;
}

export function validForks(body,rules) {
  const points = body.blueprintPoints ?? [], note = body.planChange?.shaftFork;
  if (note === undefined && !points.some(p=>p?.fork !== undefined)) return true;
  if (rules < SHAFT_FORK_RULES) return false;
  const sites = new Set(), hands = new Map(), parent = new Map();
  for (const p of points) if (p?.fork !== undefined) {
    const f = p.fork;
    if (!validForkSite(f) || p.frameSite !== undefined || p.segmentSite !== undefined) return false;
    const key = forkKey(f), id = 3*key + f.role;
    if (sites.has(id) || (hands.has(key) && hands.get(key) !== f.copy)) return false;
    sites.add(id);
    hands.set(key,f.copy);
    if (f.on) parent.set(key,f.on);
  }
  for (let key of parent.keys()) {
    let left = parent.size;
    while (parent.has(key)) {
      if (!left--) return false;
      key = parent.get(key);
    }
  }
  if (note === undefined) return true;
  // Only the newborn has this receipt. Later pruning can leave holes.
  if (!note || !Array.isArray(body.blueprintSprings) ||
      !validCopy(note.copies) || ![1,2].includes(note.sides) || !validGroup(note.group) ||
      !Number.isInteger(note.depth) || note.depth < 1 || note.depth > MAX_BODY_CELLS/2 ||
      ['division','fusion','duplication','buds','ray','brace'].some(k=>body.planChange[k] !== undefined)) return false;
  const width = 1+note.sides, first = points.length-note.copies*width;
  if (first < 2 || points.slice(0,first).some(p=>p.fork?.group===note.group)) return false;
  for (const edge of body.blueprintSprings) {
    if (!edge || !Number.isInteger(edge.p1Index) || !Number.isInteger(edge.p2Index) ||
        !points[edge.p1Index] || !points[edge.p2Index] || edge.p1Index===edge.p2Index) return false;
  }
  for (let i=first; i<points.length; i++) {
    const f=points[i]?.fork, role=(i-first)%width;
    if (f?.group !== note.group || f.role !== role || Math.abs(f.copy)!==1+Math.floor((i-first)/width)) return false;
    const through = [], tips = [];
    for (const {p1Index:a,p2Index:b} of body.blueprintSprings) if (a===i || b===i) {
      const j = a===i ? b : a;
      if (role && j!==i-role) return false;
      (j<first ? through : tips).push(j);
    }
    if (through.length !== (role ? 0 : 2) || tips.length !== (role ? 1 : note.sides)) return false;
    if (!role) {
      const [a,b] = through;
      if (a===b || f.on !== shaftOwner(points[a].fork,points[b].fork)) return false;
      if (body.blueprintSprings.some(e => (e.p1Index===a && e.p2Index===b) ||
          (e.p1Index===b && e.p2Index===a))) return false;
    }
  }
  return note.depth === birthDepth(body,first);
}

export function birthDepth({blueprintPoints,blueprintSprings},first) {
  const {junctions}=forkStats({blueprintPoints,blueprintSprings},true);
  let depth=0;
  for (const j of junctions) if (j.index>=first) depth=Math.max(depth,j.depth);
  return depth;
}
