import { reflectAtWalls } from './arenaWalls.mjs';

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
  const dx = p.pos.x - s * q.pos.x - (r ? t * r.pos.x : 0) + A.tx - B.tx;
  const dy = p.pos.y - s * q.pos.y - (r ? t * r.pos.y : 0) + A.ty - B.ty;
  const gap = c.reach - dx * nx - dy * ny - A.turn * a.arm + B.turn * b.arm;
  if (gap > 1e-7 && a.mobility + b.mobility > 0) {
    const k = (0.88 * gap) / (a.mobility + b.mobility);
    separate(a, nx, ny, k);
    separate(b, nx, ny, -k);
  }
}

function bounce(c) {
  const { a, b, nx, ny, p, q, r, t } = c;
  if (!a.b.active) loadMotion(a.b);
  if (!b.b.active) loadMotion(b.b);
  side(a.b, p, null, 0, nx, ny, a);
  side(b.b, q, r, t, nx, ny, b);
  const approaching = b.velocity - a.velocity;
  if (approaching > 0 && a.inverse + b.inverse > 0) {
    const j = ((1 + (approaching > REST_SPEED ? REBOUND : 0)) * approaching) / (a.inverse + b.inverse);
    // A disk hit early in a step can already be separating at the end.
    // Restore the outgoing fraction of its normal travel only once.
    if (c.remaining && approaching > REST_SPEED) c.reach += c.remaining * REBOUND * approaching;
    strike(a, nx, ny, j);
    strike(b, nx, ny, -j);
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
  for (let i = 0; i < count; i++) bounce(contacts[i]);
  for (let pass = 0; pass < PASSES; pass++) {
    for (let j = 0; j < count; j++) project(contacts[pass % 2 ? count - 1 - j : j]);
  }
  for (const b of items) if (b.active) apply(b, config);
}
