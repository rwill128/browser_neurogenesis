// The V1 wire tags are shared by the archive encoder and decoder, and
// by the private seed store when it reconstructs a complete body frame.
// A new tag or a changed number requires a compatible archive reader.
export const MAX_BYTES = 16 * 1024 * 1024,
  MAX_SLOTS = 1_000_000,
  MAX_DEPTH = 96;
export const NIL = 0,
  UNDEF = 1,
  FALSE = 2,
  TRUE = 3,
  NUMBER = 4,
  TEXT = 5,
  REF = 6,
  LIST = 7,
  NUMBERS = 8,
  SET = 9,
  MAP = 10,
  VECTOR = 11,
  SCHEMA = 12,
  RECORD = 13,
  WORLD = 14,
  PATCH = 15,
  INTEGER = 16;

export function check(ok) {
  if (!ok) throw new Error('Invalid or oversized specimen frame');
}

export const smallInteger = (v) => Number.isInteger(v) && v >= 0 && v < 256 - INTEGER && !Object.is(v, -0);
