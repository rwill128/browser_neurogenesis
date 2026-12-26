import { DECISION_WORDS, preyReadout } from './gpuPrey.mjs';
// Project inherited sockets from the live, deformed spring
// mesh. The common post-impact pose stays read-only until all teeth have
// submitted their strikes, local recoil and damage to links.
import { DIGESTER, DIGEST_RATE, GUT_STORAGE, GUT_CONTACT_LOSS } from './gpuDigestion.mjs';
import { CAPACITY } from '../full-sim/js/classes/provisions.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { feedingActivity, tissueActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { markers } from '../full-sim/js/engine/kinRecognition.mjs';
import { toothReach } from '../full-sim/js/classes/livingSurface.mjs';
import { socketAngle } from '../full-sim/js/engine/fangMechanics.mjs';
import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { linkTransport } from '../full-sim/js/engine/circulation.mjs';
import { indexSpringsWGSL } from './gpuElastic.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';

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
export const fangProjectionWGSL = /* wgsl */`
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

export const fangPoseWGSL = supportWGSL + fangProjectionWGSL;

const shader = /* wgsl */`
@group(0) @binding(0) var<storage,read_write> grid: array<atomic<u32>>;
@group(0) @binding(1) var<storage,read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage,read> traits: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> live: array<vec4f>;
@group(0) @binding(4) var<storage,read> sites: array<vec4f>;
// Per cell: fixed-point debit, raw meal (f32 bits), poison or bruise, impulse x/y. Per link:
// remaining armor. Only the debit side can spend opening reserves.
@group(0) @binding(5) var<storage,read_write> ledger: array<atomic<i32>>;
@group(0) @binding(6) var<storage,read_write> wounds: array<atomic<u32>>;
// Persistent visual marks occupy the first four words per cell.
// Scratch rows and a per-cell thorn response follow them. None enter the archive.
@group(0) @binding(7) var<storage,read_write> pulse:array<atomic<u32>>;
@group(0) @binding(8) var<storage> motion:array<vec4f>;
@group(0) @binding(9) var<storage> clock:array<u32>;
@group(0) @binding(10) var<storage,read_write> stomach:array<f32>;
@group(0) @binding(11) var<storage,read_write> audit:array<f32>;
@group(0) @binding(12) var<storage> pattern:array<vec4f>;
@group(0) @binding(13) var<storage> contacts:array<i32>;
// A thorn faces the tissue it actually touched, including a defensive
// spine on a feeding cell. Rebuild this cache only when loading a save.
@compute @workgroup_size(64)
fn restoreTargets(@builtin(global_invocation_id) id:vec3u) {
  if(id.x>=N){return;}
  let role=pattern[id.x].z;
  let hasSpine=sites[TEETH+3u*id.x+1u].w>0.;
  let risk=select(u32(role==${NodeType.EATER}.),2u,role==${NodeType.PREDATOR}.);
  atomicStore(&pulse[TARGETS+id.x],select(select(risk,SPINE,hasSpine),GUT,role==${DIGESTER}.));
}
const TIME = 4u*N;
fn row(body:u32)->u32 {return TIME+1u+body*STRIDE;}
// Each flag is set independently by all teeth in the same tick.
const POISONED=1u;
const EATEN=2u;
fn available(body:u32)->u32 {return row(body)+STRIDE-3u;}
fn outgoing(body:u32)->u32 {return row(body)+STRIDE-2u;}
fn injury(body:u32)->u32 {return row(body)+STRIDE-1u;}
fn mark(i:u32,channel:u32) {
  atomicStore(&pulse[4u*i+channel],max(1u,atomicLoad(&pulse[TIME])));
}
fn note(body:u32,channel:u32,value:u32) {
  if(AUDIT){atomicAdd(&pulse[row(body)+channel],value);}
}
// A digestive cell has no poison dose. Reuse its damage word so a
// sustained contact costs one bruise per tick even in a crowded pile.
fn bruise(p:u32,now:u32) {
  if(atomicExchange(&ledger[5u*p+2u],1)!=0){return;}
  if(debit(p,${GUT_CONTACT_LOSS}*live[p].y)>0){
    atomicStore(&wounds[p],now+1u);
    atomicStore(&pulse[4u*p+1u],max(1u,now));
  }
}
@compute @workgroup_size(64)
fn appetite(@builtin(global_invocation_id) tid:vec3u) {
  let b=tid.x;
  if(b>=B){return;}
  if(b==0u){atomicStore(&pulse[TIME],clock[0]);}
  let range=vec2u(motion[b].xy);
  // A body killed on a retirement tick may be absent by this pass.
  // Never decode the previous bid with a different tick's tie mask.
  atomicStore(&pulse[row(b)],0u);
  if(range.y<=range.x){return;}
  // A body can collect new prey while its tissues are full. Only the
  // opening stock can be processed, and only into vacant reserve space.
  let bank=14u*B+4u*b;
  var free=0.; var guts=0.;
  for(var i=range.x;i<range.y;i++){
    if(live[i].z<=0.){continue;}
    free+=live[i].y-live[i].x;
    if(atomicLoad(&pulse[TARGETS+i])!=GUT){continue;}
    guts+=1.;
    if(contacts[16u*(B+i)+3u]!=0){bruise(i,clock[0]);}
  }
  let capacity=guts*GUT_STORAGE;
  let raw=min(stomach[bank],capacity);
  let converted=min(raw,min(max(0.,free),guts*DIGEST_RATE));
  stomach[bank]=raw;
  stomach[bank+1u]=converted;
  stomach[bank+2u]=guts;
  for(var k=1u;k<STRIDE;k++){atomicStore(&pulse[row(b)+k],0u);}
  // A full animal sits out this tick even if digestion is about to
  // free space. All its teeth share the same remaining room.
  let room=select(0.,capacity-(raw-converted),raw<capacity);
  atomicStore(&pulse[available(b)],bitcast<u32>(room));
}

// Multiple teeth can win different prey. Only what fits counts as a
// meal, including in the tooth audit and learned prey preferences.
fn storeMeal(body:u32,amount:f32)->f32 {
  let k=available(body);
  var current=atomicLoad(&pulse[k]);
  while(current!=0u){
    let room=bitcast<f32>(current);
    let take=min(room,amount);
    let result=atomicCompareExchangeWeak(&pulse[k],current,bitcast<u32>(room-take));
    if(result.exchanged){return take;}
    current=result.old_value;
  }
  return 0.;
}

// Highest penetration wins. Use the low bits for a unique tooth and
// contact type. Scramble equal-strength ties by tick rather than always
// favoring a particular end of the allocation pool.
fn tieMask()->u32 {return (atomicLoad(&pulse[TIME])*2654435769u)&TOOTH_MASK;}
fn submitBite(p:u32,attacker:u32,victim:u32,bite:f32,link:bool){
  if(bite<.32){return;}
  let strength=u32(min(bite,1.)*f32(0xffffffffu>>SCORE_SHIFT));
  let bid=(strength<<SCORE_SHIFT) | ((p^tieMask())<<1u) | u32(link);
  atomicMax(&pulse[row(victim)],bid);
  atomicMax(&pulse[outgoing(attacker)],bid);
}
fn image(d: vec2f) -> vec2f { return d-floor(d/CONTACT_SPAN+0.5)*CONTACT_SPAN; }
fn perp(d: vec2f) -> vec2f { return vec2f(-d.y,d.x); }
fn im(i: u32) -> f32 { return select(1.0/max(1e-12,traits[i].y),0.0,traits[i].w != 0); }
// Strike costs, local wounds and damage to links share this bounded debit.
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
// A powered socket alone isn't evidence of injury.
// Zero denotes no previous penetration in this cell's lifetime.
fn wound(p: u32, amount: f32) -> i32 {
  let taken = debit(p,amount);
  if (taken > 0) { atomicStore(&wounds[p],atomicLoad(&pulse[TIME])+1u); mark(p,1u); }
  return taken;
}
fn spine(p:u32)->bool {return atomicLoad(&pulse[TARGETS+p])==SPINE;}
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

fn experience(owner:u32,other:u32,delta:i32){
  if(!HAS_DIET || delta==0){return;}
  let k=dietRow(owner);
  if((atomicLoad(&pulse[k])&4u)==0u){return;}
  let kind=atomicLoad(&pulse[dietRow(other)])&7u;
  atomicAdd(&pulse[k+8u+kind],bitcast<u32>(delta));
  atomicStore(&pulse[k+6u],1u);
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
  // A deployed fang physically touches the first exposed surface even
  // when its owner would spare kin or cannot pay for a powered strike.
  let poison = !thorn && !sameBody && (live[h.a].w==-1. || live[h.b].w==-1.);
  if (ROCK_RADIUS > 0 && reefBlocks(pos[p].xy,axis,h.first,tip)) { return; }
  // Even a withheld lunge can brush an exposed gut. Resolve the first
  // surface and any blocking reef before applying this contact injury.
  if(!sameBody && h.a==h.b && atomicLoad(&pulse[TARGETS+h.a])==GUT){
    bruise(h.a,atomicLoad(&pulse[TIME]));
  }
  if (!poison && rotation.z > 0 && family(u32(traits[p].z),u32(traits[h.a].z))) { return; }
  if (poison) {
    // A violet tip and its stalk share a single dose. Reserve the
    // discharge slot with a negative value. Later contenders cannot overwrite
    // the winner's choice of repair, even across different workgroups.
    let q = select(h.b,h.a,live[h.a].w==-1.);
    let slot = 5u*q+2u;
    if (atomicMin(&ledger[slot],-1)==0) {
      let stem = h.a!=h.b;
      atomicStore(&ledger[slot],select(-2,-3,stem));
      if (stem) {
        // These passive cells never debit or earn. Use the two empty
        // slots for the center of the hit on the segment, across seams.
        let hit = pos[p].xy+h.center;
        let xy = hit-CONTACT_SPAN*floor(hit/CONTACT_SPAN);
        atomicStore(&ledger[slot-2u],bitcast<i32>(xy.x));
        atomicStore(&ledger[slot-1u],bitcast<i32>(xy.y));
      }
      atomicStore(&wounds[q],atomicLoad(&pulse[TIME])+1u);
      mark(q,3u);
      atomicOr(&pulse[injury(u32(traits[p].z))],POISONED);
      atomicAdd(&pulse[POISON+u32(stem)],1u);
    }
    return;
  }

  let attacker=u32(traits[p].z);
  let victim=u32(traits[h.a].z);
  // A wary animal can withhold its lunge. Its tooth still makes physical
  // contact, including involuntary exposure to poison above.
  var refrain=false;
  if(!sameBody && !thorn){
    refrain=atomicLoad(&pulse[available(attacker)])==0u || satiated(attacker);
    if(HAS_DIET && !refrain){
      let diet=preference(attacker);
      refrain=attraction(diet,victim)<diet.cutoff;
    }
  }
  let d = h.center-axis*h.first;
  let n = d/max(length(d),1e-8);
  let inv = im(p) + (1-h.t)*(1-h.t)*im(h.a) + h.t*h.t*im(h.b);
  if (inv <= 0) { return; }
  let v = pos[p].zw-mix(pos[h.a].zw,pos[h.b].zw,h.t);
  let closing = dot(v,n);
  let power = smoothstep(0.02,0.30,live[p].x/max(1e-9,live[p].y))*activity.x;
  let request = select(min(0.52,reach-max(h.first,r-tip))*power*max(0.0,dot(axis,n)),0.0,thorn || sameBody || refrain);
  var speed = max(0.0,request);
  let cost = speed*max(0.0,closing+speed)/(inv*0.1);
  if (cost > 0) {
    let payment=debit(p,cost);
    experience(attacker,victim,-payment);
    note(u32(traits[p].z),1u,u32(payment));
    let paid=f32(payment)/SCALE;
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
  if(refrain){return;}
  // Passive defenses have zero reserve capacity. Either endpoint makes
  // the span itself impervious, without shielding the exposed support.
  // Resolve the first hit and its impulse before stopping the strike.
  if(live[h.a].y==0. || live[h.b].y==0. || (!thorn && h.a==h.b && spine(h.a))){
    if(approach>0.){
      // Flash the nearest defense on a chain, never the exposed support.
      mark(select(h.a,h.b,live[h.a].y!=0. || (live[h.b].y==0. && h.t>.5)),2u);
      if(!thorn && !sameBody){note(u32(traits[p].z),4u,1u);}
    }
    return;
  }
  // Keep first contact and its impulse even for a harmless impact.
  // A thorn cannot strip a joint or stab through a leaf into a mouth.
  var susceptibility=1.;
  if(thorn){
    if(h.a!=h.b){return;}
    susceptibility=.5*f32(atomicLoad(&pulse[TARGETS+h.a]) & 3u);
    if(susceptibility==0.){return;}
  }
  let work = (0.5*impulse*approach+friction*(slide-0.5*friction*inv))*activity.y;
  let rate = power*select((1+1.7*fang.z)/2.7,1.0,thorn);
  if(work<=0.){return;}
  let bite=rate*(1-exp(-work/(0.0005*tip)));
  if (h.a == h.b) {
    let intake = live[h.a].x*bite*susceptibility;
    if(sameBody){
      // Inward-facing teeth can still injure their owner on impact.
      let loss=debit(h.a,min(work,intake));
      if(loss>0){
        atomicStore(&wounds[h.a],atomicLoad(&pulse[TIME])+1u);
        mark(h.a,3u);
        if(!thorn){note(attacker,2u,u32(loss));note(attacker,3u,1u);}
      }
      return;
    }
    if(thorn){wound(h.a,intake);return;}
    submitBite(p,attacker,victim,bite,false);
  } else {
    if (h.material.w <= 0) { return; }
    // Ordinary connecting tissue has its own finite resistance to cutting.
    let layer = 2*tip*0.015*(1+3*sites[h.a].w);
    let slot = 5u*N+u32(h.material.y);
    let removed=claim(slot,0,i32(SCALE*work/layer));
    if (atomicLoad(&ledger[slot]) < 0) {
      if(removed>0){
        mark(select(h.a,h.b,h.t>.5),2u);
        if(!thorn && !sameBody){note(attacker,4u,1u);}
      }
      return;
    }
    if (sameBody) { return; }
    submitBite(p,attacker,victim,bite,true);
  }
}

// One invocation per prey, after all tooth, poison and recoil decisions.
// A tooth projects onto just one surface, so each winning tooth owns one
// credit slot. No atomic float addition, fixed-point meal limit or CPU pass.
@compute @workgroup_size(64)
fn swallow(@builtin(global_invocation_id) tid:vec3u) {
  let victim=tid.x;
  if(victim>=B){return;}
  let bid=atomicLoad(&pulse[row(victim)]);
  if(bid==0u){return;}
  let p=((bid>>1u)&TOOTH_MASK)^tieMask();
  let attacker=u32(traits[p].z);
  if((atomicLoad(&pulse[injury(attacker)])&POISONED)!=0u){return;}

  // Resolve duels and chains from immutable bids. A successful hunter
  // beats every strike against it. A victim loses to a stronger strike
  // than any it made. No body can collect prey and be eaten in this pass.
  if(atomicLoad(&pulse[row(attacker)])>bid){return;}
  if(atomicLoad(&pulse[outgoing(victim)])>bid &&
     (atomicLoad(&pulse[injury(victim)])&POISONED)==0u){return;}

  let range=vec2u(motion[victim].xy);
  let bank=14u*B+4u*victim;
  // This tick's conversion hasn't happened. Count the entire opening
  // backlog once, plus brood provisions and the unspent living reserves.
  var meal=stomach[bank]+stomach[14u*victim+11u];
  var cells=0u;
  for(var i=range.x;i<range.y;i++){
    if(live[i].z<=0.){continue;}
    cells++;
    // Passive violet tissue can store contact coordinates in its debit.
    if(live[i].y>0.){
      meal+=max(0.,live[i].x-f32(atomicLoad(&ledger[5u*i]))/SCALE);
    }
  }
  atomicOr(&pulse[injury(victim)],EATEN);
  atomicAdd(&pulse[POISON+3u],1u);
  atomicAdd(&pulse[POISON+4u],cells);
  if((bid&1u)!=0u){atomicAdd(&pulse[POISON+5u],1u);}
  note(victim,5u,1u);
  if(!CREDIT){return;}
  meal=storeMeal(attacker,meal);
  if(meal<=0.){return;}
  atomicStore(&ledger[5u*p+1u],bitcast<i32>(meal));
  mark(p,0u);
  // Only the learning signal saturates. Its response is already
  // indistinguishable from one at this magnitude, even for a single hit.
  experience(attacker,victim,i32(min(meal,256.)*SCALE));
  if(AUDIT){
    let at=row(B)+4u*p;
    atomicStore(&pulse[at],u32(sites[KIN+3u*victim].x));
    atomicStore(&pulse[at+1u],bitcast<u32>(meal));
    atomicStore(&pulse[at+2u],u32(sites[KIN+3u*attacker].x));
    atomicStore(&pulse[at+3u],atomicLoad(&pulse[TIME]));
  }
}

// A bite fills only the raw store. Each live gut deposits an equal share
// of processed energy locally. Only that processed material can enter
// brood provisions. Metabolism handles overflow and joint transport.
@compute @workgroup_size(64)
fn settle(@builtin(global_invocation_id) tid: vec3u) {
  let b=tid.x;
  if(b>=B){return;}
  let range=vec2u(motion[b].xy);
  if(range.x>=range.y){return;}
  let bag=14u*b;
  let initial=stomach[bag+11u];
  let bank=14u*B+4u*b;
  let fate=atomicLoad(&pulse[injury(b)]);
  let converted=stomach[bank+1u];
  var held=min(PROVISIONS,initial+stomach[bag+10u]*converted);
  let perGut=(converted-(held-initial))/max(1.,stomach[bank+2u]);
  var gross=0.;
  var feeds=0.;
  for(var i=range.x;i<range.y;i++){
    if(live[i].z<=0.){continue;}
    let slot=5u*i;
    let credit=atomicExchange(&ledger[slot+1u],0);
    let spent=atomicExchange(&ledger[slot],0);
    let damage=atomicExchange(&ledger[slot+2u],0);
    let impulse=vec2f(f32(atomicExchange(&ledger[slot+3u],0)),f32(atomicExchange(&ledger[slot+4u],0)));
    if(fate!=0u){
      live[i]=vec4f(0.,live[i].y,0.,0.);
      continue;
    }
    if(damage<0){
      // The inactive slot anchors the flash until the nursery replaces
      // its pose from the inherited plan in the body's current frame.
      if(damage==-3){pos[i]=vec4f(bitcast<f32>(spent),bitcast<f32>(credit),0.,0.);}
      live[i]=vec4f(0.,0.,0.,f32(damage));
      continue;
    }
    if(any(impulse!=vec2f())){pos[i]+=vec4f(0,0,impulse*(im(i)/SCALE));}
    if(credit>0){gross+=bitcast<f32>(credit);feeds+=1.;}
    var balance=-f32(spent)/SCALE;
    if(perGut>0. && atomicLoad(&pulse[TARGETS+i])==GUT){balance+=perGut;}
    if(balance!=0.){live[i].x=max(0.,live[i].x+balance);}
  }
  // Retire after all simultaneous claims and impulses have been drained.
  // A meal from another tooth in this tick cannot revive the body.
  if(fate!=0u){
    held=0.;
    for(var j=0u;j<4u;j++){stomach[bank+j]=0.;}
    if((fate&POISONED)!=0u){atomicAdd(&pulse[POISON+2u],1u);}
  }else{
    stomach[bank]=min(stomach[bank+2u]*GUT_STORAGE,max(0.,stomach[bank]-converted)+gross);
    stomach[bank+3u]=gross;
  }
  if(held!=initial){stomach[bag+11u]=held;}
  if(AUDIT){
    let at=8u*b;let k=row(b);
    // Lifetime income counts conversion. The tooth events record raw captures.
    audit[at]+=stomach[bank+1u];
    audit[at+1u]+=f32(atomicLoad(&pulse[k+1u]))/SCALE;
    audit[at+2u]+=f32(atomicLoad(&pulse[k+2u]))/SCALE;
    audit[at+3u]+=max(0.,held-initial);
    audit[at+4u]+=feeds;
    audit[at+5u]+=f32(atomicLoad(&pulse[k+3u]));
    audit[at+6u]+=f32(atomicLoad(&pulse[k+4u]));
    audit[at+7u]+=f32(atomicLoad(&pulse[k+5u]));
  }
}
`;

// Dormant tissue already carries its socket. Birth copies that gene, not
// the parent's wounds, into the new slot. Growth needs no topology upload.
export async function createGpuFangs(scene, grid, gridWGSL, buckets, allocate, wounds, motion, changes) {
  const { device, points, bodies, links, world, width, height } = scene;
  const n = scene.capacity ?? points.length, rules = world.rules ?? 223;
  const bodySlots = scene.bodyCapacity ?? bodies.length;
  const linkSlots = scene.edgeCapacity ?? links.length;
  const teeth = [];
  for (const [i,p] of points.entries()) {
    if (p.detached || p.nodeType===BLUE_ARMOR || p.nodeType===VIOLET_POISON ||
      (p.nodeType !== NodeType.PREDATOR && !isSurfaceThorn(p,rules))) continue;
    const angle = socketAngle(p,rules), power = { ...p, localPower:1 };
    const strength = Math.min(1,Math.max(.2,p.predatorRadiusGene ?? .2)/14);
    teeth.push(i,toothReach(p,rules),strength,p.thorn ? 1 : (p.fangExtension ?? 1),
      Math.cos(angle),Math.sin(angle),+!!p.spareKin,+!!p.thorn,
      (p.thorn ? tissueActivity(power) : feedingActivity(power))*Math.max(0,1-(p.venomLoad ?? 0)),
      (1-(p.edgeWear ?? 0))*(1-(p.fouling ?? 0)),0,0);
  }
  if (!teeth.length && !points.some(p=>p.nodeType===DIGESTER)) return;
  const rocks = world.rocks ?? [];
  const auditEnabled=!!scene.auditFangs;
  const stride=auditEnabled?9:4; // Incoming bid, optional audit, room, outgoing bid, fate.
  // Reserve a bit for the surface and at most 23 for strength, so the
  // maximum quantized score rounds exactly even in tiny contact fixtures.
  const toothBits=Math.max(8,Math.ceil(Math.log2(n)));
  if(toothBits>24)throw new RangeError('Fang contacts require exact cell indices');
  const transient=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST;
  const payments=4*n+1+stride*bodySlots;
  // Keep strike within eight storage bindings. Encode the response once
  // per tissue at setup and copy it from the organ donor at each birth.
  const targets=payments+(auditEnabled?4*n:0);
  // Tip and stalk discharges, poison deaths, whole prey, cells swallowed and link kills.
  const poison=targets+n;
  const diets=poison+6;
  const events=allocate('bite events',4*(diets+(scene.dynamic?DECISION_WORDS*bodySlots:0)),bytes=>{
    const risk=new Uint32Array(bytes,4*targets,n);
    for(const [i,p] of points.entries()){
      if(p.nodeType===DIGESTER){risk[i]=4;continue;}
      if(isSurfaceThorn(p,rules) || (p.nodeType===NodeType.PREDATOR && p.thorn)){risk[i]=8;continue;}
      if(p.nodeType===NodeType.PREDATOR && !p.thorn)risk[i]=2;
      if(p.nodeType===NodeType.EATER)risk[i]=1;
    }
  },transient);
  const audit=allocate('feeding audit',auditEnabled?32*bodySlots:16,null,transient);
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
      sites.set([slot,slot+row.length/4],4*i);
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
    await scene.onSpawn('Clear newborn bite marks and inherit thorn response',[events,audit], /* wgsl */`
@group(0) @binding(1) var<storage,read_write> pulse:array<u32>;
@group(0) @binding(2) var<storage,read_write> audit:array<f32>;
fn spawn(job:Birth){
  for(var i=0u;i<job.n;i++){
    let p=job.dst+i;
    for(var k=0u;k<4u;k++){pulse[4u*p+k]=0u;}
    let donor=pulse[${targets}u+sourceTissue(job,i)];
    let role=select(donor,4u,isNewGut(job,i));
    pulse[${targets}u+p]=select(role,0u,isBlueBirth(job,i) || isVioletBirth(job,i) || isNewSwivel(job,i));
  }
  if(${auditEnabled}){for(var k=0u;k<8u;k++){audit[8u*job.child+k]=0.;}}
}`);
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
    graph[job.dst+i].z=0.;
    graph[job.dst+i].w=graph[child+1u].x;
    let a = ${fangs}u+3u*sourceTissue(job,i);
    let b = ${fangs}u+3u*(job.dst+i);
    let socket = graph[a];
    // Differentiating a new organ also removes any old surface weapon.
    if (isBlueBirth(job,i) || isVioletBirth(job,i) || isNewGut(job,i) || isNewSwivel(job,i) || socket.y <= 0.) {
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
const B = ${bodySlots}u;
const STRIDE = ${stride}u;
const TARGETS = ${targets}u;
const POISON = ${poison}u;
const PROVISIONS: f32 = ${CAPACITY};
const TOOTH_MASK = ${2**toothBits-1}u;
const SCORE_SHIFT = ${toothBits+1}u;
const DIGEST_RATE: f32 = ${DIGEST_RATE};
const GUT_STORAGE: f32 = ${GUT_STORAGE};
const GUT = 4u; // low two bits remain the response to a thorn
const SPINE = 8u;
const AUDIT = ${auditEnabled};
const CREDIT = ${!scene.disableFangFeeding};
${familyWGSL}
${preyReadout(diets,scene.dynamic)}
const ROCKS = ${rockStart}u;
const ROCK_RADIUS: f32 = ${rockRadius};
const SCALE: f32 = ${SCALE};
${gridWGSL}
${shader}`});
  const errors = (await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
  if (errors.length) throw new Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));
  const clock = scene.clock ?? allocate('opening clock',16,null,GPUBufferUsage.STORAGE);
  const buffers = [grid, scene.positions, scene.traits, scene.live, sites, ledger, wounds, events, motion, clock, null, audit, null, changes];
  async function stage(entryPoint, bindings, count) {
    const pipeline = await device.createComputePipelineAsync({label:entryPoint,layout:'auto',
      compute:{module,entryPoint}});
    // Food and contact kernels compile concurrently. By first dispatch
    // the digestion table exists. Isolated physics fixtures omit food.
    // The inherited plan table is created later, before the first restore.
    let group;
    return pass => {
      if (!group) {
        if (bindings.includes(12)) buffers[12]=scene.pattern;
        if (bindings.includes(10) && !buffers[10]) buffers[10] = scene.tracked?.get('Digestion') ??
          allocate('isolated provisions',72*bodySlots,null,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
        group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
          entries:bindings.map(binding=>({binding,resource:{buffer:buffers[binding]}}))});
      }
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(Math.ceil(count/64));
    };
  }
  const [appetite, strike, settle, swallow, restoreTargets] = await Promise.all([
    stage('appetite',[3,5,6,7,8,9,10,13],bodySlots),
    stage('strike',[0,1,2,3,4,5,6,7],count),
    stage('settle',[1,2,3,5,7,8,10,11],bodySlots),
    stage('swallow',[2,3,4,5,7,8,10],bodySlots),
    scene.dynamic && stage('restoreTargets',[4,7,12],n),
  ]);
  scene.fangView = { get digestion(){ return buffers[10]; }, sites, first:fangs, count, events, targets, poison, diets, audit:auditEnabled?audit:undefined,
    payments:auditEnabled?payments:undefined,
    clearHistory() {
      const encoder=device.createCommandEncoder();
      encoder.clearBuffer(events,0,4*targets);
      encoder.clearBuffer(events,4*poison,24);
      if(auditEnabled)encoder.clearBuffer(audit);
      if(restoreTargets){
        const pass=encoder.beginComputePass();
        restoreTargets(pass);
        pass.end();
      }
      device.queue.submit([encoder.finish()]);
    }
  };
  return { sites, familyWGSL:familyWGSL+supportWGSL, encode(pass) { appetite(pass); strike(pass); swallow(pass); settle(pass); } };
}
