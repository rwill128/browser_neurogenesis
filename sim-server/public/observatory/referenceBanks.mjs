import { wrap } from '../full-sim/js/engine/topology.mjs';

// Descriptive habitat proxy from ARCHIPELAGO.md, independent of named regions.
// Use the undepleted planes, including on restore. Neither current depletion
// nor resident organisms change a bank. This is never an admission test.
const minimumArea = 40000;

export function referenceBanks(fluid, baseLight, baseNutrients) {
  const { size: n, scaleX, scaleY, periodic } = fluid;
  const length = n * n;
  if (
    !Number.isSafeInteger(n) ||
    n <= 0 ||
    length > 0xffffffff ||
    !Number.isFinite(scaleX) ||
    !Number.isFinite(scaleY) ||
    scaleX <= 0 ||
    scaleY <= 0 ||
    baseLight.length !== length ||
    baseNutrients.length !== length
  )
    throw new RangeError('Bank fields must match the fluid grid');

  // Most 40× maps fit in one 16-bit plane including the smallest
  // patches. Widen only if a particularly fragmented map requires it.
  let labels = new Uint16Array(length),
    unvisited = 0xffff;
  for (let i = 0; i < length; i++) {
    const nutrients = baseNutrients[i];
    if (nutrients >= 0.58 && nutrients * baseLight[i] >= 0.13614) labels[i] = unvisited;
  }

  let sizes = new Uint32Array(Math.min(1024, length + 1));
  let components = 0,
    banks = 0;
  let queue = new Uint32Array(Math.min(length, 4096));
  let head, tail, count, id;
  function visit(i) {
    if (labels[i] !== unvisited) return;
    labels[i] = id;
    if (tail === queue.length) {
      // Retain only the active frontier.
      if (head * 2 >= tail) {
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
    id = ++components;
    if (id === unvisited) {
      const wide = new Uint32Array(length);
      for (let i = 0; i < length; i++) wide[i] = labels[i] === unvisited ? 0xffffffff : labels[i];
      labels = wide;
      unvisited = 0xffffffff;
    }
    if (id === sizes.length) {
      const larger = new Uint32Array(Math.min(length + 1, id * 2));
      larger.set(sizes);
      sizes = larger;
    }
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
    sizes[id] = count;
    if (count * scaleX * scaleY >= minimumArea) banks++;
  }

  // Stable descending sort. The original major ranks form an unchanged
  // prefix. Within equal areas the first cell in raster order wins.
  const order = new Uint32Array(components);
  for (let i = 0; i < components; i++) order[i] = i + 1;
  order.sort((a, b) => sizes[b] - sizes[a]);
  for (let i = 0; i < components; i++) sizes[order[i]] = i + 1;
  for (let i = 0; i < length; i++) labels[i] = sizes[labels[i]];
  return lookup(labels, n, scaleX, scaleY, banks, periodic, components - banks);
}

// One plane for both surveys. The historical lookup remains zero outside
// major banks. Only the inspection layer distinguishes smaller components.
function lookup(labels, n, scaleX, scaleY, count, periodic, small) {
  function cell(x, y) {
    const col = Math.floor((periodic ? wrap(x, n * scaleX) : x) / scaleX);
    const row = Math.floor((periodic ? wrap(y, n * scaleY) : y) / scaleY);
    return col >= 0 && row >= 0 && col < n && row < n ? row * n + col : -1;
  }
  function bankAt(x, y) {
    const rank = labels[cell(x, y)];
    return rank <= count ? rank : 0;
  }
  // Positive denotes a large bank, negative a small island. A zero is
  // open water and is never considered a discrete destination.
  function patchAt(x, y) {
    const rank = labels[cell(x, y)] || 0;
    return rank > count ? count - rank : rank;
  }
  const outlines = new Map();
  function outline(id, x, y) {
    if (outlines.has(id)) return outlines.get(id);
    const start = cell(x, y);
    if (!(id > 0 && id <= small) || labels[start] !== count + id) return;
    // Flood only on first view of an occupied island. One run stores a
    // grid start and a length in one safe integer, without bit shifts.
    const seen = new Set([start]);
    const add = (i) => {
      if (labels[i] === count + id) seen.add(i);
    };
    for (const i of seen) {
      if (i % n) add(i - 1);
      else if (periodic) add(i + n - 1);
      if (i % n < n - 1) add(i + 1);
      else if (periodic) add(i - n + 1);
      if (i >= n) add(i - n);
      else if (periodic) add(i + labels.length - n);
      if (i < labels.length - n) add(i + n);
      else if (periodic) add(i - labels.length + n);
    }
    const runs = [];
    let last = -2;
    for (const i of [...seen].sort((a, b) => a - b)) {
      if (i === last + 1 && i % n) runs[runs.length - 1]++;
      else runs.push(i * n);
      last = i;
    }
    outlines.set(id, runs);
    return runs;
  }
  return { count, bankAt, small, patchAt, outline };
}
