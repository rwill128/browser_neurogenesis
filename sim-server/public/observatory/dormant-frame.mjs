import { MAX_BYTES, TEXT, NUMBER, INTEGER, check, smallInteger } from './specimenFormat.mjs';

// Cold storage is private to this process. Ordinary checkpoints and exposed
// frames still use independent, unchanged V1 bytes. Shared spans stay private
// even if a caller holds a seed's geometry or edits an exported frame.
const coldSpans = new WeakMap();

// Recurring exact descent vectors. Table misses store the original bytes
// inline. A collision can evict a row, never substitute an unequal value.
// 512 entries of at most 1024 bytes apart from spans still in use.
const recentRows = new Array(512);
export function sharedRow(bytes, view, start, size) {
  let hash = 2166136261;
  for (let i = 0; i < size; i += 4) hash = Math.imul(hash ^ view.getUint32(start + i, true), 16777619);
  const index = hash >>> 23;
  const prior = recentRows[index];
  if (prior?.length === size) {
    let i = 0;
    while (i < size && prior[i] === bytes[start + i]) i++;
    if (i === size) return prior;
  }
  recentRows[index] = bytes.slice(start, start + size);
}

// Keep a private list of immutable channel names. Siblings share many names,
// including on load via shareLabels. Unusual names use the ordinary writer.
export function labelSize(labels) {
  let size = 0;
  for (let j = 0; j < labels.length; j++) {
    const s = labels[j];
    if (typeof s !== 'string' || s.length > 16383 || /[^\x00-\x7f]/.test(s)) return 0;
    size += (s.length < 128 ? 2 : 3) + s.length;
  }
  return size;
}

// Key the reconstruction instructions by the private buffer. A collected
// seed releases its own fragments without a global sweep or reference list.
export function storeDormant(bytes, parts) {
  check(Number.isFinite(parts.energy));
  coldSpans.set(bytes, parts);
}

// Waking and saving receive complete independent frames. A reserve may
// cross between the one-byte and nine-byte encodings in either direction.
export function dormantFrame({ bytes, creatureEnergy }) {
  const parts = coldSpans.get(bytes);
  check(parts);
  const { size, spans, energy } = parts;
  const current = creatureEnergy ?? energy,
    short = smallInteger(current);
  const length = size - (smallInteger(energy) ? 1 : 9) + (short ? 1 : 9);
  check(length <= MAX_BYTES);
  const out = new Uint8Array(length);
  let read = 0,
    write = 0;
  for (let i = 0; i < spans.length; i += 2) {
    const next = spans[i],
      span = spans[i + 1];
    if (read < next) {
      out.set(bytes.subarray(read, next), write);
      write += next - read;
      read = next;
    }
    if (span === null) {
      if (short) out[write++] = INTEGER + current;
      else {
        out[write++] = NUMBER;
        new DataView(out.buffer).setFloat64(write, current, true);
        write += 8;
      }
    } else if (typeof span === 'number') write += span;
    else if (Array.isArray(span)) {
      for (const s of span) {
        out[write++] = TEXT;
        if (s.length >= 128) out[write++] = 128 | (s.length & 127);
        out[write++] = s.length < 128 ? s.length : s.length >>> 7;
        for (let j = 0; j < s.length; j++) out[write++] = s.charCodeAt(j);
      }
    } else {
      out.set(span, write);
      write += span.length;
    }
  }
  check(write + bytes.length - read === length);
  out.set(bytes.subarray(read), write);
  return out;
}
