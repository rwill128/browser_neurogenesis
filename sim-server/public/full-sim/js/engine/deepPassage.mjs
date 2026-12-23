// Plankton production already tapers between these depths. Use the same
// transition for living tissue and the same outer edge for nurseries.
// The bed moves, so sample the current tile, never a named region.
export const DEEP_PASSAGE_RULES = 194;
export const DEEP_WATER = .82;
const edge = Math.fround(DEEP_WATER); // depthField stores Float32
const shelf = .47;

export function inDeepWater(rules, depth) {
  return rules >= DEEP_PASSAGE_RULES && depth >= edge;
}

export function passageShare(depth) {
  if (depth <= shelf) return 0;
  if (depth >= edge) return 1;
  const t = (depth - shelf) / (edge - shelf);
  return t * t * (3 - 2 * t);
}

// Eyes still respond to ambient light. Only usable photosynthetic energy
// follows the same depth limit as local plankton production.
export function harvestLight(rules, depth, incident) {
  return rules >= DEEP_PASSAGE_RULES && depth > shelf ? incident * (1 - passageShare(depth)) : incident;
}
