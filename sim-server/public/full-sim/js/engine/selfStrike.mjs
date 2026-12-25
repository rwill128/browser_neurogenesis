import { toothReach } from '../classes/livingSurface.mjs';

// A mobile tooth can hit a folded limb even with no other body nearby.
// Cache only possible obstructions and socket supports, never a hit or a
// direction. A changed spring graph or a cell leaving its padded square
// invalidates the entire shortlist. All rows retain original index order.
const margin = 2;
export function prepareSelfStrike(pose, body, graph, rules) {
  const points = body.massPoints, n = points.length;
  if (!pose || pose.n !== n) pose = { n, bounds: new Float64Array(n*4), rows: [] };
  pose.graph = graph;
  const { bounds, rows } = pose;
  for (let i=0; i<n; ++i) {
    const p = points[i], k = i*4;
    bounds[k] = p.pos.x;
    bounds[k+1] = p.pos.y;
    bounds[k+2] = p.radius + margin;
    bounds[k+3] = p.radius * toothReach(p,rules) + margin;
    if (rows[i]) rows[i].ready = false;
  }
  return pose;
}

export function selfStrikeRow(pose, index) {
  if (!pose) return;
  const { graph, bounds, n } = pose;
  const row = pose.rows[index] ??= { points: [], supports: [], links: [] };
  if (row.ready) return row;
  const k = 4*index, x = bounds[k], y = bounds[k+1];
  // Round outward to include tangencies at the edge of a moving guard.
  const reach = bounds[k+3] + 1e-8;
  const left = x-reach, right = x+reach, top = y-reach, bottom = y+reach;
  const { points, supports, links } = row;
  let np = 0, ns = 0, nl = 0;
  for (let i=0; i<n; i++) {
    const a = 4*i, r = bounds[a+2];
    if (i !== index && bounds[a]+r >= left && bounds[a]-r <= right &&
        bounds[a+1]+r >= top && bounds[a+1]-r <= bottom) points[np++] = i;
  }
  for (let i=0; i<graph.length; i+=3) {
    const u = graph[i], v = graph[i+1];
    if (u === index || v === index) {
      supports[ns++] = i/3;
      continue;
    }
    // A strut is always thinner than both disks. Its entire length,
    // even between two distant endpoints, lies inside their joint box.
    const a = 4*u, b = 4*v, r = bounds[a+2], s = bounds[b+2];
    if (Math.max(bounds[a]+r,bounds[b]+s) < left || Math.min(bounds[a]-r,bounds[b]-s) > right ||
        Math.max(bounds[a+1]+r,bounds[b+1]+s) < top || Math.min(bounds[a+1]-r,bounds[b+1]-s) > bottom) continue;
    links[nl++] = i/3;
  }
  points.length = np;
  supports.length = ns;
  links.length = nl;
  row.ready = true;
  return row;
}
