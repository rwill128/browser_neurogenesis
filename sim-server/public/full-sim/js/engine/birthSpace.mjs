import { binRuns, PERIODIC_RULES, wrap, wrapDelta } from './topology.mjs';
import { disksClear } from './reproductionIndex.mjs';
import { meshClear, budClear } from './meshClearance.mjs';

// A pending child's endpoints can lie far outside the bucket where its
// strut is crossed. Bin its whole footprint, including the disks. Neither
// waiting children nor placed founders move while this index is queried.
function pendingMeshes(config) {
  const { WORLD_WIDTH: width, WORLD_HEIGHT: height } = config;
  const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
  const runs = [];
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
    if (periodic) return binRuns(runs, left - eps, top - eps, right + eps, bottom + eps, width, height, side);
    const x0 = Math.max(0, Math.floor((left - eps) / side)), x1 = Math.min(cols - 1, Math.floor((right + eps) / side));
    const y0 = Math.max(0, Math.floor((top - eps) / side)), y1 = Math.min(rows - 1, Math.floor((bottom + eps) / side));
    let n = 0;
    for (let j = y0; j <= y1; j++) {
      runs[n++] = j * cols + x0;
      runs[n++] = j * cols + x1;
    }
    return n;
  }
  function reserve(body) {
    const n = bounds(body.massPoints, 0, 0), entry = { body, stamp: 0 };
    for (let i = 0; i < n; i += 2) {
      for (let key = runs[i]; key <= runs[i + 1]; key++) {
        // Most tiles have one pending body. Keep one small link per
        // occupied tile and share the stamp across all of a body's tiles.
        tiles.set(key, { entry, next: tiles.get(key) });
      }
    }
  }
  function every(n, accept) {
    ++stamp;
    for (let i = 0; i < n; i += 2) {
      for (let key = runs[i]; key <= runs[i + 1]; key++) {
        for (let link = tiles.get(key); link; link = link.next) {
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
      return every(bounds(body.massPoints, dx, dy), other => meshClear(body, other, dx, dy, config));
    },
    clearNewLinks(body, anchors, x, y, r) {
      const n = bounds(anchors, 0, 0, x - r, y - r, x + r, y + r);
      return every(n, other => body === other || budClear(other, anchors, x, y, r, 1, config));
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
  const occupied = new Map(), runs = [];
  const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
  const eps = periodic ? 16 * Number.EPSILON * Math.max(1, width, height) : 0;
  function distance2(x, y, pos) {
    const dx = x - pos.x, dy = y - pos.y;
    return periodic ? wrapDelta(dx, width) ** 2 + wrapDelta(dy, height) ** 2 : dx ** 2 + dy ** 2;
  }
  let maxRadius = 0;
  // Growth and pending newborns both reserve space against further growth.
  // Only newborns are absent from the refreshed adult placement index.
  let buds, waiting;
  const solid = config.EVOLUTION_RULES >= 69;

  function clearNewLinks(body, anchors, x, y, r) {
    return !waiting || waiting.clearNewLinks(body, anchors, x, y, r);
  }

  function reserve(body, first = 0) {
    if (solid && first === 0) (waiting ??= pendingMeshes(config)).reserve(body);
    for (let i = first; i < body.massPoints.length; ++i) {
      const p = body.massPoints[i];
      const x = periodic ? wrap(p.pos.x, width) : p.pos.x;
      const y = periodic ? wrap(p.pos.y, height) : p.pos.y;
      const cell = Math.floor(x / side) + Math.floor(y / side) * cols;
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
    const reach = Math.max((r + maxRadius) * spacing, r + maxRadius + (gap ?? 0)) + eps;
    let n = 0;
    if (periodic) {
      n = binRuns(runs, x - reach, y - reach, x + reach, y + reach, width, height, side);
    } else {
      const left = Math.max(0, Math.floor((x - reach) / side));
      const right = Math.min(cols - 1, Math.floor((x + reach) / side));
      const bottom = Math.floor((y + reach) / side);
      for (let row = Math.max(0, Math.floor((y - reach) / side)); row <= bottom; row++) {
        runs[n++] = row * cols + left;
        runs[n++] = row * cols + right;
      }
    }
    for (let i = 0; i < n; i += 2) {
      for (let key = runs[i]; key <= runs[i + 1]; key++) {
        const bucket = occupied.get(key);
        if (!bucket) continue;
        for (const other of bucket) {
          if (gap !== null && buds?.has(other)) continue;
          const sum = r + other.radius;
          if (distance2(x, y, other.pos) < Math.max(sum * spacing, sum + (gap ?? 0)) ** 2) return false;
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
      if (periodic) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r)) return false;
      } else if (!(x >= r + 0.5 && x <= width - r - 0.5 && y >= r + 0.5 && y <= height - r - 0.5)) return false;
      if (parent) {
        for (const other of parent.massPoints) {
          if (distance2(x, y, other.pos) < ((r + other.radius) * spacing) ** 2) return false;
        }
      }
      if (!clearReserved(x, y, r, gap)) return false;
    }
    // The reproduction index excludes the parent and unadmitted babies.
    if (solid && parent && !meshClear(body, parent, dx, dy, config)) return false;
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
    const extra = solid ? other => meshClear(body, other, dx, dy, config) : null;
    if (index?.spacing) {
      if (!index.isBodyClear(parent, body.massPoints, dx, dy, gap, extra)) return false;
    } else {
      for (const other of population) {
        if (other !== parent && !other.isUnstable &&
            (!disksClear(body.massPoints, other.massPoints, dx, dy, spacing, gap, config) ||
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
      // Preserve the exact candidate for resource lookup on a tile edge.
      if (clear(x - last.x, y - last.y, x, y)) return { x, y };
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
