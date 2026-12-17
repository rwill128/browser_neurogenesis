// Only a fraction of a paid construction cost stays in tissue. The
// remaining work is dissipated. Transferred liquid energy is separate.
export function buildTissue(points, cost, start = 0) {
  const count = points.length - start;
  if (!(cost > 0 && Number.isFinite(cost) && count > 0)) return;
  const share = 0.5 * cost / count;
  for (let i = start; i < points.length; i++) points[i].tissueEnergy = share;
}

// Detaching an endpoint removes it from the living mesh. It can never
// contribute its tissue again when the remaining animal dies.
export function tissueEnergy(point) {
  const e = point.tissueEnergy;
  return e > 0 && Number.isFinite(e) ? e : 0;
}

// Consume the claim before trying to create food. Overflow in the particle
// pool dissipates the energy and never authorizes a second withdrawal.
export function takeTissue(point) {
  const energy = tissueEnergy(point);
  if (energy) point.tissueEnergy = 0;
  return energy;
}
