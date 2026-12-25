// These are shares of creatureEnergy, never a second energy budget.
// Callers own the scalar cost or income. Only the distribution changes here.
export const LOCAL_ENERGY_RULES = 151;

export function openLocal(body, stock = body.creatureEnergy) {
  const cells = body.massPoints;
  if (!cells.length || cells[0].localReserve !== undefined) return;
  if (cells.some(p => p.localReserve !== undefined)) {
    for (const p of cells) p.localReserve ??= 0;
    return;
  }
  const share = Math.max(0, stock) / cells.length;
  for (const p of cells) p.localReserve = share;
}

export function availableLocal(body, p) {
  if (p.localReserve !== undefined) return p.localReserve;
  if (body.massPoints.some(q => q.localReserve !== undefined)) return 0;
  return Math.max(0, body.creatureEnergy) / body.massPoints.length;
}

// A cell can spend the last of its share. Mandatory maintenance that
// exceeds that amount still costs the organism energy, like reproduction.
// Account for the residual once when balancing against the live total.
export function spendLocal(body, p, amount) {
  if (!(amount > 0)) return 0;
  if (p.localReserve === undefined) openLocal(body);
  const paid = Math.min(amount, p.localReserve ?? 0);
  p.localReserve = (p.localReserve ?? 0) - paid;
  return paid;
}

export function creditLocal(body, p, amount) {
  if (!(amount > 0)) return;
  if (p.localReserve === undefined) openLocal(body, body.creatureEnergy - amount);
  p.localReserve = (p.localReserve ?? 0) + amount;
}

// A saturated collector can displace liquid into adjacent storage.
// Fill the nearest ring of joints first. A further ring is reachable
// only if every closer cell has run out of space. This is a spill,
// separate from the ordinary rate-limited exchange along the springs.
function overflow(body, source, capacity, scratch) {
  const cells = body.massPoints, n = cells.length;
  if (!(scratch.distance?.length >= n)) scratch.distance = new Int32Array(n);
  const { distance } = scratch;
  distance.fill(-1,0,n);
  distance[source] = 0;
  let left = cells[source].localReserve - capacity;
  cells[source].localReserve = capacity;
  for (let ring = 1; ring < n; ring++) {
    let reached = false;
    for (const {p1,p2,detached} of body.springs) {
      if (detached || !p1 || !p2 || p1.detached || p2.detached) continue;
      const a = cells.indexOf(p1), b = cells.indexOf(p2);
      if (distance[a] === ring-1 && distance[b] === -1) {
        distance[b] = ring;
        reached = true;
      } else if (distance[b] === ring-1 && distance[a] === -1) {
        distance[a] = ring;
        reached = true;
      }
    }
    if (!reached) break;
    let room = 0;
    for (let i=0; i<n; i++) if (distance[i] === ring)
      room += Math.max(0,capacity-cells[i].localReserve);
    if (!room) continue;
    const fraction = Math.min(1,left/room);
    for (let i=0; i<n; i++) if (distance[i] === ring && cells[i].localReserve < capacity)
      cells[i].localReserve += fraction*(capacity-cells[i].localReserve);
    if (left <= room) return;
    left -= room;
  }
}

// At most 32 cells fit into a mask. Overflow across a joint cares about
// connectivity, never the spring's weight or multiplicity. Rebuild on demand
// during this settlement and share only across donors in this same call.
function spillLinks(body,scratch) {
  const cells=body.massPoints;
  const adjacent=scratch.spillLinks ??= new Int32Array(32);
  adjacent.fill(0,0,cells.length);
  for (const {p1,p2,detached} of body.springs) {
    if (detached || !p1 || !p2 || p1.detached || p2.detached) continue;
    const a=cells.indexOf(p1), b=cells.indexOf(p2);
    if (a<0 || b<0) continue;
    adjacent[a] |= 1<<b;
    adjacent[b] |= 1<<a;
  }
  return adjacent;
}

function spill(cells,source,capacity,adjacent) {
  let left=cells[source].localReserve-capacity;
  cells[source].localReserve=capacity;
  let visited=1<<source, ring=adjacent[source]&~visited;
  while (ring) {
    let room=0;
    // Visit low bits first to keep every addition in cell order.
    for (let bits=ring; bits; bits&=bits-1) {
      const i=31-Math.clz32(bits&-bits);
      room += Math.max(0,capacity-cells[i].localReserve);
    }
    if (room) {
      const fraction=Math.min(1,left/room);
      for (let bits=ring; bits; bits&=bits-1) {
        const i=31-Math.clz32(bits&-bits);
        if (cells[i].localReserve<capacity)
          cells[i].localReserve += fraction*(capacity-cells[i].localReserve);
      }
      if (left<=room) return;
      left -= room;
    }
    visited |= ring;
    let next=0;
    for (let bits=ring; bits; bits&=bits-1) next |= adjacent[31-Math.clz32(bits&-bits)];
    ring=next&~visited;
  }
}

// The global ledger owns growth, births, shedding and obligatory upkeep
// a depleted cell could not meet. Preserve local differences on a shared
// expense. A freshly added cell has no liquid until a transfer reaches it.
export function settleLocal(body, scratch = {}, total, peak) {
  const cells = body.massPoints, n = cells.length;
  if (!n) return false;
  const stock = Math.max(0,body.creatureEnergy);
  if (stock === 0 || stock >= body.currentMaxEnergy) {
    for (const p of cells) p.localReserve = stock/n;
    return false;
  }
  const capacity = body.currentMaxEnergy/n;
  // A complete opening pose already tallied every living cell in order.
  // Late bites, new buds and detached tissue require a fresh accounting.
  if (total === undefined) {
    total = peak = 0;
    for (const p of cells) {
      const amount = p.localReserve ??= 0;
      total += amount;
      if (amount > peak) peak = amount;
    }
  }
  if (!total) {
    for (const p of cells) p.localReserve = stock/n;
    return false;
  }
  const tolerance = 1e-12 * stock;
  if (total > stock + tolerance) {
    const fraction = stock/total;
    for (const p of cells) p.localReserve *= fraction;
  }
  if (peak > capacity) {
    total = 0;
    let adjacent;
    for (let i=0;i<n;i++) if (cells[i].localReserve > capacity) {
      if (n > 1 && n <= 32) spill(cells,i,capacity,adjacent ??= spillLinks(body,scratch));
      else overflow(body,i,capacity,scratch);
    }
    for (const p of cells) total += p.localReserve;
  }
  if (total < stock - tolerance) {
    // A shed cell may have held more liquid than its share of the
    // removal cost. Keep the remaining common stock with survivors.
    const fraction = (stock-total)/(body.currentMaxEnergy-total);
    for (const p of cells) p.localReserve += (capacity-p.localReserve)*fraction;
  }
  return true;
}
