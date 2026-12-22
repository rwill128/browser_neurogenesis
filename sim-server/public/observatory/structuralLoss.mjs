import { shedDisconnected } from '../full-sim/js/classes/connectivity.mjs';
import { makeShapeReader } from './displayGeometry.mjs';

const read = makeShapeReader();

// One cell expires now. Return the other points lost in the same removal,
// in their original order. The engine keeps the largest connected fragment,
// breaking ties by the earliest surviving index. Give it private accounting
// and no tissue payment or scattering, so even frozen shapes can be read.
export function lossIfRemoved(body, pointIndex, onTie) {
  if (!body || !Number.isInteger(pointIndex) || pointIndex < 0) return [];
  const { massPoints, springs } = read(body);
  if (!massPoints?.[pointIndex] || massPoints.length < 3) return [];
  const removed = new Set([massPoints[pointIndex]]);
  const groups = shedDisconnected({ massPoints, springs, creatureEnergy: 0 }, removed, 0);
  if (groups && onTie) {
    const kept = massPoints.length - removed.size;
    const largest = [...new Set(groups.values())].filter(group => group.length === kept);
    if (largest.length > 1) onTie(largest.length, kept, massPoints.findIndex(p => !removed.has(p)));
  }
  const indices = [];
  for (let i = 0; i < massPoints.length; i++)
    if (i !== pointIndex && removed.has(massPoints[i])) indices.push(i);
  return indices;
}

// Rank all single-cell cuts in one depth-first traversal. A child's
// subtree separates when it has no spring back to a strict ancestor of
// its parent. All other subtrees stay connected through the ancestors.
// Ties don't affect counts. Use lossIfRemoved to identify the actual cells.
export function lossCounts(body) {
  const { massPoints, springs } = read(body);
  const counts = new Uint32Array(massPoints.length);
  if (counts.length < 3) return counts;
  const nodes = massPoints.map(() => ({
    adjacent: [], next: 0, order: 0, low: 0, parent: null, root: null,
    size: 1, separated: 0, largest: 0,
  }));
  const index = new Map(massPoints.map((p, i) => [p, nodes[i]]));
  for (const s of springs) {
    const a = index.get(s.p1), b = index.get(s.p2);
    if (!a || !b || a === b) continue;
    a.adjacent.push(b);
    b.adjacent.push(a);
  }

  let order = 0, largestRoot = null, secondSize = 0;
  for (const root of nodes) {
    if (root.order) continue;
    root.root = root;
    root.order = root.low = ++order;
    let node = root;
    while (node) {
      if (node.next < node.adjacent.length) {
        const next = node.adjacent[node.next++];
        if (next.order) {
          // A link back to the parent itself cannot bypass its removal.
          node.low = Math.min(node.low, next.order);
        } else {
          next.order = next.low = ++order;
          next.parent = node;
          next.root = root;
          node = next;
        }
        continue;
      }
      const parent = node.parent;
      if (parent) {
        parent.size += node.size;
        parent.low = Math.min(parent.low, node.low);
        if (node.low >= parent.order) {
          parent.separated += node.size;
          parent.largest = Math.max(parent.largest, node.size);
        }
      }
      node = parent;
    }
    // A disconnected input can retain an entirely different component.
    if (!largestRoot || root.size > largestRoot.size) {
      secondSize = largestRoot?.size ?? 0;
      largestRoot = root;
    } else secondSize = Math.max(secondSize, root.size);
  }

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const other = node.root === largestRoot ? secondSize : largestRoot.size;
    const remainder = node.root.size - 1 - node.separated;
    counts[i] = nodes.length - 1 - Math.max(other, remainder, node.largest);
  }
  return counts;
}
