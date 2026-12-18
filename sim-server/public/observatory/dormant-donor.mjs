import { encodeGamete, decodeGamete } from './specimens.mjs';
import { dormantDonors } from './donor-state.mjs';

// Only a fertilization needs the genetic program. Keep the same shared
// parent record even when the parent died before the grain arrived.
export function donorForCross(donor) {
  const cold = dormantDonors.get(donor);
  if (!cold) return donor;
  return { genome: decodeGamete(cold.bytes).genome, record: cold.record, genes: cold.genes };
}

// A caller reading or editing the public donor gets ordinary writable
// properties from then on. All grains from this donor see the same object.
const fields = ['genome', 'record', 'genes'];
function wake(donor) {
  const full = donorForCross(donor);
  for (const key of fields)
    Object.defineProperty(donor, key, {
      value: full[key],
      enumerable: true,
      configurable: true,
      writable: true,
    });
  dormantDonors.delete(donor);
  return donor;
}
const descriptors = Object.fromEntries(
  fields.map((key) => [
    key,
    {
      enumerable: true,
      configurable: true,
      get() {
        return wake(this)[key];
      },
      set(value) {
        wake(this)[key] = value;
      },
    },
  ]),
);

export function restDonor(donor) {
  // Encode locally after validation. Never cache untrusted archive bytes.
  // Custom shapes and donors too large to encode can still drift normally.
  const keys = Object.keys(donor);
  if (
    Object.getPrototypeOf(donor) !== Object.prototype ||
    keys.length !== fields.length ||
    !keys.every((name, i) => name === fields[i]) ||
    !Number.isSafeInteger(donor.record?.id) ||
    !Array.isArray(donor.genome?.blueprintPoints)
  )
    return donor;
  let bytes;
  try {
    bytes = encodeGamete(donor);
  } catch {
    return donor;
  }
  const held = Object.defineProperties({}, descriptors);
  dormantDonors.set(held, { bytes, record: donor.record, genes: donor.genes });
  return held;
}

export function donorFrame(donor, encode, borrow = false) {
  const cold = dormantDonors.get(donor);
  if (!cold) return encode(donor);
  // Only the sequential block writer can borrow immutable internal storage.
  return borrow ? cold.bytes : cold.bytes.slice();
}
