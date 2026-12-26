// One decision per hunting body, reusing the collision hash and the
// attacking sockets' adjacency and kin markers. Only the remembered owner
// changes here. Pose, reserves and the actual strike belong to other passes.
import { createPreferences } from './gpuPreferences.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { motionPhenotype } from '../full-sim/js/classes/geneticMotion.mjs';
import { toothReach } from '../full-sim/js/classes/livingSurface.mjs';
import { tissueActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { PREY_RANGE } from '../full-sim/js/classes/preyCourse.mjs';
import { FOOD_YIELD } from '../full-sim/js/classes/provisions.mjs';
import { sparesKin } from '../full-sim/js/engine/kinRecognition.mjs';

function pursuitTable({world,bodies,points,dynamic,bodyCapacity}) {
  const hunters = new Float32Array(20*(bodyCapacity ?? bodies.length)), sockets = [];
  let end = 0, any = false;
  for (const [index,b] of bodies.entries()) {
    const first = end;
    end += b.massPoints.length;
    const g = b.motionGene && motionPhenotype(b.motionGene);
    if (g?.preySense === undefined || (!dynamic && !g.preySense)) continue;
    const start = sockets.length/8;
    let found = false;
    for (let j=first; j<end; j++) {
      const p = points[j];
      if (p.nodeType !== NodeType.PREDATOR || p.thorn || p.detached) continue;
      if (dynamic) { found = true; break; }
      if (p.venomLoad >= 1 || !(tissueActivity({...p,localPower:1}) > 0)) continue;
      found = true;
      const angle = p.fangAngle ?? 0;
      const strength = Math.min(1, Math.max(.2,p.predatorRadiusGene ?? .2)/14);
      const tip = .2 + .58 * strength, reach = toothReach(p,world.rules);
      sockets.push(j,p.radius*reach,+sparesKin(p,b.spatialGrid,world.rules),(1-tip)/(reach-tip),
        Math.cos(angle),Math.sin(angle),0,0);
    }
    if (!found) continue;
    any = true;
    // Keep the signed response even when the sensing locus is silent.
    hunters.set([first,end,dynamic ? first : start,dynamic ? end : sockets.length/8,
      g.preyApproach,g.preyCross,g.preyLead,+g.preySense,
      g.targetFidelity ?? 0,g.interceptGain ?? 0,g.pursuitTurn ?? 0,Number(g.mealBias!==undefined),
      g.mealBias ?? 0,g.hungerBias ?? 0,g.mealValue ?? 0,g.preyExposure ?? 0,
      b.preyTargetId ?? -1,0,0,0],index*20);
  }
  return {hunters,sockets:new Float32Array(sockets),any};
}

const hunterLayout = /* wgsl */`
struct Hunter {
  span:vec4f, response:vec4f, tracking:vec4f, appetite:vec4f, previous:vec4f,
}`;

async function inheritPursuit(scene, hunters) {
  await scene.onSpawn('Pursuit inheritance',[hunters], /* wgsl */`
${hunterLayout}
@group(0) @binding(1) var<storage,read_write> hunters:array<Hunter>;
fn spawn(job:Birth) {
  var h=hunters[job.parent];
  if(h.span.y<=h.span.x) { hunters[job.child]=Hunter(); return; }
  h.span=vec4f(vec2f(f32(job.dst),f32(job.dst+job.n)).xyxy);
  h.previous=vec4f(-1.,0.,0.,0.);
  if(mutated(1400u,job.seed)) { h.response.w=1.-h.response.w; }
  h.response.x=clamp(vary(h.response.x,1401u,job.seed),-1.,1.);
  h.response.y=clamp(vary(h.response.y,1402u,job.seed),-1.,1.);
  if (mutated(1403u,job.seed)) { h.response.z=30.*clamp(vary(h.response.z/30.,1403u,job.seed),-1.,1.); }
  for (var k=0u;k<3u;k++) { h.tracking[k]=clamp(vary(h.tracking[k],1404u+k,job.seed),0.,1.); }
  for (var k=0u;k<4u;k++) { h.appetite[k]=clamp(vary(h.appetite[k],1407u+k,job.seed),-1.,1.); }
  hunters[job.child]=h;
}`);
  await scene.onRetire('Retire pursuit',[hunters], /* wgsl */`
${hunterLayout}
@group(0) @binding(1) var<storage,read_write> hunters:array<Hunter>;
fn retire(job:Birth) { hunters[job.parent]=Hunter(); }`);
}

export async function createGpuPursuit(scene, contacts) {
  const [hunt, prefer] = await Promise.all([createHunt(scene, contacts), createPreferences(scene,contacts)]);
  let opening = true;
  return {
    // The tick-zero archive predates the very first collision grid.
    // Other archives already have the opening grid for their next tick.
    restored(tick) { opening=tick===scene.world.tick; },
    encode(pass) {
      if (!hunt && !prefer) return;
      // Later ticks reuse the last collision grid. Its reach includes
      // position corrections made since the bins were built.
      if (opening) { contacts.buildGrid(pass); opening = false; }
      hunt?.(pass);
      prefer?.(pass);
    },
  };
}

async function createHunt(scene,contacts) {
  const {hunters,sockets,any} = pursuitTable(scene);
  if (!any) return;
  const count = hunters.length/20;
  const data = scene.storage('Pursuit inclinations and memory',hunters);
  const slots = [contacts.grid,scene.positions,scene.traits,scene.live,contacts.sites,scene.cues,data];
  if (scene.dynamic) await inheritPursuit(scene,data);
  else slots.push(scene.storage('Sensing fangs',sockets));
  const code = `
const RANGE2 = f32(${PREY_RANGE ** 2});
const YIELD = f32(${FOOD_YIELD});
${contacts.gridWGSL}
${contacts.familyWGSL}
${hunterLayout}
${scene.dynamic ? liveSockets : fixedSockets}
${pursuitShader}`;
  const run = await scene.kernel('Fang pursuit',code,slots);
  return pass => run(pass,count);
}

// Dynamic slots read the very same socket orientation, reach and strength
// used to strike. Their bounds and anatomy change on every allocation.
const liveSockets = /* wgsl */`
fn socket(k:u32) -> vec4f {
  let at = TEETH+3u*k;
  let tooth = sites[at];
  let angle = sites[at+1u];
  if (tooth.y<=0. || angle.w>0. || sites[at+2u].x<=0.) { return vec4f(0.); }
  let tip = .2 + .58*tooth.z;
  return vec4f(f32(k),traits[k].x*tooth.y,angle.z,(1.-tip)/(tooth.y-tip));
}
fn orientation(k:u32) -> vec2f { return sites[TEETH+3u*k+1u].xy; }`;

const fixedSockets = /* wgsl */`
@group(0) @binding(7) var<storage,read> sockets:array<vec4f>;
fn socket(k:u32) -> vec4f { return sockets[2u*k]; }
fn orientation(k:u32) -> vec2f { return sockets[2u*k+1u].xy; }`;

const pursuitShader = /* wgsl */`
@group(0) @binding(0) var<storage,read_write> grid:array<atomic<u32>>;
@group(0) @binding(1) var<storage,read> pose:array<vec4f>;
@group(0) @binding(2) var<storage,read> traits:array<vec4f>;
@group(0) @binding(3) var<storage,read> live:array<vec4f>;
@group(0) @binding(4) var<storage,read> sites:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> cues:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> hunters:array<Hunter>;

fn image(d:vec2f) -> vec2f { return d - floor(d/CONTACT_SPAN+.5)*CONTACT_SPAN; }
fn perp(v:vec2f) -> vec2f { return vec2f(-v.y,v.x); }
fn meal(amount:f32) -> f32 {
  let n = max(amount,0.);
  return floor(8.*n/(n+YIELD) + .5)/8.;
}

struct Observation {
  socket:u32, victim:u32, delta:vec2f,
}
// Lanes split each fang's neighbourhood. Resolve exact ties by socket
// and point index, preserving the original traversal's preference.
struct Choice { score:f32, obs:Observation }
var<workgroup> choices:array<Choice,32>;
var<workgroup> candidate:Hunter;
fn wins(score:f32,k:u32,q:u32,best:f32,chosen:Observation)->bool {
  return score<best || (score==best && (k<chosen.socket || (k==chosen.socket && q<chosen.victim)));
}
fn observe(h:Hunter, owner:u32, lane:u32) -> Choice {
  var chosen = Observation(0u, CONTACT_NONE, vec2f(0.));
  var best = RANGE2;
  for (var k=u32(h.span.z); k<u32(h.span.w); k++) {
    let tooth = socket(k);
    if (tooth.y<=0.) { continue; }
    let p = u32(tooth.x);
    if (live[p].z <= 0. || live[p].x <= .02*live[p].y) { continue; }
    let at = pose[p].xy;
    let range = sqrt(min(RANGE2,best*h.tracking.x))+contactReach();
    let lo = contactBin(at-range);
    let end = min(lo+CONTACT_DIMS,contactBin(at+range)+vec2i(1));
    let size=vec2u(end-lo);
    for(var j=lane;j<size.x*size.y;j+=32u) {
        let bin=lo+vec2i(vec2u(j%size.x,j/size.x));
        for (var q=contactFirst(bin); q!=CONTACT_NONE; q=contactNext(q)) {
          if (contactTooFar(q,bin) || live[q].z <= 0.) { continue; }
          let other = traits[q].z;
          if (u32(other) == owner) { continue; }
          let d = image(pose[q].xy-at);
          let d2 = dot(d,d);
          if (d2 >= RANGE2) { continue; }
          // Slot reuse must never identify a new animal as remembered prey.
          let same = sites[KIN+3u*u32(other)].x == h.previous.x;
          let score = select(d2,d2/h.tracking.x,same);
          if (!wins(score,k,q,best,chosen)) { continue; }
          if (tooth.z > 0. && family(owner,u32(other))) { continue; }
          best = score;
          chosen = Observation(k,q,d);
        }
    }
  }
  return Choice(best,chosen);
}

// Centroid-relative moments avoid subtracting giant absolute positions
// when a bent body near a world seam measures its own turn.
struct Motion {
  center:vec2f, velocity:vec2f, spin:f32, hunger:f32,
}
fn motion(first:u32, end:u32) -> Motion {
  let origin = pose[first].xy;
  var center = vec2f(0.); var velocity = vec2f(0.);
  var mass = 0.; var reserves = vec2f(0.);
  var angular = 0.; var moment = 0.;
  for (var j=first; j<end; j++) {
    if (live[j].z <= 0.) { continue; }
    let r = image(pose[j].xy-origin);
    let v = select(pose[j].zw,vec2f(0.),traits[j].w>0.);
    let m = traits[j].y;
    mass += m; center += m*r; velocity += m*v;
    angular += m*dot(perp(r),v);
    moment += m*dot(r,r-v);
    reserves += live[j].xy;
  }
  let inv = 1./max(mass,1e-9);
  velocity *= inv;
  angular -= dot(perp(center),velocity);
  moment -= dot(center,center*inv-velocity);
  var spin = 0.;
  if (abs(angular)+abs(moment) > 1e-9) { spin=atan2(angular,moment); }
  let hunger = 1.-clamp(reserves.x/max(reserves.y,1e-9),0.,1.);
  return Motion(origin+center*inv,velocity,spin,hunger);
}

fn aim(h:Hunter, obs:Observation, own:Motion) -> vec2f {
  let d = obs.delta;
  let v = image(pose[obs.victim].zw);
  let tooth = socket(obs.socket);
  let k = h.tracking.y;
  var bearing = d + h.response.z*v;
  let gap = length(d);
  if (k>0. && gap>0.) {
    let relative = v-own.velocity;
    let closing = -dot(relative,d)/gap;
    let ticks = min(90.,max(0.,gap-tooth.y)/max(.25,closing));
    let drift = clamp(ticks*dot(perp(d),relative)/(gap*gap),-1.,1.);
    bearing = d + (1.-k)*h.response.z*v + k*perp(d)*drift;
  }
  let r = traits[u32(tooth.x)].x;
  return (bearing*h.response.x + perp(bearing)*h.response.y) * inverseSqrt(r*r+dot(bearing,bearing));
}

// Reconstruct the socket axis from its actual supporting springs. A pair
// of opposing supports can hide the tooth completely inside the core.
fn turn(h:Hunter, obs:Observation, own:Motion) -> f32 {
  if (h.tracking.z<=0. || all(obs.delta==vec2f(0.))) { return 0.; }
  let tooth = socket(obs.socket);
  let point = u32(tooth.x);
  let span = vec2u(sites[point].xy);
  var axis = vec2f(0.);
  for (var j=span.x; j<span.y; j++) {
    let other = supportPoint(point,j);
    let d = image(pose[point].xy-pose[other].xy);
    if (live[other].z>0. && dot(d,d)>1e-16) { axis += normalize(d); }
  }
  if (min(length(axis),1.)<=tooth.w) { return 0.; }
  let rotation = orientation(obs.socket);
  axis = rotation.x*axis + rotation.y*perp(axis);
  let error = atan2(dot(perp(axis),obs.delta),dot(axis,obs.delta));
  return h.tracking.z*tanh(1.5*error-12.*own.spin);
}

@compute @workgroup_size(32)
fn main(@builtin(workgroup_id) id:vec3u,@builtin(local_invocation_index) lane:u32) {
  if(lane==0u){candidate=hunters[id.x];}
  var h=workgroupUniformLoad(&candidate);
  let gain = length(h.response.xy);
  if(h.span.y<=h.span.x || h.response.w<=0. || gain<=0.) { return; }
  h.tracking.z *= max(0.,h.response.x);
  h.tracking.x = (1.+h.tracking.x)*(1.+h.tracking.x);
  h.response = vec4f(h.response.xy/max(1.,gain),h.response.z,min(1.,gain));
  let first = u32(h.span.x);
  let end = u32(h.span.y);
  choices[lane]=observe(h,u32(traits[first].z),lane);
  workgroupBarrier();
  for(var step=16u;step>0u;step>>=1u) {
    if(lane<step) {
      let a=choices[lane]; let b=choices[lane+step];
      if(wins(b.score,b.obs.socket,b.obs.victim,a.score,a.obs)){choices[lane]=b;}
    }
    workgroupBarrier();
  }
  if(lane!=0u){return;}
  let obs=choices[0].obs;
  if (obs.victim==CONTACT_NONE) { hunters[id.x].previous.x=-1.; return; }
  hunters[id.x].previous.x=sites[KIN+3u*u32(traits[obs.victim].z)].x;
  let own = motion(first,end);
  let prey = aim(h,obs,own);
  let food = cues[u32(socket(obs.socket).x)];
  let f = 1.-food.z;
  let p = h.response.w;
  let budget = min(1.,f+p);
  var vector = prey;
  var weight = budget;
  var preyScale = 1.;
  if (f>0.) {
    if (h.tracking.w>0.) {
      let targetState = live[obs.victim];
      let exposure = 1.-clamp(targetState.w,0.,1.);
      let shift = dot(h.appetite,vec4f(1., 2.*own.hunger-1.,
        meal(targetState.x)-meal(food.w), 2.*exposure-1.));
      let tilt = exp(2.*shift);
      let scale = budget/(f+p*tilt);
      preyScale = scale*tilt;
      vector = food.xy*scale+prey*preyScale;
      weight = min(1.,length(vector));
    } else {
      preyScale = 1./max(1.,f+p);
      vector = (food.xy+prey)*preyScale;
    }
  }
  let torque = turn(h,obs,own);
  for (var j=first; j<end; j++) {
    if (live[j].z<=0.) { continue; }
    var direction = vector;
    if (torque != 0.) {
      let r = image(pose[j].xy-own.center);
      let inv = inverseSqrt(dot(r,r)+traits[j].x*traits[j].x);
      direction += (perp(r)*length(prey)*torque - prey*abs(torque)*length(r))*inv*preyScale;
    }
    cues[j] = vec4f(direction,1.-weight,food.w);
  }
}
`;
