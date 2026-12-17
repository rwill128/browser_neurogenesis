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

  function reserve(body, first = 0) {
    for (let i = first; i < body.massPoints.length; ++i) {
      const p = body.massPoints[i];
      const cell = Math.floor(p.pos.x / side) + Math.floor(p.pos.y / side) * cols;
      let bucket = occupied.get(cell);
      if (!bucket) occupied.set(cell, bucket = []);
      bucket.push(p);
      maxRadius = Math.max(maxRadius, p.radius);
    }
  }

  // Cells and newborns accepted earlier in this pass are absent from
  // the live contact grid until the next rebuild.
  function clearReserved(x, y, r) {
    const reach = (r + maxRadius) * spacing;
    const left = Math.max(0, Math.floor((x - reach) / side));
    const right = Math.min(cols - 1, Math.floor((x + reach) / side));
    const bottom = Math.floor((y + reach) / side);
    for (let row = Math.max(0, Math.floor((y - reach) / side)); row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const bucket = occupied.get(row * cols + col);
        if (!bucket) continue;
        for (const other of bucket) {
          if ((x - other.pos.x) ** 2 + (y - other.pos.y) ** 2 < ((r + other.radius) * spacing) ** 2) return false;
        }
      }
    }
    return true;
  }

  function clear(body, parent = null) {
    // Match fitBodyInsideWorld's half-unit padding. A later correction must
    // not translate the newborn into a disk that it just cleared.
    for (const p of body.massPoints) {
      const { x, y } = p.pos;
      const r = p.radius;
      if (!(x >= r + 0.5 && x <= width - r - 0.5 && y >= r + 0.5 && y <= height - r - 0.5)) return false;
      if (parent) {
        for (const other of parent.massPoints) {
          if ((x - other.pos.x) ** 2 + (y - other.pos.y) ** 2 < ((r + other.radius) * spacing) ** 2) return false;
        }
      }
      if (!clearReserved(x, y, r)) return false;
    }
    if (reefs) {
      const nearby = reefs.visible(body.getMinX(), body.getMinY(), body.getMaxX(), body.getMaxY());
      for (const rock of nearby) {
        for (const p of body.massPoints) {
          if ((rock.x - p.pos.x) ** 2 + (rock.y - p.pos.y) ** 2 < (rock.radius + p.radius) ** 2) return false;
        }
      }
    }
    return true;
  }

  return { clear, clearReserved, reserve };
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
