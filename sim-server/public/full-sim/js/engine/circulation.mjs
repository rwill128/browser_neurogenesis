// An allocation of the existing liquid reserve, never a second energy store.
// Undisturbed bodies keep an implicit uniform distribution. Only the first
// withdrawal materializes it. The authoritative scalar also includes birth,
// storage, motion, ordinary food and repair between contact passes.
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

// Reuse only numbers between bodies. The graph can change even at the same
// cell count, so derive degrees and endpoints from the current live links.
export function circulate(body, scratch = {}) {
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
    return;
  }
  if (total > stock) {
    const ratio = stock / total;
    for (const p of cells) p.localReserve *= ratio;
  } else if (total < stock) {
    const fraction = (stock - total) / (body.currentMaxEnergy - total);
    for (const p of cells) p.localReserve += (capacity - p.localReserve) * fraction;
  }

  const springs = body.springs;
  if (!springs.length) return;
  if (!(scratch.degree?.length >= n)) {
    scratch.degree = new Uint32Array(n);
    scratch.delta = new Float64Array(n);
  }
  if (!(scratch.ends?.length >= 2 * springs.length))
    scratch.ends = new Uint32Array(2 * springs.length);
  const { degree, delta, ends } = scratch;
  degree.fill(0, 0, n);
  delta.fill(0, 0, n);
  let count = 0;
  for (const s of springs) {
    const { p1, p2 } = s;
    if (s.detached || p1 === p2 || !p1 || !p2 || p1.detached || p2.detached) continue;
    const a = cells.indexOf(p1), b = cells.indexOf(p2);
    if (a < 0 || b < 0) continue;
    ends[count++] = a;
    ends[count++] = b;
    degree[a]++;
    degree[b]++;
  }
  // Simultaneous symmetric transfers. Even on a high-degree star the sum
  // of an endpoint's outgoing coefficients cannot exceed CONDUCTANCE.
  for (let k = 0; k < count; k += 2) {
    const a = ends[k], b = ends[k + 1], p = cells[a], q = cells[b];
    const dx = p.pos.x - q.pos.x, dy = p.pos.y - q.pos.y;
    const r = p.radius + q.radius;
    const travel = Math.min(1, r*r / (dx*dx + dy*dy));
    const amount = (p.localReserve - q.localReserve) * CONDUCTANCE * travel /
      Math.max(degree[a], degree[b]);
    delta[a] -= amount;
    delta[b] += amount;
  }
  for (let i = 0; i < n; i++) cells[i].localReserve += delta[i];
}
