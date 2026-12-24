// One writer per layer, with readers gated by indexed / remaining. Links
// use 1-based slots so zero means empty. Body slots are local ordinals.
// Food uses the drift row even when deaths shift its visual ordinal.
export function reserveBins(grid, bins, count, food) {
  if (grid && grid.heads.length === bins && grid.next.length >= count &&
      grid.epoch < 0x7fffffff) return grid;

  const capacity = Math.ceil(count / 2048) * 2048;
  const words = 3 * bins + (food ? 4 : 1) * capacity + 3;
  const storage = new Int32Array(new SharedArrayBuffer(4 * words));
  let offset = 0;
  const take = n => storage.subarray(offset, offset += n);
  return {
    heads: take(bins), revisions: take(bins), active: take(bins),
    next: take(capacity),
    keys: food && take(capacity), order: food && take(capacity), ranks: food && take(capacity),
    counts: take(3), // occupied bins, incoming links, changed incoming links
    epoch: 0, stride: 0,
  };
}

// Only the cursor is private scratch. Leave every nonempty list in
// encounter order and patch just the links that differ from last time.
// Each slot occurs at most once, so comparing a predecessor's old link
// is safe even if that slot previously belonged to another bucket.
let tails = new Int32Array(0);
export function indexBins(grid, xy, owners, start, end, food, cols, size, width, height) {
  const { heads, next, revisions, active, counts, epoch, order, ranks, stride, keys } = grid;
  if (tails.length < heads.length) tails = new Int32Array(heads.length);
  let used = counts[0], linked = 0, changed = 0, aliases = false;
  for (let id = start; id < end; id++) {
    const x = xy[2 * id], y = xy[2 * id + 1];
    const bin = Math.floor(y / size) * cols + Math.floor(x / size);
    const inside = x >= 0 && x < width && y >= 0 && y < height;
    const i = id - start;
    let slot = i;
    if (food) {
      // Keep aliased edge columns in the physical list only. The eye
      // must skip these images even if the linear bin is valid.
      if (!(bin >= 0 && bin < heads.length)) {
        keys[i] = -1;
        continue;
      }
      keys[i] = bin;
      if (!inside) aliases = true;
      if (stride) {
        slot = order[i] / stride;
        ranks[slot] = i;
      }
    } else if (owners[id] < 0 || !inside) continue;
    linked++;
    const tail = tails[bin];
    if (!tail) {
      if (!heads[bin]) active[used++] = bin;
      if (heads[bin] !== slot + 1) {
        heads[bin] = slot + 1;
        revisions[bin] = epoch;
        changed++;
      }
    } else if (next[tail - 1] !== slot + 1) {
      next[tail - 1] = slot + 1;
      revisions[bin] = epoch;
      changed++;
    }
    tails[bin] = slot + 1;
  }
  // Visit the union of old and new occupied bins, including those that
  // just went empty. No full-map clear, even in a mostly empty ocean.
  let live = 0;
  for (let i = 0; i < used; i++) {
    const bin = active[i], tail = tails[bin];
    if (!tail) {
      heads[bin] = 0;
      revisions[bin] = epoch;
      continue;
    }
    if (next[tail - 1]) {
      next[tail - 1] = 0;
      revisions[bin] = epoch;
    }
    tails[bin] = 0;
    active[live++] = bin;
  }
  counts[0] = live;
  counts[1] = linked;
  counts[2] = changed;
  return aliases;
}
