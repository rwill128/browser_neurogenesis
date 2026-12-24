import { frameSite } from '../full-sim/js/engine/embryonicStroke.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { makeShapeReader } from './displayGeometry.mjs';
import { nodeNames } from './tissues.mjs';

// Surviving cells can change index after shedding. A bud's material
// address can mention its supports, but cannot match an entire frame key.
export function materialSite(plan, p, i) {
  if (p.detached) return;
  if (!plan) return p; // Display geometry already matched at capture.
  const key = p.policyOrigin;
  if (!key) return;
  if (plan[i]?.policyLocus === key) return plan[i];
  if (key.startsWith('locus/')) {
    for (const q of plan) if (q.policyLocus === key) return q;
  }
}

export function armSite(plan, p, i) {
  return materialSite(plan, p, i)?.frameSite;
}

export const shaftPivot = p => p?.shaftPivot || (p?.fork?.role === 0 && !p.fork.on);

// Trace an old material span through a chain of inserted pivots. Each
// pivot needs exactly two neighbors along the frame. Ignore lateral tips,
// growth tissue and ambiguous paths through extra braces. This is a local
// lookup for the finder only. The drawings still show every real spring.
export function frameConnections(shape, pivots) {
  const { springs, massPoints, blueprintPoints } = shape;
  if (!pivots) return springs;
  const anchors = new Set();
  for (let i = 0; i < massPoints.length; i++) {
    const p = materialSite(blueprintPoints, massPoints[i], i);
    if (p?.frameSite !== undefined || p?.segmentSite !== undefined) anchors.add(massPoints[i]);
  }
  const neighbors = new Map();
  for (const p of pivots) neighbors.set(p, []);
  for (const { p1, p2, detached } of springs) {
    if (detached) continue;
    if (anchors.has(p2) || neighbors.has(p2)) neighbors.get(p1)?.push(p2);
    if (anchors.has(p1) || neighbors.has(p1)) neighbors.get(p2)?.push(p1);
  }
  let connections;
  for (const start of pivots) {
    const chain = new Set([start]), ends = [];
    let simple = true;
    for (const p of chain) {
      pivots.delete(p);
      const adjacent = neighbors.get(p);
      if (adjacent.length !== 2) simple = false;
      for (const q of adjacent) {
        if (anchors.has(q)) ends.push(q);
        else chain.add(q);
      }
    }
    if (simple && ends.length === 2 && ends[0] !== ends[1])
      (connections ??= springs.slice()).push({ p1:ends[0], p2:ends[1] });
  }
  return connections ?? springs;
}

// Only the finder and the selected animal need these measurements. The
// recording reader borrows one shape, so a search never wakes a whole frame.
const read = makeShapeReader();
const slots = new Int32Array(9 * 16);

function linked(springs, a, b) {
  for (const s of springs)
    if ((s.p1 === a && s.p2 === b) || (s.p1 === b && s.p2 === a)) return true;
  return false;
}

// A frame has up to seven cells along each ray. Pack the path from the
// hub into four bits per living role, reserving zero for a broken path.
// The weapon allele only counts when expressed by a predator cell.
const paths = new Uint32Array(slots.length);
const thornRole = nodeNames.length + 1;

function repeats(points, connections, linkedRays, arms, pose, thorns, detail) {
  paths.fill(0);
  let best = 0;
  for (let ray = 1; ray <= 8; ray++) {
    if (!(linkedRays & (1 << ray))) continue;
    const base = ray * 16;
    for (let row = 1; row <= 7; row++) {
      // Both tips of a fork attach to the preceding main cell. Check
      // the fork even if the corresponding main tip has been lost.
      const previous = base + row - 1;
      for (let fork = row > 1 ? 8 : 0; fork >= 0; fork -= 8) {
        const key = base + row + fork, p = points[slots[key]];
        if (!p || !Number.isInteger(p.nodeType) || !nodeNames[p.nodeType]) continue;
        if ((row > 2 || fork) && !linked(connections, points[slots[previous]], p)) continue;
        const role = isThorn(p) ? thornRole : p.nodeType + 1;
        const path = ((row > 1 ? paths[previous] : 0) << 4) | role;
        paths[key] = path;
        if (thorns ? role !== thornRole : row < 2) continue;
        let copies = 1, samePath = true;
        for (let i = key - 16; i >= 16; i -= 16) {
          if (paths[i] === path) copies++;
          else if (thorns && (paths[i] & 15) === thornRole) {
            copies++;
            samePath = false;
          }
        }
        if (copies < 2) continue;
        // Favor patterns covering many arms, long repeats and clear poses.
        const score = Math.round(pose * copies * (1 + copies / arms) * (thorns ? 1 + row / 16 : 2 + row));
        if (score <= best) continue;
        best = score;
        if (detail) Object.assign(detail, { copies, path: samePath ? path : 0, row, fork: !!fork });
      }
      if (!paths[base + row]) break;
    }
  }
  return best;
}

// Test a cycle along the same row of at least three real arms. Never
// accept the hub's triangles, a pair of braces, or an inherited link
// that has since torn. Ray IDs can be out of order after duplication.
function outerRing({ massPoints, springs }) {
  const at = (ray,row) => massPoints[slots[ray*16+row]];
  const rowPoints = [];
  for (let row=2; row<=7; ++row) {
    rowPoints.length=0;
    // The ring itself can keep an outer cell alive after an inward
    // spoke tears. A missing radial path or even a lost hub is allowed.
    for (let ray=1; ray<=8; ++ray) {
      const p=at(ray,row);
      if (p) rowPoints.push(p);
    }
    const n=rowPoints.length;
    if (n<3) continue;
    // A valid perimeter can also have a diagonal. Walk every possible
    // order of the surviving sites, bounded by eight arms.
    function loop(from, left) {
      if (!left) return linked(springs,from,rowPoints[0]);
      for (let i=1; i<n; ++i)
        if ((left & (1<<i)) && linked(springs,from,rowPoints[i]) &&
            loop(rowPoints[i],left ^ (1<<i))) return true;
      return false;
    }
    if (loop(rowPoints[0], (1<<n)-2)) return n;
  }
  return 0;
}

function measure(body, detail, filter) {
  const shape = read(body), points = shape.massPoints;
  if (!points?.length) return 0;
  let tissue = 0, rays = 0, reflected = 0, pivots;
  for (let i = 0; i < points.length; i++) {
    const material = materialSite(shape.blueprintPoints, points[i], i);
    if (shaftPivot(material)) (pivots ??= new Set()).add(points[i]);
    const site = material?.frameSite;
    if (site === undefined) continue;
    if (!frameSite(site)) return 0;
    const key = Math.abs(site), bit = 1 << (key >> 4);
    if (!rays) slots.fill(-1);
    if (slots[key] >= 0 || ((rays & bit) && !!(reflected & bit) !== (site < 0))) return 0;
    slots[key] = i;
    rays |= bit;
    if (site < 0) reflected |= bit;
    if (key) tissue++;
  }
  if (filter === 'linkRing') return rays && tissue>=3 && shape.springs?.length>=3 ? outerRing(shape) : 0;
  if (detail) detail.surviving = tissue;
  if (!rays || slots[0] < 0 || !shape.springs?.length) return 0;

  // Require a connection through the first two sites of the same ray. Extra branches at a
  // fork count as tissue, never as independent arms. A brace between
  // neighboring rays cannot substitute for a missing link to the hub.
  const hub = points[slots[0]], connections = frameConnections(shape, pivots);
  let linkedRays = 0, arms = 0, cos = 0, sin = 0, shortest = Infinity, longest = 0;
  for (let ray = 1; ray <= 8; ray++) {
    const bit = 1 << ray;
    if (!(rays & bit)) continue;
    const a = points[slots[ray * 16 + 1]], b = points[slots[ray * 16 + 2]];
    if (!a || !b || !linked(connections, hub, a) || !linked(connections, a, b)) continue;
    // Match the display's Float32 coordinates even when reading the local
    // simulation. A body occupies one contiguous image across a seam.
    const x = Math.fround(a.pos.x), y = Math.fround(a.pos.y);
    const ux = x - Math.fround(hub.pos.x), uy = y - Math.fround(hub.pos.y);
    const vx = Math.fround(b.pos.x) - x, vy = Math.fround(b.pos.y) - y;
    const d = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
    if (!(d > 0)) continue;
    const reach = (ux + vx) ** 2 + (uy + vy) ** 2;
    shortest = Math.min(shortest, reach);
    longest = Math.max(longest, reach);
    cos += (ux * vx + uy * vy) / d;
    sin += (ux * vy - uy * vx) / d * (reflected & bit ? -1 : 1);
    linkedRays |= bit;
    arms++;
  }
  if (detail) detail.linked = arms;
  if (arms < 2 || (reflected && (!(linkedRays & reflected) || !(linkedRays & ~reflected)))) return 0;

  // Order examples by inner extension, matching turns (undo reflection),
  // comparable reach and the number of linked arms. No shape threshold.
  const extension = (1 + cos / arms) / 2;
  const agreement = Math.sqrt(cos * cos + sin * sin) / arms;
  const balance = longest > 0 ? Math.sqrt(shortest / longest) : 0;
  const rank = 1 + Math.round(100 * (extension + agreement + balance) + 8 * arms);
  if (filter === 'matchingArms' || filter === 'thornArms')
    return repeats(points, connections, linkedRays, arms, rank, filter === 'thornArms', detail);
  return reflected ? -rank : rank;
}

export function armRank(body, filter) {
  const rank = measure(body, null, filter);
  return Math.max(0, filter === 'mirroredArms' ? -rank : rank);
}

export function repeatedArmLabel(body, filter = 'matchingArms') {
  const detail = {};
  if (!measure(body, detail, filter) || !detail.copies) return '';
  const { copies, row, fork } = detail;
  const roles = [];
  const name = role => role === thornRole ? 'Thorn' : nodeNames[role - 1];
  for (let path = detail.path; path; path >>>= 4) roles.unshift(name(path & 15));
  // Both prongs can carry a different repeated organ. Include the other
  // prong only if it matches across the entire set of arms just counted.
  if (detail.path && row > 1) {
    let sibling;
    for (let base = 16; base < paths.length; base += 16) {
      if (paths[base + row + (fork ? 8 : 0)] !== detail.path) continue;
      const peer = paths[base + row + (fork ? 0 : 8)] & 15;
      sibling ??= peer;
      if (peer !== sibling) { sibling = 0; break; }
    }
    if (sibling) {
      const main = roles.pop();
      roles.push(fork ? name(sibling) + ' + ' + main : main + ' + ' + name(sibling));
      return copies + ' arms · ' + roles.join(' → ') + ' (fork)';
    }
  }
  // A repeated thorn need not imply that its supporting tissues match.
  const pattern = roles.length ? roles.join(' → ') : 'Thorn at link ' + row;
  return copies + ' arms · ' + pattern + (fork ? ' (fork)' : '');
}

export function inspectArms(body) {
  let total = 0, arms = 0, seen = 0, reflected = false;
  const instructions = [];
  for (const p of body.blueprintPoints) {
    const site = p.frameSite;
    if (!site || !frameSite(site)) continue;
    const bit = 1 << (Math.abs(site) >> 4);
    if (!(seen & bit)) arms++;
    seen |= bit;
    if (p.organRepeat) {
      const row = Math.abs(site) & 15;
      instructions[row] = (instructions[row] ?? 0) + 1;
    }
    if (site < 0) reflected = true;
    total++;
  }
  if (!total) return;
  const detail = { total, arms, reflected, surviving: 0, linked: 0 };
  const repeated = instructions.filter(count => count >= 2);
  if (repeated.length) {
    detail.instructions = repeated.length;
    detail.shared = repeated.reduce((n, count) => n + count);
  }
  measure(body, detail);
  return detail;
}

export function armCaption(detail, alive, body) {
  if (!detail) return '';
  const { total, arms, reflected, surviving, linked } = detail;
  if (![total, arms, surviving, linked].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !arms || arms > 8 || arms > total || surviving > total || linked > arms || 2 * linked > surviving) return '';
  const { instructions, shared } = detail;
  const inherited = Number.isSafeInteger(instructions) && Number.isSafeInteger(shared) &&
    instructions > 0 && shared >= 2 * instructions && shared <= total
    ? '<small>' + (instructions === 1 ? 'One shared gene sets' : instructions + ' shared genes set') +
      ' tissue types at ' + shared + ' of ' + total + ' arm sites</small>' : '';
  const title = arms === 1 ? 'One arm in the plan' :
    (reflected ? 'Mirror pattern' : 'Rotational pattern') + ' · ' + arms + ' arms in the plan';
  const pattern = body && linked >= 2 ? repeatedArmLabel(body) : '';
  const thorns = body && linked >= 2 ? repeatedArmLabel(body, 'thornArms') : '';
  return `<div class="branch-measure"><strong>${title}</strong>${inherited}
    <small>${alive ? 'Now' : 'Last seen'} · ${surviving} of ${total} original arm cells · ${linked} ${linked === 1 ? 'arm' : 'arms'} linked through both inner sites</small>
    ${pattern ? '<small>' + pattern + '</small>' : ''}${pattern.startsWith(thorns) ? '' : '<small>' + thorns + '</small>'}</div>`;
}
