import { motionPhenotype } from '../full-sim/js/classes/geneticMotion.mjs';
import { markers } from '../full-sim/js/engine/kinRecognition.mjs';
import { HABITAT_RANGE } from '../full-sim/js/classes/habitatCourse.mjs';
import { SPACING_RANGE } from '../full-sim/js/classes/spacingCourse.mjs';

// Spacing and terrain consume part of the same stroke as meals and
// rhythm. Use the opening pose, including limbs on the far side of a seam.
export async function createPreferences(scene, contacts) {
  const prefs = [];
  let first = 0, any = false;
  for (const b of scene.bodies) {
    const g = b.motionGene ? motionPhenotype(b.motionGene) : {};
    const genes = markers.map(name => b.surfaceGenes?.[name]);
    const end = first + b.massPoints.length;
    const spacing = g.spacingSense ? g.spacingWeight : 0;
    const sun = g.sunSense ? g.sunWeight : 0;
    const land = scene.world.fluid.land && g.landSense ? g.landWeight : 0;
    const water = g.waterSense ? g.waterWeight : 0;
    if (spacing || sun || land || water) any = true;
    prefs.push(first,end,spacing, +!!g.spacingSimilar,
      g.sunTarget ?? 0,g.landTarget ?? 0,g.waterTarget ?? 0,g.spacingGap ?? 0,
      sun,land,water,+genes.every(Number.isFinite),...genes.map(v=>v ?? 0));
    first = end;
  }
  if (!any) return;
  const code = `
const B = ${scene.bodies.length}u;
const SIDE = ${scene.fieldSize}i;
const RANGE = f32(${SPACING_RANGE});
const FAR_RING = f32(${HABITAT_RANGE});
const LIGHT = f32(${scene.world.fluid.config.globalLightMultiplier ?? 1});
${contacts.gridWGSL}
${shader}`;
  const run = await scene.kernel('Spacing and habitat',code,[contacts.grid,scene.positions,
    scene.traits,scene.live,scene.cues,scene.flow,scene.clock,
    scene.storage('Preferred neighbors and habitat',new Float32Array(prefs))]);
  return pass => run(pass,Math.ceil(scene.bodies.length/64));
}

const shader = /* wgsl */`
struct Preference {
  span:vec4f, goal:vec4f, weight:vec4f, a:vec4f, b:vec4f,
}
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
fn spacing(i:u32, h:Preference, lower:vec2f, upper:vec2f) -> vec3f {
  var best = RANGE;
  var delta = vec2f(0.);
  let lo = contactBin(lower-contactReach());
  let end = min(lo+CONTACT_DIMS,contactBin(upper+contactReach())+vec2i(1));
  for (var y=lo.y; y<end.y && best>0.; y++) {
    for (var x=lo.x; x<end.x && best>0.; x++) {
      let bin = vec2i(x,y);
      for (var q=contactFirst(bin); q!=CONTACT_NONE && best>0.; q=contactNext(q)) {
        if (contactTooFar(q,bin) || live[q].z<=0.) { continue; }
        let other = u32(traits[q].z);
        if (other==i || similar(h,prefs[other])!=(h.span.w>0.)) { continue; }
        for (var j=u32(h.span.x); j<u32(h.span.y); j++) {
          if (live[j].z<=0. || live[j].x<=.02*live[j].y) { continue; }
          let d = image(pose[q].xy-pose[j].xy);
          let r = traits[q].x+traits[j].x;
          let gap = max(0.,length(d)-r);
          if (gap<best) { best=gap; delta=d; }
        }
      }
    }
  }
  if (best>=RANGE) { return vec3f(0.); }
  let error = best-h.goal.w;
  let scale = h.span.z*error/(max(length(delta),1e-8)*sqrt(error*error+144.));
  return vec3f(delta*scale,h.span.z);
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
fn habitat(p:vec2f,h:Preference) -> vec3f {
  let origin = sampleAt(p);
  let error = h.goal.xyz-origin;
  var dx = vec3f(0.);
  var dy = vec3f(0.);
  let rings = array<vec2f,8>(vec2f(1,0),vec2f(.70710678,.70710678),vec2f(0,1),
    vec2f(-.70710678,.70710678),vec2f(-1,0),vec2f(-.70710678,-.70710678),
    vec2f(0,-1),vec2f(.70710678,-.70710678));
  for (var j=0; j<8; j++) {
    let u = rings[j];
    let near = sampleAt(p+12.*u);
    let far = sampleAt(p+FAR_RING*u);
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
fn main(@builtin(global_invocation_id) id:vec3u) {
  let i = id.x;
  if (i>=B) { return; }
  let h = prefs[i];
  let space = h.span.z > 0.;
  let terrain = any(h.weight.xyz>vec3f(0.));
  if (!space && !terrain) { return; }
  let first = u32(h.span.x);
  let end = u32(h.span.y);
  let origin = pose[first].xy;
  var center = vec2f(0.); var count = 0.;
  var lower = vec2f(1e20); var upper = vec2f(-1e20);
  for (var j=first; j<end; j++) {
    if (live[j].z<=0.) { continue; }
    let p = image(pose[j].xy-origin);
    center += p; count += 1.;
    if (space && live[j].x>.02*live[j].y) {
      lower = min(lower,p-traits[j].x);
      upper = max(upper,p+traits[j].x);
    }
  }
  if (count<=0.) { return; }
  var a = vec3f(0.); var b = vec3f(0.);
  if (space && lower.x<=upper.x) { a=spacing(i,h,origin+lower-RANGE,origin+upper+RANGE); }
  if (terrain) { b=habitat(origin+center/count,h); }
  let keep = (1.-a.z)*(1.-b.z);
  let shift = b.xy + (1.-b.z)*a.xy;
  for (var j=first; j<end; j++) {
    if (live[j].z<=0.) { continue; }
    let cue = cues[j];
    cues[j] = vec4f(shift+keep*cue.xy,keep*cue.z,cue.w);
  }
}
`;
