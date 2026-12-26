import { MovementType } from '../full-sim/js/classes/constants.js';

// A workgroup owns a whole mesh. Lanes gather incident loads from the
// same substep pose. Project rigid rods in spring order inside that group,
// so the ends of one rod cannot race with a neighbour sharing a joint.
export async function createGpuElastic(scene) {
  const {world, bodies, points, links, index, kernel, storage} = scene;
  const cfg = world.fluid.config;
  const incidence = points.map(()=>[]), bends = points.map(()=>[]), rigid = bodies.map(()=>[]);
  const limits = bodies.map(()=>[]);
  const capFactor = Math.max(1.01, Number(cfg.EDGE_LENGTH_HARD_CAP_FACTOR) || 1.01);
  const mobility = p => p.movementType === MovementType.FIXED ? 0 : 1/Math.max(1e-6, Number(p.mass) || 1);
  const muscles = new Map();
  let edge = 0, first = 0;
  for (const [id,body] of bodies.entries()) {
    for (const spring of body.springs) {
      const {a,b} = links[edge];
      const record = [edge, spring.dampingFactor, spring.muscleTension ?? 0, spring.fray ?? 0];
      incidence[a].push(...record);
      incidence[b].push(...record);
      if (spring.isRigid) rigid[id].push(edge,0,0,0);
      if (cfg.EDGE_LENGTH_HARD_CAP_ENABLED !== false) {
        // The cap, unlike ordinary integration, distinguishes permanent
        // anchors from a temporary grip. Bake the two mass shares once.
        const u = mobility(points[a]), v = mobility(points[b]);
        if (u+v > 0) limits[id].push(a-first,b-first,
          capFactor*Math.max(1e-9,Number(spring.restLength) || 1e-9),u/(u+v));
      }
      edge++;
    }
    const pivots = new Map();
    for (const {c,flexor} of body.bends ?? [])
      if (flexor) pivots.set(flexor.section, index.get(c)-first);
    for (const {a,b,c,cos,sin,k,count,flexor} of body.bends ?? []) {
      const ids = [a,b,c].map(p=>index.get(p)-first);
      for (const [role,p] of [a,b,c].entries())
        bends[index.get(p)].push(...ids,role+(flexor ? 3 : 0),cos,sin,k,count);
      if (!flexor) continue;
      const {section, phase, effort, sign, gene:g} = flexor;
      muscles.set(index.get(c), [
        ids[0],ids[1],pivots.get(section-1) ?? 64,pivots.get(section+1) ?? 64,
        cos,sin,k,g.strength,
        .22+1.45*g.pace,12*g.coupling,4*(g.offset-.5),8*(g.feedback-.5),
        phase,effort,sign,+(!a.detached && !b.detached && !c.detached),
      ]);
    }
    first += body.massPoints.length;
  }
  // Point ranges, rigid rod ranges, then variable length adjacency lists.
  const records = new Array((points.length+bodies.length)*4);
  for (let i=0;i<points.length;i++) {
    records[4*i] = records.length/4;
    records.push(...incidence[i]);
    records[4*i+1] = records.length/4;
    records.push(...bends[i]);
    records[4*i+2] = records.length/4;
    const flexor = muscles.get(i);
    records[4*i+3] = flexor ? records.length/4 : 0;
    if (flexor) records.push(...flexor);
  }
  for (const [id,list] of rigid.entries()) {
    const i = 4*(points.length+id);
    records[i] = records.length/4;
    records.push(...list);
    records[i+1] = records.length/4;
    records[i+2] = +!!bodies[id].bends?.some(j=>j.flexor);
    records.push(...limits[id]);
    records[i+3] = records.length/4;
  }
  const adjacency = storage('Stretch, bend and rigid constraints', new Float32Array(records));
  const run = await kernel('Elastic mesh', /* wgsl */`
@group(0) @binding(0) var<storage,read_write> pose: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> prior: array<vec4f>;
@group(0) @binding(2) var<storage> shape: array<vec4f>;
@group(0) @binding(3) var<storage> headers: array<vec4u>;
@group(0) @binding(4) var<storage> edge: array<vec4f>;
@group(0) @binding(5) var<storage,read_write> adj: array<vec4f>;
@group(0) @binding(6) var<storage,read_write> loads: array<vec4f>;
@group(0) @binding(7) var<storage> life: array<vec4f>;
const span = vec2f(${scene.width},${scene.height});
var<workgroup> pos: array<vec2f,64>;
var<workgroup> vel: array<vec2f,64>;
var<workgroup> inv: array<f32,64>;
var<workgroup> radius: array<f32,64>;
var<workgroup> oscillator:array<vec2f,64>;
var<workgroup> muscle:array<vec2f,64>;
var<workgroup> header: vec4u;
var<workgroup> origin: vec2f;
fn cap(v:vec2f, m:f32) -> vec2f {
  return v * min(1., m * inverseSqrt(max(dot(v,v),1e-20)));
}
// The local oscillator in flexion.mjs. Neighbours see the same opening
// phase. Only the pivot owns the state and pays the torque for all three
// lanes. The preview uses intrinsic pace without a depth-history signal.
fn signal(i:u32, phase:f32) -> f32 {
  if(i>=64u) { return 0.; }
  return oscillator[i].y*sin(oscillator[i].x-phase);
}
fn activate(lane:u32,j:u32,stock:f32) -> f32 {
  let ids = vec4u(adj[j]);
  let hinge = adj[j+1];
  let rate = adj[j+2];
  let priorState = adj[j+3];
  let phase = priorState.x;
  let power = oscillator[lane].y;
  let a = pos[ids.x]-pos[lane];
  let b = pos[ids.y]-pos[lane];
  let strain = priorState.z*((a.x*b.y-a.y*b.x)*hinge.x-dot(a,b)*hinge.y)*
    inverseSqrt(max(1e-20,dot(a,a)*dot(b,b)));
  let coupling = signal(ids.z,phase-rate.z) + signal(ids.w,phase+rate.z);
  let tau = 6.28318530718;
  let speed = tau*rate.x + rate.y*coupling + rate.w*strain*cos(phase);
  let next = fract((phase+speed*power/60.)/tau)*tau;
  let request = sin(next)*hinge.w*power;
  let effort = select(mix(priorState.y,request,16./60.),0.,request==0.);
  let demand = abs(effort)*sqrt(hinge.z)*(.12/60.);
  let paid = min(stock,demand);
  let delivered = effort*(paid/max(1e-20,demand));
  muscle[lane] = vec2f(.96*delivered*priorState.z,stock-paid);
  adj[j+3] = vec4f(next,delivered,priorState.zw);
  return paid;
}
fn bend(j:u32,h:f32) -> vec3f {
  let ids = vec4u(adj[j]);
  let g = adj[j+1];
  let a = pos[ids.x] - pos[ids.z];
  let b = pos[ids.y] - pos[ids.z];
  let l = dot(a,a); let r = dot(b,b);
  if(min(l,r) < 1e-12) {return vec3f(0);}
  let u = vec2f(a.y,-a.x)/l;
  let v = vec2f(-b.y,b.x)/r;
  let w = -u-v;
  let massInv = inv[ids.x]/l + inv[ids.y]/r + inv[ids.z]*dot(w,w);
  if(massInv <= 0.) {return vec3f(0);}
  let speed = (dot(u,vel[ids.x])+dot(v,vel[ids.y])+dot(w,vel[ids.z]))/h;
  let err = ((a.x*b.y-a.y*b.x)*g.x-dot(a,b)*g.y)*inverseSqrt(l*r);
  let limit = 1./(h*g.w*massInv);
  let gain = min(g.z,0.36*limit/h);
  let drag = 0.35*min(sqrt(gain/massInv),limit);
  var torque = -gain*err-drag*speed;
  var bill = 0.;
  if(ids.w>=3u) {
    let motor = muscle[ids.z];
    let push = gain*motor.x;
    let demand = max(0.,push*speed)*h*.0007;
    let paid = min(motor.y,demand);
    torque += push*select(1.,paid/max(demand,1e-20),demand>0.);
    if(ids.w==5u) { bill = paid; }
  }
  let role = ids.w%3u;
  return vec3f(select(select(u,v,role==1u),w,role==2u)*torque,bill);
}
fn project(body:u32,first:u32) {
  let range = vec2u(adj[${points.length}u+body].xy);
  for(var it=0;it<${cfg.RIGID_CONSTRAINT_PROJECTION_ITERATIONS};it++) {
    for(var j=range.x;j<range.y;j++) {
      let e = edge[u32(adj[j].x)];
      let a = u32(e.x)-first; let b = u32(e.y)-first;
      let d = pos[a]-pos[b]; let l = length(d);
      if(l>1e-9 && abs(l-e.z)>${cfg.RIGID_CONSTRAINT_MAX_RELATIVE_ERROR}*e.z) {
        let shift = d*((l-e.z)/l/max(1e-9,inv[a]+inv[b]));
        pos[a] -= shift*inv[a]; pos[b] += shift*inv[b];
      }
    }
  }
}
// SoftBody._applyEdgeLengthHardCap runs once at the end of the tick.
// Use the same spring order for shared endpoints. Updating only position
// in this representation preserves implicit velocity across a correction.
fn guardStretch(body:u32) {
  let range = vec2u(adj[${points.length}u+body].yw);
  for(var j=range.x;j<range.y;j++) {
    let rule = adj[j];
    let a = u32(rule.x); let b = u32(rule.y);
    let d = pos[a]-pos[b]; let sq = dot(d,d);
    if(sq>rule.z*rule.z) {
      let excess = d*(1.-rule.z*inverseSqrt(sq));
      pos[a] -= excess*rule.w;
      pos[b] += excess*(1.-rule.w);
    }
  }
}
@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) id:vec3u, @builtin(local_invocation_index) lane:u32) {
  if(lane==0u) {
    header = headers[id.x];
    header.w += 2u*u32(adj[${points.length}u+id.x].z);
    origin = pose[header.x].xy;
    if(life[header.x].z==0.) { header.y=0u; }
  }
  let body = workgroupUniformLoad(&header);
  if(body.y==0u) { return; }
  let steps = f32(body.z);
  let h = 1./(60.*steps);
  let i = body.x + lane;
  let valid = lane<body.y;
  var range = vec4u(0);
  var load = vec2f(0);
  var cost = 0.;
  if(valid) {
    let p = pose[i];
    prior[i] = p;
    let d = p.xy-origin;
    pos[lane] = d - span*round(d/span);
    vel[lane] = p.zw/steps;
    let g = shape[i];
    inv[lane] = select(1./g.y,0.,g.w>0.);
    radius[lane] = g.x;
    range = vec4u(adj[i]);
    load = loads[i].xy;
    if(range.w!=0u) {
      let f = adj[range.w+3];
      let power = smoothstep(.02,.30,life[i].x/max(.0001,life[i].y));
      oscillator[lane] = vec2f(f.x,select(0.,power*f.w,adj[range.w+1].w>0.));
    }
  }
  workgroupBarrier();
  if(body.w>=2u) {
    if(range.w!=0u) { cost = activate(lane,range.w,max(0.,life[i].x-loads[i].z)); }
    workgroupBarrier();
  }
  for(var sub=0u;sub<body.z;sub++) {
    var dv = vec2f(0);
    var work = 0.;
    if(valid && (inv[lane]>0. || range.w!=0u)) {
      var force = load;
      for(var j=range.x;j<range.y;j++) {
        let spec = adj[j];
        let e = edge[u32(spec.x)];
        let other = u32(e.x)+u32(e.y)-i-body.x;
        let d = pos[lane]-pos[other]; let l = length(d);
        if(l>1e-9) {
          let n = d/l;
          var t = -e.w*(l-e.z)-spec.z;
          if(t<0.) { t *= 1.-0.65*spec.w; }
          force += n*(t-spec.y*steps*dot(vel[lane]-vel[other],n));
        }
      }
      for(var j=range.y;j<range.z;j+=2u) {
        let result = bend(j,h);
        force += result.xy;
        work += result.z;
      }
      for(var k=0u;k<body.y;k++) {
        let d = pos[lane]-pos[k]; let sq = dot(d,d);
        let contact = ${cfg.INTRA_BODY_REPULSION_RADIUS_FACTOR}*(radius[lane]+radius[k]);
        if(sq>1e-8 && sq<contact*contact) {
          force += d*(${0.5*cfg.INTRA_BODY_REPULSION_STRENGTH}*(contact*inverseSqrt(sq)-1.));
        }
      }
      let a = cap(force*inv[lane],${cfg.PHYSICS_MAX_ACCELERATION_MAGNITUDE});
      if(inv[lane]>0.) { dv = cap(vel[lane]+a*h*h,${cfg.PHYSICS_MAX_IMPLICIT_VELOCITY_PER_STEP}/steps); }
    }
    workgroupBarrier();
    if(valid) { pos[lane] += dv; vel[lane] = dv; }
    if(range.w!=0u) { muscle[lane].y -= work; cost += work; }
    workgroupBarrier();
    if(lane==0u && (body.w&1u)!=0u) { project(id.x,body.x); }
    if(lane==0u && sub+1u==body.z) { guardStretch(id.x); }
    workgroupBarrier();
  }
  if(valid) {
    let absolute = origin+pos[lane];
    pose[i] = vec4f(absolute-span*floor(absolute/span),vel[lane]*steps);
    if(range.w!=0u) { loads[i].z += cost; }
  }
}`, [scene.positions,scene.previousPositions,scene.traits,scene.headers,scene.edges,adjacency,scene.forces,scene.live]);
  return { encode:pass=>run(pass,bodies.length) };
}
