import { binRuns, nearestImage, wrap } from './topology.mjs';

// Keep a numeric neighbor list from a padded grid, never a reference to
// a body. Reordering the population is safe if the new box in each slot
// still fits. Only the possible pairs are cached. Test live overlaps,
// encounter order and the nearest periodic image on every pass.
function fits(guard, boxes, n) {
  for (let k = 0; k < 4 * n; k += 4) {
    if (guard[k] <= boxes[k] && boxes[k + 1] <= guard[k + 1] &&
        guard[k + 2] <= boxes[k + 2] && boxes[k + 3] <= guard[k + 3]) continue;
    if (boxes[k] <= boxes[k + 1] && boxes[k + 2] <= boxes[k + 3]) return false;
  }
  return true;
}

// Limit the cost of ordering a crowded row. Oversized boxes and dense
// neighborhoods use the ordinary single-pass scan instead.
const ROW_LIMIT = 16;
function build(cache, boxes, n, width, height, work, pitch, periodic) {
  if (periodic && (width < pitch * 4 || height < pitch * 4)) return false;
  if (!(cache.guard?.length >= 4 * n) || cache.guard.length > Math.max(512, 16 * n)) {
    const capacity = Math.ceil(n * 1.25);
    cache.guard = new Float64Array(4 * capacity);
    cache.pairs = new Uint32Array(2 * capacity);
  }
  const { guard, pairs } = cache;
  const pad = pitch / 4;
  let area = 0;
  for (let k = 0; k < 4 * n; k += 4) {
    if (!(boxes[k] <= boxes[k + 1] && boxes[k + 2] <= boxes[k + 3])) {
      guard[k] = guard[k + 2] = Infinity;
      guard[k + 1] = guard[k + 3] = -Infinity;
      continue;
    }
    guard[k] = boxes[k] - pad;
    guard[k + 1] = boxes[k + 1] + pad;
    guard[k + 2] = boxes[k + 2] - pad;
    guard[k + 3] = boxes[k + 3] + pad;
    // One extra bin per axis for a partial final tile at a join.
    // The half-world bound guarantees a unique intersecting image.
    const w = guard[k + 1] - guard[k], h = guard[k + 3] - guard[k + 2];
    const slots = (Math.ceil(w / pitch) + 2) * (Math.ceil(h / pitch) + 2);
    area += w * h;
    // Avoid an extra full scan of an already crowded world. The pair
    // limit below also catches clusters confined to a small region.
    if (!(slots <= 64) || area > width * height / 2 ||
        (periodic && (2 * w >= width || 2 * h >= height))) return false;
  }

  let count = 0, previous = -1, size = 0, overflow = false;
  scan(guard, n, width, height, work, (i, j) => {
    if (i !== previous) {
      previous = i;
      size = 0;
    }
    if (++size > ROW_LIMIT || count >= 2 * n) {
      overflow = true;
      return;
    }
    pairs[count++] = i;
    pairs[count++] = j;
  }, pitch, periodic);
  if (overflow) return false;
  cache.width = width;
  cache.height = height;
  cache.pitch = pitch;
  cache.periodic = periodic;
  cache.count = count;
  cache.n = n;
  return true;
}

// Walk a cyclic row starting at the later box's first bin. If that
// bin lies in the older interval, it is already the first shared bin.
// Otherwise the older interval starts the shared run. The cache only
// admits intervals shorter than half a world with at least four bins.
function firstBin(origin, lo, hi, span, pitch, count) {
  const start = Math.floor(wrap(origin, span) / pitch);
  const left = Math.floor(wrap(lo, span) / pitch);
  const right = Math.floor(wrap(hi, span) / pitch);
  if (left <= right ? left <= start && start <= right : start >= left || start <= right) return 0;
  return (left < start ? count + left : left) - start;
}

function rank(cache, boxes, a, b, cols, rows) {
  const { width, height, pitch, periodic } = cache;
  if (!(boxes[b] <= boxes[b + 1] && boxes[b + 2] <= boxes[b + 3])) return Infinity;
  if (periodic) {
    const x = firstBin(boxes[a], boxes[b], boxes[b + 1], width, pitch, cols);
    const y = firstBin(boxes[a + 2], boxes[b + 2], boxes[b + 3], height, pitch, rows);
    return y * cols + x;
  }
  const x = Math.floor(Math.max(boxes[a], boxes[b]) / pitch);
  const y = Math.floor(Math.max(boxes[a + 2], boxes[b + 2]) / pitch);
  return Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x));
}

// The scan visits the first shared tile in row order and then follows
// a stack, so a tie in that tile visits the higher slot first. Only a
// row with multiple candidates can need reordering as the boxes move.
function order(cache, boxes, start, end) {
  const { pairs, ranks, pitch, width, height } = cache;
  const cols = Math.ceil(width / pitch), rows = Math.ceil(height / pitch);
  const a = pairs[start] * 4;
  for (let k = start; k < end; k += 2) {
    const j = pairs[k + 1];
    const key = rank(cache, boxes, a, j * 4, cols, rows);
    let h = k, row = (k - start) / 2;
    while (h > start && (ranks[row - 1] > key || (ranks[row - 1] === key && pairs[h - 1] < j))) {
      pairs[h + 1] = pairs[h - 1];
      ranks[row] = ranks[row - 1];
      h -= 2;
      row--;
    }
    pairs[h + 1] = j;
    ranks[row] = key;
  }
}

function edge(boxes, k, width, height) {
  return boxes[k] < 0 || boxes[k + 1] >= width || boxes[k + 2] < 0 || boxes[k + 3] >= height;
}

export function visitSweeps(boxes, n, width, height, work, visit, pitch = 24, periodic = false) {
  const cache = work.sweeps ??= { n: -1, age: 0, skip: 0, ranks: new Float64Array(ROW_LIMIT) };
  if (cache.n !== n || cache.width !== width || cache.height !== height ||
      cache.pitch !== pitch || cache.periodic !== periodic || !fits(cache.guard, boxes, n)) {
    // Frequent births or rapid motion can make rebuilding the padded
    // index costlier than a direct search. Back off before retrying.
    if (cache.n >= 0 && cache.age < 3) cache.skip = 12;
    cache.n = -1;
    cache.age = 0;
    if (cache.skip > 0 || !build(cache, boxes, n, width, height, work, pitch, periodic)) {
      cache.skip = cache.skip > 0 ? cache.skip - 1 : 64;
      return scan(boxes, n, width, height, work, visit, pitch, periodic);
    }
  }
  cache.age++;
  const { pairs, count } = cache;
  for (let k = 0; k < count;) {
    const i = pairs[k], a = i * 4;
    let end = k + 2;
    while (end < count && pairs[end] === i) end += 2;
    const l = boxes[a], r = boxes[a + 1], t = boxes[a + 2], b = boxes[a + 3];
    if (l <= r && t <= b) {
      if (end > k + 2) order(cache, boxes, k, end);
      for (let h = k; h < end; h += 2) {
        const j = pairs[h + 1], p = j * 4;
        if (!(boxes[p] <= boxes[p + 1] && boxes[p + 2] <= boxes[p + 3])) continue;
        if (periodic && (edge(boxes, a, width, height) || edge(boxes, p, width, height)))
          periodicPair(boxes, i, j, width, height, visit);
        else if (l <= boxes[p + 1] && r >= boxes[p] && t <= boxes[p + 3] && b >= boxes[p + 2])
          visit(i, j);
      }
    }
    k = end;
  }
}

// Each swept box is four numbers in loX, hiX, loY, hiY order. Min > max
// denotes absence. This index owns no body references. Callbacks must not
// modify boxes, recurse on the same workspace or change their order.
function scan(boxes, n, width, height, work, visit, pitch, periodic) {
  const cols = Math.ceil(width / pitch),
    rows = Math.ceil(height / pitch);
  if (work.buckets?.length !== cols * rows) work.buckets = new Uint32Array(cols * rows);
  else work.buckets.fill(0);
  if (!work.seen || work.seen.length < n) {
    const count = Math.max(32, Math.ceil(n * 1.25));
    work.seen = new Uint32Array(count);
    work.giants = new Uint32Array(count);
  } else work.seen.fill(0);
  const { buckets, seen, giants } = work;
  const runs = periodic ? (work.runs ??= []) : null;
  let stack = (work.stack ??= new Uint32Array(256)),
    cursor = 0,
    ng = 0;
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    const loX = boxes[k],
      hiX = boxes[k + 1],
      loY = boxes[k + 2],
      hiY = boxes[k + 3];
    if (!(loX <= hiX && loY <= hiY)) continue;
    const l = Math.max(0, Math.min(cols - 1, Math.floor(loX / pitch)));
    const r = Math.max(0, Math.min(cols - 1, Math.floor(hiX / pitch)));
    const t = Math.max(0, Math.min(rows - 1, Math.floor(loY / pitch)));
    const b = Math.max(0, Math.min(rows - 1, Math.floor(hiY / pitch)));
    const edge = periodic && (loX < 0 || hiX >= width || loY < 0 || hiY >= height);
    // Avoid writing a tile for every pixel of a pathological envelope.
    // Such a body checks every older one and is checked by each later one.
    let slots = (r - l + 1) * (b - t + 1), endRun = 0;
    if (edge) {
      endRun = binRuns(runs, loX, loY, hiX, hiY, width, height, pitch);
      slots = 0;
      for (let h = 0; h < endRun; h += 2) slots += runs[h+1] - runs[h] + 1;
    }
    const giant = slots > 64;
    for (let v = 0, end = giant ? i : ng; v < end; v++) {
      const j = giant ? v : giants[v],
        p = 4 * j;
      if (periodic) {
        periodicPair(boxes, i, j, width, height, visit);
        continue;
      }
      if (
        boxes[p] <= boxes[p + 1] &&
        boxes[p + 2] <= boxes[p + 3] &&
        loX <= boxes[p + 1] &&
        hiX >= boxes[p] &&
        loY <= boxes[p + 3] &&
        hiY >= boxes[p + 2]
      )
        visit(i, j);
    }
    if (giant) {
      giants[ng++] = i;
      continue;
    }
    if (cursor + 2 * slots > stack.length) {
      work.stack = new Uint32Array(2 * stack.length);
      work.stack.set(stack);
      stack = work.stack;
    }
    for (let row = edge ? 0 : t * cols; edge ? row < endRun : row <= b * cols; row += edge ? 2 : cols) {
      const end = edge ? runs[row+1] : row + r;
      for (let cell = edge ? runs[row] : row + l; cell <= end; cell++) {
        for (let link = buckets[cell] - 1; link >= 0; link = stack[link + 1] - 1) {
          const j = stack[link];
          if (seen[j] === i + 1) continue;
          seen[j] = i + 1;
          const p = 4 * j;
          if (periodic && (edge || boxes[p] < 0 || boxes[p+1] >= width || boxes[p+2] < 0 || boxes[p+3] >= height)) {
            periodicPair(boxes, i, j, width, height, visit);
            continue;
          }
          if (loX <= boxes[p + 1] && hiX >= boxes[p] && loY <= boxes[p + 3] && hiY >= boxes[p + 2])
            visit(i, j);
        }
        stack[cursor] = i;
        stack[cursor + 1] = buckets[cell];
        buckets[cell] = cursor + 1;
        cursor += 2;
      }
    }
  }
}

// Project the second sweep as one rigid image. The visited stamp above
// suppresses duplicate pairs even when both boxes straddle both seams.
function periodicPair(boxes, i, j, width, height, visit) {
  const a = i * 4, b = j * 4;
  if (boxes[b] > boxes[b+1] || boxes[b+2] > boxes[b+3]) return;
  const x = (boxes[b] + boxes[b+1]) / 2, y = (boxes[b+2] + boxes[b+3]) / 2;
  const dx = nearestImage(x, (boxes[a] + boxes[a+1]) / 2, width) - x;
  const dy = nearestImage(y, (boxes[a+2] + boxes[a+3]) / 2, height) - y;
  if (boxes[a] <= boxes[b+1] + dx && boxes[a+1] >= boxes[b] + dx &&
      boxes[a+2] <= boxes[b+3] + dy && boxes[a+3] >= boxes[b+2] + dy)
    visit(i, j, dx, dy);
}
