const LIMIT = 3;
export function shiftConnection(base, i, live, j, amount) {
  const next = base[i] + amount;
  const shifted = live[j] + amount;
  if (!(Math.abs(next) <= LIMIT && Number.isFinite(shifted))) return 0;
  // Preserve the acquired displacement from the inherited baseline.
  // Neither side of this edit counts towards received learning.
  base[i] = next;
  live[j] = shifted;
  return 1;
}
