import { CAPACITY } from '../full-sim/js/classes/provisions.mjs';
import { halfWidth } from './seedDiet.mjs';
import { seedRadius, seedWGSL } from './gpuSeeds.mjs';

// Feed the ordinary mouth search two lists per tile. Its eighth binding
// would normally be the full grain state, of which it only needs velocity.
// Project that pair alongside the seed observations in the indexing pass.
// No extra dispatch, persistent grid or host-side seed list.
export function seedSight(scene,bins,grains,digestionRecord) {
  const bodies=scene.bodyCapacity;
  const bytes=8*grains+4*bins+52*bodies;
  const buffer=scene.storage('Edible seed observations',16*Math.ceil(bytes/16),0,{save:false});
  const layout=/* wgsl */`
struct Offer {
  motion:vec4f, coat:f32, reserve:f32, next:u32, winner:atomic<u32>,
}
struct Bite { seed:u32, mouth:u32, work:f32, distance2:f32 }
struct SeedSight {
  offers:array<Offer,${bodies}>, bites:array<Bite,${bodies}>,
  velocities:array<vec2f,${grains}>, heads:array<atomic<u32>,${bins}>, diets:array<f32,${bodies}>,
}
`;
  scene.seedSight={buffer,layout,digestionRecord};
  return {
    declarations:/* wgsl */`
${seedWGSL}
${layout}
@group(0) @binding(11) var<storage,read_write> sight:SeedSight;
@group(0) @binding(12) var<storage> seeds:array<Seed>;
const husk=f32(${seedRadius(scene)});
// Match the worker model's circular chemistry at intermediate breadth.
// The diet centre and coat are separate inherited loci.
fn digestibility(diet:f32,coat:f32)->f32 {
  let d=abs(diet-coat);
  let relative=min(d,1.-d)/${halfWidth(.5)};
  return max(0.,1.-relative*relative)*${halfWidth(0)/halfWidth(.5)};
}
`,
    clear:'if(slot<bins){atomicStore(&sight.heads[slot],0u);}',
    index:/* wgsl */`
  if(j<nBodies){
    sight.diets[j]=seeds[j].diet;
    sight.bites[j]=Bite();
    if(seeds[j].state==1u && seeds[j].reserve>0.){
      let m=seeds[j].motion;
      let h=bin(vec2i(floor(m.xy/scale)));
      sight.offers[j].motion=m;
      sight.offers[j].coat=seeds[j].genes.w;
      sight.offers[j].reserve=seeds[j].reserve;
      atomicStore(&sight.offers[j].winner,0u);
      sight.offers[j].next=atomicExchange(&sight.heads[h],j+1u);
    }
  }
`,
    // Exactly the same signed turn and velocity lead as for loose food.
    // A seed with an incompatible coat never distracts the mouth.
    search:/* wgsl */`
        next=atomicLoad(&sight.heads[h]);
        while(next!=0u){
          let j=next-1u;
          next=sight.offers[j].next;
          let quality=digestibility(sight.diets[i],sight.offers[j].coat);
          if(quality<=0.){continue;}
          let q=sight.offers[j].motion;
          let delta=offset(q.xy-p);
          let d=dot(delta,delta);
          if(hungry && d<=(m.y+husk)*(m.y+husk) &&
              (d<bite.distance2 || (d==bite.distance2 && j<bite.seed))){
            let work=unit*power*quality*(1.+m.y/husk);
            bite=Bite(j,u32(m.x),work,d);
          }
          if(sense && (d<distance2 || (k==winning && d==distance2 && count+j<choice))){
            choice=count+j; winning=k; distance2=d;
            cue=bearing(delta,q.zw,axis,b.lead,m.y,gain,sight.offers[j].reserve*quality);
          }
        }
`,
    claim:/* wgsl */`
  if(bite.work>0.){
    sight.bites[i]=bite;
    atomicMax(&sight.offers[bite.seed].winner,i+1u);
  }
`,
  };
}

// At a nursery tick resolve the funded portion of the nearest contact.
// Every consumer owns its cells, and only one winner can spend a given
// embryo's reserves. Partial meals leave its genetic plan and age intact.
export async function createSeedFeeding(scene) {
  const sight=scene.seedSight;
  if(!sight)return ()=>{};
  const resolve=await scene.kernel('Take a compatible seed meal',/* wgsl */`
${seedWGSL}
${sight.layout}
${sight.digestionRecord}
@group(0) @binding(0) var<storage,read_write> sight:SeedSight;
@group(0) @binding(1) var<storage,read_write> seeds:array<Seed>;
@group(0) @binding(2) var<storage,read_write> live:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> bodies:array<Body>;
fn deposit(cell:u32,amount:f32)->f32 {
  let before=live[cell].x;
  let after=min(live[cell].y,before+amount);
  if(after<=before){return amount;}
  live[cell].x=after;
  return max(0.,amount-(live[cell].y-before));
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=${scene.bodyCapacity}u){return;}
  let bite=sight.bites[i];
  let j=bite.seed;
  if(bite.work<=0. || atomicLoad(&sight.offers[j].winner)!=i+1u){return;}
  if(live[bite.mouth].z<=0. || seeds[j].state!=1u){return;}
  let b=bodies[i];
  var room=0.;
  for(var k=b.first;k<b.end;k++){
    if(live[k].z>0.){room+=live[k].y-live[k].x;}
  }
  let reserve=seeds[j].reserve;
  let meal=min(min(room,reserve),bite.work);
  if(meal<=0. || reserve-meal>=reserve){return;}
  let saved=min(max(0.,f32(${CAPACITY})-b.held),b.packing*meal);
  // Seed meals arrive after the normal circulation pass. Fill the
  // contacting mouth first, then store excess in its other live tissue.
  var due=deposit(bite.mouth,meal-saved);
  for(var k=b.first;k<b.end && due>0.;k++){
    if(k!=bite.mouth && live[k].z>0.){due=deposit(k,due);}
  }
  if(due>=meal-saved){return;}
  bodies[i].held+=saved;
  let left=reserve-(meal-due);
  seeds[j].reserve=select(left,0.,left<.01);
  if(left<.01){seeds[j].state=2u;}
}`,[sight.buffer,scene.seeds,scene.live,scene.tracked.get('Digestion')]);
  return pass=>resolve(pass,Math.ceil(scene.bodyCapacity/64));
}
