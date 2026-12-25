import { mountedStroke } from './mountStroke.mjs';
import { strokePath } from './embryonicStroke.mjs';
// Expand a short growth instruction in material coordinates, only on a
// successful growth roll. No raster or extra particles persist between ticks.
import { carryBud, clearGrowthSite, growthFrame } from './growthSites.mjs';
import { MovementType } from '../classes/constants.js';

const mobile = [MovementType.FLOATING, MovementType.NEUTRAL];
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const tau = Math.PI * 2;
const flank = Math.sqrt(3) / 2;

// Reserve the existing 0..4 addresses for ordinary builds. Placement failures
// must not renumber a sibling, later row or its matching neural channels.
export const strokeSlot = (sector, row, lane) => 8 + sector * 18 + row * 3 + lane;
export function strokeAddress(slot) {
  const v = slot - 8;
  if (!Number.isInteger(v) || v < 0 || v >= 144) return null;
  return { sector: Math.floor(v / 18), row: Math.floor((v % 18) / 3), lane: v % 3 };
}

// One stroke contributes the peak of its smooth segment kernels, including
// rounded ends. Different copies add together. A bend cannot count twice.
export function strokeDensity(lines, x, y) {
  let sum = 0;
  for (const { path } of lines) {
    let peak = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
      const u = x - a.x - t * dx,
        v = y - a.y - t * dy;
      const width = a.width + t * (b.width - a.width);
      const h = 1 - (u * u + v * v) / (4 * width * width);
      if (h > 0) peak = Math.max(peak, h * h);
    }
    sum += peak;
  }
  return sum;
}

// A ray begins on the existing outline. The endpoint with the largest
// projection in that direction can grow away from the body without crossing
// a hub buried in its tissue. All roots are chosen on the same original pose.
function support(body, dx, dy) {
  let anchor,
    source,
    axis,
    best = -Infinity;
  for (const p of body.massPoints) {
    const score = dx * p.pos.x + dy * p.pos.y;
    if (score > best) {
      best = score;
      anchor = p;
    }
  }
  best = -Infinity;
  for (const s of body.springs) {
    const other = s.p1 === anchor ? s.p2 : s.p2 === anchor ? s.p1 : null;
    if (!other) continue;
    const x = anchor.pos.x - other.pos.x,
      y = anchor.pos.y - other.pos.y;
    const score = (dx * x + dy * y) / Math.hypot(x, y);
    if (score > best) {
      best = score;
      source = s;
      axis = other;
    }
  }
  return source ? { anchor, source, axis } : null;
}

export function traceStrokes(body, g) {
  const frame = growthFrame(body.massPoints, body.getAveragePosition());
  if (!frame) return [];
  const phase = Math.atan2(frame.uy, frame.ux) + g.angle;
  const lines = [];
  for (let sector = 0; sector < g.order; sector++) {
    for (let flip = 0; flip <= Number(g.reflect); flip++) {
      const hand = flip ? -1 : 1;
      const copy = g.reflect ? sector * 2 + flip : sector;
      let bearing = phase + (sector * tau) / g.order + hand * (g.reflect ? g.spread : 0);
      if (copy === g.variant) bearing += g.offset;
      const root = support(body, Math.cos(bearing), Math.sin(bearing));
      if (!root) continue;
      const width = g.pitch * g.width;
      const path = strokePath({ x: root.anchor.pos.x, y: root.anchor.pos.y, width }, bearing, hand, g);
      lines.push({ sector, flip, hand, path, ...root });
    }
  }
  return lines;
}

// Inputs shared by homologous sites are quantiles in the currently active
// stage's distributions. Each physical organ gets its own mutable state.
function sharedRolls(development, row, lane, cache) {
  const key = row * 3 + lane;
  if (!cache[key]) {
    development.at(strokeSlot(0, row, lane), 0, 1);
    const rolls = [];
    for (const k of [5, 6, 7, 8, 11]) rolls[k] = development.roll(k);
    cache[key] = { roll: (k) => rolls[k] };
  }
  return cache[key];
}

export function proposeStrokes(body, gene, growthProfile, development, config, reefs, mount) {
  const scale = config.BODY_LENGTH_SCALE ?? 1;
  const g = scale === 1 ? gene : { ...gene, pitch: gene.pitch * scale };
  // A preference can remain silent when the frame is incomplete. Resolve
  // roots once before pricing or clearance. Never retry a blocked tip.
  const mounted = mount ? mountedStroke(body, g, mount) : null;
  const lines = mounted ?? traceStrokes(body, g);
  body.spatialGrid?.observeStrokeMount?.(body, gene, mount, lines, !!mounted);
  const first = body.massPoints.length;
  const remaining = () => config.GROWTH_MAX_POINTS_PER_CREATURE - body.massPoints.length;
  const tipAxes = new Map(),
    cache = [],
    sides = [];
  const pad = Math.max(1, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR);
  let totalEdgeLength = 0;
  const meanRadius = body.massPoints.reduce((sum, p) => sum + p.radius, 0) / first;
  const meanMass = body.massPoints.reduce((sum, p) => sum + p.mass, 0) / first;

  function insert(line, row, lane, x, y, base, axis, source) {
    const brace = lane !== 0;
    const depth = (base.branchDepth ?? 0) + 1;
    if (depth > 8) return null;
    const radius = clamp(meanRadius * g.taper ** (row + 1), 0.5 * scale, 12 * scale);
    const mass = clamp(meanMass * (radius / meanRadius) ** 2, 0.1, 2.5);
    for (const p of body.massPoints) {
      if ((p.pos.x - x) ** 2 + (p.pos.y - y) ** 2 < (pad * (radius + p.radius)) ** 2) return null;
    }
    const anchors = brace ? [base, axis] : [base];
    if (!clearGrowthSite(body, anchors, x, y, radius, config, reefs)) return null;
    const decision = sharedRolls(development, row, lane, cache);
    const nodeType = body._sampleWeightedEntry(
      growthProfile.newNodeTypeWeights,
      null,
      decision.roll(5),
    )?.nodeType;
    if (nodeType == null) return null;
    const p = body._createGrowthPoint({
      x,
      y,
      mass,
      radius,
      nodeType,
      anchor: base,
      growthProfile,
      development: decision,
      movementChoices: mobile,
    });
    const bud = brace ? null : { depth, source };
    carryBud(p, base, bud);
    if (!brace) tipAxes.set(p, axis);
    development.mark(p, base, axis, strokeSlot(line.sector, row, lane), brace ? 'brace' : 'tip', !!line.flip);
    body.massPoints.push(p);
    const edges = body._appendGrowthSprings(p, {
      anchor: base,
      springAnchors: anchors,
      targetRestLength: g.pitch,
      growthProfile,
      development: decision,
      bud,
    });
    totalEdgeLength += edges.length;
    return p;
  }

  // Grow a whole tier before its continuation. Never use the order of the
  // copies to decide which half of a tier fits beneath the cell limit.
  let live = lines;
  for (let row = 0; row < g.segments && live.length && remaining() >= live.length; row++) {
    const next = [],
      layer = [];
    for (const line of live) {
      const a = line.path[row],
        b = line.path[row + 1],
        base = line.anchor;
      const p = insert(line, row, 0, b.x, b.y, base, line.axis, line.source);
      if (!p) continue;
      layer.push({ line, row, base, p, a, b });
      line.axis = base;
      line.anchor = p;
      line.source = body.springs.at(-1);
      next.push(line);
    }
    sides.push(layer);
    live = next;
  }
  // Staggered flank samples turn overlapping ridges into filled tissue.
  // Each forms a triangle supported by the ends of an admitted segment.
  // Reserve capacity for the entire density-qualified layer before
  // inserting its first side. A tight limit cannot prefer one hand.
  for (const layer of sides) {
    if (!remaining()) break;
    const candidates = [];
    for (const { line, row, base, p, a, b } of layer) {
      for (let lane = 1; lane <= 2; lane++) {
        const h = line.hand * (lane === 1 ? flank : -flank);
        const x = (a.x + b.x) / 2 - h * (b.y - a.y);
        const y = (a.y + b.y) / 2 + h * (b.x - a.x);
        if (strokeDensity(lines, x, y) >= 9 / 16) candidates.push({ line, row, lane, x, y, base, p });
      }
    }
    if (candidates.length > remaining()) break;
    for (const { line, row, lane, x, y, base, p } of candidates) insert(line, row, lane, x, y, base, p);
  }
  return { nodesAdded: body.massPoints.length - first, totalEdgeLength, tipAxes };
}
