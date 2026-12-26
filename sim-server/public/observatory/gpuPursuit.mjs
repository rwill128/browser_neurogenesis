import { bodyKernel } from './gpuBodyDispatch.mjs';
import { preyReadout } from './gpuPrey.mjs';
// One decision per hunting body, reusing the collision hash and the
// attacking sockets' adjacency and kin markers. Only the remembered owner
// changes here. Pose, reserves and the actual strike belong to other passes.
import { createAvoidance, inheritAvoidance, hunterLayout } from './gpuAvoidance.mjs';
import { greenGene, inheritGreen } from './gpuGreenSense.mjs';
import { createPreferences } from './gpuPreferences.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { motionPhenotype } from '../full-sim/js/classes/geneticMotion.mjs';
import { isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { fangProjectionWGSL } from './gpuFangs.mjs';
import { PREY_RANGE } from '../full-sim/js/classes/preyCourse.mjs';
import { FOOD_YIELD } from '../full-sim/js/classes/provisions.mjs';

export const PURSUIT_WORDS = 20;
export const AVOIDANCE_OFFSET = 17;
export { decodeGreenResponse } from './gpuGreenSense.mjs';

function pursuitTable({world,bodies,points,dynamic,bodyCapacity}) {
  const hunters = new Float32Array(PURSUIT_WORDS*(bodyCapacity ?? bodies.length));
  let end = 0, teeth = 0, any = false;
  for (const [index,b] of bodies.entries()) {
    const first = end;
    end += b.massPoints.length;
    // A fixed cohort packs teeth in contact order (including spines).
    // In a growing world each point already has its own socket slot.
    const start = teeth;
    let found = false;
    for (let j=first; j<end; j++) {
      const p = points[j];
      if (p.detached) continue;
      if (p.nodeType === NodeType.PREDATOR && !p.thorn) found = true;
      if (!dynamic && (p.nodeType === NodeType.PREDATOR || isSurfaceThorn(p,world.rules ?? 223))) teeth++;
      if (dynamic && found) break;
    }
    const g = b.motionGene && motionPhenotype(b.motionGene);
    if (!found || g?.preySense === undefined || (!dynamic && !g.preySense)) continue;
    any = true;
    // Keep the signed response even when the sensing locus is silent.
    hunters.set([first,end,dynamic ? first : start,dynamic ? end : teeth,
      g.preyApproach,g.preyCross,g.preyLead,+g.preySense,
      g.targetFidelity ?? 0,g.interceptGain ?? 0,g.pursuitTurn ?? 0,Number(g.mealBias!==undefined),
      g.mealBias ?? 0,g.hungerBias ?? 0,g.mealValue ?? 0,g.preyExposure ?? 0,
      b.preyTargetId ?? -1,0,0,0],index*PURSUIT_WORDS);
  }
  return {hunters,any};
}

async function inheritPursuit(scene, hunters) {
  const slots=[hunters,scene.greenResponse];
  await scene.onSpawn('Pursuit inheritance',slots, /* wgsl */`
${hunterLayout}
${greenGene}
@group(0) @binding(1) var<storage,read_write> hunters:array<Hunter>;
fn spawn(job:Birth) {
  var h=hunters[job.parent];
  h.previous=-1.;
  ${inheritAvoidance}
  ${inheritGreen}
  // Bodies without hunting sockets still pass on both senses.
  if(h.span.y<=h.span.x) { hunters[job.child]=h; return; }
  h.span=vec4f(vec2f(f32(job.dst),f32(job.dst+job.n)).xyxy);
  if(mutated(1400u,job.seed)) { h.response.w=1.-h.response.w; }
  h.response.x=clamp(vary(h.response.x,1401u,job.seed),-1.,1.);
  h.response.y=clamp(vary(h.response.y,1402u,job.seed),-1.,1.);
  if (mutated(1403u,job.seed)) { h.response.z=30.*clamp(vary(h.response.z/30.,1403u,job.seed),-1.,1.); }
  for (var k=0u;k<3u;k++) { h.tracking[k]=clamp(vary(h.tracking[k],1404u+k,job.seed),0.,1.); }
  for (var k=0u;k<4u;k++) { h.appetite[k]=clamp(vary(h.appetite[k],1407u+k,job.seed),-1.,1.); }
  hunters[job.child]=h;
}`);
  await scene.onRetire('Retire pursuit',slots, /* wgsl */`
${hunterLayout}
${greenGene}
@group(0) @binding(1) var<storage,read_write> hunters:array<Hunter>;
fn retire(job:Birth) { hunters[job.parent]=Hunter(); smell[job.parent]=0.; }`);
}

export async function createGpuPursuit(scene, contacts) {
  const {hunters,any} = pursuitTable(scene);
  const data = (any || (scene.dynamic && contacts.sites)) ?
    scene.storage('Pursuit inclinations and memory',hunters) : null;
  const resident = scene.dynamic && data;
  const [hunt, prefer, avoid] = await Promise.all([
    any ? createHunt(scene,contacts,data,hunters.length/PURSUIT_WORDS) : null,
    createPreferences(scene,contacts),
    resident ? createAvoidance(scene,contacts,data,projection) : null,
    resident && inheritPursuit(scene,data),
  ]);
  let opening = true;
  return {
    // The tick-zero archive predates the very first collision grid.
    // Other archives already have the opening grid for their next tick.
    restored(tick) { opening=tick===scene.world.tick; },
    encode(pass) {
      if (!hunt && !prefer && !avoid) return;
      // Later ticks reuse the last collision grid. Its reach includes
      // position corrections made since the bins were built.
      if (opening && (hunt || prefer)) { contacts.buildGrid(pass); opening = false; }
      hunt?.(pass);
      prefer?.(pass);
      avoid?.(pass);
    },
  };
}

async function createHunt(scene,contacts,data,count) {
  const slots = [contacts.grid,scene.positions,scene.traits,scene.live,contacts.sites,scene.cues,data,scene.fangView.events];
  const code = `
const INDEXED_SOCKETS = ${!!scene.dynamic};
const RANGE2 = f32(${PREY_RANGE ** 2});
const YIELD = f32(${FOOD_YIELD});
${contacts.gridWGSL}
${contacts.familyWGSL}
@group(0) @binding(7) var<storage,read_write> pulse:array<atomic<u32>>;
${preyReadout(scene.fangView.diets,scene.dynamic)}
${hunterLayout}
${projection}
${pursuitShader}`;
  return bodyKernel(scene,count,'Fang pursuit',code,slots,32);
}

const projection = /* wgsl */`
${fangProjectionWGSL}
struct Socket {
  point:u32, spare:bool, axis:vec2f, reach:f32,
}
fn project(k:u32) -> Socket {
  let at = TEETH+3u*k;
  let tooth = sites[at];
  if (tooth.w<=0.) { return Socket(); }
  let angle = sites[at+1u];
  let p = u32(tooth.x);
  if (angle.w>0. || live[p].z<=0.) { return Socket(); }
  let power = smoothstep(.02,.30,live[p].x/max(1e-9,live[p].y))*sites[at+2u].x;
  if (power<=0.) { return Socket(); }
  let shape = fangPose(p,tooth,angle);
  if (shape.w<=0.) { return Socket(); }
  return Socket(p,angle.z>0.,shape.xy,shape.z+shape.w);
}
`;

const pursuitShader = /* wgsl */`
@group(0) @binding(0) var<storage,read_write> grid:array<atomic<u32>>;
@group(0) @binding(1) var<storage,read> pos:array<vec4f>;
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

// Share one projection per socket across all 32 search lanes. A dormant
// or folded tooth must not win a target over a working sibling. Test the
// current body before searching, so a newly supported tip works at once.
var<workgroup> projected:array<Socket,64>;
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
  let diet=preference(owner);
  var best = 3.*RANGE2;
  for (var k=0u; k<u32(h.span.w-h.span.z); k++) {
    let tooth = projected[k];
    if (tooth.reach<=0.) { continue; }
    let p = tooth.point;
    let at = pos[p].xy;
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
          let d = image(pos[q].xy-at);
          let d2 = dot(d,d);
          if (d2 >= RANGE2) { continue; }
          // Slot reuse must never identify a new animal as remembered prey.
          let same = sites[KIN+3u*u32(other)].x == h.previous;
          // Nonnegative penalties keep distance-based grid pruning safe.
          // Refused targets rank behind all acceptable ones, even a
          // remembered rival right next to this tooth.
          let affinity=attraction(diet,u32(other));
          let rank=select(d2,d2/h.tracking.x,same)+.24*RANGE2*(1.-affinity);
          let score=select(rank,2.*RANGE2+d2,affinity<diet.cutoff);
          if (!wins(score,k,q,best,chosen)) { continue; }
          if (tooth.spare && family(owner,u32(other))) { continue; }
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
  var origin = vec2f();
  var center = vec2f(0.); var velocity = vec2f(0.);
  var mass = 0.; var reserves = vec2f(0.);
  var angular = 0.; var moment = 0.;
  for (var j=first; j<end; j++) {
    if (live[j].z <= 0.) { continue; }
    if(mass==0.){origin=pos[j].xy;}
    let r = image(pos[j].xy-origin);
    let v = select(pos[j].zw,vec2f(0.),traits[j].w>0.);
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
  let v = image(pos[obs.victim].zw);
  let tooth = projected[obs.socket];
  let k = h.tracking.y;
  var bearing = d + h.response.z*v;
  let gap = length(d);
  if (k>0. && gap>0.) {
    let relative = v-own.velocity;
    let closing = -dot(relative,d)/gap;
    let ticks = min(90.,max(0.,gap-tooth.reach)/max(.25,closing));
    let drift = clamp(ticks*dot(perp(d),relative)/(gap*gap),-1.,1.);
    bearing = d + (1.-k)*h.response.z*v + k*perp(d)*drift;
  }
  let r = traits[tooth.point].x;
  return (bearing*h.response.x + perp(bearing)*h.response.y) * inverseSqrt(r*r+dot(bearing,bearing));
}

fn turn(h:Hunter, obs:Observation, own:Motion) -> f32 {
  if (h.tracking.z<=0. || all(obs.delta==vec2f(0.))) { return 0.; }
  let axis = projected[obs.socket].axis;
  let error = atan2(dot(perp(axis),obs.delta),dot(axis,obs.delta));
  return h.tracking.z*tanh(1.5*error-12.*own.spin);
}

fn updateBody(slot:u32,lane:u32) {
  if(lane==0u){
    candidate=hunters[slot];
    // Reuse the spare word in this tick's diet record for the joints.
    // Clear before every early return, including satiety and rejected prey.
    if(HAS_DIET){atomicStore(&pulse[dietRow(slot)+7u],0u);}
    if(satiated(slot)){
      // Silence this workgroup before projecting sockets or searching.
      // Leave food and other steering intact, and the inherited switch on.
      candidate.response.w=0.;
      hunters[slot].previous=-1.;
    }
  }
  var h=workgroupUniformLoad(&candidate);
  let gain = length(h.response.xy);
  if(h.span.y<=h.span.x || h.response.w<=0. || gain<=0.) { return; }
  h.tracking.z *= max(0.,h.response.x);
  h.tracking.x = (1.+h.tracking.x)*(1.+h.tracking.x);
  h.response = vec4f(h.response.xy/max(1.,gain),h.response.z,min(1.,gain));
  let first = u32(h.span.x);
  let end = u32(h.span.y);
  for (var k=lane; k<u32(h.span.w-h.span.z); k+=32u) {
    projected[k]=project(u32(h.span.z)+k);
  }
  workgroupBarrier();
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
  if (obs.victim==CONTACT_NONE) { hunters[slot].previous=-1.; return; }
  if(choices[0].score>=2.*RANGE2){
    hunters[slot].previous=-1.;
    let share=preference(slot).withdraw*h.response.w*(1.-smoothstep(0.,RANGE2,dot(obs.delta,obs.delta)));
    let away=vec3f(-obs.delta/max(length(obs.delta),1e-6),0.);
    for(var j=first;j<end;j++){
      if(live[j].z<=0.){continue;}
      let cue=cues[j];
      cues[j]=vec4f(mix(cue.xyz,away,share),cue.w);
    }
    return;
  }
  let victim=u32(traits[obs.victim].z);
  hunters[slot].previous=sites[KIN+3u*victim].x;
  if(HAS_DIET){atomicStore(&pulse[dietRow(slot)+7u],victim+1u);}
  let own = motion(first,end);
  let prey = aim(h,obs,own);
  let food = cues[projected[obs.socket].point];
  let f = 1.-food.z;
  let p = h.response.w;
  let budget = min(1.,f+p);
  var vector = prey;
  var weight = budget;
  var preyScale = 1.;
  if (f>0.) {
    if (h.tracking.w>0.) {
      let targetState = live[obs.victim];
      // Only a living energy-bearing target can be bitten for food.
      // The zero-capacity surfaces are solid armor and poison glands.
      // Resident worlds index sockets by cell. A thorn can hold
      // reserves without offering any of them to an attacking fang.
      let spine=INDEXED_SOCKETS && sites[TEETH+3u*obs.victim+1u].w>0.;
      let exposure = f32(targetState.y>0. && !spine);
      let shift = dot(h.appetite,vec4f(1., 2.*own.hunger-1.,
        meal(targetState.x*exposure)-meal(food.w), 2.*exposure-1.));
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
      let r = image(pos[j].xy-own.center);
      let inv = inverseSqrt(dot(r,r)+traits[j].x*traits[j].x);
      direction += (perp(r)*length(prey)*torque - prey*abs(torque)*length(r))*inv*preyScale;
    }
    cues[j] = vec4f(direction,1.-weight,food.w);
  }
}
`;
