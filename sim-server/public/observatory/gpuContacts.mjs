import { segmentWGSL, segmentIndex, segmentBarrier, RELAXATIONS } from './gpuSegments.mjs';
import { createGpuFangs } from './gpuFangs.mjs';

// One head per periodic tile and one next pointer per cell. Tile chains
// have no occupancy cap. An unused cell cannot appear in a chain, so its
// pointer doubles as a liveness flag for the swept strut pass.
export function spatialGrid(width, height, pitch=24) {
  const cols = Math.max(1, Math.floor(width / pitch));
  const rows = Math.max(1, Math.floor(height / pitch));
  const buckets = cols * rows;
  return { buckets, wgsl: /* wgsl */`
const CONTACT_DIMS = vec2i(${cols}, ${rows});
const CONTACT_SPAN = vec2f(${width}, ${height});
const CONTACT_BUCKETS = ${buckets}u;
const CONTACT_NONE = 0xffffffffu;
const CONTACT_INACTIVE = 0xfffffffeu;
const CONTACT_LONGEST = 1u + CONTACT_BUCKETS;
const CONTACT_NEXT = CONTACT_LONGEST + 1u;

fn contactBin(p: vec2f) -> vec2i {
  return vec2i(floor(p * (vec2f(CONTACT_DIMS) / CONTACT_SPAN)));
}
fn contactWrapBin(bin: vec2i) -> vec2i {
  let m = bin % CONTACT_DIMS;
  return select(m, m + CONTACT_DIMS, m < vec2i(0));
}
fn contactKey(bin: vec2i) -> u32 {
  let b = vec2u(contactWrapBin(bin));
  return b.x + b.y * u32(CONTACT_DIMS.x);
}
fn contactBucket(key: u32) -> u32 {
  return 1u + key;
}
fn contactFirst(bin: vec2i) -> u32 {
  return atomicLoad(&grid[contactBucket(contactKey(bin))]);
}
fn contactNext(i: u32) -> u32 {
  return atomicLoad(&grid[CONTACT_NEXT+i]);
}
// Existing sensing and growth queries share this interface. A direct
// head has no hash aliases to filter.
fn contactTooFar(i: u32, bin: vec2i) -> bool {
  return false;
}
fn contactReach() -> f32 {
  return bitcast<f32>(atomicLoad(&grid[0]));
}
` };
}

const shader = /* wgsl */`
@group(0) @binding(0) var<storage,read_write> grid: array<atomic<u32>>;
@group(0) @binding(1) var<storage,read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage,read> prior: array<vec4f>;
@group(0) @binding(3) var<storage,read> traits: array<vec4f>;
@group(0) @binding(4) var<storage,read> live: array<vec4f>;
@group(0) @binding(5) var<storage,read> edges: array<vec4f>;
// One row per body range, rock, and link, then three per body for motion.
@group(0) @binding(6) var<storage,read_write> data: array<vec4f>;
// Per body and point: contact count, linear/angular velocity, then a
// translation and rotation correction for each of four Jacobi iterations.
// Separate banks let every constraint read a complete preceding iteration.
@group(0) @binding(7) var<storage,read_write> delta: array<atomic<i32>>;
struct Hit {
  p: u32, a: u32, b: u32, count: u32,
  n: vec2f, t: f32, gap: f32, remaining: f32,
}
@group(0) @binding(8) var<storage,read_write> hits: array<Hit>;
@group(0) @binding(9) var<uniform> phase: u32;

// Each stage specializes this to its own padded row length. It folds
// away for ordinary pools that fit in one row of workgroups.
override CONTACT_STRIDE: u32;
fn contactIndex(tid: vec3u) -> u32 { return tid.x + tid.y * CONTACT_STRIDE; }

fn image(d: vec2f) -> vec2f { return d - floor(d / CONTACT_SPAN + 0.5) * CONTACT_SPAN; }
fn perp(d: vec2f) -> vec2f { return vec2f(-d.y, d.x); }
fn owner(p: u32) -> u32 { return u32(traits[p].z); }
fn movable(p: u32) -> bool { return traits[p].w == 0 && traits[p].y > 0; }
fn im(p: u32) -> f32 {
  if (!movable(p)) { return 0; }
  return 1.0 / traits[p].y;
}
fn travel(i: u32) -> vec2f { return image(pos[i].xy - prior[i].xy); }

fn resetHead(i: u32) {
  if (i == 0u) { atomicStore(&grid[CONTACT_LONGEST],0u); }
  if (i <= CONTACT_BUCKETS) { atomicStore(&grid[i], select(CONTACT_NONE, 0u, i == 0u)); }
}
@compute @workgroup_size(128)
fn clearGrid(@builtin(global_invocation_id) tid: vec3u) {
  resetHead(contactIndex(tid));
}
@compute @workgroup_size(128)
fn clearContacts(@builtin(global_invocation_id) tid: vec3u) {
  let i = contactIndex(tid);
  resetHead(i);
  if (i < 4u*(N+B)) {
    for (var j = 0u; j < 4u; j++) { atomicStore(&delta[4u*i+j], 0); }
  }
}

// Keep each body's offsets small even when its cells wrap over a seam.
// Translation and spin are mass-weighted, as in impactResponse.loadMotion.
fn motion(body: u32) {
  let span = vec2u(data[body].xy);
  if (span.x >= span.y) { return; }
  var first=span.x;
  while(first<span.y && live[first].z<=0.){first++;}
  if(first==span.y){return;}
  let origin = pos[first].xy;
  var mass = 0.0;
  var center = vec2f();
  var velocity = vec2f();
  var local = 0.09;
  for (var p = span.x; p < span.y; p++) {
    if (live[p].z <= 0) { continue; }
    if (!movable(p)) { local = 1.0; continue; }
    let m = traits[p].y;
    mass += m;
    center += m * image(pos[p].xy - origin);
    velocity += m * pos[p].zw;
  }
  let inverse = select(0.0, 1.0/max(mass,1e-12), mass > 0);
  center = origin + center*inverse;
  velocity *= inverse;
  var inertia = 0.0;
  var angular = 0.0;
  for (var p = span.x; p < span.y; p++) {
    if (live[p].z <= 0 || !movable(p)) { continue; }
    let d = image(pos[p].xy-center);
    inertia += traits[p].y * dot(d,d);
    angular += traits[p].y * dot(perp(d), pos[p].zw-velocity);
  }
  let ii = select(0.0, 1.0/max(inertia,1e-12), inertia > 1e-12);
  data[M+3u*body] = vec4f(center, velocity);
  data[M+3u*body+1u] = vec4f(inverse, ii, angular*ii, local);
}

fn insertPoint(i: u32) {
  let slot = CONTACT_NEXT+i;
  if (live[i].z <= 0) { atomicStore(&grid[slot], CONTACT_INACTIVE); return; }
  let key = contactKey(contactBin(pos[i].xy));
  atomicStore(&grid[slot], atomicExchange(&grid[contactBucket(key)], i));
  let v = abs(travel(i));
  atomicMax(&grid[0], bitcast<u32>(traits[i].x + max(v.x,v.y)));
}
@compute @workgroup_size(64)
fn refreshGrid(@builtin(global_invocation_id) tid: vec3u) {
  let i = contactIndex(tid);
  if (i < N) { insertPoint(i); }
}
@compute @workgroup_size(64)
fn buildContacts(@builtin(global_invocation_id) tid: vec3u) {
  let i = contactIndex(tid);
  if (i < N) { insertPoint(i); }
  else if (i < N+B) { motion(i-N); }
}

// Swept disk test. The first-impact normal still separates a disk that
// has already passed through the other disk by the end of the tick.
fn disk(p: u32, a: u32, d: vec2f, v: vec2f, reach: f32) -> Hit {
  var h: Hit;
  let o = d-v;
  if (any(min(o,d) > vec2f(reach)) || any(max(o,d) < vec2f(-reach))) { return h; }
  let c = dot(o,o) - reach*reach;
  var n = d;
  if (c >= 0) {
    let approach = -dot(o,v);
    let disc = approach*approach - dot(v,v)*c;
    if (approach <= 0 || disc < 0) { return h; }
    let t = c / (approach + sqrt(disc));
    if (t > 1) { return h; }
    n = o + t*v;
    h.remaining = 1-t;
  } else {
    if (dot(d,d) >= reach*reach && dot(d,o) >= 0) { return h; }
    if (dot(d,o) <= 0) { n = o; }
  }
  if (dot(n,n) < 1e-18) { n = -v; }
  if (dot(n,n) < 1e-18) { n = vec2f(1,0); }
  n = normalize(n);
  h.p = p; h.a = a; h.b = a; h.count = 1u;
  h.n = n; h.gap = reach-dot(n,d);
  return h;
}

// Test the moving finite strut, including a crossing between samples.
// Crossing the line past the end of an arm is not a strut collision.
fn strut(p: u32, a: u32, b: u32, d: vec2f, v: vec2f, e: vec2f, de: vec2f, reach: f32) -> Hit {
  var h: Hit;
  let len2 = dot(e,e);
  if (len2 < 1e-14) { return h; }
  let prev = e-de;
  let start = d-v;
  let area = dot(perp(e), d);
  let old = dot(perp(prev), start);
  var t = dot(e,d)/len2;
  var s = select(1.0, -1.0, area < 0);
  var crossed = false;
  if (area*old <= 0 && old != 0) {
    let c2 = dot(perp(de), v);
    let c1 = dot(perp(prev), v) + dot(perp(de), start);
    let root = sqrt(max(0.0, c1*c1 - 4*c2*old));
    let num = -0.5*(c1 + select(root, -root, c1 < 0));
    var u = old/num;
    if (!(u >= 0 && u <= 1) && c2 != 0) { u = num/c2; }
    let arm = prev + u*de;
    let f = dot(arm,start+u*v)/max(1e-14,dot(arm,arm));
    if (f > 0 && f < 1 && u >= 0 && u <= 1) {
      t = f; s = select(1.0, -1.0, old < 0); crossed = true;
    }
  }
  if (!(t > 0 && t < 1) || (!crossed && area*area > reach*reach*len2)) { return h; }
  h.p = p; h.a = a; h.b = b; h.count = 1u;
  h.n = perp(e) * (s*inverseSqrt(len2));
  h.t = t; h.gap = reach-dot(d,h.n);
  return h;
}

// Fixed-point deltas permit equal-and-opposite scatter without a portable
// floating-point atomic or ordering assumptions about thread execution.
const SCALE = 262144.0;
fn add3(slot: u32, v: vec3f) {
  let q = vec3i(round(v*SCALE));
  atomicAdd(&delta[slot], q.x);
  atomicAdd(&delta[slot+1u], q.y);
  atomicAdd(&delta[slot+2u], q.z);
}
fn get3(slot: u32) -> vec3f {
  return vec3f(f32(atomicLoad(&delta[slot])), f32(atomicLoad(&delta[slot+1u])),
               f32(atomicLoad(&delta[slot+2u]))) / SCALE;
}
fn correction(slot: u32, n: u32) -> vec3f {
  var v = vec3f();
  for (var j = 0u; j < n; j++) { v += get3(slot+4u+3u*j); }
  return v;
}

struct Side {
  a: u32, b: u32, slot: u32, count: i32,
  inverse: f32, mobility: f32, speed: f32, shift: f32,
  local: f32, weights: vec2f, rigid: vec3f,
}
fn side(a: u32, b: u32, t: f32, n: vec2f) -> Side {
  var s: Side;
  if (a == CONTACT_NONE) { return s; } // reef
  let body = owner(a);
  s.a = a; s.b = b; s.slot = 16u*body;
  s.count = atomicLoad(&delta[s.slot]);
  let c = data[M+3u*body];
  let m = data[M+3u*body+1u];
  let point = image(pos[a].xy-c.xy) + t*image(pos[b].xy-pos[a].xy);
  let arm = dot(perp(point),n);
  let r = m.x + arm*arm*m.y;
  let w = vec2f(1-t,t);
  s.weights = w*vec2f(im(a),im(b));
  s.local = m.w;
  s.rigid = vec3f(n*m.x,arm*m.y);
  let free = dot(c.zw,n) + arm*m.z;
  let here = dot(w,vec2f(select(0.0,dot(pos[a].zw,n),s.weights.x > 0),
                           select(0.0,dot(pos[b].zw,n),s.weights.y > 0)));
  s.speed = mix(free,here,m.w);
  let direct = dot(w,s.weights);
  s.inverse = mix(r,direct,m.w*m.w);
  s.mobility = r;
  if (m.w == 1) {
    s.mobility = direct;
    s.shift = dot(n,mix(correction(16u*(B+a),phase-1u).xy,correction(16u*(B+b),phase-1u).xy,t));
  } else {
    s.shift = dot(vec3f(n,arm),correction(s.slot,phase-1u));
  }
  return s;
}

fn scatter(s: Side, n: vec2f, impulse: f32, push: f32) {
  let a = 16u*(B+s.a);
  let b = 16u*(B+s.b);
  if (phase == 1u && impulse != 0) {
    if (s.local < 1) { add3(s.slot+1u, s.rigid*((1-s.local)*impulse)); }
    let local = vec3f(n*(s.local*impulse),0);
    add3(a+1u, local*s.weights.x);
    if (s.weights.y > 0) { add3(b+1u, local*s.weights.y); }
  }
  if (push == 0) { return; }
  let j = 1u + 3u*phase;
  if (s.local < 1) {
    add3(s.slot+j, s.rigid*push);
  } else {
    add3(a+j, vec3f(n*(push*s.weights.x),0));
    if (s.weights.y > 0) { add3(b+j, vec3f(n*(push*s.weights.y),0)); }
  }
}

fn resolve(h: Hit) {
  let a = side(h.p, h.p, 0.0, h.n);
  let b = side(h.a, h.b, h.t, h.n);
  // Divide concurrent constraints by the larger contact degree, on both
  // sides. Otherwise e.g. four parallel struts could deliver four bounces.
  let weight = 1.0/f32(max(1,max(a.count,b.count)));
  let approach = max(0.0,b.speed-a.speed);
  let rock = h.a == CONTACT_NONE;
  let rebound = select(select(0.0,0.43,approach > 0.035),0.12,rock);
  let j = weight*(1+rebound)*approach/max(1e-12,a.inverse+b.inverse);
  let gap = h.gap + select(h.remaining*rebound*approach,0.0,rock) - a.shift + b.shift;
  let push = weight*0.88*max(0.0,gap)/max(1e-12,a.mobility+b.mobility);
  if (a.mobility > 0) { scatter(a,h.n,j,push); }
  if (b.mobility > 0) { scatter(b,h.n,-j,-push); }
}

// Launch one query per disk, moving strut or reef. Cache singleton
// constraints, the common case. Crowded sources re-query the read-only
// geometry instead of dropping hits or growing an unbounded pair list.
@compute @workgroup_size(64)
fn solveContacts(@builtin(global_invocation_id) tid: vec3u) {
  let i = contactIndex(tid);
  if (i >= N+L+R) { return; }
  if (phase > 0u) {
    if (hits[i].count == 0u) { return; }
    if (hits[i].count == 1u) { resolve(hits[i]); return; }
  } else {
    hits[i].count = 0u;
  }
  var a = CONTACT_NONE;
  var b = CONTACT_NONE;
  var rad = 0.0;
  var x = vec2f();
  var v = vec2f();
  var e = vec2f();
  var de = vec2f();
  if (i >= N+L) {
    let r = data[B+(i-N-L)];
    x = r.xy; rad = r.z;
  } else {
    a = i; b = i;
    if (i >= N) {
      a = u32(edges[i-N].x); b = u32(edges[i-N].y);
      if (a == b) { return; }
    }
    if (contactNext(a) == CONTACT_INACTIVE || (a != b && contactNext(b) == CONTACT_INACTIVE)) { return; }
    x = pos[a].xy; v = travel(a); rad = traits[a].x;
    if (a != b) {
      rad = min(rad,traits[b].x)*data[B+R+(i-N)].x;
      e = image(pos[b].xy-x); de = travel(b)-v;
      if (phase == 0u) { atomicMax(&grid[CONTACT_LONGEST],bitcast<u32>(length(e))); }
    }
  }
  let margin = vec2f(rad + contactReach() + 0.001);
  let lo = contactBin(min(min(x,x-v),min(x+e,x+e-v-de))-margin);
  let hi = contactBin(max(max(x,x-v),max(x+e,x+e-v-de))+margin);
  let stop = min(hi+vec2i(1), lo+CONTACT_DIMS);
  var first: Hit;
  for (var row = lo.y; row < stop.y; row++) {
    for (var col = lo.x; col < stop.x; col++) {
      let bin = vec2i(col,row);
      for (var p = contactFirst(bin); p != CONTACT_NONE; p = contactNext(p)) {
        if (i < N && p <= i) { continue; }
        if (a != CONTACT_NONE && owner(a) == owner(p)) { continue; }
        let d = image(pos[p].xy - x);
        let rel = travel(p)-v;
        let reach = traits[p].x + rad;
        var h: Hit;
        if (a == b) { h = disk(p,a,d,rel,reach); }
        else { h = strut(p,a,b,d,rel,e,de,reach); }
        if (h.count == 0u) { continue; }
        if (phase == 0u) {
          if (first.count == 0u) { first = h; } else { first.count++; }
          // The point's angular impulse is always zero (only whole bodies
          // rotate). Use that word to remember direct contact once per tick.
          // A touch on a strut doesn't bruise the cells at its ends.
          atomicStore(&delta[16u*(B+p)+3u],1);
          if(i<N){atomicStore(&delta[16u*(B+a)+3u],1);}
          atomicAdd(&delta[16u*owner(p)],1);
          if (a != CONTACT_NONE) { atomicAdd(&delta[16u*owner(a)],1); }
        } else {
          resolve(h);
        }
      }
    }
  }
  if (phase == 0u) { hits[i] = first; }
}

@compute @workgroup_size(64)
fn applyContacts(@builtin(global_invocation_id) tid: vec3u) {
  let i = contactIndex(tid);
  if (i >= N || live[i].z <= 0 || !movable(i)) { return; }
  let b = owner(i);
  if (atomicLoad(&delta[16u*b]) == 0) { return; }
  let p = pos[i];
  let offset = image(p.xy-data[M+3u*b].xy);
  let point = 16u*(B+i);
  let change = get3(16u*b+1u);
  let dv = change.xy + perp(offset)*change.z + get3(point+1u).xy;
  let poseShift = correction(16u*b,4u);
  let shift = poseShift.xy + (cos(poseShift.z)-1)*offset + sin(poseShift.z)*perp(offset) + correction(point,4u).xy;
  let xy = p.xy+shift;
  pos[i] = vec4f(xy-CONTACT_SPAN*floor(xy/CONTACT_SPAN), p.zw+dv);
  atomicStore(&delta[point],bitcast<i32>(max(abs(shift.x),abs(shift.y))));
  atomicMax(&grid[0],bitcast<u32>(traits[i].x+max(abs(shift.x),abs(shift.y))));
}
`;

export async function createGpuContacts(scene) {
  const { device, points, bodies, links, world, width, height, capacity } = scene;
  const reefs = world.rocks ?? [];
  const n = capacity ?? points.length, b = scene.bodyCapacity ?? bodies.length;
  const l = scene.edgeCapacity ?? links.length, r = reefs.length;
  const sources = n + l + r;
  const { buckets, wgsl: gridWGSL } = spatialGrid(width, height);
  const owned = [];
  function allocate(label, size, init, usage) {
    // Only the opening grid and inherited or damaged tissue survive the
    // tick boundary. Solver impulses and constraints are disposable.
    const persistent = usage === undefined;
    usage ??= GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
    size = Math.max(16,size);
    if ((usage & GPUBufferUsage.STORAGE) && size > device.limits.maxStorageBufferBindingSize)
      throw new RangeError('contacts ' + label + ' exceeds GPU storage.');
    const buffer = device.createBuffer({ label: 'contacts ' + label, size,
      usage, mappedAtCreation: !!init });
    owned.push(buffer);
    if (init) {
      init(buffer.getMappedRange());
      buffer.unmap();
    }
    if (persistent) scene.track?.(buffer);
    return buffer;
  }
  function destroy() {
    for (const buffer of owned) buffer.destroy();
  }
  try {
    const grid = allocate('grid', 4*(2+buckets+n));
    const wounds = allocate('last penetrating strike',4*n);
    const data = allocate('body motion', 16*(4*b+r+l), bytes => {
      const f = new Float32Array(bytes);
      let first = 0;
      for (let i = 0; i < bodies.length; i++) {
        f[i*4] = first;
        first += bodies[i].massPoints.length;
        f[i*4+1] = first;
      }
      for (let i = 0; i < r; i++) {
        const rock = reefs[i];
        f.set([rock.x, rock.y, rock.radius], 4*(b+i));
      }
      for (let i = 0; i < links.length; i++) {
        const girth = links[i].spring?.girth;
        f[4*(b+r+i)] = girth === undefined ? .32 : .11 + .21*girth;
      }
    });
    if (scene.dynamic) {
      await scene.onSpawn('Contact ranges and strut widths', [data,wounds], /* wgsl */`
@group(0) @binding(1) var<storage,read_write> data: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> wounds: array<u32>;
fn spawn(job:Birth) {
  data[job.child] = vec4f(f32(job.dst),f32(job.dst+job.n),0.,0.);
  for(var i=0u;i<job.n;i++) { wounds[job.dst+i] = 0u; }
  for(var i=0u;i<job.links;i++) {
    data[${b+r}u+job.edgeDst+i] = data[${b+r}u+sourceEdge(job,i)];
  }
}`);
      await scene.onRetire('Clear retired contact range', [data,wounds], /* wgsl */`
@group(0) @binding(1) var<storage,read_write> data: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> wounds: array<u32>;
fn retire(job:Birth) {
  data[job.parent] = vec4f();
  for (var i=0u;i<job.n;i++) { wounds[job.src+i] = 0u; }
}`);
    }
    const segments = allocate('segment bins',4*(1+buckets+2*Math.max(l,1)+3*b*RELAXATIONS+1),null,GPUBufferUsage.STORAGE);
    const changes = allocate('corrections', 64*(b+n), null, GPUBufferUsage.STORAGE);
    const hits = allocate('constraints', 40*sources, null, GPUBufferUsage.STORAGE);
    const stride = device.limits.minUniformBufferOffsetAlignment;
    const phases = allocate('iterations', stride*5, bytes => {
      for (let i = 0; i < 5; i++) new Uint32Array(bytes)[stride*i/4] = i;
    }, GPUBufferUsage.UNIFORM);
    const buffers = [grid, scene.positions, scene.previousPositions, scene.traits, scene.live,
      scene.edges, data, changes, hits, phases, segments];
    const module = device.createShaderModule({ label:'Swept soft-body contacts', code: `
const N = ${n}u;
const B = ${b}u;
const L = ${l}u;
const R = ${r}u;
const M = B+R+L;
${gridWGSL}
${shader}
${segmentWGSL}
${segmentIndex}
${segmentBarrier}` });
    const errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error');
    if (errors.length) throw new Error(errors.map(m => m.lineNum+' '+m.message).join('\n'));
    async function stage(entryPoint, bindings, count, block = 64, iterations = 1) {
      const total = Math.ceil(count/block);
      const rows = Math.max(1,Math.ceil(total/device.limits.maxComputeWorkgroupsPerDimension));
      const columns = Math.ceil(total/rows);
      const constants = { CONTACT_STRIDE: rows > 1 ? columns*block : 0 };
      const pipeline = await device.createComputePipelineAsync({
        label:entryPoint, layout:'auto', compute:{ module, entryPoint, constants },
      });
      const layout = pipeline.getBindGroupLayout(0);
      const groups = Array.from({ length:iterations }, (_, i) => device.createBindGroup({
        layout, entries: bindings.map(binding => ({ binding, resource: binding === 9
          ? { buffer:phases, offset:stride*i, size:4 } : { buffer:buffers[binding] } })),
      }));
      return (pass, iteration) => {
        pass.setPipeline(pipeline);
        const lo=iteration ?? 0, hi=iteration===undefined ? groups.length : lo+1;
        for (let i=lo;i<hi;i++) {
          pass.setBindGroup(0, groups[i]);
          pass.dispatchWorkgroups(columns,rows);
        }
      };
    }
    const [reset, refresh, clearSegments, indexSegments, crossing, separate, fangs, ...passes] = await Promise.all([
      stage('clearGrid',[0],buckets+1,128),
      stage('refreshGrid',[0,1,2,3,4],n),
      stage('clearSegments',[10],Math.max(buckets+1,3*b*RELAXATIONS+1),128),
      stage('indexSegments',[1,3,4,5,6,10],l),
      stage('findCrossings',[1,2,3,5,6,9,10],l,64,RELAXATIONS),
      stage('separateMeshes',[0,1,3,4,6,7,9,10],b,64,RELAXATIONS),
      createGpuFangs(scene,grid,gridWGSL,buckets,allocate,wounds,data,changes),
      stage('clearContacts',[0,7], Math.max(buckets+1,4*(n+b)),128),
      stage('buildContacts',[0,1,2,3,4,6], n+b),
      stage('solveContacts',[0,1,2,3,5,6,7,8,9],sources,64,5),
      stage('applyContacts',[0,1,3,4,6,7],n),
    ]);
    if (l) passes.push(clearSegments,indexSegments,pass=>{
      for(let i=0;i<RELAXATIONS;i++){
        crossing(pass,i);
        separate(pass,i);
      }
    });
    if (fangs) passes.push(fangs.encode);
    return {
      segments, segmentWGSL,
      buildSegments(pass) { clearSegments(pass); indexSegments(pass); },
      grid, gridWGSL, wounds, sites:fangs?.sites, familyWGSL:fangs?.familyWGSL,
      buildGrid(pass) { reset(pass); refresh(pass); },
      encode(pass) { for (const run of passes) run(pass); },
      destroy,
    };
  } catch (error) {
    destroy();
    throw error;
  }
}
