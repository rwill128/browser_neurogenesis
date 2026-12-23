// Cell counts are independent of the growth cost reference. Historical
// worlds keep their original room for mutation, growth and regeneration.
export const LARGE_BODY_RULES = 187;
export const MAX_BODY_CELLS = 48;

export function bodyCellLimit(rules = LARGE_BODY_RULES) {
  return rules >= LARGE_BODY_RULES ? MAX_BODY_CELLS : rules >= 12 ? 24 : 14;
}
