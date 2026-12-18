// A resting embryo has already been paid for. These clocks govern motion
// and root development only. Neither clock measures remaining viability.
export const SEED_TRAVEL_RULES = 83;

// Geometric ranges let a small mutation change either a short or a long
// trip by a comparable proportion. Times are simulated seconds.
export const floatingTime = (buoyancy) => 0.5 * 2 ** (9 * buoyancy);
export const responseTime = (inertia) => 0.08 * 2 ** (5 * inertia);
export const rootingTime = (dormancy) => 1.8 + 4.8 * dormancy;
export const rootingLight = (dormancy) => 0.08 + 0.16 * dormancy;

const fraction = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
export function validSeedGenes(g) {
  return fraction(g?.buoyancy) && fraction(g.inertia) && fraction(g.dormancy);
}

// All four numbers are inherited potential, independent of whether this
// individual itself came from a seed. Only send the selected body's values.
export function inspectSeed(g) {
  if (!validSeedGenes(g)) return;
  return {
    buoyant: floatingTime(g.buoyancy),
    response: responseTime(g.inertia),
    ready: rootingTime(g.dormancy),
    light: rootingLight(g.dormancy),
  };
}

// Segregate independently. Simple averaging every cross eliminates the
// extremes even in a population with no selection and no mutation.
export function inheritTravel(genes, a, b, rate, draw) {
  function inherit(key) {
    const source = a !== b && draw() < 0.5 ? b : a;
    const x = (source[key] ?? 0.5) + (draw() - draw()) * 0.09 * rate;
    return Math.min(1, Math.max(0, x));
  }
  genes.buoyancy = inherit('buoyancy');
  genes.inertia = inherit('inertia');
}

export const SEED_RADIUS = 2.2; // shared with the swept rock test
const rebound = 0.12; // same normal restitution as contact with a fixed reef

// Cell-centred bilinear sample of the same velocity field that advects
// dyes. A fluid unit moves referenceSize cells per second on either axis.
// Stored carrier velocities stay in units of 100 world units/s so launch
// and rock impact impulses have their original physical interpretation.
// The very first cell on each face is a velocity boundary, not an interior
// sample. Reconstruct the component normal to that face from the first real
// cell centre to zero at the physical wall. Use the seed's in-water centre
// even in the sliver a moving rock may push it into. Leave tangential flow
// and all bulk velocities on the original bilinear stencil.
export function entrainSeed(m, fluid, dt) {
  const x = m.x / fluid.scaleX - 0.5,
    y = m.y / fluid.scaleY - 0.5;
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const a = fluid.IX(ix, iy),
    b = fluid.IX(ix + 1, iy);
  const c = fluid.IX(ix, iy + 1),
    d = fluid.IX(ix + 1, iy + 1);
  const vx = fluid.Vx,
    vy = fluid.Vy,
    n = fluid.size;
  let u = (vx[a] * (1 - fx) + vx[b] * fx) * (1 - fy) + (vx[c] * (1 - fx) + vx[d] * fx) * fy;
  let v = (vy[a] * (1 - fx) + vy[b] * fx) * (1 - fy) + (vy[c] * (1 - fx) + vy[d] * fx) * fy;
  if (!fluid.periodic && !fluid.useWrapping && (x < 1 || x > n - 2)) {
    const col = x < 1 ? 1 : n - 2;
    const gap = Math.max(SEED_RADIUS / fluid.scaleX, x < 1 ? x + 0.5 : n - 0.5 - x);
    u = (vx[fluid.IX(col, iy)] * (1 - fy) + vx[fluid.IX(col, iy + 1)] * fy) * (gap / 1.5);
  }
  if (!fluid.periodic && !fluid.useWrapping && (y < 1 || y > n - 2)) {
    const row = y < 1 ? 1 : n - 2;
    const gap = Math.max(SEED_RADIUS / fluid.scaleY, y < 1 ? y + 0.5 : n - 0.5 - y);
    v = (vy[fluid.IX(ix, row)] * (1 - fx) + vy[fluid.IX(ix + 1, row)] * fx) * (gap / 1.5);
  }
  const drag = -Math.expm1(-dt / m.response);
  m.vx += ((u * fluid.referenceSize * fluid.scaleX) / 100 - m.vx) * drag;
  m.vy += ((v * fluid.referenceSize * fluid.scaleY) / 100 - m.vy) * drag;
}

function bound(current, next, length) {
  const lo = Math.max(0, Math.min(current, SEED_RADIUS));
  const hi = Math.min(length - 0.001, Math.max(current, length - SEED_RADIUS));
  return Math.max(lo, Math.min(hi, next));
}

// Call after entrainment, before the ordinary reef sweep from (x0, y0).
// A rock can squeeze a carrier inside the nominal radius. Never push it
// back into that rock on the pretext of restoring normal wall clearance.
export function moveSeed(m, width, height, dt, periodic = false) {
  const x = m.x + m.vx * 100 * dt,
    y = m.y + m.vy * 100 * dt;
  if (periodic) {
    // Keep the short, continuous segment until reefs have tested it.
    m.x = x;
    m.y = y;
    return;
  }
  m.x = bound(m.x, x, width);
  m.y = bound(m.y, y, height);
  if (m.x !== x) m.vx *= -rebound;
  if (m.y !== y) m.vy *= -rebound;
}
