import { motionPhenotype } from '../full-sim/js/classes/geneticMotion.mjs';
import { markers } from '../full-sim/js/engine/kinRecognition.mjs';
import { HABITAT_RANGE } from '../full-sim/js/classes/habitatCourse.mjs';
import { SPACING_RANGE, MAX_SPACING_GAP } from '../full-sim/js/classes/spacingCourse.mjs';

// Spacing and terrain consume part of the same stroke as meals and
// rhythm. Use the opening pose, including limbs on the far side of a seam.
export async function createPreferences(scene, contacts) {
  const count = scene.bodyCapacity ?? scene.bodies.length;
  const prefs = new Float32Array(count*24);
  let first = 0, any = false;
  for (const [i,b] of scene.bodies.entries()) {
    const g = b.motionGene ? motionPhenotype(b.motionGene) : {};
    const genes = markers.map(name => b.surfaceGenes?.[name]);
    const end = first + b.massPoints.length;
    const enabled = [g.sunSense,g.landSense,g.waterSense,g.spacingSense].map(v=>+!!v);
    if (enabled.some(Boolean)) any = true;
    // Retain targets and weights independently of switches. A silent
    // response can drift before a descendant switches it on again.
    prefs.set([first,end,g.spacingWeight ?? 0,+!!g.spacingSimilar,
      g.sunTarget ?? 0,g.landTarget ?? 0,g.waterTarget ?? 0,g.spacingGap ?? 0,
      g.sunWeight ?? 0,g.landWeight ?? 0,g.waterWeight ?? 0,+genes.every(Number.isFinite),
      ...genes.map(v=>v ?? 0),...enabled],24*i);
    first = end;
  }
  if (!any && !scene.dynamic) return;
  const data = scene.storage('Preferred neighbors and habitat',prefs);
  if (scene.dynamic) await inheritPreferences(scene,data);
  const code = `
const HAS_LAND = ${!!scene.world.fluid.land};
${preferenceLayout}
const SIDE = ${scene.fieldSize}i;
const RANGE = f32(${SPACING_RANGE});
const FAR_RING = f32(${HABITAT_RANGE});
const LIGHT = f32(${scene.world.fluid.config.globalLightMultiplier ?? 1});
${contacts.gridWGSL}
${shader}`;
  const run = await scene.kernel('Spacing and habitat',code,[contacts.grid,scene.positions,
    scene.traits,scene.live,scene.cues,scene.flow,scene.clock,
    data]);
  return pass => run(pass,count);
}

const preferenceLayout = /* wgsl */`
struct Preference {
  span:vec4f, goal:vec4f, weight:vec4f, a:vec4f, b:vec4f, enabled:vec4f,
}`;

async function inheritPreferences(scene,data) {
  await scene.onSpawn('Neighbor and habitat inheritance',[data], /* wgsl */`
${preferenceLayout}
@group(0) @binding(1) var<storage,read_write> prefs:array<Preference>;
fn spawn(job:Birth) {
  var p=prefs[job.parent];
  p.span.x=f32(job.dst); p.span.y=f32(job.dst+job.n);
  p.span.z=clamp(vary(p.span.z,1500u,job.seed),0.,1.);
  if (mutated(1501u,job.seed)) { p.span.w=1.-p.span.w; }
  let gap=f32(${MAX_SPACING_GAP});
  if (mutated(1502u,job.seed)) { p.goal.w=gap*clamp(vary(p.goal.w/gap,1502u,job.seed),0.,1.); }
  for (var j=0u;j<3u;j++) {
    p.goal[j]=clamp(vary(p.goal[j],1503u+j,job.seed),0.,1.);
    p.weight[j]=clamp(vary(p.weight[j],1506u+j,job.seed),0.,1.);
  }
  for (var j=0u;j<4u;j++) {
    if (mutated(1509u+j,job.seed)) { p.enabled[j]=1.-p.enabled[j]; }
    // Share the eight surface loci with the fang's kin test.
    p.a[j]=clamp(vary(p.a[j],4400u+j,job.seed),0.,1.);
    p.b[j]=clamp(vary(p.b[j],4404u+j,job.seed),0.,1.);
  }
  prefs[job.child]=p;
}`);
  await scene.onRetire('Retire spacing and habitat',[data], /* wgsl */`
${preferenceLayout}
@group(0) @binding(1) var<storage,read_write> prefs:array<Preference>;
fn retire(job:Birth) { prefs[job.parent]=Preference(); }`);
}

const shader = /* wgsl */`
@group(0) @binding(0) var<storage,read_write> grid:array<atomic<u32>>;
@group(0) @binding(1) var<storage,read> pose:array<vec4f>;
@group(0) @binding(2) var<storage,read> traits:array<vec4f>;
@group(0) @binding(3) var<storage,read> live:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> cues:array<vec4f>;
@group(0) @binding(5) var<storage,read> flow:array<vec4f>;
@group(0) @binding(6) var<storage,read> bed:array<vec2f>;
@group(0) @binding(7) var<storage,read> prefs:array<Preference>;

fn image(d:vec2f) -> vec2f { return d-floor(d/CONTACT_SPAN+.5)*CONTACT_SPAN; }
fn similar(a:Preference,b:Preference) -> bool {
  let u = a.a-b.a; let v = a.b-b.b;
  return a.weight.w*b.weight.w>0. && dot(u,u)+dot(v,v)<=8.*.08*.08;
}
// One workgroup owns a body. Cache its live outline once, then share the
// spatial query across lanes without imposing a limit on bin occupancy.
var<workgroup> request:Preference;
var<workgroup> enabled:u32;
var<workgroup> reference:vec2f;
var<workgroup> tissue:array<vec4f,64>;
var<workgroup> sensors:u32;
var<workgroup> centroid:vec2f;
var<workgroup> box:vec4f;
var<workgroup> bins:vec4i;
var<workgroup> nearest:array<vec4f,64>;
var<workgroup> readings:array<vec3f,17>;
var<workgroup> adjustment:vec3f;

fn outline(origin:vec2f, size:u32) {
  var center = vec2f(0.);
  var count = 0.;
  var lo = vec2f(1e20); var hi = vec2f(-1e20);
  for(var j=0u; j<size; j++) {
    let p = tissue[j];
    if (p.w<=0.) { continue; }
    center += p.xy; count += 1.;
    if (p.z<=0.) { continue; }
    lo = min(lo,p.xy-p.z);
    hi = max(hi,p.xy+p.z);
    tissue[sensors] = p;
    sensors++;
  }
  centroid = origin + center/max(1.,count);
  if (sensors==0u) { return; }
  box = vec4f(origin+(lo+hi)*.5,(hi-lo)*.5);
  let reach = RANGE+contactReach();
  let start = contactBin(origin+lo-reach);
  let end = min(start+CONTACT_DIMS,contactBin(origin+hi+reach)+vec2i(1));
  bins = vec4i(start,end-start);
}

// Compare surface gaps. For ties use the earlier bin in row-major order,
// then the first chain entry and body cell, as in the serial traversal.
fn closer(a:vec4f,b:vec4f) -> vec4f {
  return select(a,b,b.x<a.x || (b.x==a.x && b.y<a.y));
}
fn search(i:u32, lane:u32, origin:vec2f) -> vec4f {
  var result = vec4f(RANGE,0.,0.,0.);
  let total = u32(bins.z*bins.w);
  for (var k=lane; k<total && result.x>0.; k+=64u) {
    let bin = bins.xy + vec2i(i32(k)%bins.z,i32(k)/bins.z);
    for (var q=contactFirst(bin); q!=CONTACT_NONE && result.x>0.; q=contactNext(q)) {
      if (contactTooFar(q,bin) || live[q].z<=0.) { continue; }
      let shape = traits[q];
      let other = u32(shape.z);
      if (other==i) { continue; }
      // Tighten the padded outline to this lane's best known gap. The
      // exact periodic disk test still decides which surface is closest.
      let p = pose[q].xy;
      let excess = max(vec2f(0.),abs(image(p-box.xy))-box.zw);
      let bound = result.x+shape.x+.005;
      if (dot(excess,excess)>bound*bound) { continue; }
      if (similar(request,prefs[other])!=(request.span.w>0.)) { continue; }
      let local = p-origin;
      for (var j=0u; j<sensors; j++) {
        let cell = tissue[j];
        let d = image(local-cell.xy);
        let r = shape.x+cell.z;
        let d2 = dot(d,d);
        if (d2>=(result.x+r)*(result.x+r)) { continue; }
        let gap = max(0.,sqrt(d2)-r);
        if (gap<result.x) { result=vec4f(gap,f32(k),d); }
      }
    }
  }
  return result;
}
fn spacing() -> vec3f {
  var winner = nearest[0];
  for (var j=1; j<8; j++) { winner = closer(winner,nearest[j]); }
  if (winner.x>=RANGE) { return vec3f(0.); }
  let error = winner.x-request.goal.w;
  let weight = request.span.z;
  let scale = weight*error/(max(length(winner.zw),1e-8)*sqrt(error*error+144.));
  return vec3f(winner.zw*scale,weight);
}

fn sampleCell(p:vec2i) -> vec3f {
  let q = (p + vec2i(SIDE)) % vec2i(SIDE);
  let i = u32(q.x+SIDE*q.y);
  return vec3f(flow[i].z*LIGHT,bed[i+1u].yx);
}
fn sampleAt(p:vec2f) -> vec3f {
  let x = fract(p/CONTACT_SPAN)*f32(SIDE)-.5;
  let t = fract(x);
  let q = vec2i(floor(x));
  let a = mix(sampleCell(q),sampleCell(q+vec2i(1,0)),t.x);
  let b = mix(sampleCell(q+vec2i(0,1)),sampleCell(q+vec2i(1)),t.x);
  return clamp(mix(a,b,t.y),vec3f(0.),vec3f(1.));
}
const rings = array<vec2f,8>(vec2f(1,0),vec2f(.70710678,.70710678),vec2f(0,1),
    vec2f(-.70710678,.70710678),vec2f(-1,0),vec2f(-.70710678,-.70710678),
    vec2f(0,-1),vec2f(.70710678,-.70710678));
fn habitat(h:Preference) -> vec3f {
  let origin = readings[0];
  let error = h.goal.xyz-origin;
  var dx = vec3f(0.);
  var dy = vec3f(0.);
  for (var j=0; j<8; j++) {
    let u = rings[j];
    let near = readings[j+1];
    let far = readings[j+9];
    var a = max(vec3f(0.),sign(error)*(near-origin));
    var b = max(vec3f(0.),sign(error)*(far-origin));
    if (origin.y>=.5 || near.y>=.5) { a.z=0.; b.z=0.; }
    if (far.y>=.5) { b.z=0.; }
    let contrast = 1.5*a+.5*b;
    dx += u.x*contrast;
    dy += u.y*contrast;
  }
  let scale = h.weight.xyz*abs(error)*inverseSqrt((error*error+.0016)*(dx*dx+dy*dy+.004225));
  let v = vec2f(dot(dx,scale),dot(dy,scale));
  let mag = length(v);
  return vec3f(v/max(1.,mag),min(1.,mag));
}

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) id:vec3u, @builtin(local_invocation_index) lane:u32) {
  if (lane==0u) {
    var h = prefs[id.x];
    h.span.z *= h.enabled.w;
    if (!HAS_LAND) { h.enabled.y=0.; }
    h.weight = vec4f(h.weight.xyz*h.enabled.xyz,h.weight.w);
    if (h.span.y>h.span.x && (h.span.z>0. || any(h.weight.xyz>vec3f(0.)))) {
      var first=u32(h.span.x);
      while(first<u32(h.span.y) && live[first].z==0.){first++;}
      if(first<u32(h.span.y)){
        reference=pose[first].xy;
        request=h;
        enabled=1u;
      }
    }
  }
  if (workgroupUniformLoad(&enabled)==0u) { return; }
  let first = u32(request.span.x);
  let size = u32(request.span.y)-first;
  let j = first+lane;
  let valid = lane<size && live[j].z>0.;
  let origin = reference;
  if (valid) {
    let sensing = request.span.z>0. && live[j].x>.02*live[j].y;
    tissue[lane] = vec4f(image(pose[j].xy-origin),select(0.,traits[j].x,sensing),1.);
  }
  workgroupBarrier();
  if (lane==0u) { outline(origin,size); }
  workgroupBarrier();
  let terrain = any(request.weight.xyz>vec3f(0.));
  if (terrain && lane<17u) {
    var pos = centroid;
    if (lane>0u) { pos += rings[(lane-1u)%8u]*select(12.,FAR_RING,lane>8u); }
    readings[lane] = sampleAt(pos);
  }
  if (sensors>0u) { nearest[lane] = search(id.x,lane,origin); }
  workgroupBarrier();
  if (sensors>0u && lane<8u) {
    var winner = nearest[lane];
    for (var k=lane+8u; k<64u; k+=8u) { winner=closer(winner,nearest[k]); }
    nearest[lane]=winner;
  }
  workgroupBarrier();
  if (lane==0u) {
    var a = vec3f(0.); var b = vec3f(0.);
    if (sensors>0u) { a=spacing(); }
    if (terrain) { b=habitat(request); }
    adjustment = vec3f(b.xy+(1.-b.z)*a.xy, (1.-a.z)*(1.-b.z));
  }
  workgroupBarrier();
  if (valid) {
    let cue = cues[j];
    cues[j] = vec4f(adjustment.xy+adjustment.z*cue.xy,adjustment.z*cue.z,cue.w);
  }
}
`;
