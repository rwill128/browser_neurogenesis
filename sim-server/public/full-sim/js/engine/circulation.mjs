import { settleLocal } from './localEnergy.mjs';
// An allocation of the existing liquid reserve, never a second energy store.
// Before rules 151 only the first withdrawal materialized the distribution.
// Local work now needs it from the first tick. The scalar remains authoritative
// across birth, storage, motion, meals and repair between contact passes.
export const CIRCULATION_RULES = 110;
const CONDUCTANCE = 1 / 8;

// The first payment comes out of the opening stock even if the victim has
// already received food during this pass. Newly received energy cannot
// circulate until the next tick. A shed cell carries no separate claim.
export function debitCell(body, p, share, paid) {
  if (p.localReserve === undefined) {
    for (const q of body.massPoints) q.localReserve = share;
  }
  p.localReserve = Math.max(0, p.localReserve - paid);
}

export function linkTransport(s) {
  return s.girth === undefined ? 1 : (.45 + 1.05*s.girth) * (.45 + 1.8*s.conductivity);
}

// Rules 110–150 distribute general income by remaining storage space.
function balanceReserves(body) {
  const cells = body.massPoints, n = cells.length;
  if (!n) return;
  const stock = Math.max(0, body.creatureEnergy);
  const capacity = Math.max(stock, body.currentMaxEnergy) / n;
  let total = 0;
  for (const p of cells) {
    p.localReserve = Math.min(p.localReserve ?? 0, capacity);
    total += p.localReserve;
  }
  if (!total || stock === 0 || stock >= body.currentMaxEnergy) {
    for (const p of cells) p.localReserve = stock / n;
    return false;
  }
  if (total > stock) {
    const ratio = stock / total;
    for (const p of cells) p.localReserve *= ratio;
  } else if (total < stock) {
    const fraction = (stock - total) / (body.currentMaxEnergy - total);
    for (const p of cells) p.localReserve += (capacity - p.localReserve) * fraction;
  }

  return true;
}

export function circulate(body, scratch = {}, local = false, total, peak) {
  if (!(local ? settleLocal(body,scratch,total,peak) : balanceReserves(body))) return;
  const cells = body.massPoints, n = cells.length;
  const springs = body.springs;
  if (!springs.length) return;
  if (!(scratch.delta?.length >= n)) scratch.delta = new Float64Array(n);
  const { delta } = scratch;
  let graph = graphs.get(springs);
  // Also a topology token for the local weapon query. Never rewrite a
  // previously published graph, even for rewiring of the same size.
  if (!graph || graph.length !== 3 * springs.length || !exchange(cells, springs, graph, delta, true)) {
    graph = new Uint32Array(3 * springs.length);
    graphs.set(springs, graph);
  } else {
    return graph;
  }

  if (!(scratch.degree?.length >= n)) scratch.degree = new Uint32Array(n);
  const { degree } = scratch;
  degree.fill(0, 0, n);
  let count = 0;
  for (const s of springs) {
    const { p1, p2 } = s;
    if (s.detached || p1 === p2 || !p1 || !p2 || p1.detached || p2.detached) continue;
    const a = cells.indexOf(p1), b = cells.indexOf(p2);
    if (a < 0 || b < 0) continue;
    graph[count] = a;
    graph[count + 1] = b;
    count += 3;
    degree[a]++;
    degree[b]++;
  }
  for (let k = 0; k < count; k += 3)
    graph[k + 2] = Math.max(degree[graph[k]], degree[graph[k + 1]]);
  // Zero terminates a filtered list. Recheck skipped links next tick, even
  // if all remaining endpoints are unchanged and an old cut has healed.
  if (count < graph.length) {
    graph[count + 2] = 0;
    // Damage belongs to the original edge even when a disused spring
    // ahead of it was skipped. Only compact this rare incomplete mesh.
    const live = springs.filter(({p1,p2,detached}) => !detached && p1 && p2 &&
      p1 !== p2 && !p1.detached && !p2.detached && cells.includes(p1) && cells.includes(p2));
    exchange(cells, live, graph, delta, false);
  } else {
    exchange(cells, springs, graph, delta, false);
    return graph;
  }
}

// Cache only endpoint indices and the larger endpoint degree. A weak key
// releases this numeric table when a mesh is retired. No cell, body, length
// or reserve is held here. Check identities in the transfer loop, committing
// nothing until the entire topology matches, including the very last edge.
const graphs = new WeakMap();
function exchange(cells, springs, graph, delta, verify) {
  delta.fill(0, 0, cells.length);
  for (let k = 0, i = 0; k < graph.length; k += 3, i++) {
    const a = graph[k], b = graph[k + 1], p = cells[a], q = cells[b];
    const degree = graph[k + 2];
    if (!degree) {
      if (verify) return false;
      break;
    }
    if (verify) {
      const s = springs[i];
      if (!p || !q || s.p1 !== p || s.p2 !== q || s.detached || p.detached || q.detached) return false;
    }
    const dx = p.pos.x - q.pos.x, dy = p.pos.y - q.pos.y;
    const r = p.radius + q.radius;
    const travel = Math.min(1, r*r / (dx*dx + dy*dy));
    let amount = (p.localReserve - q.localReserve) * CONDUCTANCE * travel / degree;
    // Caliber and transport investment multiply the same signed current.
    // The 3.4× maximum keeps total outflow below 43% at any node degree.
    const s = springs[i];
    amount *= linkTransport(s);
    const fray = s.fray;
    if (fray > 0) amount *= 1-fray;
    delta[a] -= amount;
    delta[b] += amount;
  }
  for (let i = 0; i < cells.length; i++) cells[i].localReserve += delta[i];
  return true;
}
