// Project inherited sockets from the live, deformed spring
// mesh. The common post-impact pose stays read-only until all teeth have
// submitted withdrawals, local recoil and coat damage.
import { NodeType } from '../full-sim/js/classes/constants.js';
import { isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { feedingActivity, tissueActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { surfaceOpenness } from '../full-sim/js/classes/claspGenes.mjs';
import { markers } from '../full-sim/js/engine/kinRecognition.mjs';
import { toothReach } from '../full-sim/js/classes/livingSurface.mjs';
import { socketAngle } from '../full-sim/js/engine/fangMechanics.mjs';
import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { linkTransport } from '../full-sim/js/engine/circulation.mjs';
import { indexSpringsWGSL } from './gpuElastic.mjs';

const SCALE = 65536;
// Every slot owns the support rows for its own live and latent teeth.
const supportWGSL = /* wgsl */`
fn supportPoint(p:u32,j:u32) -> u32 { return u32(i32(p)+i32(sites[j].x)); }
`;
const family = /* wgsl */`
fn family(a: u32, b: u32) -> bool {
  if (a == b) { return true; }
  let x = sites[KIN+3u*a]; let y = sites[KIN+3u*b];
  if ((x.y >= 0 && any(y.xyz == vec3f(x.y))) || (x.z >= 0 && any(y.xyz == vec3f(x.z))) ||
      (y.y >= 0 && y.y == x.x) || (y.z >= 0 && y.z == x.x)) { return true; }
  if (x.w == 0 || y.w == 0) { return false; }
  let u = sites[KIN+3u*a+1u]-sites[KIN+3u*b+1u];
  let v = sites[KIN+3u*a+2u]-sites[KIN+3u*b+2u];
  return dot(u,u)+dot(v,v) <= 8*0.08*0.08;
}
`;

// Both contact testing and drawing project from the socket's actual
// support. A tooth can fold back inside a cell as the mesh flexes.
export const fangPoseWGSL = /* wgsl */`
${supportWGSL}
fn fangPose(p:u32,fang:vec4f,rotation:vec4f) -> vec4f {
  if (live[p].z <= 0 || fang.w <= 0) { return vec4f(); }
  let span = vec2u(sites[p].xy);
  var axis = vec2f();
  for (var k = span.x; k < span.y; k++) {
    let q = supportPoint(p,k);
    if (live[q].z <= 0) { continue; }
    let v = image(pos[p].xy-pos[q].xy);
    axis += v / max(length(v),1e-8);
  }
  let magnitude = length(axis);
  if (magnitude < 1e-8) { return vec4f(0.); }
  axis = (rotation.x*axis+rotation.y*perp(axis))/magnitude;
  let thorn = rotation.w > 0;
  let r = traits[p].x;
  let wide = r*(0.2+0.58*fang.z);
  let tip = select(wide,r*(0.09+0.12*fang.z),thorn);
  let outer = (fang.y*r-wide)*min(1.0,magnitude)+wide;
  if (outer <= r) { return vec4f(0.); }
  let reach = mix(r,outer,fang.w)-tip;
  return vec4f(axis,reach,tip);
}
`;

const shader = /* wgsl */`
@group(0) @binding(0) var<storage,read_write> grid: array<atomic<u32>>;
@group(0) @binding(1) var<storage,read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage,read> traits: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> live: array<vec4f>;
@group(0) @binding(4) var<storage,read> sites: array<vec4f>;
// Per cell: debit, income, coating loss, impulse x and y. Per link:
// remaining armor. Only the debit side can spend opening reserves.
@group(0) @binding(5) var<storage,read_write> ledger: array<atomic<i32>>;
@group(0) @binding(6) var<storage,read_write> wounds: array<atomic<u32>>;
@group(0) @binding(7) var<storage,read> clock: array<u32>;
fn image(d: vec2f) -> vec2f { return d-floor(d/CONTACT_SPAN+0.5)*CONTACT_SPAN; }
fn perp(d: vec2f) -> vec2f { return vec2f(-d.y,d.x); }
fn im(i: u32) -> f32 { return select(1.0/max(1e-12,traits[i].y),0.0,traits[i].w != 0); }
// Reserve a bounded integer amount. Concurrent withdrawals can never take
// more than the donor owns, and the receiver credits only the amount won.
fn claim(slot: u32, cap: i32, request: i32) -> i32 {
  var old = atomicLoad(&ledger[slot]);
  while (old < cap && request > 0) {
    let take = min(cap-old,request);
    let result = atomicCompareExchangeWeak(&ledger[slot],old,old+take);
    if (result.exchanged) { return take; }
    old = result.old_value;
  }
  return 0;
}
fn debit(p: u32, amount: f32) -> i32 {
  return claim(p*5u,i32(live[p].x*SCALE),i32(amount*SCALE));
}
// A powered socket or an abraded coat alone isn't evidence of injury.
// Zero denotes no previous penetration in this cell's lifetime.
fn wound(p: u32, amount: f32) -> i32 {
  let taken = debit(p,amount);
  if (taken > 0) { atomicStore(&wounds[p],clock[0]+1u); }
  return taken;
}
fn recoil(p: u32, impulse: vec2f) {
  let q = vec2i(round(impulse*SCALE));
  atomicAdd(&ledger[5u*p+3u],q.x);
  atomicAdd(&ledger[5u*p+4u],q.y);
}
fn entry(d: vec2f, axis: vec2f, r: f32) -> f32 {
  let u = dot(d,axis);
  let v = dot(d,perp(axis));
  if (u <= 0 || abs(v) > r) { return 1e20; }
  return u-sqrt(max(0.0,r*r-v*v));
}

struct Surface {
  a: u32, b: u32, first: f32, t: f32,
  center: vec2f, material: vec4f,
}

fn surface(p: u32, axis: vec2f, reach: f32, tip: f32) -> Surface {
  var h: Surface;
  h.a = CONTACT_NONE; h.first = reach;
  // Any point on a span is within half its length of an endpoint. Allow
  // for both endpoints having shifted since the broad phase was built.
  let halfSpan = 0.5*bitcast<f32>(atomicLoad(&grid[CONTACT_LONGEST]));
  let radius = vec2f(reach+tip+halfSpan+2*contactReach()+0.001);
  let x = pos[p].xy;
  let lo = contactBin(x-radius);
  let stop = min(contactBin(x+radius)+vec2i(1),lo+CONTACT_DIMS);
  for (var row = lo.y; row < stop.y; row++) {
    for (var col = lo.x; col < stop.x; col++) {
      let bin = vec2i(col,row);
      for (var a = contactFirst(bin); a != CONTACT_NONE; a = contactNext(a)) {
        if (a == p) { continue; }
        let d = image(pos[a].xy-x);
        let u = entry(d,axis,traits[a].x+tip);
        if (u < h.first || (u == h.first && (h.a != h.b || a < h.a))) {
          h.a = a; h.b = a; h.first = u; h.t = 0; h.center = d;
        }
        // The rounded tooth hits the expanded finite strip before the
        // link's centreline. The two end caps lie inside the cell tests.
        let span = vec2u(sites[a].xy);
        for (var k = span.x; k < span.y; k++) {
          let link = sites[k];
          let b = supportPoint(a,k);
          if (b == p || live[b].z <= 0) { continue; }
          let e = image(pos[b].xy-pos[a].xy);
          let d2 = dot(e,e);
          let cross = dot(perp(e),d);
          let rate = dot(perp(e),axis);
          let offset = (tip+link.z)*sqrt(d2);
          if (abs(cross) <= offset) {
            let f = -dot(e,d)/max(d2,1e-14);
            if (f > 0 && f < 1 && max(dot(d,axis),dot(d+e,axis)) > 0) {
              h.a = CONTACT_NONE; return h;
            }
            continue;
          }
          if (abs(rate) < 1e-10) { continue; }
          let first = (cross-sign(rate)*offset)/rate;
          if (first < 0 || first > h.first || (first == h.first && h.a != CONTACT_NONE)) { continue; }
          let t = dot(first*axis-d,e)/d2;
          if (t < 0 || t > 1) { continue; }
          h.a = a; h.b = b; h.center = d+t*e;
          h.first = first; h.t = t; h.material = link;
        }
      }
    }
  }
  return h;
}

fn reefBlocks(x: vec2f, axis: vec2f, first: f32, tip: f32) -> bool {
  let margin = vec2f(tip+ROCK_RADIUS);
  let end = x+first*axis;
  let lo = contactBin(min(x,end)-margin);
  let stop = min(contactBin(max(x,end)+margin)+vec2i(1),lo+CONTACT_DIMS);
  for (var row = lo.y; row < stop.y; row++) {
    for (var col = lo.x; col < stop.x; col++) {
      let bucket = contactBucket(contactKey(vec2i(col,row)));
      var i = u32(sites[ROCKS+bucket].x);
      while (i != 0u) {
        let r = sites[i];
        if (entry(image(r.xy-x),axis,r.z+tip) <= first) { return true; }
        i = u32(r.w);
      }
    }
  }
  return false;
}

${fangPoseWGSL}
@compute @workgroup_size(64)
fn strike(@builtin(global_invocation_id) tid: vec3u) {
  if (tid.x >= F) { return; }
  let j = TEETH+3u*tid.x;
  let fang = sites[j]; let rotation = sites[j+1u]; let activity = sites[j+2u];
  let p = u32(fang.x);
  if (live[p].z <= 0 || live[p].x <= 0 || fang.w <= 0) { return; }
  let shape = fangPose(p,fang,rotation);
  if (shape.w <= 0) { return; }
  let axis = shape.xy; let reach = shape.z; let tip = shape.w;
  let thorn = rotation.w > 0;
  let r = traits[p].x;
  let h = surface(p,axis,reach,tip);
  if (h.a == CONTACT_NONE || h.first < 0) { return; }
  let sameBody = traits[p].z == traits[h.a].z;
  if (rotation.z > 0 && family(u32(traits[p].z),u32(traits[h.a].z))) { return; }
  if (ROCK_RADIUS > 0 && reefBlocks(pos[p].xy,axis,h.first,tip)) { return; }

  let d = h.center-axis*h.first;
  let n = d/max(length(d),1e-8);
  let inv = im(p) + (1-h.t)*(1-h.t)*im(h.a) + h.t*h.t*im(h.b);
  if (inv <= 0) { return; }
  let v = pos[p].zw-mix(pos[h.a].zw,pos[h.b].zw,h.t);
  let closing = dot(v,n);
  let power = smoothstep(0.02,0.30,live[p].x/max(1e-9,live[p].y))*activity.x;
  let request = select(min(0.52,reach-max(h.first,r-tip))*power*max(0.0,dot(axis,n)),0.0,thorn);
  var speed = max(0.0,request);
  let cost = speed*max(0.0,closing+speed)/(inv*0.1);
  if (cost > 0) {
    let paid = f32(debit(p,cost))/SCALE;
    speed = min(speed,0.5*(sqrt(closing*closing+0.4*paid*inv)-closing));
  }
  let approach = max(0.0,closing+speed);
  let impulse = approach/inv;
  let slide = dot(v,perp(n));
  let friction = clamp(slide/inv,-0.45*impulse,0.45*impulse);
  let reaction = n*impulse + perp(n)*friction;
  recoil(p,-reaction);
  recoil(h.a,reaction*(1-h.t));
  if (h.a != h.b) { recoil(h.b,reaction*h.t); }
  let work = (0.5*impulse*approach+friction*(slide-0.5*friction*inv))*activity.y;
  let layer = 2*tip*0.015*(1+3*sites[h.a].w);
  let rate = power*(1-0.3*live[p].w)*select((1+1.7*fang.z)/2.7,1.0,thorn);
  let room = max(0.0,live[p].y-live[p].x);
  var meal = 0;
  if (h.a == h.b) {
    let armor = i32(live[h.a].w*SCALE);
    let removed = claim(5u*h.a+2u,armor,i32(SCALE*work/layer));
    let penetration = max(0.0,work-layer*f32(removed)/SCALE);
    if (atomicLoad(&ledger[5u*h.a+2u]) < armor || penetration <= 0) { return; }
    let intake = live[h.a].x*sites[h.a].z*rate*(1-exp(-penetration/(0.0005*tip)));
    meal = wound(h.a,select(min(room,intake),intake,sameBody || thorn));
  } else {
    if (h.material.w <= 0) { return; }
    let slot = 5u*N+u32(h.material.y);
    claim(slot,0,i32(SCALE*work/layer));
    if (sameBody || thorn || atomicLoad(&ledger[slot]) < 0) { return; }
    let stock = vec2f((1-h.t)*live[h.a].x*sites[h.a].z,h.t*live[h.b].x*sites[h.b].z);
    let amount = stock*min(room/max(1e-10,stock.x+stock.y),rate*h.material.w);
    meal = wound(h.a,amount.x)+wound(h.b,amount.y);
  }
  if (!thorn && !sameBody) { atomicAdd(&ledger[5u*p+1u],meal); }
}

@compute @workgroup_size(64)
fn settle(@builtin(global_invocation_id) tid: vec3u) {
  let i = tid.x;
  if (i >= N || live[i].z <= 0) { return; }
  let slot = 5u*i;
  let balance = atomicExchange(&ledger[slot+1u],0)-atomicExchange(&ledger[slot],0);
  let damage = atomicExchange(&ledger[slot+2u],0);
  let impulse = vec2f(f32(atomicExchange(&ledger[slot+3u],0)),f32(atomicExchange(&ledger[slot+4u],0)));
  if (balance != 0) { live[i].x = max(0.0, live[i].x+f32(balance)/SCALE); }
  if (damage != 0) { live[i].w = max(0.0, live[i].w-f32(damage)/SCALE); }
  if (any(impulse != vec2f())) { pos[i] += vec4f(0,0,impulse*(im(i)/SCALE)); }
}
`;

// Dormant tissue already carries its socket. Birth copies that gene, not
// the parent's wounds, into the new slot. Growth needs no topology upload.
export async function createGpuFangs(scene, grid, gridWGSL, buckets, allocate, wounds) {
  const { device, points, bodies, links, world, width, height } = scene;
  const n = scene.capacity ?? points.length, rules = world.rules ?? 223;
  const bodySlots = scene.bodyCapacity ?? bodies.length;
  const linkSlots = scene.edgeCapacity ?? links.length;
  const teeth = [];
  for (const [i,p] of points.entries()) {
    if (p.detached || (p.nodeType !== NodeType.PREDATOR && !isSurfaceThorn(p,rules))) continue;
    const angle = socketAngle(p,rules), power = { ...p, localPower:1 };
    const strength = Math.min(1,Math.max(.2,p.predatorRadiusGene ?? .2)/14);
    teeth.push(i,toothReach(p,rules),strength,p.thorn ? 1 : (p.fangExtension ?? 1),
      Math.cos(angle),Math.sin(angle),+!!p.spareKin,+!!p.thorn,
      (p.thorn ? tissueActivity(power) : feedingActivity(power))*Math.max(0,1-(p.venomLoad ?? 0)),
      (1-(p.edgeWear ?? 0))*(1-(p.fouling ?? 0)),0,0);
  }
  if (!teeth.length) return;
  const rocks = world.rocks ?? [];
  const ledger = allocate('wounds',4*(5*n+linkSlots), bytes => {
    const units = new Int32Array(bytes);
    for (const [i,{spring:s}] of links.entries()) units[5*n+i] = -Math.floor(SCALE*(s.coat ?? s.armor ?? 0));
  });
  const adjacency = points.map(()=>[]);
  for (const [id,{a,b,spring}] of links.entries()) {
    if (spring.detached) continue;
    const radius = linkRadius(spring,points[a].radius,points[b].radius);
    const flow = spring.isRigid ? 0 : Math.min(1,.25*linkTransport(spring)*(1-(spring.fray ?? 0)));
    adjacency[a].push(b-a,id,radius,flow);
    adjacency[b].push(a-b,id,radius,flow);
  }
  const fangs = n + 2*linkSlots;
  const count = scene.dynamic ? n : teeth.length/12;
  const kin = fangs + 3*count;
  const initial = kin + 3*bodySlots;
  const rockStart = initial + (scene.dynamic ? linkSlots : 0);
  let rockRadius = 0;
  const sites = allocate('weapons',16*(rockStart+buckets+1+rocks.length), bytes => {
    const sites = new Float32Array(bytes);
    let slot = n;
    for (const [i,row] of adjacency.entries()) {
      sites.set(row,4*slot);
      sites.set([slot,slot+row.length/4,surfaceOpenness(points[i])],4*i);
      slot += row.length/4;
    }
    if (scene.dynamic) {
      for (let j=0;j<teeth.length;j+=12) sites.set(teeth.slice(j,j+12),4*fangs+12*teeth[j]);
      for (const [i,{spring:s}] of links.entries()) {
        const flow=Math.min(1,.25*linkTransport(s)*(1-(s.fray ?? 0)));
        sites.set([s.coat ?? s.armor ?? 0,linkRadius(s,1,1),flow,+!!s.isRigid],4*(initial+i));
      }
    } else sites.set(teeth,4*fangs);
    slot = 0;
    for (const [i,b] of bodies.entries()) {
      const g = b.surfaceGenes;
      const genes = markers.map(name=>g?.[name]);
      sites.set([b.id ?? i,b.parentBodyId ?? -1,b.pollenParentId ?? -1,+genes.every(Number.isFinite),
        ...genes.map(value=>value ?? 0)],4*(kin+3*i));
      for (const _ of b.massPoints) sites[4*(slot++)+3] = g?.hardness ?? 0;
    }
    const cols = Math.max(1,Math.floor(width/24)), rows = Math.max(1,Math.floor(height/24));
    for (const [i,r] of rocks.entries()) {
      const x = Math.floor(r.x*cols/width), y = Math.floor(r.y*rows/height);
      const key = ((x%cols)+cols)%cols + cols*(((y%rows)+rows)%rows);
      const head = 4*(rockStart+1+key);
      const index = rockStart+1+buckets+i;
      sites.set([r.x,r.y,r.radius,sites[head]],4*index);
      sites[head] = index;
      rockRadius = Math.max(rockRadius,r.radius);
    }
  });
  if (scene.dynamic) {
    await scene.onSpawn('Inherit fang sockets and kin markers', [sites,ledger,scene.edges,scene.traits], /* wgsl */`
@group(0) @binding(1) var<storage,read_write> graph:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> ledger:array<i32>;
@group(0) @binding(3) var<storage> edges:array<vec4f>;
@group(0) @binding(4) var<storage> traits:array<vec4f>;
fn indexRow(i:u32)->u32{return i;}
${indexSpringsWGSL}
fn spawn(job:Birth) {
  let parent = ${kin}u+3u*job.parent;
  let child = ${kin}u+3u*job.child;
  graph[child] = vec4f(f32(job.id),f32(job.parentId),-1.,graph[parent].w);
  for (var i=0u;i<8u;i++){
    let row=1u+i/4u;let j=i%4u;
    graph[child+row][j]=clamp(vary(graph[parent+row][j],4400u+i,job.seed),0.,1.);
  }
  indexSprings(job,${n}u);
  for (var i=0u;i<job.links;i++) {
    let k=job.edgeDst+i;
    var material=graph[${initial}u+sourceEdge(job,i)];
    if(isNewEdge(job,i)){material.w=0.;}
    graph[${initial}u+k]=material;
    ledger[${5*n}u+k] = -i32(material.x*${SCALE}.);
    let e=edges[k]; let a=u32(e.x); let b=u32(e.y);
    if(a==b){continue;}
    let radius=material.y*min(traits[a].x,traits[b].x);
    let flow=select(material.z,0.,material.w>0.);
    appendSpring(a,vec4f(e.y-e.x,f32(k),radius,flow));
    appendSpring(b,vec4f(e.x-e.y,f32(k),radius,flow));
  }
  for (var i=0u;i<job.n;i++) {
    let donor=sourcePoint(job,i);
    graph[job.dst+i].z=graph[donor].z;
    graph[job.dst+i].w=graph[child+1u].x;
    let a = ${fangs}u+3u*donor;
    let b = ${fangs}u+3u*(job.dst+i);
    let socket = graph[a];
    if (socket.y <= 0.) {
      graph[b] = vec4f(); graph[b+1u] = vec4f(); graph[b+2u] = vec4f();
      continue;
    }
    var rotation = graph[a+1u];
    let locus=donor-job.src;
    if(mutated(4300u+locus,job.seed)){rotation.z=1.-rotation.z;}
    let strength = clamp(vary(socket.z,4100u+2u*locus,job.seed),0.2/14.,1.);
    let turn = vary(0.5,4101u+2u*locus,job.seed)-0.5;
    let axis = rotation.xy*cos(turn)+vec2f(-rotation.y,rotation.x)*sin(turn);
    graph[b] = vec4f(f32(job.dst+i),socket.y,strength,socket.w);
    graph[b+1u] = vec4f(axis,rotation.zw);
    graph[b+2u] = graph[a+2u];
  }
}`);
    await scene.onRetire('Retire fang sockets', [sites], /* wgsl */`
@group(0) @binding(1) var<storage,read_write> sites:array<vec4f>;
fn retire(job:Birth) {
  sites[${kin}u+3u*job.parent] = vec4f(-1.,-1.,-1.,0.);
  for (var i=0u;i<job.n;i++) { sites[${fangs}u+3u*(job.src+i)] = vec4f(); }
}`);
  }
  const familyWGSL = `const TEETH = ${fangs}u;
const KIN = ${kin}u;
${family}`;
  const module = device.createShaderModule({label:'Fang contacts', code:`
const N = ${n}u;
const F = ${count}u;
${familyWGSL}
const ROCKS = ${rockStart}u;
const ROCK_RADIUS: f32 = ${rockRadius};
const SCALE: f32 = ${SCALE};
${gridWGSL}
${shader}`});
  const errors = (await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
  if (errors.length) throw new Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));
  const clock = scene.clock ?? allocate('opening clock',16,null,GPUBufferUsage.STORAGE);
  const buffers = [grid, scene.positions, scene.traits, scene.live, sites, ledger, wounds, clock];
  async function stage(entryPoint, bindings, count) {
    const pipeline = await device.createComputePipelineAsync({label:entryPoint,layout:'auto',
      compute:{module,entryPoint}});
    const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:bindings.map(binding=>({binding,resource:{buffer:buffers[binding]}}))});
    return pass => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(Math.ceil(count/64));
    };
  }
  const [strike, settle] = await Promise.all([
    stage('strike',[0,1,2,3,4,5,6,7],count),
    stage('settle',[1,2,3,5],n),
  ]);
  scene.fangView = { sites, first:fangs, count };
  return { sites, familyWGSL:familyWGSL+supportWGSL, encode(pass) { strike(pass); settle(pass); } };
}
