import { LINK_RULES } from './linkTissue.mjs';
import { validForks } from './shaftForks.mjs';
import { validPattern } from './organPattern.mjs';

// A short path in material coordinates. The same construction is used at
// conception and by a growth site on the moving outline.
export function strokePath(start, bearing, hand, g) {
  const path = [start];
  for (let i = 0; i < g.segments; i++) {
    const a = path[i];
    path.push({
      x: a.x + g.pitch * Math.cos(bearing),
      y: a.y + g.pitch * Math.sin(bearing),
      width: a.width * g.taper,
    });
    bearing += hand * g.turn;
  }
  return path;
}

export const FRAME_RULES = 87;
export const DUPLICATION_RULES = 88;
export const BUD_RULES = 140;
export const RAY_RULES = 141;

// 0 is the origin. The sign distinguishes a reflection from a rotation.
// The upper digits identify a ray, the low four bits a material site.
// A second endpoint can branch from the next-to-last row.
export function frameSite(value) {
  return (
    Number.isInteger(value) &&
    (value === 0 || (Math.abs(value) >= 17 && Math.abs(value) < 16 * 9 && (Math.abs(value) & 7) > 0))
  );
}

// A duplication receipt lasts for this individual only. The inherited
// frame at this birth still has every original link along the path and
// every copy at the end of the plan. Later descendants can lose either.
function validDuplication(body, rules, note) {
  if (
    !note ||
    rules < DUPLICATION_RULES ||
    !Array.isArray(body.blueprintPoints) ||
    !Array.isArray(body.blueprintSprings) ||
    body.planChange.division !== undefined ||
    body.planChange.fusion !== undefined ||
    body.planChange.brace !== undefined
  )
    return false;
  const { copies, rows, mirrored } = note;
  if (
    !Number.isInteger(copies) ||
    copies < 2 ||
    copies > 5 ||
    !Number.isInteger(rows) ||
    rows < 2 ||
    rows > 4 ||
    typeof mirrored !== 'boolean' ||
    (mirrored && copies !== 2)
  )
    return false;
  const points = body.blueprintPoints,
    sites = new Map();
  for (let i = 0; i < points.length; i++) {
    const key = points[i]?.frameSite;
    if (key !== undefined) sites.set(key, i);
  }
  if (!sites.has(0) || sites.size !== copies * rows + 1) return false;
  const first = points.length - (copies - 1) * rows;
  const joined = (from, to) =>
    body.blueprintSprings.some(
      (s) => (s?.p1Index === from && s.p2Index === to) || (s?.p1Index === to && s.p2Index === from),
    );
  // A mirror preserves both ends of its axis. A rotated copy shares
  // only the hub, so changing signs cannot turn one into the other.
  const axis = points.findIndex(
    (p, i) =>
      p?.frameSite === undefined && joined(sites.get(0), i) && joined(sites.get(17), i) && joined(first, i),
  );
  if (mirrored !== axis >= 0) return false;
  for (let arm = 0; arm < copies; arm++) {
    let from = sites.get(0);
    for (let i = 0; i < rows; i++) {
      const key = (mirrored && arm ? -1 : 1) * (16 * (arm + 1) + i + 1);
      const to = sites.get(key);
      if (to === undefined || (arm && to !== first + (arm - 1) * rows + i)) return false;
      if (!joined(from, to)) return false;
      from = to;
    }
  }
  return true;
}

// Follow uninterrupted axial links from the hub. Use the same set of
// participating rays at conception and when checking a birth receipt.
export function matchedRows(points, links) {
  const sites = new Map(), rows = new Map();
  points.forEach((p, i) => {
    if (p?.frameSite !== undefined) sites.set(p.frameSite, i);
  });
  if (!sites.has(0)) return rows;
  for (let ray = 1; ray <= 8; ray++) {
    const sign = sites.has(ray * 16 + 1) ? 1 : -1;
    let prior = sites.get(0);
    for (let row = 1; row <= 7; row++) {
      const key = sign * (ray * 16 + row);
      const index = sites.get(key);
      if (index === undefined) break;
      const edge = links.find(
        (s) => (s?.p1Index === prior && s.p2Index === index) || (s?.p1Index === index && s.p2Index === prior),
      );
      if (!edge) break;
      if (row >= 2) {
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push({ prior, index, edge, key, sign });
      }
      prior = index;
    }
  }
  return rows;
}

// Only the birth receipt certifies a complete set of new tips. Older buds
// can precede them and may have lost their original neighbours by now.
function validBuds(body, rules, note) {
  const { blueprintPoints: points, blueprintSprings: springs, planChange } = body;
  if (
    !note ||
    rules < BUD_RULES ||
    !Array.isArray(points) ||
    !Array.isArray(springs) ||
    planChange.duplication !== undefined ||
    planChange.brace !== undefined ||
    planChange.division !== undefined ||
    planChange.fusion !== undefined
  )
    return false;
  const { row, copies, fork } = note;
  if (
    !Number.isInteger(row) ||
    row < 2 ||
    row > (fork ? 7 : 6) ||
    !Number.isInteger(copies) ||
    copies < 2 ||
    copies > 8 ||
    typeof fork !== 'boolean'
  )
    return false;
  const sources = matchedRows(points, springs).get(row);
  if (sources?.length !== copies) return false;
  const first = points.length - copies;
  for (let i = first; i < points.length; i++) {
    const tip = points[i];
    if (tip?.frameBud !== true) return false;
    const source = sources.find(({ key, sign }) => key + sign * (fork ? 8 : 1) === tip.frameSite);
    if (!source || source.index >= first || source.prior >= first) return false;
    // An extension attaches to the tip. A fork shares the tip's parent.
    const parent = fork ? source.prior : source.index;
    let degree = 0;
    for (const spring of springs) {
      const a = spring?.p1Index, b = spring?.p2Index;
      if (a !== i && b !== i) continue;
      if ((a === i ? b : a) !== parent) return false;
      degree++;
    }
    if (degree !== 1) return false;
  }
  return true;
}

// At this birth only, the suffix is a complete copy of one positive ray.
// Match by material address, not array order, role or final coordinates.
function validRay(body, rules, note) {
  const { blueprintPoints: points, blueprintSprings: springs, planChange } = body;
  if (
    !note ||
    rules < RAY_RULES ||
    !Array.isArray(points) ||
    !Array.isArray(springs) ||
    planChange.buds !== undefined ||
    planChange.duplication !== undefined ||
    planChange.brace !== undefined ||
    planChange.division !== undefined ||
    planChange.fusion !== undefined
  )
    return false;
  const { from, to, source, cells } = note;
  if (
    !Number.isInteger(from) || from < 2 || from > 7 || to !== from + 1 ||
    !Number.isInteger(source) || source < 1 || source > from ||
    !Number.isInteger(cells) || cells < 2 || cells > 14 || cells > points.length - 1 - 2 * from
  )
    return false;

  const first = points.length - cells, sites = new Map();
  let originals = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], key = p?.frameSite;
    if (i >= first && (p?.frameRay !== true || key === undefined)) return false;
    if (key === undefined) continue;
    const ray = key >> 4;
    if (key < 0 || ray > to || (ray === to) !== (i >= first)) return false;
    if (ray === source) originals++;
    sites.set(key, i);
  }
  const hub = sites.get(0);
  if (hub === undefined || originals !== cells) return false;
  const edges = new Set(), edge = (a, b) => Math.min(a, b) * points.length + Math.max(a, b);
  let otherRay, donorRows = 0, neighborRows = 0;
  for (const s of springs) {
    const a = s?.p1Index, b = s?.p2Index;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) return false;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (lo < 0 || hi >= points.length || edges.has(edge(lo, hi))) return false;
    edges.add(edge(lo, hi));
    if (lo >= first || hi < first || lo === hub) continue;
    // Each split band joins the new ray to the donor and one common
    // neighbor, at the same material row on both sides. Earlier receipts
    // permit only the original shoulder connections.
    const row = points[hi].frameSite & 15, ray = points[lo]?.frameSite >> 4;
    if (!ray || (points[lo].frameSite & 15) !== row || row > 7) return false;
    if (row !== 1 && (rules < LINK_RULES || s.girth === undefined)) return false;
    if (ray === source) donorRows |= 1 << row;
    else {
      otherRay ??= ray;
      if (otherRay !== ray) return false;
      neighborRows |= 1 << row;
    }
  }
  if ((donorRows >> 2) !== (neighborRows >> 2)) return false;
  for (let ray = 1; ray <= to; ray++) {
    const base = sites.get(ray * 16 + 1), next = sites.get(ray * 16 + 2);
    if (base === undefined || next === undefined || !edges.has(edge(hub, base)) || !edges.has(edge(base, next)))
      return false;
  }
  // Compare every internal and hub link both ways, including side forks.
  // There are at most fourteen material addresses per ray.
  const original = [hub], copy = [hub];
  for (let i = first; i < points.length; i++) {
    const old = sites.get(source * 16 + (points[i].frameSite & 15));
    if (old === undefined) return false;
    for (let j = 0; j < original.length; j++) {
      if (edges.has(edge(old, original[j])) !== edges.has(edge(i, copy[j]))) return false;
    }
    original.push(old);
    copy.push(i);
  }
  // The donor had to be a single connected piece without using the hub.
  const reached = new Set([sites.get(to * 16 + 1)]);
  for (const i of reached) {
    for (let j = first; j < points.length; j++) if (edges.has(edge(i, j))) reached.add(j);
  }
  return reached.size === cells;
}

// An arm can lose cells or its original base between generations. Holes
// are meaningful. Duplicate addresses or a reversed hand midway down a
// single ray are not. Check inherited points, independent of the live mesh.
export function validFrame(body, rules) {
  if (!validForks(body, rules) || !validPattern(body.blueprintPoints ?? [], rules)) return false;
  const addedRay = body.planChange?.ray;
  if (addedRay !== undefined && !validRay(body, rules, addedRay)) return false;
  const duplication = body.planChange?.duplication;
  if (duplication !== undefined && !validDuplication(body, rules, duplication)) return false;
  const note = body.planChange?.repeat;
  let seen,
    hands,
    affected = 0;
  for (const p of body.blueprintPoints ?? []) {
    const key = p?.frameSite;
    if (p?.frameBud !== undefined && (rules < BUD_RULES || p.frameBud !== true || !key)) return false;
    if (
      p?.frameRay !== undefined &&
      (rules < RAY_RULES || p.frameRay !== true || !(key >= 49) || p.frameBud !== undefined)
    )
      return false;
    if (key === undefined) continue;
    if (rules < FRAME_RULES || !frameSite(key)) return false;
    const address = Math.abs(key),
      ray = address >> 4;
    if (!seen) {
      seen = new Set();
      hands = new Map();
    }
    if (seen.has(address) || (hands.has(ray) && hands.get(ray) !== Math.sign(key))) return false;
    seen.add(address);
    hands.set(ray, Math.sign(key));
    if ((address & 15) === note?.row) affected++;
  }
  const buds = body.planChange?.buds;
  if (buds !== undefined && !validBuds(body, rules, buds)) return false;
  if (note === undefined) return true;
  return (
    !!note &&
    Number.isInteger(note.row) &&
    note.row > 0 &&
    note.row <= 7 &&
    Number.isInteger(note.copies) &&
    note.copies >= 2 &&
    note.copies <= affected &&
    Number.isFinite(note.stretch) &&
    note.stretch > 0 &&
    Number.isFinite(note.bend)
  );
}

export function frameStroke(count, rng, canAttach) {
  const mirror = rng() < 0.54;
  const copies = mirror ? 2 : 2 + Math.floor(rng() * 4);
  const stem = mirror ? Math.floor(rng() * 3) : 0;
  const split = rng() < 0.28;
  const segments = Math.max(
    copies >= 3 && !split && rng() < 0.57 ? 3 : 2,
    Math.min(5, Math.round((count - stem - 1) / copies) - Number(split)),
  );
  const spread = mirror ? 0.48 + 0.93 * rng() : 0;
  const turn = (rng() * 2 - 1) * 0.54;
  const fork = (0.77 + 0.54 * rng()) * (rng() < 0.5 ? 1 : -1);
  const taper = 0.9 + 0.17 * rng();
  const width = 0.24 + 0.074 * rng();
  const pitch = 0.93 + 0.09 * rng();
  const gene = { pitch, segments, taper, turn };
  const points = [[0, 0]],
    edges = [],
    sites = [0],
    links = [],
    bases = [];
  const cells = [{ relX: 0, relY: 0, radius: 0.316 }];
  function attach(x, y, radius, parent, site) {
    const p = { relX: x, relY: y, radius };
    if (!canAttach(cells, links, p, [parent])) return false;
    points.push([x, y]);
    const i = cells.push(p) - 1;
    sites.push(site);
    edges.push([parent, i]);
    links.push({ p1Index: parent, p2Index: i });
    return true;
  }
  // An axial stem is its own reference for the bending energy at the fork.
  for (let i = 1; i <= stem; i++) attach(-i, 0, 0.3, i - 1, undefined);
  for (let j = 0; j < copies; j++) {
    const hand = mirror && j ? -1 : 1;
    const angle = mirror ? hand * spread : (2 * Math.PI * j) / copies;
    const ray = strokePath({ x: 0, y: 0, width }, angle, hand, gene);
    let parent = 0,
      joint = 0;
    bases.push(points.length);
    const site = (row) => hand * ((j + 1) * 16 + row);
    for (let r = 1; r <= segments; r++) {
      const p = ray[r];
      if (r === segments) joint = parent;
      if (!attach(p.x, p.y, Math.max(0.17, Math.min(0.33, p.width)), parent, site(r))) return null;
      parent = points.length - 1;
    }
    if (split) {
      const p = ray[segments - 1],
        theta = angle + hand * ((segments - 1) * turn + fork);
      if (
        !attach(
          p.x + pitch * Math.cos(theta),
          p.y + pitch * Math.sin(theta),
          cells[parent].radius,
          joint,
          site(8 + segments),
        )
      )
        return null;
    }
  }
  // Bracing the first row supports the hinge while leaving the tips free.
  // Two opposing rays cannot take a chord through their own origin.
  if (copies > 2 || (mirror && spread < 1.15)) {
    for (let j = 0; j < (copies === 2 ? 1 : copies); j++) edges.push([bases[j], bases[(j + 1) % copies]]);
  }
  return { points, edges, sites, cells };
}
