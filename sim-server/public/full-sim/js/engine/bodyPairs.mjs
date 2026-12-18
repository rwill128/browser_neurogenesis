import { binRuns, nearestImage } from './topology.mjs';
// Each swept box is four numbers in loX, hiX, loY, hiY order. Min > max
// denotes absence. This index owns no body references. Callbacks must not
// modify boxes, recurse on the same workspace or change their order.
export function visitSweeps(boxes, n, width, height, work, visit, pitch = 24, periodic = false) {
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
