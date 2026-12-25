// Two velocity planes and optional RGB match the CPU sensor arrays. This lets the browser
// publish a complete readback using typed array copies, with no per-cell JS.
export const flowKernels = (reefDrag, dryLand, dyes = true) => /* wgsl */ `
struct Params {
  size: u32, count: u32, wrap: u32, limit: f32,
  travel: f32, viscosity: f32, diffusion: f32, fade: f32,
}
struct Splat {
  index: f32, vx: f32, vy: f32,
  ${dyes ? 'retain: f32, r: f32, g: f32, b: f32, padding: f32,' : ''}
}
@group(0) @binding(0) var<uniform> cfg: Params;
@group(0) @binding(1) var<storage, read_write> field: array<f32>;
@group(0) @binding(2) var<storage, read_write> temp: array<f32>;
@group(0) @binding(3) var<storage, read> splats: array<Splat>;
@group(0) @binding(4) var<storage, read> viscosityMap: array<f32>;

${dryLand ? `fn submerged(i: u32) -> f32 {
  return 1.0 - viscosityMap[${reefDrag ? 2 : 1}u * cfg.size * cfg.size + i];
}` : ''}

fn index(p: vec2i) -> u32 {
  let n = i32(cfg.size);
  var q = clamp(p, vec2i(0), vec2i(n - 1));
  if (cfg.wrap != 0u) { q = ((p % n) + n) % n; }
  return u32(q.y * n + q.x);
}

// Dispatch coordinates have already passed the bounds check. For an
// interior stencil, all four adjacent addresses are also known in range.
// Only an actual boundary tap needs clamping or signed modular wrapping.
fn cell(p: vec2i) -> u32 {
  return u32(p.y) * cfg.size + u32(p.x);
}

fn neighbors(p: vec2i) -> vec4u {
  if (all(p > vec2i(0)) && all(p < vec2i(i32(cfg.size) - 1))) {
    let k = cell(p);
    return vec4u(k - 1, k + 1, k - cfg.size, k + cfg.size);
  }
  return vec4u(index(p - vec2i(1, 0)), index(p + vec2i(1, 0)),
               index(p - vec2i(0, 1)), index(p + vec2i(0, 1)));
}

// The host coalesces overlapping emitters so each cell has at most one writer.
@compute @workgroup_size(64)
fn inject(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let slot = id.x + id.y * groups.x * 64u;
  if (slot >= cfg.count) { return; }
  let s = splats[slot];
  let i = u32(s.index);
  let m = cfg.size * cfg.size;
  field[i] = clamp(field[i] + s.vx, -cfg.limit, cfg.limit);
  field[m+i] = clamp(field[m+i] + s.vy, -cfg.limit, cfg.limit);
  ${dyes ? `field[2*m+i] = field[2*m+i] * s.retain + s.r;
  field[3*m+i] = field[3*m+i] * s.retain + s.g;
  field[4*m+i] = field[4*m+i] * s.retain + s.b;` : ''}
}

// One normalized Jacobi relaxation for velocity and RGB. Positive weights
// keep even a long step bounded without imposing a diffusion timestep limit.
@compute @workgroup_size(8, 8)
fn diffuse(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let p = vec2i(id.xy);
  let i = cell(p);
  let adj = neighbors(p);
  ${reefDrag || dryLand ? `let keep = ${reefDrag ? '(1.0 - viscosityMap[cfg.size * cfg.size + i])' : '1.0'}${dryLand ? ' * submerged(i)' : ''};` : ''}
  for (var plane = 0u; plane < ${dyes ? 5 : 2}u; plane++) {
    let a = ${dyes ? 'select(cfg.diffusion, cfg.viscosity * viscosityMap[i], plane < 2u)' : 'cfg.viscosity * viscosityMap[i]'};
    let start = plane * cfg.size * cfg.size;
    let k = adj + start;
    let sum = field[k.x] + field[k.y] + field[k.z] + field[k.w];
    temp[start+i] = (field[start+i] + a * sum) / (1.0 + 4.0*a)${reefDrag || dryLand ? ' * select(1.0, keep, plane < 2u)' : ''};
  }
}

// A semi-Lagrangian backtrace uses one set of bilinear weights for all channels.
@compute @workgroup_size(8, 8)
fn advect(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let i = id.y * cfg.size + id.x;
  let m = cfg.size * cfg.size;
  // Split the displacement before adding the large integer coordinate.
  // Small currents retain the same precision near and far from the origin.
  let shift = -vec2f(temp[i], temp[m+i]) * cfg.travel;
  let p = vec2i(id.xy) + vec2i(floor(shift));
  let f = fract(shift);
  var taps: vec4u;
  if (all(p >= vec2i(0)) && all(p < vec2i(i32(cfg.size) - 1))) {
    let k = cell(p);
    taps = vec4u(k, k + 1, k + cfg.size, k + cfg.size + 1);
  } else {
    taps = vec4u(index(p), index(p + vec2i(1, 0)), index(p + vec2i(0, 1)), index(p + vec2i(1)));
  }
  for (var plane = 0u; plane < ${dyes ? 5 : 2}u; plane++) {
    let k = taps + plane*m;
    let v = mix(mix(temp[k.x], temp[k.y], f.x), mix(temp[k.z], temp[k.w], f.x), f.y);
    field[plane*m+i] = ${dyes ? 'select(v, clamp(v - cfg.fade, 0.0, 255.0), plane >= 2u)' : 'v'};
  }
}

// Pressure is in cell units. The divergence scale and its inverse in the
// gradient cancel. Advection has finished using temp, so its first three
// planes can hold divergence and both Jacobi iterates without aliasing.
@compute @workgroup_size(8, 8)
fn divergence(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let p = vec2i(id.xy);
  let i = cell(p);
  let k = neighbors(p);
  let m = cfg.size * cfg.size;
  let d = -0.5 * (field[k.y] - field[k.x] + field[m+k.w] - field[m+k.z]);
  temp[i] = d;
  // Pressure starts at zero in every cell. The first Jacobi pass therefore
  // needs no neighbour loads. Include the zero add for the same sign at -0.
  temp[2*m+i] = 0.25 * (d + 0.0);
}

fn relax(p: vec2i, src: u32, dst: u32) {
  let i = cell(p);
  let k = neighbors(p) + src;
  temp[dst+i] = 0.25 * (temp[i] + temp[k.x] + temp[k.y] + temp[k.z] + temp[k.w]);
}

@compute @workgroup_size(8, 8)
fn even(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let m = cfg.size * cfg.size;
  relax(vec2i(id.xy), m, 2*m);
}

@compute @workgroup_size(8, 8)
fn odd(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let m = cfg.size * cfg.size;
  relax(vec2i(id.xy), 2*m, m);
}

@compute @workgroup_size(8, 8)
fn project(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(cfg.size))) { return; }
  let p = vec2i(id.xy);
  let i = cell(p);
  let m = cfg.size * cfg.size;
  let k = neighbors(p) + m;
  let grad = vec2f(temp[k.y] - temp[k.x], temp[k.w] - temp[k.z]);
  // Pressure can redirect the remaining water but cannot start an inland current.
  var v = vec2f(field[i], field[m+i]) - grad * 0.5${dryLand ? ' * submerged(i)' : ''};
  if (cfg.wrap == 0u) {
    // Impermeable walls remove the normal velocity and preserve tangential flow.
    if (id.x == 0u || id.x == cfg.size - 1u) { v.x = 0.0; }
    if (id.y == 0u || id.y == cfg.size - 1u) { v.y = 0.0; }
  }
  field[i] = clamp(v.x, -cfg.limit, cfg.limit);
  field[m+i] = clamp(v.y, -cfg.limit, cfg.limit);
}
`;
