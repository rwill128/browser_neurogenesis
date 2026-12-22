import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { wrap, wrapDelta } from '../full-sim/js/engine/topology.mjs';

export const COAST_RULES = 177;

// Use the original relief on both startup and restore. The bed can later
// rise and subside around these fixed outcrops. No bank labels or residents
// enter the calculation and no draws come from the evolving population.
export function coastalSites(fluid, depth, seed) {
  const { size, scaleX, scaleY } = fluid;
  const width = size * scaleX, height = size * scaleY;
  const random = mulberry32(seed ^ 0x636f7665);
  const at = (x, y) => depth[fluid.IX(Math.floor(x / scaleX), Math.floor(y / scaleY))];
  const sites = [];
  const count = Math.round(width * height / 580000);
  for (let i = 0; i < count * 55 && sites.length < count; ++i) {
    const x = random() * width, y = random() * height;
    if (at(x, y) > .54) continue;
    const radius = 72 + 54 * random();
    if (sites.some(s => Math.hypot(wrapDelta(x-s.x, width), wrapDelta(y-s.y, height)) <
        radius + s.radius + 74)) continue;
    // The spine follows the contour, usually leaving its opening toward
    // the shelf. Flat stretches can face in either direction.
    const dx = at(x+radius, y) - at(x-radius, y);
    const dy = at(x, y+radius) - at(x, y-radius);
    const facing = Math.hypot(dx, dy) > .1 ? Math.atan2(dy, dx) + (random()-.5)*1.7 : random()*2*Math.PI;
    sites.push({ x, y, radius, facing, bend: random(), spin: random() < .5 ? -1 : 1 });
  }
  return sites;
}

// Relocate only some existing fixed rocks, preserving mass, IDs, mobile
// rocks, founder positions and the world's random stream. Keep old positions
// reserved during placement so a rejected move can safely stay put.
export function formBreakwaters(rocks, index, width, height, sites) {
  const fixed = [];
  for (let i = 0; i < rocks.length; i++) if (rocks[i].fixed) fixed.push(i);
  const limit = Math.floor(.72 * fixed.length);
  let used = 0;
  for (const site of sites) {
    const { x, y, radius, facing, bend } = site;
    const arc = 2.35 + 1.44 * bend;
    const steps = Math.max(4, Math.round(arc * radius / 54));
    for (let i = 0; i <= steps && used < limit; ++i) {
      const slot = fixed[used], r = rocks[slot];
      const a = facing + arc * (i / steps - .5);
      const d = radius * (1 + .12 * Math.sin(3*a + bend*6) + .07*Math.sin(7*a));
      const px = wrap(x + d*Math.cos(a), width), py = wrap(y + d*Math.sin(a), height);
      const blocked = index.query(px, py, px, py, r.radius + 16).some(q =>
        Math.hypot(q.x-px, q.y-py) < q.radius + r.radius + (q.cell ? 4 : 16));
      if (blocked) continue;
      // Leave the original index entry untouched until the final rebuild.
      const replacement = { ...r, x: px, y: py };
      rocks[slot] = replacement;
      index.add(replacement);
      used++;
    }
  }
}

// A smooth porous boundary, not an impermeable wall. Remove horizontal
// momentum throughout each fixed disk with a taper through the rim.
// Water pressure, advection and all transported material remain live.
export function reefDrag(fluid, rocks) {
  const { size, scaleX, scaleY } = fluid;
  const drag = new Float32Array(size*size);
  for (const r of rocks) {
    if (!r.fixed) continue;
    // Saved positions must give bounded grid walks, even for damaged saves.
    if (!(r.radius > 0 && r.radius <= 22 && r.x >= 0 && r.x < size*scaleX &&
          r.y >= 0 && r.y < size*scaleY)) throw new Error('Invalid fixed reef geometry.');
    const reach = r.radius * 1.85;
    for (let y = Math.floor((r.y-reach)/scaleY); y <= Math.floor((r.y+reach)/scaleY); ++y) {
      const dy = (y+.5)*scaleY - r.y;
      for (let x = Math.floor((r.x-reach)/scaleX); x <= Math.floor((r.x+reach)/scaleX); ++x) {
        const dx = (x+.5)*scaleX - r.x;
        const t = Math.max(0, Math.min(1, (reach - Math.hypot(dx,dy)) / r.radius));
        if (!t) continue;
        const k = fluid.IX(x, y);
        drag[k] = Math.max(drag[k], .82 * t*t * (3-2*t));
      }
    }
  }
  return drag;
}

// Discrete curl of a smooth compact stream function. Centered differences
// commute on the torus, so the stencil neither pushes the whole ocean nor
// draws particles to a center. The pressure solver can deflect the flow.
export function circulation(fluid, site) {
  const { size, scaleX, scaleY } = fluid;
  const cx = site.x / scaleX - .5, cy = site.y / scaleY - .5;
  const radius = site.radius * .88;
  const sx = scaleX/radius, sy = scaleY/radius;
  const psi = (x,y) => Math.max(0, 1 - ((x-cx)*sx)**2 - ((y-cy)*sy)**2)**3;
  const entries = [];
  let norm = 0;
  for (let y = Math.floor(cy-1/sy)-1; y <= Math.ceil(cy+1/sy)+1; y++) {
    for (let x = Math.floor(cx-1/sx)-1; x <= Math.ceil(cx+1/sx)+1; x++) {
      const u = psi(x,y+1) - psi(x,y-1), v = psi(x-1,y) - psi(x+1,y);
      if (!u && !v) continue;
      norm += Math.hypot(u,v);
      entries.push(wrap(x,size), wrap(y,size), u, v);
    }
  }
  const taps = new Float32Array(entries);
  for (let i = 0; i < taps.length; i += 4) {
    taps[i+2] /= norm;
    taps[i+3] /= norm;
  }
  return taps;
}

// Redirect a fraction of existing nearby forcing, keeping exposed channels
// intact. No local source means a passive cove. Each diverted source still
// changes with its original clock and the user's current slider.
export function coastalCurrents(fluid, currents, sites) {
  const { size, scaleX, scaleY } = fluid;
  const groups = [];
  for (const site of sites) {
    const drivers = [];
    for (const c of currents) {
      const dx = wrapDelta((c.gx+.5)*scaleX - site.x, size*scaleX);
      const dy = wrapDelta((c.gy+.5)*scaleY - site.y, size*scaleY);
      const share = .86 * Math.max(0, 1 - (dx*dx+dy*dy)/(1.65*site.radius)**2);
      if (!share) continue;
      const diverted = c.strength * share;
      drivers.push({ phase: c.phase, rate: c.rate, strength: diverted });
      c.strength -= diverted;
    }
    if (drivers.length) groups.push({ site, drivers, taps: circulation(fluid, site) });
  }
  return function drive(time, current) {
    if (!current) return;
    for (const {site, drivers, taps} of groups) {
      let force = 0;
      for (const c of drivers) force += c.strength * (.67 + .33 * Math.cos(c.phase + c.rate*time));
      force *= site.spin * current * .002;
      for (let k = 0; k < taps.length; k += 4)
        fluid.addVelocity(taps[k], taps[k+1], taps[k+2]*force, taps[k+3]*force);
    }
  };
}
