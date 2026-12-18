import { motorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { makeShapeReader, RecordedBody } from './displayGeometry.mjs';
import { nodeNames } from './tissues.mjs';

// Viewer-only measurements of the current pose. Never serialize a branch
// classification or infer a developmental origin from an endpoint index.
const read = makeShapeReader();
let degree = new Uint32Array(0),
  neighbors,
  chain,
  onArm,
  radii;

function prepare(n) {
  if (n > degree.length) {
    degree = new Uint32Array(n * 2);
    neighbors = new Uint32Array(degree.length);
    chain = new Uint32Array(degree.length);
    onArm = new Uint8Array(degree.length);
    radii = new Float64Array(degree.length);
  }
  degree.fill(0, 0, n);
  neighbors.fill(0, 0, n);
}

function link(a, b) {
  degree[a]++;
  degree[b]++;
  // At degree two, subtract the incoming endpoint to get the outgoing one.
  neighbors[a] += b;
  neighbors[b] += a;
}

function indexShape(body, n) {
  prepare(n);
  // A recording can contain tens of thousands of bodies. Reject closed
  // meshes from packed link indices alone, without waking their cells.
  if (body instanceof RecordedBody) {
    const { links } = body.source;
    const end = body.linkOffset + 2 * body.springCount;
    for (let i = body.linkOffset; i < end; i += 2) link(links[i], links[i + 1]);
  } else {
    const p = body.massPoints;
    for (const s of body.springs) {
      const a = p.indexOf(s.p1),
        b = p.indexOf(s.p2);
      if (a < 0 || b < 0) return false;
      link(a, b);
    }
  }
  return true;
}

function signal(p) {
  if ((p.nodeType === 0 || p.nodeType === 1) && p.fedLastTick) return 'Fed';
  if (p.nodeType === 6 && p.seesTarget) return 'Saw a target';
  if (p.nodeType === 5 || p.nodeType === 7) {
    const flow = motorFlow(p);
    if (flow && (flow.x || flow.y)) return 'Pushed water';
  }
  return '';
}

function medianRadius(points) {
  const n = points.length;
  for (let i = 0; i < n; i++) radii[i] = points[i].radius;
  const ordered = radii.subarray(0, n).sort();
  return (ordered[(n - 1) >> 1] + ordered[n >> 1]) / 2;
}

function distance(a, b) {
  return Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
}

// Walk a free tip through two-neighbor joints until the first fork.
// A whole linear body, a loop and a single stretched spring are different
// shapes. Discard them before materializing any recorded geometry.
export function extendedBranch(body) {
  const n = body.cellCount ?? body.massPoints?.length;
  if (!(n >= 5) || !(body.springCount ?? body.springs?.length) || !indexShape(body, n)) return null;
  let points,
    radius,
    best = null;
  for (let tip = 0; tip < n; tip++) {
    if (degree[tip] !== 1) continue;
    chain[0] = tip;
    let count = 1,
      root = neighbors[tip];
    while (degree[root] === 2 && count < n) {
      const next = neighbors[root] - chain[count - 1];
      chain[count++] = root;
      root = next;
    }
    if (count < 2 || count >= n || !(degree[root] >= 3)) continue;
    chain[count] = root;
    if (!points) {
      points = read(body).massPoints;
      radius = medianRadius(points);
      if (!(radius > 0)) return null;
    }
    const a = points[root],
      b = points[tip];
    const reach = distance(a, b);
    if (!(reach >= 5 * radius)) continue;
    let length = 0,
      longest = 0;
    onArm.fill(0, 0, n);
    for (let k = 0; k < count; k++) {
      onArm[chain[k]] = 1;
      const span = distance(points[chain[k]], points[chain[k + 1]]);
      length += span;
      longest = Math.max(longest, span);
    }
    if (!(longest <= 0.7 * length)) continue;
    // Project the other cell disks onto the fork-to-tip axis. A folded
    // chain hidden inside the rest of the animal has no exposed reach.
    const dx = b.pos.x - a.pos.x,
      dy = b.pos.y - a.pos.y;
    let edge = -Infinity;
    for (let i = 0; i < n; i++) {
      if (onArm[i]) continue;
      const p = points[i];
      const along = ((p.pos.x - a.pos.x) * dx + (p.pos.y - a.pos.y) * dy) / reach;
      edge = Math.max(edge, along + p.radius);
    }
    const beyond = reach + b.radius - edge;
    if (!(beyond >= 3 * radius)) continue;
    // Prefer a measured signal, then the greatest extension. Return only
    // scalar readings and owned indices, never the borrowed display cells.
    const activity = signal(b);
    if (best && ((best.activity && !activity) || (!!best.activity === !!activity && best.beyond >= beyond)))
      continue;
    best = {
      tip,
      role: b.nodeType,
      activity,
      reach,
      beyond,
      diameter: 2 * radius,
      path: Array.from(chain.subarray(0, count + 1)).reverse(),
    };
  }
  return best;
}

export function branchLabel(branch) {
  return (
    nodeNames[branch.role] +
    ' · ' +
    (branch.path.length - 1) +
    ' links' +
    (branch.activity ? ' · ' + branch.activity.toLowerCase() : '')
  );
}
