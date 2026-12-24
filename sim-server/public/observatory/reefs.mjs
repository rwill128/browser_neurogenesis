import { relieve } from './reefRelief.mjs';
import { SEED_RADIUS } from './seedTravel.mjs';
import { reflectAtWalls } from '../full-sim/js/engine/arenaWalls.mjs';
import { crossesDuringShift } from '../full-sim/js/engine/meshClearance.mjs';
import { PERIODIC_RULES, binRuns, nearestImage, wrap } from '../full-sim/js/engine/topology.mjs';
import { contactLists, followTurn, localMesh } from './reefTransfer.mjs';
import { createReefLight } from './reefLight.mjs';
import { formBreakwaters } from './coast.mjs';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const inverseMass = (r) => (r.fixed ? 0 : 1 / r.mass);

// A query can see a translated copy, but impulses, grips and pair
// corrections must always act on the one physical rock.
const source = Symbol('rock');
const actual = r => r[source] ?? r;

function localRock(r, x, y, width, height) {
  const u = nearestImage(r.x, x, width), v = nearestImage(r.y, y, height);
  if (u === r.x && v === r.y) return r;
  return {
    ...r, [source]: r, x: u, y: v,
    prevX: (r.prevX ?? r.x) + (u - r.x),
    prevY: (r.prevY ?? r.y) + (v - r.y),
  };
}

// One bucket per center. A swept query expands by the largest rock radius
// plus travel since the last step, so a moving obstacle cannot skip a cell.
// Reuse the buckets and result buffer throughout the contact pass.
function makeIndex(width, height, periodic) {
  const side = 48;
  const cols = Math.ceil(width / side),
    rows = Math.ceil(height / side);
  // Keep empty bucket lookups dense, especially for short optical rays.
  const buckets = new Array(cols * rows).fill(null),
    occupied = [],
    runs = [],
    result = [];
  const col = (x) => clamp(Math.floor(x / side), 0, cols - 1);
  const row = (y) => clamp(Math.floor(y / side), 0, rows - 1);
  let range = 0;
  function bin(r) {
    const x = periodic ? wrap(r.x, width) : r.x;
    const y = periodic ? wrap(r.y, height) : r.y;
    return col(x) + row(y) * cols;
  }
  function insert(r, key) {
    const bucket = (buckets[key] ??= []);
    if (!bucket.length) occupied.push(bucket);
    bucket.push(r);
  }
  function add(r) {
    insert(r, bin(r));
    const travel = Math.max(Math.abs(r.x - (r.prevX ?? r.x)), Math.abs(r.y - (r.prevY ?? r.y)));
    range = Math.max(range, r.radius + travel);
  }
  // Once generation finishes most rocks stay in the same bucket. Keep
  // those lists in rock order, even if one rock crosses the world seam.
  // The maximum swept radius must still be recalculated on every pass.
  let bins, members;
  function rebuild(rocks) {
    let changed = bins?.length !== rocks.length;
    if (changed) {
      bins = new Int32Array(rocks.length);
      members = new Array(rocks.length);
    }
    range = 0;
    for (let i = 0; i < rocks.length; i++) {
      const r = rocks[i];
      const key = bin(r);
      if (bins[i] !== key || members[i] !== r) {
        changed = true;
        bins[i] = key;
        members[i] = r;
      }
      const travel = Math.max(Math.abs(r.x - (r.prevX ?? r.x)), Math.abs(r.y - (r.prevY ?? r.y)));
      range = Math.max(range, r.radius + travel);
    }
    if (!changed) return;
    for (const bucket of occupied) bucket.length = 0;
    occupied.length = 0;
    for (let i = 0; i < rocks.length; i++) insert(rocks[i], bins[i]);
  }
  function query(x0, y0, x1, y1, radius) {
    const margin = range + radius;
    const left = Math.min(x0,x1)-margin, right = Math.max(x0,x1)+margin;
    const top = Math.min(y0,y1)-margin, bottom = Math.max(y0,y1)+margin;
    // Only a sweep that reaches the seam needs split rows. Keep the
    // nearest-image test even inside, since a rock can be mid-crossing.
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    if (periodic && (left < 0 || right >= width || top < 0 || bottom >= height)) {
      const n = binRuns(runs, left, top, right, bottom, width, height, side);
      result.length = 0;
      for (let j = 0; j < n; j += 2)
        for (let i = runs[j]; i <= runs[j + 1]; i++) {
          const bucket = buckets[i];
          if (bucket) for (const r of bucket) result.push(localRock(r, x, y, width, height));
        }
      return result;
    }
    const l = col(left), h = col(right);
    const t = row(top), b = row(bottom);
    result.length = 0;
    for (let j = t; j <= b; j++)
      for (let i = l; i <= h; i++) {
        const bucket = buckets[i + j * cols];
        if (bucket) for (const r of bucket) result.push(periodic ? localRock(r,x,y,width,height) : r);
      }
    return result;
  }
  function separateNeighbors(r) {
    // Pick the bins and periodic image relative to the *incoming* center.
    // An earlier pair can move r during this scan. Each other rock occurs
    // in exactly one bucket, in the same order as the full swept query.
    let changed = false;
    const { x, y } = r;
    const margin = range + r.radius;
    if (periodic && (x < margin || x + margin >= width || y < margin || y + margin >= height)) {
      for (const other of query(x, y, x, y, r.radius))
        if (other.id > r.id && separate(r, other)) changed = true;
      return changed;
    }
    const l = col(x - margin), h = col(x + margin);
    const t = row(y - margin), b = row(y + margin);
    for (let j = t; j <= b; j++)
      for (let i = l; i <= h; i++) {
        const bucket = buckets[i + j * cols];
        if (!bucket) continue;
        for (const other of bucket) {
          if (!(other.id > r.id)) continue;
          const target = periodic ? localRock(other, x, y, width, height) : other;
          if (separate(r, target)) changed = true;
        }
      }
    return changed;
  }
  return { add, rebuild, query, separateNeighbors };
}

// Mark every tile touched by the swept bounds of a rock with an extra
// eight units on each side. A short point or food trajectory whose radius
// and travel fit that margin can reject empty water with one array read.
// Long sweeps and active clasps always use the complete ordered query.
const MULTIPLE = 65535;
function makeContactMask(width, height, query, periodic, rocks) {
  const runs = [];
  const stride = 16,
    pad = 8;
  const cols = Math.ceil(width / stride),
    rows = Math.ceil(height / stride);
  // Store a unique candidate by array offset, not by possibly sparse ID.
  // Crowded tiles and very large indices fall back to the ordered query.
  const cells = new Uint16Array(cols * rows);

  function mark(start, end, tag) {
    for (let i = start; i < end; i++) cells[i] = cells[i] ? MULTIPLE : tag;
  }
  function rebuild() {
    cells.fill(0);
    for (let i = 0; i < rocks.length; i++) {
      const r = rocks[i], tag = Math.min(MULTIPLE, i + 1);
      const m = r.radius + pad;
      const x0 = Math.min(r.prevX ?? r.x, r.x) - m, y0 = Math.min(r.prevY ?? r.y, r.y) - m;
      const x1 = Math.max(r.prevX ?? r.x, r.x) + m, y1 = Math.max(r.prevY ?? r.y, r.y) + m;
      if (periodic && (x0 < 0 || y0 < 0 || x1 >= width || y1 >= height)) {
        const n = binRuns(runs, x0, y0, x1, y1, width, height, stride);
        for (let j = 0; j < n; j += 2) mark(runs[j], runs[j + 1] + 1, tag);
        continue;
      }
      const left = Math.max(0, Math.floor(x0 / stride));
      const right = Math.min(cols, Math.floor(x1 / stride) + 1);
      const top = Math.max(0, Math.floor(y0 / stride));
      const bottom = Math.min(rows, Math.floor(y1 / stride) + 1);
      for (let j = top; j < bottom; j++) mark(j * cols + left, j * cols + right, tag);
    }
  }
  return { rebuild, query, cols, width, height, cells, stride, pad, periodic, rocks };
}

// Reject open water before calling the full query or building its iterator.
function openWater(mask, x0, y0, x, y, radius, moving = true) {
  const { width, height, cols, cells, stride, pad } = mask;
  if (!(Math.max(Math.abs(x - x0), Math.abs(y - y0)) + radius < pad &&
      x >= 0 && y >= 0 && x < width && y < height)) return false;
  const tag = cells[Math.floor(y / stride) * cols + Math.floor(x / stride)];
  if (!tag) return true;
  if (tag === MULTIPLE) return false;
  const r = mask.rocks[tag - 1];
  const u = x - r.x, v = y - r.y;
  // Defer translated images to the full query. A possible first hit can
  // displace a particle onto another rock, so only shortcut proven misses.
  if (mask.periodic && (Math.abs(u) + pad >= width * .5 || Math.abs(v) + pad >= height * .5)) return false;
  return !collision(r, x0, y0, x, y, radius, moving);
}

// Sweep in the rock's moving frame. Project onto the first impact plane
// so a fast pass through a circle cannot exit on its far side.
function collision(r, x0, y0, x, y, radius, moving = true) {
  const a = x0 - (moving ? r.prevX : r.x),
    b = y0 - (moving ? r.prevY : r.y);
  const u = x - r.x,
    v = y - r.y;
  const reach = r.radius + radius;
  if (
    (a > reach && u > reach) ||
    (a < -reach && u < -reach) ||
    (b > reach && v > reach) ||
    (b < -reach && v < -reach)
  )
    return null;
  const dx = u - a,
    dy = v - b;
  const c = a * a + b * b - reach * reach;
  let nx = a,
    ny = b;
  if (c > 1e-7) {
    const d = dx * dx + dy * dy,
      dot = a * dx + b * dy;
    const disc = dot * dot - d * c;
    if (d === 0 || dot >= 0 || disc < 0) return null;
    const t = (-dot - Math.sqrt(disc)) / d;
    if (t > 1) return null;
    nx += t * dx;
    ny += t * dy;
  } else if (u * u + v * v > reach * reach && a * dx + b * dy >= 0) {
    return null; // separating
  }
  const len = Math.hypot(nx, ny);
  if (len > 1e-8) {
    nx /= len;
    ny /= len;
  } else {
    nx = 1;
    ny = 0;
  }
  const depth = reach - nx * u - ny * v;
  return depth >= -1e-7 ? { nx, ny, depth: Math.max(0, depth) } : null;
}

// Perfectly inelastic when clasped. Otherwise retain sliding motion, with
// a small normal rebound. Return the velocity change of the touching object.
function exchange(r, mass, vx, vy, nx, ny, grip) {
  r = actual(r);
  const x = vx - r.vx,
    y = vy - r.vy;
  const normal = Math.min(0, x * nx + y * ny);
  const share = 1 / (1 + mass * inverseMass(r));
  const dx = -share * (grip ? x : 1.12 * normal * nx);
  const dy = -share * (grip ? y : 1.12 * normal * ny);
  r.vx -= dx * mass * inverseMass(r);
  r.vy -= dy * mass * inverseMass(r);
  return { dx, dy };
}

// In a reef, isGrabbing is a motor command. Free water cannot anchor it.
// A data flag keeps the same mass-point prototype in every contact query.
function prepare(p) {
  p.reefGripOnly = true;
  p.reefContact = null;
}

// A remembered grip can only pin the whole mesh if it still fits
// outside the rock. Otherwise let the ordinary moving contact decide
// whether the gripper can reattach at its actual position.
function compatiblePin(body, p, r, prior, mask) {
  const neighbors = mask.contacts?.lists.get(body)?.others;
  const points = body.massPoints;
  const sx = r.x + prior.nx * (r.radius + p.radius) - p.pos.x;
  const sy = r.y + prior.ny * (r.radius + p.radius) - p.pos.y;
  for (const q of points) {
    if (q === p) continue;
    const x = q.pos.x + sx - r.x, y = q.pos.y + sy - r.y;
    const reach = q.radius + r.radius - 1e-7;
    if (x * x + y * y < reach * reach) return false;
  }
  // A moving rock can pull a limb through an animal already touching it.
  // Use live links here, after any tissue loss and earlier rock responses.
  if (neighbors) for (const other of neighbors) {
    if (!other.isUnstable && crossesDuringShift(body, localMesh(other, body, mask), sx, sy)) return false;
  }
  return true;
}

// Split an eccentric projection between translation and rotation using
// the same inverse inertia as a rigid body impulse. A sweep deeper than
// the radius of gyration is mostly translation. Because 2 R |arm| <=
// R² + arm², even a fast sweep turns at most half a radian per contact.
function turnAtReef(body, mass, p, { nx, ny, depth }, dvx, dvy, mask, firstRock) {
  const points = body.massPoints;
  let cx = 0, cy = 0, inertia = 0;
  for (const q of points) {
    cx += q.mass * q.pos.x;
    cy += q.mass * q.pos.y;
  }
  cx /= mass;
  cy /= mass;
  for (const q of points) inertia += q.mass * ((q.pos.x - cx) ** 2 + (q.pos.y - cy) ** 2);
  const rx = p.pos.x - cx, ry = p.pos.y - cy;
  const arm = rx * ny - ry * nx;
  const inv = inertia > 1e-12 ? 1 / inertia : 0;
  const amount = Math.min(depth, Math.sqrt(inertia / mass)) / (1 / mass + arm * arm * inv);
  const turn = amount * arm * inv;
  const co = Math.cos(turn) - 1, si = Math.sin(turn);
  // Cover the residual along the actual impact normal after rotation.
  const travel = Math.max(0, depth - nx * (co * rx - si * ry) - ny * (co * ry + si * rx));
  let pending;
  // A new rotation can bury an earlier contact on the same obstacle.
  // Reject a new overlap. A pre-existing one must clear on the very next cell.
  for (const q of points) {
    const x = q.pos.x - cx, y = q.pos.y - cy;
    const u = q.pos.x + (travel * nx + co * x - si * y);
    const v = q.pos.y + (travel * ny + co * y + si * x);
    const r = q.radius;
    if (!mask.periodic && (u < r || u > mask.width - r || v < r || v > mask.height - r)) return false;
    if (openWater(mask, u, v, u, v, r, false)) continue;
    // The caller already chose its first collision and breaks after
    // resolving it. Reusing the local query buffer cannot skip a hit.
    for (const rock of mask.query(u, v, u, v, r)) {
      const d2 = (u - rock.x) ** 2 + (v - rock.y) ** 2;
      if (d2 >= (r + rock.radius - 1e-7) ** 2) continue;
      // Let the immediately following passive cell finish an existing
      // contact with the same rock, only if its penetration improves on
      // both the original pose and the straight correction.
      if (pending || actual(rock) !== firstRock || q !== points[points.indexOf(p) + 1] ||
          q.isFixed || (q.canBeGrabber && q.isGrabbing) || q.reefContact?.gripped) return false;
      const dx = q.pos.x - rock.x, dy = q.pos.y - rock.y;
      if (d2 <= dx * dx + dy * dy || d2 <= (dx + depth * nx) ** 2 + (dy + depth * ny) ** 2) return false;
      const x0 = q.prevPos.x + ((travel * nx + co * x - si * y) - dvx);
      const y0 = q.prevPos.y + ((travel * ny + co * y + si * x) - dvy);
      pending = { x0, y0, u, v, r, cx, cy, co, si, travel, nx, ny };
    }
  }
  if (pending && !canFinishTurn(points, mask, firstRock, pending))
    return false;
  // Only a completed, terrain-safe rotation can transmit displacement.
  // A pending second support must retain its exact incoming sweep.
  if (!pending && mask.contacts?.follow) {
    const near = mask.contacts.lists.get(body);
    if (near?.others.length)
      followTurn(body, near.others, mask, travel * nx, travel * ny, cx, cy, co, si, Math.min(p.radius, depth));
  }
  for (const q of points) {
    const x = q.pos.x - cx, y = q.pos.y - cy;
    const tx = travel * nx + co * x - si * y, ty = travel * ny + co * y + si * x;
    q.pos.x += tx;
    q.pos.y += ty;
    q.prevPos.x += tx - dvx;
    q.prevPos.y += ty - dvy;
  }
  return true;
}

// Preserve both the receiver's incoming sweep and its next reef pass.
// The short corrective path itself must also clear every obstacle.
function freeShift(body, mask, dx, dy) {
  for (const { pos, prevPos, radius: r } of body.massPoints) {
    const x = pos.x + dx, y = pos.y + dy;
    if (!mask.periodic && (x < r || x > mask.width - r || y < r || y > mask.height - r)) return false;
    const l = Math.min(pos.x, prevPos.x), t = Math.min(pos.y, prevPos.y);
    const h = Math.max(pos.x, prevPos.x), b = Math.max(pos.y, prevPos.y);
    for (const rock of mask.query(l + Math.min(0, dx), t + Math.min(0, dy),
                                 h + Math.max(0, dx), b + Math.max(0, dy), r)) {
      if (collision(rock, prevPos.x, prevPos.y, pos.x, pos.y, r) ||
          collision(rock, prevPos.x + dx, prevPos.y + dy, x, y, r) ||
          collision(rock, pos.x, pos.y, x, y, r, false)) return false;
    }
  }
  return true;
}

// Only the immediately following cell may have an outstanding overlap.
// Nothing else can modify this mesh or the rock before that sweep.
function canFinishTurn(points, mask, firstRock, pending) {
  // Demand the same next sweep the real loop will take. Requery only
  // after the shared scratch list above has been consumed.
  const { x0, y0, u, v, r, cx, cy, co, si, travel, nx, ny } = pending;
  let hit;
  for (const rock of mask.query(x0, y0, u, v, r)) {
    hit = collision(rock, x0, y0, u, v, r);
    if (!hit) continue;
    if (actual(rock) !== firstRock) return false;
    break;
  }
  if (!hit) return false;
  // Its turn can only succeed if every cell clears. Confirm that its
  // fallback translation is safe too, including the first contact.
  for (const q of points) {
    const x = q.pos.x - cx, y = q.pos.y - cy;
    const a = q.pos.x + (travel * nx + co * x - si * y) + hit.depth * hit.nx;
    const b = q.pos.y + (travel * ny + co * y + si * x) + hit.depth * hit.ny;
    const radius = q.radius;
    if (!mask.periodic && (a < radius || a > mask.width - radius || b < radius || b > mask.height - radius)) return false;
    for (const rock of mask.query(a, b, a, b, radius)) {
      if ((a - rock.x) ** 2 + (b - rock.y) ** 2 < (radius + rock.radius - 1e-7) ** 2) return false;
    }
  }
  return true;
}

function resolveBody(body, mask, dt, rules) {
  const points = body.massPoints;
  let mass = 0, vx = 0, vy = 0;
  let support, previous, dxTotal = 0, dyTotal = 0, budget = 0;
  body.reefContacts = body.reefGrips = 0;
  for (const p of points) {
    const prior = p.reefContact;
    prepare(p);
    if (!prior?.gripped && openWater(mask, p.prevPos.x, p.prevPos.y, p.pos.x, p.pos.y, p.radius)) continue;
    for (const r of mask.query(p.prevPos.x, p.prevPos.y, p.pos.x, p.pos.y, p.radius)) {
      const hold = prior?.gripped && prior.id === r.id && p.canBeGrabber && p.isGrabbing &&
        (!(rules >= 69) || compatiblePin(body, p, r, prior, mask));
      const hit = hold ? prior : collision(r, p.prevPos.x, p.prevPos.y, p.pos.x, p.pos.y, p.radius);
      if (!hit) continue;
      // No point has moved until this first impact. Exchange the
      // translational momentum of the whole mesh, only when needed.
      if (!body.reefContacts) {
        support = actual(r);
        if (rules >= 89) {
          previous = (mask.previous ??= new Map());
          previous.clear();
        }
        for (const q of points) {
          mass += q.mass;
          vx += q.mass * (q.pos.x - q.prevPos.x);
          vy += q.mass * (q.pos.y - q.prevPos.y);
        }
        if (mass <= 0) return;
        vx /= mass * dt;
        vy /= mass * dt;
      } else if (support !== actual(r)) support = null;
      const { nx, ny } = hit;
      const gripped = Boolean(p.canBeGrabber && p.isGrabbing);
      const { dx, dy } = exchange(r, mass, vx, vy, nx, ny, gripped);
      vx += dx;
      vy += dy;
      const sx = hold ? r.x + nx * (r.radius + p.radius) - p.pos.x : nx * hit.depth;
      const sy = hold ? r.y + ny * (r.radius + p.radius) - p.pos.y : ny * hit.depth;
      // Even the first translation can push the far side through a
      // neighbor. Allow passive turns while the support stays the same.
      const turned = (rules >= 73 || (rules >= 71 && body.reefContacts)) && support === actual(r) &&
        !body.reefGrips && !gripped && hit.depth > 0 &&
        turnAtReef(body, mass, p, hit, dx * dt, dy * dt, mask, body.reefContacts ? null : support);
      if (previous) {
        if (turned) previous = null;
        else {
          if (prior) previous.set(p, prior);
          dxTotal += sx;
          dyTotal += sy;
          budget += Math.hypot(sx, sy);
        }
      }
      if (!turned) {
        // Shift the mesh as a unit. Apply the impulse separately to Verlet
        // history so projection adds neither spring stretch nor launch speed.
        for (const q of points) {
          q.pos.x += sx;
          q.pos.y += sy;
          q.prevPos.x += sx - dx * dt;
          q.prevPos.y += sy - dy * dt;
        }
      }
      p.reefContact = {
        id: r.id,
        nx,
        ny,
        gripped,
        fixed: r.fixed,
        pressure: Math.tanh(Math.hypot(dx, dy) / 30),
      };
      body.reefContacts++;
      if (gripped) {
        actual(r).grips++;
        body.reefGrips++;
      }
      break;
    }
  }
  if (previous && body.reefContacts > 1 && budget > 0) {
    relieve(body, mask, mass, previous, dxTotal, dyTotal, budget, actual);
  }
}

// After the rigid translation, resolve one residual contact per cell.
// In a tight gap the mesh can compress. Never turn projection into speed.
function boundReefContact(p, mask) {
  const { width, height, query, periodic } = mask;
  const { x, y } = p.pos;
  if (!periodic) reflectAtWalls(p, width, height);
  const dx = x - p.pos.x, dy = y - p.pos.y;
  if (dx && dy) return;
  if (openWater(mask, p.pos.x, p.pos.y, p.pos.x, p.pos.y, p.radius, false)) return;
  for (const rock of query(p.pos.x, p.pos.y, p.pos.x, p.pos.y, p.radius)) {
    if (!dx && !dy) {
      // Resolving another cell can invalidate an earlier contact. Relax
      // only that cell, at most one radius, without adding velocity.
      const rx = p.pos.x - rock.x, ry = p.pos.y - rock.y;
      const reach = rock.radius + p.radius;
      if (Math.abs(rx) >= reach || Math.abs(ry) >= reach) continue;
      const d = Math.hypot(rx, ry);
      if (d >= reach - 1e-7 || d < 1e-8) continue;
      const scale = Math.min(p.radius, reach - d) / d;
      const sx = rx * scale, sy = ry * scale;
      p.pos.x += sx;
      p.pos.y += sy;
      p.prevPos.x += sx;
      p.prevPos.y += sy;
      if (!periodic) reflectAtWalls(p, width, height);
      break;
    }
    // A solid wall can block the normal correction. Slide toward the
    // nearer wall/circle intersection by at most the blocked distance.
    const normal = dx ? p.pos.x - rock.x : p.pos.y - rock.y;
    const tangent = dx ? p.pos.y - rock.y : p.pos.x - rock.x;
    const span2 = (p.radius + rock.radius) ** 2 - normal * normal;
    if (!tangent || span2 <= tangent * tangent) continue;
    const slip = Math.sign(tangent) * Math.min(Math.abs(dx || dy), Math.sqrt(span2) - Math.abs(tangent));
    const axis = dx ? 'y' : 'x';
    const next = clamp(p.pos[axis] + slip, p.radius, (dx ? height : width) - p.radius);
    p.prevPos[axis] += next - p.pos[axis];
    p.pos[axis] = next;
    break;
  }
}

function resolveParticles(particles, mask, dt) {
  for (const p of particles) {
    if (p.isEaten || p.life <= 0) continue;
    // Particle.update integrates pos += vel * 100 * dt.
    const radius = p.radius ?? p.size;
    const x = p.pos.x, y = p.pos.y;
    const x0 = x - p.vel.x * 100 * dt, y0 = y - p.vel.y * 100 * dt;
    if (!openWater(mask, x0, y0, x, y, radius)) resolveFood(p, mask, dt, x0, y0, radius);
  }
}

function resolveFood(p, mask, dt, x0, y0, radius) {
  for (const r of mask.query(x0, y0, p.pos.x, p.pos.y, radius)) {
    const x = p.pos.x,
      y = p.pos.y;
    const vx = p.vel.x * 100,
      vy = p.vel.y * 100;
    const hit = collision(r, x - vx * dt, y - vy * dt, x, y, radius);
    if (!hit) continue;
    const { nx, ny, depth } = hit;
    const { dx, dy } = exchange(r, 0.005 * radius ** 2, vx, vy, nx, ny, false);
    p.pos.x += nx * depth;
    p.pos.y += ny * depth;
    p.vel.x += dx / 100;
    p.vel.y += dy / 100;
  }
  if (mask.periodic) {
    p.pos.x = wrap(p.pos.x, mask.width);
    p.pos.y = wrap(p.pos.y, mask.height);
  }
}

// A rock can press a carrier against a wall or another rock. Successive
// normal projections can then undo each other. Only for a remaining overlap,
// look for the nearest clear point where two exclusion boundaries meet.
// This is a positional correction, with no extra kick or change of age.
function clearPinch(m, mask, radius, x0, y0) {
  // Keep neighbors on both sides of a bucket boundary. A projection
  // against one obstacle can move the carrier closer to the next one.
  let contacts = mask.query(x0, y0, m.x, m.y, radius + mask.pad);
  let inside = false;
  for (const r of contacts) {
    if ((m.x - r.x) ** 2 + (m.y - r.y) ** 2 < (r.radius + radius) ** 2 - 1e-7) {
      inside = true;
      break;
    }
  }
  if (!inside) return;
  // The spatial index reuses one scratch list. Only the rare overlap
  // needs a private copy while checking proposed exits against the index.
  contacts = contacts.slice();
  const maxX = mask.width - 0.001, maxY = mask.height - 0.001;
  const x = m.x, y = m.y;
  let best = Infinity, prior = Infinity;
  function consider(px, py) {
    if (mask.periodic ? !Number.isFinite(px + py) : !(px >= 0 && px <= maxX && py >= 0 && py <= maxY)) return;
    const d = (px - x) ** 2 + (py - y) ** 2;
    const travel = (px - x0) ** 2 + (py - y0) ** 2;
    if (d > best || (d === best && travel >= prior)) return;
    for (const r of mask.query(x0, y0, px, py, radius)) {
      if ((px - r.x) ** 2 + (py - r.y) ** 2 < (r.radius + radius) ** 2 - 1e-7) return;
      // A closing pocket can leave only distant intersections, on the
      // opposite side of a narrower throat. Never teleport through it.
      // Keep the local compression until space opens up again.
      const a = x0 - r.x, b = y0 - r.y;
      const along = -(a * (px - x0) + b * (py - y0));
      if (along > 0 && along < travel) {
        const start = a * a + b * b;
        if (start - along * along / travel < Math.min(start, (r.radius + radius) ** 2) - 1e-7) return;
      }
    }
    m.x = px;
    m.y = py;
    best = d;
    prior = travel;
  }
  for (let i = 0; i < contacts.length; i++) {
    const r = contacts[i], reach = r.radius + radius;
    const distance = Math.hypot(x - r.x, y - r.y);
    if (distance) consider(r.x + reach * (x - r.x) / distance, r.y + reach * (y - r.y) / distance);
    if (!mask.periodic) {
      for (const edge of [0, maxX]) {
        const span = Math.sqrt(reach ** 2 - (edge - r.x) ** 2);
        consider(edge, r.y + span);
        consider(edge, r.y - span);
      }
      for (const edge of [0, maxY]) {
        const span = Math.sqrt(reach ** 2 - (edge - r.y) ** 2);
        consider(r.x + span, edge);
        consider(r.x - span, edge);
      }
    }
    for (let j = 0; j < i; j++) {
      const other = contacts[j], dx = other.x - r.x, dy = other.y - r.y;
      const d2 = dx * dx + dy * dy;
      if (!d2 || d2 > (reach + other.radius + radius) ** 2) continue;
      const f = (d2 + reach ** 2 - (other.radius + radius) ** 2) / (2 * d2);
      const h = Math.sqrt(Math.max(0, reach ** 2 / d2 - f * f));
      consider(r.x + dx * f - dy * h, r.y + dy * f + dx * h);
      consider(r.x + dx * f + dy * h, r.y + dy * f - dx * h);
    }
  }
  // A glancing blow can aim the first projection straight into a second
  // rock. The previous safe point is preferable to crossing either one.
  if (best === Infinity) consider(x0, y0);
  // If a full seed cannot fit, protect the same core as a pollen grain.
  if (best === Infinity && radius > 0.8) clearPinch(m, mask, 0.8, x0, y0);
}

// Dispersal happens before the rocks integrate. Sweep the carrier against
// their current positions before testing tissue contact or landing. After
// rock motion sweep the other leg against surviving and newly launched
// carriers. Never reuse the previous tick's rock displacement for both.
function resolveCarrier(m, mask, x0, y0, moving) {
  const radius = m.kind === 'seed' ? SEED_RADIUS : 0.8;
  if (openWater(mask, x0, y0, m.x, m.y, radius, moving)) return false;
  let touched = false;
  for (const r of mask.query(x0, y0, m.x, m.y, radius)) {
    const hit = collision(r, x0, y0, m.x, m.y, radius, moving);
    if (!hit) continue;
    const { nx, ny, depth } = hit;
    // Use the suspended-food density and the same sliding contact law.
    const { dx, dy } = exchange(r, 0.005 * radius ** 2, m.vx * 100, m.vy * 100, nx, ny, false);
    m.x += nx * depth;
    m.y += ny * depth;
    if (!mask.periodic) {
      m.x = clamp(m.x, 0, mask.width - 0.001);
      m.y = clamp(m.y, 0, mask.height - 0.001);
    }
    // A grounded seed can be shoved along the substrate. Its clock and
    // stored energy survive the nudge and the bed absorbs its velocity.
    if (!m.landed) {
      m.vx += dx / 100;
      m.vy += dy / 100;
    }
    touched = true;
  }
  if (touched) clearPinch(m, mask, radius, x0, y0);
  return touched;
}

function advanceRock(r, flow, dt) {
  r.prevX = r.x;
  r.prevY = r.y;
  r.grips = 0;
  // The solver now handles these obstacles over their whole footprint.
  if (r.fixed && flow?.reefDrag) {
    r.vx = r.vy = 0;
    return;
  }
  const sx = flow?.scaleX ?? 1,
    sy = flow?.scaleY ?? 1;
  const gx = Math.floor(r.x / sx),
    gy = Math.floor(r.y / sy);
  const k = flow?.IX(gx, gy);
  const dx = (flow?.Vx[k] ?? 0) * sx * 4 - r.vx;
  const dy = (flow?.Vy[k] ?? 0) * sy * 4 - r.vy;
  const drag = -Math.expm1(-1.8 * dt);
  if (r.fixed) {
    r.vx = r.vy = 0;
  } else {
    r.vx += dx * drag;
    r.vy += dy * drag;
    // A single update can travel at most half a radius before the pair pass.
    const limit = Math.min(1, (0.5 * r.radius) / Math.max(1e-9, Math.hypot(r.vx, r.vy) * dt));
    r.vx *= limit;
    r.vy *= limit;
    r.x += r.vx * dt;
    r.y += r.vy * dt;
  }
  // The same deposit path works with the CPU field and queued GPU splats.
  const wake = r.fixed ? -Math.expm1(-7 * dt) : drag;
  if (dx || dy) flow?.addVelocity(gx, gy, (-dx / (4 * sx)) * wake, (-dy / (4 * sy)) * wake);
}

function separate(a, b) {
  const invA = inverseMass(a),
    invB = inverseMass(b);
  if (!invA && !invB) return;
  const x = a.x - b.x,
    y = a.y - b.y,
    reach = a.radius + b.radius;
  if (Math.abs(x) >= reach || Math.abs(y) >= reach) return;
  const d = Math.hypot(x, y);
  if (d >= reach) return;
  const nx = d ? x / d : 1,
    ny = d ? y / d : 0;
  const shift = (reach - d) / (invA + invB);
  a.x += nx * invA * shift;
  a.y += ny * invA * shift;
  b = actual(b);
  b.x -= nx * invB * shift;
  b.y -= ny * invB * shift;
  const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  const impulse = (-1.16 * Math.min(speed, 0)) / (invA + invB);
  a.vx += nx * invA * impulse;
  a.vy += ny * invA * impulse;
  b.vx -= nx * invB * impulse;
  b.vy -= ny * invB * impulse;
  return true;
}

/**
 * Opt in once after population initialization. Call step(dtSeconds) after
 * stepWorld. Expose rocks to the renderer (x, y, radius in world units,
 * vx, vy per second). Contacts on mass points are available next brain tick:
 * {id, nx, ny, pressure: 0..1, fixed, gripped} or null. No rock references
 * are retained by a creature, and no motor commands are supplied here.
 * Use visible(left, top, right, bottom) for viewport culling in world units.
 */
export function createReefs({ state, config, rng, snapshot, coves }) {
  const { WORLD_WIDTH: width, WORLD_HEIGHT: height } = config;
  const rocks = snapshot ?? [];
  const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
  const index = makeIndex(width, height, periodic);
  const mask = makeContactMask(width, height, index.query, periodic, rocks);
  mask.contacts = contactLists(config.EVOLUTION_RULES, freeShift);
  const scale = Math.min(1, Math.min(width, height) / 440);
  const count = snapshot ? 0 : Math.max(10, Math.round((width * height) / 26400));
  for (const body of state.softBodyPopulation)
    for (const p of body.massPoints) {
      prepare(p);
      index.add({ x: p.pos.x, y: p.pos.y, radius: p.radius, cell: true });
    }
  for (let id = 1; id <= count; id++) {
    const fixed = id <= Math.round(0.4 * count);
    const radius = (fixed ? 13 + rng() * 9 : 6 + rng() * 5) * scale;
    for (let trial = 0; trial < 50; trial++) {
      const x = periodic ? rng() * width : radius * 2 + rng() * (width - 4 * radius);
      const y = periodic ? rng() * height : radius * 2 + rng() * (height - 4 * radius);
      const neighbors = index.query(x, y, x, y, radius + 16 * scale);
      if (neighbors.some((r) => Math.hypot(x - r.x, y - r.y) < r.radius + radius + (r.cell ? 2 : 16) * scale))
        continue;
      const rock = { id, x, y, radius, fixed, mass: 1 + radius ** 2 * 0.06, vx: 0, vy: 0, grips: 0 };
      rocks.push(rock);
      index.add(rock);
      break;
    }
  }
  if (coves && !snapshot) formBreakwaters(rocks, index, width, height, coves);
  index.rebuild(rocks);
  const carriers = config.EVOLUTION_RULES >= 50;
  if (carriers) mask.rebuild();
  function deflect(m, x0, y0) {
    resolveCarrier(m, mask, x0, y0, false);
  }
  const light = config.EVOLUTION_RULES >= 18 ? createReefLight(rocks, width, height, periodic) : null;
  // The carrier mask already covers every rock's swept box with a
  // margin. A short eye query in clear water can skip the rock index.
  // Any marked tile still gets the original exact intersection tests.
  function clearBox(left, top, right, bottom) {
    if (!(left >= 0 && left <= right && right < width &&
          top >= 0 && top <= bottom && bottom < height)) return false;
    const x0 = Math.floor(left / mask.stride), x1 = Math.floor(right / mask.stride);
    const y0 = Math.floor(top / mask.stride), y1 = Math.floor(bottom / mask.stride);
    // Viewport queries can cover an entire empty region. Use the coarser
    // rock index directly for those instead of walking its fine contact mask.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) return false;
    for (let row = y0; row <= y1; row++)
      for (let i = row * mask.cols + x0; i <= row * mask.cols + x1; i++)
        if (mask.cells[i]) return false;
    return true;
  }
  function visible(left, top, right, bottom) {
    if (carriers && clearBox(left, top, right, bottom)) return [];
    return index
      .query(left, top, right, bottom, 0)
      .filter(
        (r) =>
          r.x + r.radius >= left &&
          r.x - r.radius <= right &&
          r.y + r.radius >= top &&
          r.y - r.radius <= bottom,
      );
  }
  function step(dt, motes, regions, observeBody) {
    if (!(dt > 0 && Number.isFinite(dt))) return;
    for (const r of rocks) advanceRock(r, state.fluidField, dt);
    index.rebuild(rocks);
    let changed = false;
    for (const r of rocks) {
      if (index.separateNeighbors(r)) changed = true;
      if (periodic) {
        // Keep the incoming sweep short in the rock's new image. In
        // particular, a lap must not inflate the next query's margin.
        const x = wrap(r.x, width), y = wrap(r.y, height);
        if (x !== r.x || y !== r.y) changed = true;
        r.prevX += x - r.x;
        r.prevY += y - r.y;
        r.x = x;
        r.y = y;
        continue;
      }
      const x = clamp(r.x, r.radius, width - r.radius);
      const y = clamp(r.y, r.radius, height - r.radius);
      if (x !== r.x || y !== r.y) changed = true;
      if (r.x !== x) r.vx *= -0.24;
      if (r.y !== y) r.vy *= -0.24;
      r.x = x;
      r.y = y;
    }
    if (changed) index.rebuild(rocks);
    mask.rebuild();
    light?.rebuild();
    const walls = config.EVOLUTION_RULES >= 20 && !config.IS_WORLD_WRAPPING && !config.KILL_ON_OUT_OF_BOUNDS;
    if (config.EVOLUTION_RULES >= 89) mask.population = state.softBodyPopulation;
    for (const b of state.softBodyPopulation) {
      resolveBody(b, mask, dt, config.EVOLUTION_RULES);
      // Reef projection happens after integration. A mesh next to a wall
      // can have a point pressed outward even if its contact was elsewhere.
      if ((periodic || walls) && b.reefContacts) {
        for (const p of b.massPoints) if (!p.isFixed) boundReefContact(p, mask);
      }
      if (!mask.contacts?.follow) observeBody?.(b);
    }
    // An earlier free neighbor can still move under a later rock load.
    // Register once, in population order, after all such moves are final.
    if (mask.contacts?.follow && observeBody)
      for (const b of state.softBodyPopulation) observeBody(b);
    mask.contacts?.clear();
    mask.previous?.clear();
    resolveParticles(state.particles, mask, dt);
    if (carriers && motes) {
      // Only the reef moves in this leg of the carrier sweep.
      for (const m of motes) {
        if (resolveCarrier(m, mask, m.x, m.y, true)) {
          if (periodic) {
            m.x = wrap(m.x, width);
            m.y = wrap(m.y, height);
          }
          regions?.trackMote(m);
        }
      }
    }
  }
  return { rocks, step, visible, light, recordPair: mask.contacts?.record, deflect: carriers ? deflect : null };
}
