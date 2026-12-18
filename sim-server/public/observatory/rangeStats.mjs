// Read-only statistics for two nonempty sets of living body centers.
// IDs and region IDs are numbers. A region boundary never blocks proximity.
export const NEIGHBOR_RADIUS = 100;
const radius2 = NEIGHBOR_RADIUS ** 2;

// Use a common denominator so equal contributions tie exactly. An unmatched
// region still contributes to its group's denominator.
function compareRegions(a, b) {
  const counts = new Map();
  for (const p of a) {
    let entry = counts.get(p.region);
    if (!entry) {
      entry = { a: 0, b: 0 };
      counts.set(p.region, entry);
    }
    entry.a++;
  }
  for (const p of b) {
    const entry = counts.get(p.region);
    if (entry) entry.b++;
  }
  let sum = 0,
    greatest = 0,
    sharedRegion = null;
  for (const [region, count] of counts) {
    const mass = Math.min(count.a * b.length, count.b * a.length);
    if (!mass) continue;
    sum += mass;
    if (mass > greatest || (mass === greatest && region < sharedRegion)) {
      greatest = mass;
      sharedRegion = region;
    }
  }
  return { overlap: sum / (a.length * b.length), sharedRegion };
}

// Split a private copy along each box's widest axis. This avoids scanning
// every neighbor of every resident in a crowded patch. Keep short leaves
// and collapse coincident targets to the lowest ID for distance ties.
function index(points, lo, hi) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  let least = points[lo];
  for (let i = lo; i < hi; i++) {
    const p = points[i];
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    if (p.id < least.id) least = p;
  }
  const node = { minX, maxX, minY, maxY, least, lo, hi, left: null, right: null };
  if (hi - lo <= 12 || (minX === maxX && minY === maxY)) return node;
  const axis = maxX - minX >= maxY - minY ? 'x' : 'y';
  const mid = axis === 'x' ? (minX + maxX) / 2 : (minY + maxY) / 2;
  let cut = lo;
  for (let i = lo; i < hi; i++) {
    const p = points[i];
    if (p[axis] >= mid) continue;
    points[i] = points[cut];
    points[cut++] = p;
  }
  // Bound recursion even for an outlier followed by a dense cluster.
  if (Math.min(cut - lo, hi - cut) * 8 < hi - lo) {
    const sorted = points.slice(lo, hi).sort((p, q) => p[axis] - q[axis]);
    for (let i = 0; i < sorted.length; i++) points[lo + i] = sorted[i];
    cut = lo + Math.floor(sorted.length / 2);
  }
  node.left = index(points, lo, cut);
  node.right = index(points, cut, hi);
  return node;
}

// For a box on the opposite side of the seam, its farther edge in the
// canonical map is its nearer edge around the back. Keep one search tree
// and one visit per individual even when both axes wrap.
function bound2(p, box, period) {
  let dx = Math.max(0, box.minX - p.x, p.x - box.maxX);
  let dy = Math.max(0, box.minY - p.y, p.y - box.maxY);
  if (period) {
    dx = Math.min(dx, period.width - Math.max(box.maxX - p.x, p.x - box.minX));
    dy = Math.min(dy, period.height - Math.max(box.maxY - p.y, p.y - box.minY));
  }
  return dx * dx + dy * dy;
}

function distance2(p, q, period) {
  let dx = Math.abs(p.x - q.x), dy = Math.abs(p.y - q.y);
  if (period) {
    dx = Math.min(dx, period.width - dx);
    dy = Math.min(dy, period.height - dy);
  }
  return dx * dx + dy * dy;
}

function beats(d2, a, b, best) {
  return d2 < best.d2 || (d2 === best.d2 && (a < best.a || (a === best.a && b < best.b)));
}

// On the first pass also look for a globally closer pair. Once we know
// this resident has a neighbor, only boxes that could improve it matter.
// The reverse pass asks only whether a neighbor exists.
function visit(points, node, p, best, found, lower, period) {
  if (lower > radius2) return found;
  if (best && !beats(lower, p.id, node.least.id, best)) best = null;
  if (!best && found) return true;
  if (node.left) {
    const l = bound2(p, node.left, period),
      r = bound2(p, node.right, period);
    const leftFirst = l <= r;
    found = visit(points, leftFirst ? node.left : node.right, p, best, found, Math.min(l, r), period);
    return visit(points, leftFirst ? node.right : node.left, p, best, found, Math.max(l, r), period);
  }
  if (node.minX === node.maxX && node.minY === node.maxY) {
    if (best) {
      best.d2 = lower;
      best.a = p.id;
      best.b = node.least.id;
    }
    return true;
  }
  for (let i = node.lo; i < node.hi; i++) {
    const q = points[i],
      d2 = distance2(p, q, period);
    if (d2 > radius2) continue;
    if (!best) return true;
    found = true;
    if (beats(d2, p.id, q.id, best)) {
      best.d2 = d2;
      best.a = p.id;
      best.b = q.id;
    }
  }
  return found;
}

function fractionNear(group, targets, best, neighbors, period) {
  // In a dense patch one target can witness coverage of the whole group.
  // We still need the exact closest pair on the first pass.
  const covered = group.every((p) => distance2(p, targets[0], period) <= radius2);
  if (covered && !best) {
    if (neighbors) for (const p of group) neighbors.push(p);
    return 1;
  }
  const points = targets.slice();
  const root = index(points, 0, points.length);
  let n = 0;
  for (const p of group) {
    if (!visit(points, root, p, best, covered, bound2(p, root, period), period)) continue;
    n++;
    if (neighbors) neighbors.push(p);
  }
  return n / group.length;
}

/**
 * Each array entry is one living individual { id, x, y, region }.
 * With a period, x and y must be canonical world coordinates.
 * Fractions count individuals once, including coincident centers. The
 * closest pair within the inclusive radius breaks ties by A ID then B ID.
 * The region with the largest shared fraction breaks ties by region ID.
 */
export function compareRanges(a, b, collectNeighbors = false, period = null) {
  if (!a.length || !b.length) return null;
  const { overlap, sharedRegion } = compareRegions(a, b);
  const best = { d2: Infinity, a: null, b: null };
  // Only the open range panel needs these references. Preserve input order
  // and count a body once however many opposite-form neighbors surround it.
  const neighbors = collectNeighbors ? { a: [], b: [] } : null;
  const nearA = fractionNear(a, b, best, neighbors?.a, period);
  const nearB = nearA ? fractionNear(b, a, null, neighbors?.b, period) : 0;
  const nearest = nearA ? { a: best.a, b: best.b, distance: Math.sqrt(best.d2) } : null;
  return { overlap, sharedRegion, nearA, nearB, nearest, ...(neighbors && { neighbors }) };
}
