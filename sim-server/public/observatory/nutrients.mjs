// Water cells are rectangular. Use a physical uptake radius for new worlds.
// Keep the original raster weights and row order for older checkpoints.
export function nutrientFootprint(fluid, rules) {
  const radius = rules >= 13 ? 30 : 0;
  const rx = radius ? Math.ceil(radius / fluid.scaleX) : 4;
  const ry = radius ? Math.ceil(radius / fluid.scaleY) : 4;
  const offsets = [];
  for (let y = -ry; y <= ry; y++)
    for (let x = -rx; x <= rx; x++) {
      const weight = radius
        ? 1 - ((x * fluid.scaleX) ** 2 + (y * fluid.scaleY) ** 2) / (radius * radius)
        : 1 - (x * x + y * y) / 17;
      if (weight > 0) offsets.push({ x, y, weight });
    }
  return { offsets, preservePoorPatches: rules >= 13 };
}

// Each living cell draws from the same regenerating patch. Overlapping
// patches compete locally. Consumption beyond a wall is clipped there.
export function drawNutrients(field, fluid, uptake, position, cells) {
  const cx = Math.floor(position.x / fluid.scaleX);
  const cy = Math.floor(position.y / fluid.scaleY);
  const demand = 0.0015 * cells;
  for (const { x, y, weight } of uptake.offsets) {
    const gx = cx + x,
      gy = cy + y;
    if (!fluid.periodic && (gx < 0 || gy < 0 || gx >= fluid.size || gy >= fluid.size)) continue;
    const index = fluid.IX(gx, gy);
    // A channel can start below the ordinary depletion floor. Feeding
    // there used to raise its nutrient level on contact.
    if (uptake.preservePoorPatches && field[index] <= 0.12) continue;
    field[index] = Math.max(0.12, field[index] - demand * weight);
  }
}
