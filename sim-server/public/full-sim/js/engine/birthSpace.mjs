import { disksClear } from './reproductionIndex.mjs';
import { meshClear, budClear } from './meshClearance.mjs';

// A pending child's endpoints can lie far outside the bucket where its
// strut is crossed. Bin its whole footprint, including the disks. Neither
// waiting children nor placed founders move while this index is queried.
function pendingMeshes(width, height) {
  const side = 48, cols = Math.ceil(width / side), rows = Math.ceil(height / side);
  const tiles = new Map();
  const eps = 16 * Number.EPSILON * Math.max(1, width, height);
  let stamp = 0;
  function bounds(points, dx, dy, left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity) {
    for (const p of points) {
      const x = p.pos.x + dx, y = p.pos.y + dy;
      left = Math.min(left, x - p.radius);
      top = Math.min(top, y - p.radius);
      right = Math.max(right, x + p.radius);
      bottom = Math.max(bottom, y + p.radius);
    }
    return {
      left: Math.max(0, Math.floor((left - eps) / side)),
      top: Math.max(0, Math.floor((top - eps) / side)),
      right: Math.min(cols - 1, Math.floor((right + eps) / side)),
      bottom: Math.min(rows - 1, Math.floor((bottom + eps) / side)),
    };
  }
  function reserve(body) {
    const area = bounds(body.massPoints, 0, 0), entry = { body, stamp: 0 };
    for (let y = area.top; y <= area.bottom; ++y) {
      for (let x = area.left; x <= area.right; ++x) {
        const key = y * cols + x;
        // Most tiles have one pending body. Keep one small link per
        // occupied tile and share the stamp across all of a body's tiles.
        tiles.set(key, { entry, next: tiles.get(key) });
      }
    }
  }
  function every(area, accept) {
    ++stamp;
    for (let y = area.top; y <= area.bottom; ++y) {
      for (let x = area.left; x <= area.right; ++x) {
        for (let link = tiles.get(y * cols + x); link; link = link.next) {
          const { entry } = link;
          if (entry.stamp === stamp) continue;
          entry.stamp = stamp;
          if (!accept(entry.body)) return false;
        }
      }
    }
    return true;
  }
  return {
    reserve,
    clear(body, dx, dy) {
      return every(bounds(body.massPoints, dx, dy), other => meshClear(body, other, dx, dy));
    },
    clearNewLinks(body, anchors, x, y, r) {
      const area = bounds(anchors, 0, 0, x - r, y - r, x + r, y + r);
      return every(area, other => body === other || budClear(other, anchors, x, y, r));
    },
  };
}

// A proposed body can sit next to its parent, even within the outline of a
// curved arm. Use the cell repulsion distance for inter-body spacing. Newborns
// do not enter the physics or fertility indices until the tick has finished.
export function createBirthSpace(config, reefs) {
  const side = 24;
  const spacing = Math.max(1, config.BODY_REPULSION_RADIUS_FACTOR || 1);
  const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
  const cols = Math.ceil(width / side);
  const occupied = new Map();
  let maxRadius = 0;
  // Growth and pending newborns both reserve space against further growth.
  // Only newborns are absent from the refreshed adult placement index.
  let buds, waiting;
  const solid = config.EVOLUTION_RULES >= 69;

  function clearNewLinks(body, anchors, x, y, r) {
    return !waiting || waiting.clearNewLinks(body, anchors, x, y, r);
  }

  function reserve(body, first = 0) {
    if (solid && first === 0) (waiting ??= pendingMeshes(width, height)).reserve(body);
    for (let i = first; i < body.massPoints.length; ++i) {
      const p = body.massPoints[i];
      const cell = Math.floor(p.pos.x / side) + Math.floor(p.pos.y / side) * cols;
      let bucket = occupied.get(cell);
      if (!bucket) occupied.set(cell, bucket = []);
      bucket.push(p);
      if (first > 0 && config.EVOLUTION_RULES >= 29) (buds ??= new WeakSet()).add(p);
      maxRadius = Math.max(maxRadius, p.radius);
    }
  }

  // Cells and newborns accepted earlier in this pass are absent from
  // the live contact grid until the next rebuild.
  function clearReserved(x, y, r, gap = null) {
    if (!occupied.size) return true;
    const reach = Math.max((r + maxRadius) * spacing, r + maxRadius + (gap ?? 0));
    const left = Math.max(0, Math.floor((x - reach) / side));
    const right = Math.min(cols - 1, Math.floor((x + reach) / side));
    const bottom = Math.floor((y + reach) / side);
    for (let row = Math.max(0, Math.floor((y - reach) / side)); row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const bucket = occupied.get(row * cols + col);
        if (!bucket) continue;
        for (const other of bucket) {
          if (gap !== null && buds?.has(other)) continue;
          const sum = r + other.radius;
          if ((x - other.pos.x) ** 2 + (y - other.pos.y) ** 2 < Math.max(sum * spacing, sum + (gap ?? 0)) ** 2) return false;
        }
      }
    }
    return true;
  }

  function clear(body, parent = null, dx = 0, dy = 0, gap = null) {
    // Match fitBodyInsideWorld's half-unit padding. A later correction must
    // not translate the newborn into a disk that it just cleared.
    for (const p of body.massPoints) {
      const x = p.pos.x + dx, y = p.pos.y + dy;
      const r = p.radius;
      if (!(x >= r + 0.5 && x <= width - r - 0.5 && y >= r + 0.5 && y <= height - r - 0.5)) return false;
      if (parent) {
        for (const other of parent.massPoints) {
          if ((x - other.pos.x) ** 2 + (y - other.pos.y) ** 2 < ((r + other.radius) * spacing) ** 2) return false;
        }
      }
      if (!clearReserved(x, y, r, gap)) return false;
    }
    // The reproduction index excludes the parent and unadmitted babies.
    if (solid && parent && !meshClear(body, parent, dx, dy)) return false;
    if (waiting && !waiting.clear(body, dx, dy)) return false;
    if (reefs) {
      const nearby = reefs.visible(body.getMinX() + dx, body.getMinY() + dy, body.getMaxX() + dx, body.getMaxY() + dy);
      for (const rock of nearby) {
        for (const p of body.massPoints) {
          if ((rock.x - (p.pos.x + dx)) ** 2 + (rock.y - (p.pos.y + dy)) ** 2 < (rock.radius + p.radius) ** 2) return false;
        }
      }
    }
    return true;
  }

  // A moved embryo is tested with the very shift that germination will
  // commit. Failed trials never move a seed or alter its previous positions.
  function canPlace(body, parent, population, index, dx = 0, dy = 0) {
    const gap = Math.max(0, config.OFFSPRING_PLACEMENT_CLEARANCE_RADIUS || 0);
    const extra = solid ? other => meshClear(body, other, dx, dy) : null;
    if (index?.spacing) {
      if (!index.isBodyClear(parent, body.massPoints, dx, dy, gap, extra)) return false;
    } else {
      for (const other of population) {
        if (other !== parent && !other.isUnstable &&
            (!disksClear(body.massPoints, other.massPoints, dx, dy, spacing, gap) ||
             (extra && !extra(other)))) return false;
      }
    }
    return clear(body, parent, dx, dy, gap);
  }

  return { clear, clearReserved, clearNewLinks, reserve, canPlace };
}

// A failed brood may try six local shifts at each of the last embryo's
// three sites. Keep the inherited radial range and all ordinary gates.
// The next proposed bearing chooses which side leads so the stencil
// rotates and reflects with the proposals. No further random draw.
const turns = [1, -2, -1, 2, 0, 3];
export function nearbyBirth(points, center, range, sites, clear) {
  if (!(range > 0) || !sites.length || !points.length) return null;
  let distance = 2;
  for (const p of points) distance = Math.min(distance, 2 * p.radius);
  if (!(distance > 0)) return null;

  const last = sites[sites.length - 1];
  for (const turn of turns) {
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i], next = sites[(i + 1) % sites.length];
      const side = Math.sin(next.angle - site.angle) < 0 ? -1 : 1;
      const angle = site.angle + side * turn * (Math.PI / 3);
      const x = site.x + distance * Math.cos(angle);
      const y = site.y + distance * Math.sin(angle);
      const r2 = (x - center.x) ** 2 + (y - center.y) ** 2;
      if (r2 < 0.25 * range * range || r2 > range * range) continue;
      if (clear(x - last.x, y - last.y)) return { x, y };
    }
  }
  return null;
}

// Resolve initial overlaps before making the reefs. Use a separate stream for
// retries so a crowded patch cannot change anyone's inherited anatomy.
export function spaceInitialPopulation(population, config, rng, margin) {
  const space = createBirthSpace(config);
  for (const b of population) {
    for (let retry = 0; !space.clear(b); retry++) {
      if (retry === 64) throw new Error('No open water found for the starting population');
      const { x, y } = b.getAveragePosition();
      b.translateBody(
        margin + rng() * (config.WORLD_WIDTH - 2 * margin) - x,
        margin + rng() * (config.WORLD_HEIGHT - 2 * margin) - y,
      );
    }
    space.reserve(b);
  }
}
