// Dissolved food signal moves with the projected water, independently of
// nutrient stock, visual dye, and its sources. One update every four ticks.
import { TRANSPORT_INTERVAL } from './solute.mjs';
export { TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';

const travel = Math.fround(.5 * TRANSPORT_INTERVAL * 96 / 60); // face averages two grid velocities
const retention = Math.fround(2 ** (-TRANSPORT_INTERVAL / 40));

// Equal variance in world units on both axes, including rectangular cells.
// In still water the radial RMS is two grid cells after ten updates.
function diffusion({scaleX, scaleY}) {
  const xx = scaleX * scaleX, yy = scaleY * scaleY;
  const k = .05 * TRANSPORT_INTERVAL / (xx + yy);
  return [Math.fround(k * yy), Math.fround(k * xx)];
}

// Combine upwind advection and diffusion *before* limiting a face.
// Even four simultaneous transfers cannot drain or overfill either side.
function flux(a, b, velocity, spread) {
  const q = Math.fround(Math.fround(velocity) * travel);
  const current = Math.fround(q * (q >= 0 ? a : b));
  const net = Math.fround(current + Math.fround(spread * Math.fround(a - b)));
  // Round once for both cells, including when room limits the transfer.
  // The north face is carried across rows in a Float32Array.
  return Math.fround(net >= 0 ? Math.min(net, .25 * a, .25 * (1 - b))
    : Math.max(net, -.25 * b, -.25 * (1 - a)));
}

// The nutrient pass has already committed its result. Reuse its full plane
// and single row of shared face values, computing each face just once.
export function carryTrace(trace, water, scratch = {}) {
  const {size:n, Vx:u, Vy:v} = water;
  const [dx, dy] = diffusion(water);
  const next = scratch.next ??= new Float32Array(n * n);
  const north = scratch.north ??= new Float32Array(n);
  const last = n * (n - 1);
  for (let x = 0; x < n; x++)
    north[x] = flux(trace[last+x], trace[x], v[last+x] + v[x], dy);
  for (let start = 0; start < n*n; start += n) {
    const bottom = start === last ? 0 : start + n;
    const end = start + n - 1;
    let west = flux(trace[end], trace[start], u[end] + u[start], dx);
    for (let x = 0; x < n; x++) {
      const i = start + x, k = bottom + x, j = i === end ? start : i + 1;
      const a = trace[i];
      const east = flux(a, trace[j], u[i] + u[j], dx);
      const south = flux(a, trace[k], v[i] + v[k], dy);
      const change = Math.fround(Math.fround(west - east) + Math.fround(north[x] - south));
      next[i] = retention * Math.max(0, Math.min(1, Math.fround(a + change)));
      north[x] = south;
      west = east;
    }
  }
  trace.set(next);
}

// The existing nutrient pass reads temp[0] and writes temp[1] (plane
// numbers). Read temp[3] and write temp[2] to keep both results contiguous.
export function traceKernel(water) {
  const [dx, dy] = diffusion(water);
  return /* wgsl */ `
fn traceFlux(a: f32, b: f32, velocities: f32, spread: f32) -> f32 {
  let q = velocities * ${travel};
  let net = q * select(b, a, q >= 0.0) + spread * (a - b);
  return clamp(net, -0.25 * min(b, 1.0 - a), 0.25 * min(a, 1.0 - b));
}

@compute @workgroup_size(8, 8)
fn carryTrace(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let p = vec2i(id.xy);
  let i = cell(p);
  let k = neighbors(p);
  let m = cfg.size * cfg.size;
  let t = 3u * m;
  let a = temp[t+i];
  let west = traceFlux(temp[t+k.x], a, field[k.x]+field[i], ${dx});
  let east = traceFlux(a, temp[t+k.y], field[i]+field[k.y], ${dx});
  let north = traceFlux(temp[t+k.z], a, field[m+k.z]+field[m+i], ${dy});
  let south = traceFlux(a, temp[t+k.w], field[m+i]+field[m+k.w], ${dy});
  temp[2u*m+i] = ${retention} * clamp(a + ((west-east)+(north-south)), 0.0, 1.0);
}
`;
}
