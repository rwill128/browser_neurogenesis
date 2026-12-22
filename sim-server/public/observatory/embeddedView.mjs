import config from '../full-sim/js/config.js';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { EMBEDDING_RULES } from '../full-sim/js/engine/embedding.mjs';
import { toothAxis } from '../full-sim/js/classes/livingSurface.mjs';
import { applyExtension } from '../full-sim/js/engine/fangMechanics.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { POINT, pointRole } from './displayGeometry.mjs';
import { recordedThorn } from './weaponState.mjs';
import { formColor } from './pigment.mjs';

// Resolve the exact wounded cell before replacing material identities
// with frame-local slots. A new cell at an old index cannot hold the tip.
export function liveEmbedding(world, body, p) {
  if (!p.embedded || p.thorn || p.detached || !(world.rules >= EMBEDDING_RULES)) return;
  const { id, site, depth } = p.embedded;
  const prey = world.living.get(id);
  if (!prey || prey === body) return;
  const siteIndex = prey.massPoints.findIndex(q => !q.detached && q.policyOrigin === site);
  if (siteIndex < 0) return;
  // A tooth stays wedged even if its cell runs out of energy. The usual
  // visible reach is zero in that state, so retain its physical width.
  const strength = body._sanitizePredatorRadiusGene(p.predatorRadiusGene) / config.PREDATOR_RADIUS_GENE_MAX;
  return { id, siteIndex, depth, strength };
}

export function recordEmbedding(rows, world, body, i, p) {
  const hold = liveEmbedding(world, body, p);
  if (hold) (rows ??= []).push([body.id, i, hold.id, hold.siteIndex, hold.depth, hold.strength]);
  return rows;
}

// Recorded bodies can lend one common shape to the renderer. Access the
// other cell directly, without overwriting that shape or expanding a mesh.
function cell(body, index) {
  const points = body.source?.points;
  if (points) {
    const k = body.pointOffset + index * POINT;
    return { x: points[k], y: points[k + 1], r: points[k + 2] };
  }
  const p = body.massPoints[index];
  return { x: p.pos.x, y: p.pos.y, r: p.radius };
}

export function readEmbeddings(rows, view, count) {
  if (rows === undefined) return;
  if (!(view.rules >= EMBEDDING_RULES && Array.isArray(rows) && rows.length && rows.length <= count))
    throw Error('Invalid embedded teeth.');
  const caught = new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 6) throw Error('Invalid embedded tooth.');
    const [owner, index, id, siteIndex, depth, strength] = row;
    const b = view.living.get(owner), prey = view.living.get(id);
    if (!b || !prey || b === prey || pointRole(b, index) !== NodeType.PREDATOR ||
        recordedThorn(b.weaponState, index) || pointRole(prey, siteIndex) === undefined ||
        !Number.isFinite(strength) || !(strength > 0 && strength <= 1) ||
        !Number.isFinite(depth) || !(depth > 0 &&
          depth <= .9 * Math.min(cell(b, index).r, cell(prey, siteIndex).r) + 1e-6))
      throw Error('Invalid embedded tooth.');
    let teeth = caught.get(owner);
    if (!teeth) caught.set(owner, teeth = []);
    if (teeth[index]) throw Error('Duplicate embedded tooth.');
    teeth[index] = { id, siteIndex, depth, strength };
  }
  return caught;
}

export function caughtTooth(shape, p, hold) {
  const tooth = toothAxis(shape, p, hold.strength, true);
  return tooth.tip ? applyExtension(tooth, p) : undefined;
}

// Put the split rim where the rounded tip entered the victim's surface,
// rather than at the end of its unobstructed projection inside the cell.
export function embeddedPose(world, p, tooth, hold) {
  const prey = world.living.get(hold.id);
  const { x, y, r } = cell(prey, hold.siteIndex);
  const dx = wrapDelta(x - p.pos.x, world.width), dy = wrapDelta(y - p.pos.y, world.height);
  const { ux, uy, tip, length } = tooth;
  const along = dx * ux + dy * uy, side = dx * uy - dy * ux;
  const radius = r + tip;
  if (!(along > 0 && Math.abs(side) < radius)) return;
  const entry = along - Math.sqrt(radius * radius - side * side);
  if (entry > length) return;
  const t = tip / radius;
  return { x: p.pos.x + (1 - t) * entry * ux + t * dx,
    y: p.pos.y + (1 - t) * entry * uy + t * dy,
    angle: Math.atan2(uy, ux), unit: Math.min(tip, .48 * r, .48 * p.radius),
    depth: Math.min(1, hold.depth / (.9 * Math.min(r, p.radius))), color: formColor(prey) };
}
