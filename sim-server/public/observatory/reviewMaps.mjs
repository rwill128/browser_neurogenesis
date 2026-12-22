// The first eight bytes per site live in two RGBA planes. The last two
// are the two bytes of a region ID. Keep bytes independent, including the
// label bytes, so channel order and integer endianness round-trip exactly.
// The prefix makes this member a different length from a legacy raw map.
export const mapTag = 'UP10';

export function filterMaps(bytes, cells) {
  const side = Math.sqrt(cells);
  if (!Number.isSafeInteger(cells) || !Number.isInteger(side) || !side || bytes.length !== 10 * cells)
    throw new Error('Invalid recording map dimensions.');
  const out = new Uint8Array(bytes.length + mapTag.length);
  let k = 0;
  for (const c of mapTag) out[k++] = c.charCodeAt(0);
  for (let plane = 0; plane < 10; plane++) {
    const stride = plane < 8 ? 4 : 2;
    const start = plane < 4 ? plane : plane < 8 ? 4 * cells + plane - 4 : 8 * cells + plane - 8;
    const row = stride * side;
    for (let i = start; i < start + row; i += stride) out[k++] = bytes[i];
    for (let i = start + row; i < start + cells * stride; i += stride) out[k++] = bytes[i] - bytes[i - row];
  }
  return out;
}

// Also embedded in the browser decoder. The frame description has already
// bounded raw and checked it against this world's field size. Restore
// straight into the display buffer, even if a chunk splits the header,
// a channel, a scanline or either byte of a region ID.
export function mapDecoder(raw, tag) {
  const cells = (raw - tag.length) / 10, side = Math.sqrt(cells);
  if (!Number.isSafeInteger(side) || !side) throw new Error('Invalid recording map dimensions.');
  const out = new Uint8Array(raw - tag.length);
  function write(part, offset) {
    let j = 0;
    if (offset < 0 || offset + part.length > raw) throw new Error('Invalid recording map range.');
    while (j < part.length && offset + j < tag.length) {
      if (part[j] !== tag.charCodeAt(offset + j)) throw new Error('Unknown recording map format.');
      j++;
    }
    while (j < part.length) {
      const pos = offset + j - tag.length;
      const plane = Math.floor(pos / cells), pixel = pos - plane * cells;
      const stride = plane < 8 ? 4 : 2;
      const start = plane < 4 ? plane : plane < 8 ? 4 * cells + plane - 4 : 8 * cells + plane - 8;
      const stop = Math.min(part.length, j + cells - pixel), row = stride * side;
      let i = start + pixel * stride;
      for (; j < stop && i < start + row; j++, i += stride) out[i] = part[j];
      for (; j < stop; j++, i += stride) out[i] = part[j] + out[i - row];
    }
  }
  return { out, write };
}
