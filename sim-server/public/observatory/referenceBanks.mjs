import { wrap } from '../full-sim/js/engine/topology.mjs';

// Descriptive habitat proxy from ARCHIPELAGO.md, independent of named regions.
// Use the undepleted planes, including on restore. Neither current depletion
// nor resident organisms change a bank. This is never an admission test.
const minimumArea = 40000;

export function referenceBanks(fluid, baseLight, baseNutrients) {
  const { size: n, scaleX, scaleY, periodic } = fluid;
  const length = n * n;
  if (!Number.isSafeInteger(n) || n <= 0 || length > 0xffffffff ||
      !Number.isFinite(scaleX) || !Number.isFinite(scaleY) || scaleX <= 0 || scaleY <= 0 ||
      baseLight.length !== length || baseNutrients.length !== length)
    throw new RangeError('Bank fields must match the fluid grid');

  // At 40× there is room for at most 10,560 retained banks. Discarding
  // smaller patches immediately also handles arbitrarily fragmented shores.
  const Label = length * scaleX * scaleY >= 65535 * minimumArea ? Uint32Array : Uint16Array;
  const labels = new Label(length);
  const unvisited = Label === Uint16Array ? 0xffff : 0xffffffff;
  for (let i = 0; i < length; i++) {
    const nutrients = baseNutrients[i];
    if (nutrients >= 0.58 && nutrients * baseLight[i] >= 0.13614) labels[i] = unvisited;
  }

  const sizes = [];
  let queue = new Uint32Array(Math.min(length, 4096));
  let head, tail, count, id;
  function visit(i) {
    if (labels[i] !== unvisited) return;
    labels[i] = id;
    if (tail === queue.length) {
      // A small patch may need erasing. Once large enough, keep only
      // its active frontier instead of reserving a second grid of indices.
      if (head * 2 >= tail && count * scaleX * scaleY >= minimumArea) {
        queue.copyWithin(0, head);
        tail -= head;
        head = 0;
      } else {
        const bigger = new Uint32Array(Math.min(length, 2 * tail));
        bigger.set(queue);
        queue = bigger;
      }
    }
    queue[tail++] = i;
    count++;
  }

  for (let start = 0; start < length; start++) {
    if (labels[start] !== unvisited) continue;
    head = tail = count = 0;
    id = sizes.length + 1;
    visit(start);
    while (head < tail) {
      const i = queue[head++];
      if (i % n) visit(i - 1);
      else if (periodic) visit(i + n - 1);
      if (i % n < n - 1) visit(i + 1);
      else if (periodic) visit(i - n + 1);
      if (i >= n) visit(i - n);
      else if (periodic) visit(i + length - n);
      if (i < length - n) visit(i + n);
      else if (periodic) visit(i - length + n);
    }
    if (count * scaleX * scaleY >= minimumArea) sizes.push(count);
    else for (let i = 0; i < tail; i++) labels[queue[i]] = 0;
  }

  // Largest first. Equal areas keep the order of their first raster cell.
  const order = sizes.map((_, i) => i);
  order.sort((a, b) => sizes[b] - sizes[a] || a - b);
  const rank = new Label(sizes.length + 1);
  for (let i = 0; i < order.length; i++) rank[order[i] + 1] = i + 1;
  for (let i = 0; i < length; i++) labels[i] = rank[labels[i]];
  return lookup(labels, n, scaleX, scaleY, sizes.length, periodic);
}

// Keep only the labels and primitive dimensions in the returned closure.
function lookup(labels, n, scaleX, scaleY, count, periodic) {
  function bankAt(x, y) {
    const col = Math.floor((periodic ? wrap(x, n * scaleX) : x) / scaleX);
    const row = Math.floor((periodic ? wrap(y, n * scaleY) : y) / scaleY);
    return col >= 0 && row >= 0 && col < n && row < n ? labels[row * n + col] : 0;
  }
  return { count, bankAt };
}
