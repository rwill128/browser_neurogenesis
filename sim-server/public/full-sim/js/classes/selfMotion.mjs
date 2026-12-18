export const MOTION_INPUTS = ['motion/forward', 'motion/lateral', 'motion/turn'];

// Sense the translation and rotation encoded in the current Verlet state.
// Contact projection can separate a body without giving it that velocity.
// The result measures ongoing motion, including drift in a current.
export function measureSelfMotion(body, out, offset = 0) {
  const points = body.massPoints;
  // A nearby origin keeps the moments accurate even on giant maps.
  const ox = points[0]?.pos.x ?? 0,
    oy = points[0]?.pos.y ?? 0;
  let mass = 0,
    x = 0,
    y = 0,
    vx = 0,
    vy = 0,
    cross = 0,
    dot = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      now = p.pos,
      before = p.prevPos,
      m = p.mass;
    // A newly grown cell has no preceding sample. A fixed point may
    // still have a stale displacement from its last unanchored step.
    if (p.ageTicks === 0 || !(m > 0) || !before) continue;
    const a = now.x - ox,
      b = now.y - oy,
      fixed = p.isFixed;
    const dx = fixed ? 0 : now.x - before.x;
    const dy = fixed ? 0 : now.y - before.y;
    mass += m;
    x += m * a;
    y += m * b;
    vx += m * dx;
    vy += m * dy;
    cross += m * (a * dy - b * dx);
    dot += m * (a * (a - dx) + b * (b - dy));
  }
  const inv = mass > 0 ? 1 / mass : 0;
  vx *= inv;
  vy *= inv;
  // Remove centroid motion from the two moments. Their angle gives the
  // best-fitting rotation from previous to current cells under deformation.
  cross -= x * vy - y * vx;
  dot -= x * (x * inv - vx) + y * (y * inv - vy);
  out[offset] = vx;
  out[offset + 1] = vy;
  out[offset + 2] = Math.abs(cross) + Math.abs(dot) > 1e-10 ? Math.atan2(cross, dot) : 0;
  return offset + 3;
}

// Same local axes as vision, water and motors. Positive turn is clockwise
// in screen coordinates. A common gain on both axes preserves direction.
export function sampleSelfMotion(body, heading, out, offset = 0) {
  const end = measureSelfMotion(body, out, offset);
  const x = out[offset],
    y = out[offset + 1],
    spin = out[offset + 2];
  const cos = Math.cos(heading),
    sin = Math.sin(heading);
  const speedGain = 1 / Math.sqrt(0.35 ** 2 + x * x + y * y);
  out[offset] = (x * cos + y * sin) * speedGain;
  out[offset + 1] = (y * cos - x * sin) * speedGain;
  out[offset + 2] = spin / Math.sqrt(0.05 ** 2 + spin * spin);
  return end;
}
