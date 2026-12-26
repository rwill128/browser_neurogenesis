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

function pursuitTable({world, bodies, points}) {
  const hunters = [], sockets = [];
  const owners = new Map(bodies.map((b,i) => [b.id,i]));
  let end = 0;
  for (const b of bodies) {
    const first = end;
    end += b.massPoints.length;
    if (!b.motionGene?.preySense) continue;
    const g = motionPhenotype(b.motionGene);
    const gain = Math.hypot(g.preyApproach, g.preyCross);
    if (!(gain > 0)) continue;
    const start = sockets.length/4;
    for (let j=first; j<end; j++) {
      const p = points[j];
      if (p.nodeType !== NodeType.PREDATOR || p.thorn || p.detached || p.venomLoad >= 1 ||
          !(tissueActivity({...p,localPower:1}) > 0)) continue;
      const angle = p.fangAngle ?? 0;
      const strength = Math.min(1, Math.max(.2,p.predatorRadiusGene ?? .2)/14);
      const tip = .2 + .58 * strength, reach = toothReach(p,world.rules);
      sockets.push(j, p.radius*reach, +sparesKin(p,b.spatialGrid,world.rules), (1-tip)/(reach-tip),
        Math.cos(angle),Math.sin(angle),0,0);
    }
    if (start === sockets.length/4) continue;
    const scale = Math.max(1,gain);
    hunters.push(first,end,start,sockets.length/4,
      g.preyApproach/scale,g.preyCross/scale,g.preyLead,Math.min(1,gain),
      (1+(g.targetFidelity ?? 0))**2, g.interceptGain ?? 0, (g.pursuitTurn ?? 0)*Math.max(0,g.preyApproach),
      Number(g.mealBias !== undefined),
      g.mealBias ?? 0,g.hungerBias ?? 0,g.mealValue ?? 0,g.preyExposure ?? 0,
      owners.get(b.preyTargetId) ?? -1,0,0,0);
  }
  return {hunters:new Float32Array(hunters), sockets:new Float32Array(sockets)};
}

export async function createGpuPursuit(scene, contacts) {
  const [hunt, prefer] = await Promise.all([createHunt(scene, contacts), createPreferences(scene,contacts)]);
  let opening = true;
  return {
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
  const {hunters,sockets} = pursuitTable(scene);
  const count = hunters.length/20;
  if (!count) return;
  const code = `
const HUNTERS = ${count}u;
const RANGE2 = f32(${PREY_RANGE ** 2});
const YIELD = f32(${FOOD_YIELD});
${contacts.gridWGSL}
${contacts.familyWGSL}
${pursuitShader}`;
  const run = await scene.kernel('Fang pursuit', code, [
    contacts.grid, scene.positions, scene.traits, scene.live, contacts.sites, scene.cues,
    scene.storage('Pursuit inclinations and memory', hunters), scene.storage('Sensing fangs', sockets),
  ]);
  return pass => run(pass, Math.ceil(count/64));
}

const pursuitShader = /* wgsl */`
struct Hunter {
  span:vec4f, response:vec4f, tracking:vec4f, appetite:vec4f, previous:vec4f,
}
@group(0) @binding(0) var<storage,read_write> grid:array<atomic<u32>>;
@group(0) @binding(1) var<storage,read> pose:array<vec4f>;
@group(0) @binding(2) var<storage,read> traits:array<vec4f>;
@group(0) @binding(3) var<storage,read> live:array<vec4f>;
@group(0) @binding(4) var<storage,read> sites:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> cues:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> hunters:array<Hunter>;
@group(0) @binding(7) var<storage,read> sockets:array<vec4f>;

fn image(d:vec2f) -> vec2f { return d - floor(d/CONTACT_SPAN+.5)*CONTACT_SPAN; }
fn perp(v:vec2f) -> vec2f { return vec2f(-v.y,v.x); }
fn meal(amount:f32) -> f32 {
  let n = max(amount,0.);
  return floor(8.*n/(n+YIELD) + .5)/8.;
}

struct Observation {
  socket:u32, victim:u32, delta:vec2f,
}
fn observe(h:Hunter, owner:u32) -> Observation {
  var chosen = Observation(0u, CONTACT_NONE, vec2f(0.));
  var best = RANGE2;
  for (var k=u32(h.span.z); k<u32(h.span.w); k+=2u) {
    let tooth = sockets[k];
    let p = u32(tooth.x);
    if (live[p].z <= 0. || live[p].x <= .02*live[p].y) { continue; }
    let at = pose[p].xy;
    let range = sqrt(min(RANGE2,best*h.tracking.x))+contactReach();
    let lo = contactBin(at-range);
    let end = min(lo+CONTACT_DIMS,contactBin(at+range)+vec2i(1));
    for (var y=lo.y; y<end.y; y++) {
      for (var x=lo.x; x<end.x; x++) {
        let bin = vec2i(x,y);
        for (var q=contactFirst(bin); q!=CONTACT_NONE; q=contactNext(q)) {
          if (contactTooFar(q,bin) || live[q].z <= 0.) { continue; }
          let other = traits[q].z;
          if (u32(other) == owner) { continue; }
          let d = image(pose[q].xy-at);
          let d2 = dot(d,d);
          if (d2 >= RANGE2) { continue; }
          let score = select(d2,d2/h.tracking.x,other == h.previous.x);
          if (score > best || (score == best && (k!=chosen.socket || q>=chosen.victim))) { continue; }
          if (tooth.z > 0. && family(owner,u32(other))) { continue; }
          best = score;
          chosen = Observation(k,q,d);
        }
      }
    }
  }
  return chosen;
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
  let tooth = sockets[obs.socket];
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
  let tooth = sockets[obs.socket];
  let point = u32(tooth.x);
  let span = vec2u(sites[point].xy);
  var axis = vec2f(0.);
  for (var j=span.x; j<span.y; j++) {
    let other = u32(sites[j].x);
    let d = image(pose[point].xy-pose[other].xy);
    if (live[other].z>0. && dot(d,d)>1e-16) { axis += normalize(d); }
  }
  if (min(length(axis),1.)<=tooth.w) { return 0.; }
  let rotation = sockets[obs.socket+1u].xy;
  axis = rotation.x*axis + rotation.y*perp(axis);
  let error = atan2(dot(perp(axis),obs.delta),dot(axis,obs.delta));
  return h.tracking.z*tanh(1.5*error-12.*own.spin);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u) {
  if (id.x>=HUNTERS) { return; }
  let h = hunters[id.x];
  let first = u32(h.span.x);
  let end = u32(h.span.y);
  let obs = observe(h,u32(traits[first].z));
  if (obs.victim==CONTACT_NONE) { hunters[id.x].previous.x=-1.; return; }
  hunters[id.x].previous.x=traits[obs.victim].z;
  let own = motion(first,end);
  let prey = aim(h,obs,own);
  let food = cues[u32(sockets[obs.socket].x)];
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
