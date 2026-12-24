// Only the built-in display recorders may observe a worker pose without
// invalidating it. A replacement hook (including an experimental feeding
// intervention) automatically returns the turn to live geometry.
const readers = new WeakSet();
export function geometryReader(observer) {
  readers.add(observer);
  return observer;
}

const safe = hook => !hook || readers.has(hook);
export function readsGeometryOnly(grid) {
  return !!grid && safe(grid.observeFood) && safe(grid.observeFieldForce) &&
    safe(grid.observeRecoil) && safe(grid.observeBiteFlow) && !grid.observeLinkMeal &&
    !grid.blockLooseUptake && !grid.observeGrowthRoll && !grid.observeGrowthPurchase &&
    !grid.observeGrowthReturn && !grid.observeBud && !grid.observeMature;
  // Rules 204 defer bite/transfer observations until after collision
  // preparation. Branch loss replaces the mesh and fails the shape check.
}
