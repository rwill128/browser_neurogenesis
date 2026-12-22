import { currentAt } from '../full-sim/js/engine/currentAt.mjs';
import { groundAt } from '../full-sim/js/engine/land.mjs';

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
    ...(g.mobilization === undefined ? {light:rootingLight(g.dormancy)} : {mobilization:g.mobilization}),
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

const current = { x: 0, y: 0 };
export function entrainSeed(m, fluid, dt) {
  currentAt(fluid, m, SEED_RADIUS, current);
  if (fluid.land) {
    // Lose current pickup approaching the waterline. A seed retains
    // its launch impulse, then slides to rest against the ground.
    const bank = Math.min(1, 2 * groundAt(fluid, m.x, m.y));
    if (bank > 0) {
      const waterRate = (1 - bank) / m.response;
      const rate = waterRate + 10 * bank;
      const drag = -Math.expm1(-dt * rate);
      m.vx += (current.x * waterRate / rate - m.vx) * drag;
      m.vy += (current.y * waterRate / rate - m.vy) * drag;
      return;
    }
  }
  const drag = -Math.expm1(-dt / m.response);
  m.vx += (current.x - m.vx) * drag;
  m.vy += (current.y - m.vy) * drag;
}

// At 10/s drag the remaining slide is less than 1% of a casing radius.
// Test after the reef sweep, since contact can knock the seed back to sea.
export function beached(m, fluid) {
  return fluid.land && m.vx*m.vx + m.vy*m.vy <= (SEED_RADIUS * .001) ** 2 &&
    groundAt(fluid, m.x, m.y) >= .5;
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
