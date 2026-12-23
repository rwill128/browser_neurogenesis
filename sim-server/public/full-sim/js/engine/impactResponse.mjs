import { considerBend, releaseBend } from './contactBend.mjs';
import { reflectAtWalls } from './arenaWalls.mjs';
import { crossed } from './meshClearance.mjs';
import { linkRadius } from './linkTissue.mjs';
import { alreadyCrossed } from './sweepOrigins.mjs';
import { addPressure, BEARING_RULES } from '../classes/pressureBearing.mjs';

const REBOUND = 0.43;
const REST_SPEED = 0.035;
const LOCAL_RESPONSE = 0.09;
const PASSES = 4;
// All velocities below are displacements per Verlet step. Correcting a
// position translates both coordinates, never manufactures recoil.
function loadMotion(b) {
  let m = 0,
    x = 0,
    y = 0,
    vx = 0,
    vy = 0;
  b.fixed = false;
  b.bent = false;
  b.bestGap = 1;
  for (let h = 0; h < b.body.massPoints.length; h++) {
    const p = b.body.massPoints[h];

    if (p.isFixed || !p.invMass) {
      b.fixed = true;
      continue;
    }
    m += p.mass;
    x += p.mass * p.pos.x;
    y += p.mass * p.pos.y;
    vx += p.mass * (p.pos.x - p.prevPos.x);
    vy += p.mass * (p.pos.y - p.prevPos.y);
  }
  const k = (b.im = m ? 1 / m : 0);
  b.cx = x * k;
  b.cy = y * k;
  b.vx = vx * k;
  b.vy = vy * k;
  let I = 0,
    L = 0;
  for (const p of b.body.massPoints)
    if (!p.isFixed && p.invMass > 0) {
      const dx = p.pos.x - b.cx,
        dy = p.pos.y - b.cy;
      I += p.mass * (dx * dx + dy * dy);
      L += p.mass * (dx * (p.pos.y - p.prevPos.y - b.vy) - dy * (p.pos.x - p.prevPos.x - b.vx));
    }
  b.ii = I > 1e-12 ? 1 / I : 0;
  b.spin = L * b.ii;
  b.x = b.y = b.angle = 0;
  b.tx = b.ty = b.turn = 0;
  b.active = true;
}

// Evaluate the normal velocity at one cell or an interpolated point on
// a strut. A force at that point has a rigid projection (translation and
// rotation) and an orthogonal deformation. Only a fraction of the latter
// responds immediately. Use the same split to measure and deliver velocity.
// A fixed support absorbs its own reaction and cannot join a free rotation.
function side(b, p, q, t, nx, ny, result) {
  const s = 1 - t;
  const i = p.isFixed ? 0 : p.invMass,
    j = t && !q.isFixed ? q.invMass : 0;
  const x = p.pos.x * s + (q ? t * q.pos.x : 0),
    y = p.pos.y * s + (q ? t * q.pos.y : 0);
  const arm = (x - b.cx) * ny - (y - b.cy) * nx;
  const local = s * s * i + t * t * j;
  const rigid = b.im + b.ii * arm * arm;
  const share = b.fixed ? 1 : LOCAL_RESPONSE;
  const pv = i ? (p.pos.x - p.prevPos.x) * nx + (p.pos.y - p.prevPos.y) * ny : 0;
  const qv = j ? (q.pos.x - q.prevPos.x) * nx + (q.pos.y - q.prevPos.y) * ny : 0;
  const vFree = b.vx * nx + b.vy * ny + arm * b.spin;
  const vHere = s * pv + t * qv + b.x * nx + b.y * ny + arm * b.angle;
  result.b = b;
  result.p = p;
  result.q = q;
  result.i = s * i;
  result.j = t * j;
  result.arm = arm;
  result.local = share;
  result.velocity = vFree + share * (vHere - vFree);
  // The inverse effective mass is the squared mass-weighted norm
  // of the response. Squaring the local fraction matters for energy.
  result.inverse = rigid + share * share * (local - rigid);
  result.mobility = b.fixed ? local : rigid;
}

function strike(side, nx, ny, j) {
  const { b, p, q, local, i, j: k, arm } = side;
  const x = b.im * j * nx,
    y = b.im * j * ny,
    turn = b.ii * j * arm;
  b.vx += x;
  b.vy += y;
  b.spin += turn;
  b.x += (1 - local) * x;
  b.y += (1 - local) * y;
  b.angle += (1 - local) * turn;
  const change = local * j;
  p.prevPos.x -= i * change * nx;
  p.prevPos.y -= i * change * ny;
  if (q) {
    q.prevPos.x -= k * change * nx;
    q.prevPos.y -= k * change * ny;
  }
}

function move(p, x, y) {
  p.pos.x += x;
  p.pos.y += y;
  p.prevPos.x += x;
  p.prevPos.y += y;
}

// Correct free shapes by translation and rotation alone. That preserves
// every spring length. The velocity impulse can still flex the tissue on
// its next physical step. Anchors require a local correction instead.
function separate(side, nx, ny, k) {
  const { b, p, q, i, j, arm } = side;
  if (b.fixed) {
    move(p, i * nx * k, i * ny * k);
    if (q) move(q, j * nx * k, j * ny * k);
    return;
  }
  b.tx += b.im * nx * k;
  b.ty += b.im * ny * k;
  b.turn += b.ii * arm * k;
}

function project(c) {
  const { a, b, nx, ny, p, q, r, t } = c;
  const s = 1 - t;
  const A = a.b,
    B = b.b;
  const dx = p.pos.x - s * q.pos.x - (r ? t * r.pos.x : 0) + A.tx - B.tx - (c.shiftX ?? 0);
  const dy = p.pos.y - s * q.pos.y - (r ? t * r.pos.y : 0) + A.ty - B.ty - (c.shiftY ?? 0);
  const gap = c.reach - dx * nx - dy * ny - A.turn * a.arm + B.turn * b.arm;
  if (gap > 1e-7 && a.mobility + b.mobility > 0) {
    const k = (0.88 * gap) / (a.mobility + b.mobility);
    separate(a, nx, ny, k);
    separate(b, nx, ny, -k);
  }
}

// The last disk correction in a jam can push a cell back through a strut.
// Test the proposed pose in the strut's own frame. Passing around either
// tip is legal, even if the cell changed sides of the infinite line.
function protectSpan(c) {
  const { a, b, p, q, r } = c;
  let { nx, ny } = c;
  const A = a.b,
    B = b.b;
  const ca = Math.cos(A.turn),
    sa = Math.sin(A.turn);
  const cb = Math.cos(B.turn),
    sb = Math.sin(B.turn);
  const u = p.pos.x - A.cx,
    v = p.pos.y - A.cy;
  const x = A.cx + A.tx - B.cx - B.tx - (c.shiftX ?? 0) + ca * u - sa * v;
  const y = A.cy + A.ty - B.cy - B.ty - (c.shiftY ?? 0) + sa * u + ca * v;
  const px = cb * x + sb * y + B.cx - q.pos.x;
  const py = cb * y - sb * x + B.cy - q.pos.y;
  const ex = r.pos.x - q.pos.x,
    ey = r.pos.y - q.pos.y;
  const along = px * ex + py * ey,
    length2 = ex * ex + ey * ey;
  if (!(length2 > 1e-14)) return;
  // A pinned or articulated rod can turn relative to the body.
  if (B.fixed || B.bent) {
    const scale = b.orientation / Math.sqrt(length2);
    nx = -ey * scale;
    ny = ex * scale;
  }
  const distance = px * nx + py * ny;
  if (distance >= 0) return;
  if (!(along > 0 && along < length2)) {
    protectTip(c, along <= 0, px, py, ex, ey, ca, sa, cb, sb);
    return;
  }
  if (alreadyCrossed(A, B, q, r, c.shiftX, c.shiftY)) return;

  // Re-evaluate the moment arms at this fraction and orientation. Aim
  // only for the strut surface. The original velocity impulse stands.
  const wx = cb * nx - sb * ny,
    wy = sb * nx + cb * ny;
  side(A, p, null, 0, ca * wx + sa * wy, ca * wy - sa * wx, a);
  side(B, q, r, along / length2, nx, ny, b);
  if (a.mobility + b.mobility <= 0) return;
  const k = (0.88 * (c.reach - p.radius - distance)) / (a.mobility + b.mobility);
  separate(a, wx, wy, k);
  separate(b, wx, wy, -k);
}

// A cell may move past the tip but leave its own link threaded through
// it. Protect only a new, proper crossing near the two touching cells.
// All coordinates below are still in the frame of B, relative to q.
function protectTip(c, first, px, py, ex, ey, ca, sa, cb, sb) {
  const { a, b, p, q, r } = c;
  const A = a.b,
    B = b.b;
  const tip = first ? q : r;
  const x = (first ? 0 : ex) - px,
    y = (first ? 0 : ey) - py;
  if (x * x + y * y >= (tip.radius + p.radius) ** 2) return;
  const co = ca * cb + sa * sb,
    si = sa * cb - ca * sb;
  for (const edge of A.body.springs) {
    const { p1, p2 } = edge;
    const other = p1 === p ? p2 : p2 === p ? p1 : null;
    if (!other) continue;
    const u = other.pos.x - p.pos.x,
      v = other.pos.y - p.pos.y;
    const dx = co * u - si * v,
      dy = si * u + co * v;
    const dot = dx * x + dy * y,
      len = dx * dx + dy * dy;
    if (!(dot > 0 && dot < len)) continue;
    if (!crossed(0, 0, ex, ey, px, py, px + dx, py + dy)) continue;
    const near = dx * y - dy * x,
      far = near + (first ? 1 : -1) * (dx * ey - dy * ex);
    const width = linkRadius(edge);
    if (near * near > width * width * len || Math.abs(near) > Math.abs(far)) continue;
    if (alreadyCrossed(A, B, q, r, c.shiftX, c.shiftY)) return;

    // The tip now rests on the other link. Project the shallower end
    // back across its surface without applying a second velocity impulse.
    const scale = (near > 0 ? 1 : -1) / Math.sqrt(len);
    const nx = -dy * scale,
      ny = dx * scale;
    side(A, p, other, dot / len, co * nx + si * ny, co * ny - si * nx, a);
    side(B, tip, null, 0, nx, ny, b);
    if (a.mobility + b.mobility <= 0) continue;
    const k = (0.88 * (width + near * scale)) / (a.mobility + b.mobility);
    const wx = cb * nx - sb * ny,
      wy = sb * nx + cb * ny;
    separate(a, wx, wy, k);
    separate(b, wx, wy, -k);
    return;
  }
}

function bounce(c, sense, articulated, directional) {
  const { a, b, nx, ny, p, q, r, t } = c;
  if (!a.b.active) loadMotion(a.b);
  if (!b.b.active) loadMotion(b.b);
  if (r && (b.b.fixed || articulated))
    b.orientation = (r.pos.x - q.pos.x) * ny > (r.pos.y - q.pos.y) * nx ? 1 : -1;
  side(a.b, p, null, 0, nx, ny, a);
  side(b.b, q, r, t, nx, ny, b);
  const approaching = b.velocity - a.velocity;
  let j = 0;
  if (approaching > 0 && a.inverse + b.inverse > 0) {
    j = ((1 + (approaching > REST_SPEED ? REBOUND : 0)) * approaching) / (a.inverse + b.inverse);
    // A disk hit early in a step can already be separating at the end.
    // Restore the outgoing fraction of its normal travel only once.
    if (c.remaining && approaching > REST_SPEED) c.reach += c.remaining * REBOUND * approaching;
    strike(a, nx, ny, j);
    strike(b, nx, ny, -j);
  }
  // Work removed by this impulse, after elastic rebound. A stationary
  // overlap correction does not deliver a strike.
  if (c.edge?.barb > 0) c.dissipated = j * (approaching - .5*j*(a.inverse+b.inverse));
  if (articulated && r) considerBend(c);
  if (sense) {
    // Each side feels its own change in normal speed. Share a strut's
    // reading between its two ends at the material point of impact. A
    // resting contact has zero load, distinct from no contact at all.
    addPressure(p, j * a.inverse, -nx, -ny, directional);
    const load = j * b.inverse;
    addPressure(q, load * (1 - t), nx, ny, directional);
    if (r) addPressure(r, load * t, nx, ny, directional);
  }
}

function apply(b, config) {
  const co = Math.cos(b.turn),
    si = Math.sin(b.turn);
  for (let i = 0; i < b.body.massPoints.length; i++) {
    const p = b.body.massPoints[i];
    if (p.isFixed || !p.invMass) continue;
    const rx = p.pos.x - b.cx,
      ry = p.pos.y - b.cy;
    p.prevPos.x -= b.x - b.angle * ry;
    p.prevPos.y -= b.y + b.angle * rx;

    move(p, b.tx + (co - 1) * rx - si * ry, b.ty + (co - 1) * ry + si * rx);
    if (!config.IS_WORLD_WRAPPING && !config.KILL_ON_OUT_OF_BOUNDS)
      reflectAtWalls(p, config.WORLD_WIDTH, config.WORLD_HEIGHT);
  }
}

// All impacts see the same free geometry. Resolve incoming velocity once,
// then alternate direction during the cheaper geometric projections so
// a row of contacts can support its neighbors without repeated bounces.
export function resolveImpacts(contacts, count, items, config) {
  const sense = config.EVOLUTION_RULES >= 70;
  const articulated = config.EVOLUTION_RULES >= 74;
  const directional = config.EVOLUTION_RULES >= BEARING_RULES;
  for (let i = 0; i < count; i++) bounce(contacts[i], sense, articulated, directional);
  if (articulated) {
    let bent = false;
    for (const b of items)
      if (b.active && b.bend) {
        releaseBend(b, config);
        if (b.bent) bent = true;
      }
    // Refresh the projection geometry only after an actual change of shape.
    if (bent)
      for (let i = 0; i < count; i++) {
        const { a, b, p, q, r, t, nx, ny } = contacts[i];
        if (a.b.bent) side(a.b, p, null, 0, nx, ny, a);
        if (b.b.bent) side(b.b, q, r, t, nx, ny, b);
      }
  }
  for (let pass = 0; pass < PASSES; pass++) {
    for (let j = 0; j < count; j++) project(contacts[pass % 2 ? count - 1 - j : j]);
  }
  if (config.EVOLUTION_RULES >= 69) {
    for (let i = 0; i < count; i++) if (contacts[i].r) protectSpan(contacts[i]);
  }
  for (const b of items) if (b.active) apply(b, config);
}
