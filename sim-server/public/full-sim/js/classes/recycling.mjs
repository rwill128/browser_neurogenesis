// R119. A unit of material is what one living cell turns over in a
// simulated second of basal maintenance. No part of this pool is energy.
// Exchange rates and capacities are parameters of this artificial world.
export const RECYCLING_RULES = 119;
export const reclaimCapacity = trait => 1.5 * trait;
export const collectionRate = trait => .9 * trait;
export const machineryCost = trait => .18 * trait * trait;

// The outside supply rate is 1/price. A unit of stored material can feed
// one unit/s through the recovery path. Split demand in proportion to these
// two rates. Even in a longer integration step we cannot use future stock.
export function reuseFraction(stock, price, dt) {
  if (stock === 0) return 0;
  const relative = stock * price;
  return Math.min(relative / (1 + relative), stock / dt);
}

// Processing recovered material costs the reference rate. Collection
// hardware runs even when the cell is new or surrounded by rich water.
export const materialPrice = (price, reused, overhead) => (1 - reused) * price + reused + overhead;

// Debit first. Salvage from the present turnover only becomes available
// next step. Uncollected material and overflow leave the modeled pool.
export function retained(stock, reused, dt, collection, capacity) {
  return Math.min(capacity, Math.max(0, stock - dt * reused) + dt * collection);
}
