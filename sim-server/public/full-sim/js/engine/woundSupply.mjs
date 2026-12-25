import { debitCell, linkTransport } from './circulation.mjs';

export const WOUND_RULES = 211;

// Pressure at an open wound can draw from each directly connected cell.
// Use the same geometry and material as circulation. Only the exposed
// fraction participates, and even parallel links cannot offer it twice.
export function woundSupply(body, p, share) {
  if (p.detached || !body.springs?.length) return;
  let donors, total = p.localReserve ?? share;
  for (const s of body.springs) {
    const q = s.p1 === p ? s.p2 : s.p2 === p ? s.p1 : null;
    if (!q || q === p || q.detached || s.detached || s.fray >= 1 || !body.massPoints.includes(q)) continue;
    const dx = p.pos.x - q.pos.x, dy = p.pos.y - q.pos.y;
    const r = p.radius + q.radius;
    const travel = Math.min(1,r*r/(dx*dx + dy*dy));
    const amount = (q.localReserve ?? share) * Math.min(1,travel*linkTransport(s)) * (1-(s.fray ?? 0));
    const previous = donors?.get(q) ?? 0;
    if (!(amount > previous)) continue;
    (donors ??= new Map()).set(q,amount);
    total += amount - previous;
  }
  if (donors) return { total, donors };
}

// Called in contact order. A later bite sees the remaining balance.
export function debitWound(body,p,share,paid,supply) {
  if (!supply) return debitCell(body,p,share,paid);
  const ratio = paid / supply.total;
  debitCell(body,p,share,(p.localReserve ?? share)*ratio);
  for (const [q,amount] of supply.donors) debitCell(body,q,share,amount*ratio);
}
