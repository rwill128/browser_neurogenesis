import { PERIODIC_RULES } from './topology.mjs';
// Geometry for growth during an organism's life. A bud has positions and
// lengths only. Addition, payment and any rollback belong to SoftBody.
import { tipTurn } from './growthShape.mjs';
import { extendSegment } from './branches.mjs';
import { budClear } from './meshClearance.mjs';

// The direction follows the current pose. The inherited length ratio acts
// on the unloaded edge, so stretching a spring cannot inflate the next bud.
export function budSite(anchor, source, plan, range, lengthScale = 1) {
  const from = source.p1 === anchor ? source.p2 : source.p1;
  const dx = anchor.pos.x - from.pos.x,
    dy = anchor.pos.y - from.pos.y;
  const length = Math.hypot(dx, dy);
  const depth = (anchor.branchDepth ?? 0) + 1;
  if (!(length > 1e-6) || depth > plan.branchDepthCap) return null;
  const scale = source.restLength / length;
  const tip = extendSegment(
    anchor.pos.x,
    anchor.pos.y,
    dx * scale,
    dy * scale,
    anchor.radius,
    plan.site ? { ...plan, bend: tipTurn(plan.bend, plan.site, plan.use, depth) } : plan,
    range.min,
    range.max,
    lengthScale,
  );
  if (!tip) return null;
  const mass = anchor.mass * (tip.radius / anchor.radius) ** 2;
  return { ...tip, depth, mass: Math.max(0.1, Math.min(2.5, mass)), source };
}

// Establish a frame once for the event, before the new cells shift the
// centroid. The axis turns with the living organism, including in a current.
export function growthFrame(points, center) {
  const { x, y } = center;
  for (const p of points) {
    const dx = p.pos.x - x,
      dy = p.pos.y - y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) return { x, y, ux: dx / distance, uy: dy / distance };
  }
  return null;
}

export function reflectSite(frame, point) {
  const { x, y, ux, uy } = frame;
  const across = (point.x - x) * uy - (point.y - y) * ux;
  return { x: point.x - 2 * uy * across, y: point.y + 2 * ux * across };
}

function touchesDisk(a, x, y, cx, cy, r) {
  const dx = x - a.x,
    dy = y - a.y,
    len = dx * dx + dy * dy;
  if (!(len > 1e-10)) return true;
  const t = Math.min(1, Math.max(0, ((cx - a.x) * dx + (cy - a.y) * dy) / len));
  return (a.x + t * dx - cx) ** 2 + (a.y + t * dy - cy) ** 2 < r * r;
}

// A new link cannot pass through an unrelated cell or spring. Real
// collisions after placement are left to the ordinary physics solver.
export function clearLink(body, anchor, x, y) {
  const a = anchor.pos,
    vx = x - a.x,
    vy = y - a.y;
  for (const p of body.massPoints) {
    if (p !== anchor && touchesDisk(a, x, y, p.pos.x, p.pos.y, p.radius)) return false;
  }
  for (const { p1, p2 } of body.springs) {
    if (p1 === anchor || p2 === anchor) continue;
    const dx = p2.pos.x - p1.pos.x,
      dy = p2.pos.y - p1.pos.y;
    const cross = vx * dy - vy * dx;
    if (Math.abs(cross) < 1e-9) continue;
    const u = p1.pos.x - a.x,
      v = p1.pos.y - a.y;
    const t = (u * dy - v * dx) / cross,
      s = (u * vy - v * vx) / cross;
    if (t > 0 && t < 1 && s > 0 && s < 1) return false;
  }
  return true;
}

export function clearGrowthSite(body, anchors, x, y, r, config, reefs) {
  const pad = r + 0.5;
  const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
  if (periodic) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(pad)) return false;
  } else if (!(x >= pad && y >= pad && x <= config.WORLD_WIDTH - pad && y <= config.WORLD_HEIGHT - pad))
    return false;
  // A bud may clear both endpoints while overlapping the link between them.
  if (config.EVOLUTION_RULES >= 28) {
    for (const { p1, p2 } of body.springs) {
      if (touchesDisk(p1.pos, p2.pos.x, p2.pos.y, x, y, r)) return false;
    }
  }
  for (const anchor of anchors) {
    if (!clearLink(body, anchor, x, y)) return false;
    const a = anchor.pos;
    const rocks = reefs?.visible(
      Math.min(x - r, a.x),
      Math.min(y - r, a.y),
      Math.max(x + r, a.x),
      Math.max(y + r, a.y),
    );
    if (rocks)
      for (const rock of rocks) {
        if (
          (x - rock.x) ** 2 + (y - rock.y) ** 2 < (r + rock.radius) ** 2 ||
          touchesDisk(a, x, y, rock.x, rock.y, rock.radius)
        )
          return false;
      }
  }
  // Look in the step's local contact grid. It stores live point references.
  // Exclude fragments that were shed after the grid was built.
  const grid = body.spatialGrid;
  if (!grid) return true;
  if (grid.growthSpace && !grid.growthSpace.clearReserved(x, y, r)) return false;
  if (config.EVOLUTION_RULES >= 69) {
    const space = grid.growthSpace;
    if (space?.clearNewLinks && !space.clearNewLinks(body, anchors, x, y, r)) return false;
    if (space?.clearLiveLinks) return space.clearLiveLinks(body, anchors, x, y, r);
    // Standalone growth probes may supply only a point grid. Either end
    // of a long strut can lie outside the legacy local point query.
    const seen = new Set([body]);
    const spacing = Math.max(1, config.BODY_REPULSION_RADIUS_FACTOR || 1);
    for (let i = 0; i < grid.length; i++) {
      const bucket = grid[i];
      if (!bucket) continue;
      const end = periodic ? grid.pointCounts?.[i] ?? bucket.length : bucket.length;
      for (let j = 0; j < end; j++) {
        const { bodyRef: other, pointRef: point } = bucket[j];
        if (other?.isUnstable || seen.has(other)) continue;
        if (!other?.massPoints) {
          if (periodic && point && !point.detached &&
              !budClear({ massPoints: [point] }, anchors, x, y, r, spacing, config)) return false;
          continue;
        }
        seen.add(other);
        if (!budClear(other, anchors, x, y, r, spacing, config)) return false;
      }
    }
    if (periodic) return true;
  }
  const size = config.GRID_CELL_SIZE,
    cols = config.GRID_COLS;
  const spacing = Math.max(1, config.BODY_REPULSION_RADIUS_FACTOR || 1);
  // Use the same repulsion envelope as births. Include one extra grid
  // cell for motion since indexing and the maximum branch radius (12).
  const reach = (r + 12) * spacing + size;
  const x0 = Math.max(0, Math.floor((x - reach) / size)),
    x1 = Math.min(cols - 1, Math.floor((x + reach) / size));
  const y0 = Math.max(0, Math.floor((y - reach) / size)),
    y1 = Math.min(config.GRID_ROWS - 1, Math.floor((y + reach) / size));
  for (let row = y0; row <= y1; row++)
    for (let col = x0; col <= x1; col++) {
      const index = row * cols + col,
        bucket = grid[index];
      if (!bucket) continue;
      const end = grid.pointCounts?.[index] ?? bucket.length;
      for (let j = 0; j < end; j++) {
        const item = bucket[j],
          p = item.pointRef;
        if (!p || item.bodyRef === body || p.detached || item.bodyRef?.isUnstable) continue;
        if ((x - p.pos.x) ** 2 + (y - p.pos.y) ** 2 < ((r + p.radius) * spacing) ** 2) return false;
        for (const anchor of anchors) {
          if (touchesDisk(anchor.pos, x, y, p.pos.x, p.pos.y, p.radius)) return false;
        }
      }
    }
  return true;
}

export function carryBud(point, anchor, bud) {
  point.prevPos.x = point.pos.x - (anchor.pos.x - anchor.prevPos.x);
  point.prevPos.y = point.pos.y - (anchor.pos.y - anchor.prevPos.y);
  if (bud) point.branchDepth = bud.depth;
}
