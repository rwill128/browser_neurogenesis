// A massless rounded tooth transmits impulses through the joints that aim
// it. Positions are from the common post-impact pose. Velocities are
// displacements per Verlet step, including the response to earlier contacts.
export const LOAD_RULES = 109;
export const FRICTION = .45;
export const BITE_PRESSURE_RULES = 178;
// Mechanical work (mass × world units²/tick²) per unit of local reserve.
export const BITE_EFFICIENCY = .1;

export function add(rows, p, nx, ny, tx, ty) {
  // Parallel links can share one end. Sum their derivatives before taking
  // a squared norm, otherwise the effective mass and the reaction disagree.
  for (const a of rows) if (a.p === p) {
    a.nx += nx; a.ny += ny;
    a.tx += tx; a.ty += ty;
    return;
  }
  rows.push({ p, im: p.isFixed ? 0 : p.invMass, nx, ny, tx, ty });
}

// For the tooth, differentiate the normalized sum of outgoing joint
// directions. For a round target, fit an angular speed to the velocities
// of its linked neighbors by least squares. A free disk has no spin
// variable, so it can carry a normal impulse but no frictional couple.
export function rotation(rows, body, p, tooth, normalArm, tangentArm) {
  const ends = [];
  let scale = 0;
  for (const s of body.springs) {
    const q = s.p1 === p ? s.p2 : s.p2 === p ? s.p1 : null;
    if (!q || q.detached || s.detached) continue;
    let x = q.pos.x - p.pos.x, y = q.pos.y - p.pos.y;
    const length = Math.sqrt(x*x + y*y);
    if (!(length > 1e-8)) continue;
    if (tooth) {
      // d theta / d q = -(I - e eᵀ) perp(u) / (|sum e| length).
      // Using q-p rather than p-q leaves the projector unchanged.
      // A fixed angle relative to the root has zero angular derivative.
      // Use the root here, and the rotated contact arm in toothLoad.
      const dot = -(x * (tooth.rootX ?? tooth.ux) + y * (tooth.rootY ?? tooth.uy)) / length;
      scale += dot;
      x *= dot / (length * length);
      y *= dot / (length * length);
    } else scale += x*x + y*y;
    ends.push({ q, x, y });
  }
  if (!(scale > 1e-8)) return false;
  let gx = 0, gy = 0;
  for (const { q, x, y } of ends) {
    const a = -y / scale, b = x / scale;
    add(rows, q, a*normalArm, b*normalArm, a*tangentArm, b*tangentArm);
    gx -= a;
    gy -= b;
  }
  add(rows, p, gx*normalArm, gy*normalArm, gx*tangentArm, gy*tangentArm);
  return true;
}

// A caught thread or link transmits its reaction to both ends. Its contact
// point is (1-t)A + tB + bend*perp(B-A)/|B-A|. Differentiate that last
// term too so a bowed strand preserves angular as well as linear momentum.
// The amount of bow is fixed over this instantaneous mechanical impulse.
function thread(rows, { a, b, fraction: t, bend }, nx, ny) {
  const x = b.pos.x - a.pos.x, y = b.pos.y - a.pos.y;
  const length = Math.sqrt(x*x + y*y);
  const scale = bend / (length*length*length);
  const n = (nx*x + ny*y) * scale, s = (nx*y - ny*x) * scale;
  add(rows, a, -nx*(1-t) + n*y, -ny*(1-t) - n*x, ny*(1-t) + s*y, -nx*(1-t) - s*x);
  add(rows, b, -nx*t - n*y, -ny*t + n*x, ny*t - s*y, -nx*t + s*x);
  // A thorn on a mouth can catch the far half of its own bowed filter.
  // add() has already combined the anchor and socket derivatives in row
  // zero. Only distinct endpoints contribute separate target mobility.
  let mobility = 0;
  for (let i=1; i<rows.length; i++) {
    const r = rows[i];
    mobility += r.im * (r.nx**2 + r.ny**2);
  }
  return mobility;
}

// The two contact velocity rows are also the impulse response directions
// by virtual work. Use the same contact point on both sides in the chosen
// periodic image. The arm extends to first tangency, not through the prey.
export function toothLoad(tooth, body, fang, apply = true, omitFriction = false, drive) {
  const { ux, uy, tip, first, radius, x, y } = tooth;
  const { bodyRef: prey, pointRef: target, web, link, guard, station } = tooth.item;
  if (tip ? first < 0 : !(tooth.d2 > 0)) return null;
  const side = tip ? (x*uy - y*ux) / (radius + tip) : 0;
  const normal = Math.sqrt(Math.max(0, 1 - side*side));
  const nx = ux*normal + uy*side, ny = uy*normal - ux*side;
  const rows = [];
  add(rows, fang, nx, ny, -ny, nx);
  let targetMobility;
  if (web || link) targetMobility = thread(rows, tooth.item, nx, ny);
  else {
    add(rows, target, -nx, -ny, ny, -nx);
    targetMobility = rows[1].im;
  }
  if (tip && !rotation(rows, body, fang, tooth, -first*side, first*normal + tip)) return null;
  // At a spine the defender's contact arm is station * guardAxis -
  // radius * normal. Apply the opposite torque about that actual socket,
  // including the tangential friction term at the surface of the spine.
  const grip = web || link || (guard
    ? rotation(rows,prey,target,guard,station*(guard.uy*nx-guard.ux*ny),
        radius-station*(guard.ux*nx+guard.uy*ny))
    : tip && rotation(rows, prey, target, null, 0, radius));
  let closing = 0, lateral = 0, kn = 0, kt = 0, cross = 0, centerClosing = 0;
  for (const a of rows) {
    if (!a.im) continue;
    const p = a.p, dx = p.pos.x - p.prevPos.x, dy = p.pos.y - p.prevPos.y;
    closing += dx*a.nx + dy*a.ny;
    if (p === fang || p === target) centerClosing += (p === fang ? 1 : -1) * (dx*nx + dy*ny);
    lateral += dx*a.tx + dy*a.ty;
    kn += a.im * (a.nx*a.nx + a.ny*a.ny);
    kt += a.im * (a.tx*a.tx + a.ty*a.ty);
    cross += a.im * (a.nx*a.tx + a.ny*a.ty);
  }
  if (!(kn > 0)) return null;
  // The extended socket pushes along the contact normal. Its speed u
  // contributes u*impulse work. Bound that payment before changing any
  // velocity, including the largest possible friction correction to j0.
  // Solve u*(closing+u) <= budget*kn/(1+mu*|cross/kn|) for positive u.
  let speed = 0;
  if (drive && normal > 0) {
    const cap = drive.energy * BITE_EFFICIENCY * kn / (1 + FRICTION * Math.abs(cross / kn));
    const disc = Math.sqrt(closing*closing + 4*cap);
    const funded = closing > 0 ? 2*cap/(disc+closing) : .5*(disc-closing);
    // A moving socket can close on an oblique surface or turn away from
    // it. Project the axial and tangential travel on the contact normal.
    // The actuator's speed limit and local work budget cover their sum.
    const request = drive.limit === undefined ? drive.speed * normal :
      Math.max(0, Math.min(drive.limit, (drive.speed + drive.travel) * normal - drive.sweep * side));
    speed = Math.min(request, funded);
    closing += speed;
  }
  if (!(closing > 1e-10)) return null;

  // First arrest approach, without a position bias or rebound. Friction
  // then acts in the subspace of zero normal speed. Correct the normal
  // impulse for that coupling and bound friction against both normal loads.
  const j0 = closing / kn, coupling = cross / kn;
  const signed = lateral - j0 * cross;
  const mobility = kt - coupling * cross;
  const cap = FRICTION * j0 / Math.max(1, 1 + FRICTION * Math.sign(signed) * coupling);
  const friction = !omitFriction && grip && mobility > 1e-12 ? Math.min(Math.abs(signed) / mobility, cap) : 0;
  const jt = Math.sign(signed) * friction, impulse = j0 - coupling * jt;
  const normalWork = .5 * j0 * closing;
  const work = normalWork + friction * (Math.abs(signed) - .5 * friction * mobility);
  if (!(impulse > 0 && work > 0 && Number.isFinite(work + impulse))) return null;
  if (apply) for (const a of rows) if (a.im) {
    a.p.prevPos.x += a.im * (impulse*a.nx + jt*a.tx);
    a.p.prevPos.y += a.im * (impulse*a.ny + jt*a.ty);
  }
  return { nx, ny, closing, centerClosing, impulse, friction, work, normalWork, width: 2 * (tip || fang.radius),
    ...(speed > 0 && { driveSpeed:speed, driveCost:Math.min(drive.energy,speed*impulse/BITE_EFFICIENCY) }),
    signed, normal, targetLoad: impulse * targetMobility,
    fangLoad: impulse * Math.max(0, kn - targetMobility) };
}
